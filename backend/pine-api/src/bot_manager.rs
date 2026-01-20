//! Bot runtime manager

use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::Duration;

use chrono::Utc;
use pine_compiler::{compile, CompilerConfig};
use pine_ir::program::PineVersion;
use pine_runtime::interpreter::{Bar, Interpreter};
use pine_runtime::syminfo::Syminfo;
use tokio::sync::{Mutex, oneshot};
use uuid::Uuid;

use crate::data::SymbolMetadata;
use crate::paper_trade::{PaperMarketTick, PaperOrderRequest, PaperOrderType, PaperSide, PaperTimeInForce, SymbolRules};
use crate::repositories::{bot_repo::BotRepository, strategy_repo::StrategyRepository, paper_repo::PaperRepository};
use crate::state::AppState;

struct BotHandle {
    stop: oneshot::Sender<()>,
}

#[derive(Clone, Default)]
pub struct BotManager {
    inner: Arc<Mutex<HashMap<Uuid, BotHandle>>>,
}

impl BotManager {
    pub async fn start_bot(&self, state: AppState, bot_id: Uuid, owner_id: Uuid) -> anyhow::Result<()> {
        let mut map = self.inner.lock().await;
        if map.contains_key(&bot_id) {
            return Ok(());
        }
        let (stop_tx, stop_rx) = oneshot::channel();
        let handle_state = state.clone();
        let handle = tokio::spawn(async move {
            run_bot_loop(handle_state, bot_id, owner_id, stop_rx).await;
        });
        tokio::spawn(async move {
            let _ = handle.await;
        });
        map.insert(bot_id, BotHandle { stop: stop_tx });
        Ok(())
    }

    pub async fn stop_bot(&self, bot_id: Uuid) {
        let mut map = self.inner.lock().await;
        if let Some(handle) = map.remove(&bot_id) {
            let _ = handle.stop.send(());
        }
    }
}

async fn run_bot_loop(state: AppState, bot_id: Uuid, owner_id: Uuid, mut stop_rx: oneshot::Receiver<()>) {
    let bot_repo = BotRepository::new(state.db().pool().clone());
    let strategy_repo = StrategyRepository::new(state.db().pool().clone());
    let paper_repo = PaperRepository::new(state.db().pool().clone());

    let bot = match bot_repo.get(bot_id).await.ok().flatten() {
        Some(bot) if bot.owner_id == owner_id => bot,
        _ => return,
    };

    let Some(strategy_id) = bot.strategy_id else {
        let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
        return;
    };
    let strategy = match strategy_repo.get(strategy_id).await.ok().flatten() {
        Some(strategy) => strategy,
        None => {
            let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
            return;
        }
    };

    let poll_interval_ms = bot
        .config
        .get("poll_interval_ms")
        .and_then(|v| v.as_u64())
        .unwrap_or(5000) as u64;
    let history_limit = bot
        .config
        .get("history_limit")
        .and_then(|v| v.as_u64())
        .unwrap_or(500) as u32;
    let inputs = bot
        .config
        .get("inputs")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();

    let compiler_config = CompilerConfig {
        pine_version: PineVersion::V5,
        strict_mode: state.compiler_config().strict_mode,
        dynamic_requests: false,
        max_lookback: state.compiler_config().max_lookback as u32,
        library_paths: state.compiler_config().library_paths.clone(),
        source_path: None,
    };

    let compiled = match compile(&strategy.code, compiler_config) {
        Ok(output) => output,
        Err(_) => {
            let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
            return;
        }
    };

    let bars = match state
        .data_provider()
        .get_ohlcv(&bot.symbol, &bot.timeframe, None, None, Some(history_limit))
        .await
    {
        Ok(mut bars) => {
            bars.sort_by_key(|b| b.time);
            bars
        }
        Err(_) => {
            let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
            return;
        }
    };

    let mut interpreter = Interpreter::new(compiled.program.clone());
    interpreter.set_data_provider(Arc::new(crate::runtime_provider::RuntimeDataProvider::new(
        state.data_provider().clone(),
    )));
    let metadata = state.data_provider().get_symbol_metadata(&bot.symbol).await.ok();
    let inferred = SymbolMetadata::infer_from_bars(&bars);
    let merged_metadata = merge_metadata(metadata, inferred);
    let syminfo = build_syminfo(&bot.symbol, &bot.timeframe, merged_metadata.as_ref());
    interpreter.set_syminfo(syminfo);
    for input in &compiled.program.inputs {
        if let Some(value) = inputs.get(&input.id) {
            if let Some(ir_val) = crate::handlers::json_to_ir_value(input.param_type, value) {
                interpreter.set_input(&input.id, ir_val);
            }
        }
    }
    let _ = interpreter.run_realtime(&bars);

    let mut open_ids = HashSet::new();
    let mut last_bar_time = bars.last().map(|b| b.time).unwrap_or(0);
    let _ = bot_repo.update_status(bot_id, owner_id, "running").await;

    loop {
        tokio::select! {
            _ = &mut stop_rx => {
                let _ = bot_repo.update_status(bot_id, owner_id, "stopped").await;
                break;
            }
            _ = tokio::time::sleep(Duration::from_millis(poll_interval_ms)) => {}
        }

        let latest = match state
            .data_provider()
            .get_ohlcv(&bot.symbol, &bot.timeframe, None, None, Some(2))
            .await
        {
            Ok(mut bars) => {
                bars.sort_by_key(|b| b.time);
                bars
            }
            Err(_) => continue,
        };
        let Some(last_bar) = latest.last() else { continue; };
        let is_new_bar = last_bar.time > last_bar_time;
        if is_new_bar {
            last_bar_time = last_bar.time;
        }
        let bar = Bar {
            time: last_bar.time,
            open: last_bar.open,
            high: last_bar.high,
            low: last_bar.low,
            close: last_bar.close,
            close_time: last_bar.close_time,
            volume: last_bar.volume,
        };
        let _ = interpreter.process_realtime_bar(bar, is_new_bar, false);

        let Some(strategy_state) = interpreter.strategy_state().cloned() else { continue; };
        let current_open: HashSet<String> = strategy_state
            .open_trades
            .iter()
            .map(|t| t.entry_id.clone())
            .collect();

        for trade in &strategy_state.open_trades {
            if !open_ids.contains(&trade.entry_id) {
                if trade.qty > 0.0 {
                    execute_paper_trade(
                        &state,
                        &paper_repo,
                        owner_id,
                        &bot.symbol,
                        PaperSide::Buy,
                        trade.qty,
                        trade.entry_price,
                        last_bar.time,
                    )
                    .await;
                }
            }
        }

        for closed_id in open_ids.difference(&current_open).cloned().collect::<Vec<_>>() {
            if let Some(trade) = strategy_state.trades.iter().find(|t| t.entry_id == closed_id) {
                if trade.qty > 0.0 {
                    execute_paper_trade(
                        &state,
                        &paper_repo,
                        owner_id,
                        &bot.symbol,
                        PaperSide::Sell,
                        trade.qty,
                        trade.exit_price,
                        trade.exit_time,
                    )
                    .await;
                }
            }
        }

        open_ids = current_open;
    }
}

fn merge_metadata(
    metadata: Option<SymbolMetadata>,
    inferred: Option<SymbolMetadata>,
) -> Option<SymbolMetadata> {
    match (metadata, inferred) {
        (Some(mut meta), Some(inferred)) => {
            meta.merge_missing(inferred);
            Some(meta)
        }
        (Some(meta), None) => Some(meta),
        (None, Some(inferred)) => Some(inferred),
        (None, None) => None,
    }
}

fn build_syminfo(symbol: &str, timeframe: &str, metadata: Option<&SymbolMetadata>) -> Syminfo {
    crate::handlers::build_syminfo(symbol, timeframe, metadata)
}

async fn execute_paper_trade(
    state: &AppState,
    paper_repo: &PaperRepository,
    user_id: Uuid,
    symbol: &str,
    side: PaperSide,
    qty: f64,
    price: f64,
    time: i64,
) {
    if qty <= 0.0 {
        return;
    }
    let mut account_currency = "USDT".to_string();
    if let Ok(meta) = state.data_provider().get_symbol_metadata(symbol).await {
        if let Some(currency) = meta.currency.as_ref() {
            if !currency.trim().is_empty() {
                account_currency = currency.clone();
            }
        }
        let rules = SymbolRules {
            mintick: meta.mintick,
            min_qty: meta.min_qty,
            max_qty: meta.max_qty,
            qty_step: meta.qty_step,
            min_notional: meta.min_notional,
        };
        let _ = state.paper_trade().set_symbol_rules(symbol, rules).await;
    };
    let _ = state
        .paper_trade()
        .ensure_account(&user_id.to_string(), &account_currency)
        .await;
    let order = state.paper_trade().submit_order(PaperOrderRequest {
        account_id: user_id.to_string(),
        symbol: symbol.to_string(),
        side,
        order_type: PaperOrderType::Market,
        time_in_force: PaperTimeInForce::Gtc,
        qty,
        price: None,
        stop_price: None,
        fee_bps: None,
        maker_fee_bps: None,
        taker_fee_bps: None,
        slippage_bps: None,
    }).await;
    let update = state.paper_trade().process_tick(symbol, PaperMarketTick {
        time,
        price,
        volume: 0.0,
    }).await;
    let _ = paper_repo.upsert_orders(user_id, &[order]).await;
    let _ = paper_repo.upsert_positions(user_id, &update.positions).await;
    let _ = paper_repo.insert_fills(user_id, &update.fills).await;
    let _ = paper_repo.upsert_orders(user_id, &update.orders).await;
}
