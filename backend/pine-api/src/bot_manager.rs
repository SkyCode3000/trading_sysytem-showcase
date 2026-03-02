//! Bot runtime manager

use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::Duration;

use chrono::Utc;
use pine_compiler::CompilerConfig;
use pine_ir::program::PineVersion;
use pine_runtime::interpreter::{Bar, Interpreter};
use pine_runtime::syminfo::Syminfo;
use serde_json::json;
use tokio::sync::{mpsc, oneshot, Mutex};
use uuid::Uuid;

use crate::compiler_cache::compile_cached;
use crate::data::SymbolMetadata;
use crate::events::{AppEvent, AppEventPayload};
use crate::paper_trade::{
    PaperMarketTick, PaperOrder, PaperOrderRequest, PaperOrderType, PaperSide, PaperTimeInForce,
    SymbolRules,
};
use crate::repositories::{
    bot_repo::BotRepository, paper_repo::PaperRepository, strategy_repo::StrategyRepository,
};
use crate::state::AppState;

struct BotHandle {
    stop: oneshot::Sender<()>,
    command_tx: mpsc::Sender<BotCommand>,
}

#[derive(Clone, Default)]
pub struct BotManager {
    inner: Arc<Mutex<HashMap<Uuid, BotHandle>>>,
}

#[derive(Debug)]
enum BotCommand {
    CancelOrder {
        order_id: String,
        respond: oneshot::Sender<Result<PaperOrder, String>>,
    },
    ClosePosition {
        respond: oneshot::Sender<Result<BotManualAction, String>>,
    },
}

#[derive(Debug, Clone)]
pub struct BotManualAction {
    pub order: PaperOrder,
    pub fills: Vec<crate::paper_trade::PaperFill>,
}

impl BotManager {
    pub async fn start_bot(
        &self,
        state: AppState,
        bot_id: Uuid,
        owner_id: Uuid,
    ) -> anyhow::Result<()> {
        let mut map = self.inner.lock().await;
        if map.contains_key(&bot_id) {
            return Ok(());
        }
        let (stop_tx, stop_rx) = oneshot::channel();
        let (command_tx, command_rx) = mpsc::channel(16);
        let handle_state = state.clone();
        let handle = tokio::spawn(async move {
            run_bot_loop(handle_state, bot_id, owner_id, stop_rx, command_rx).await;
        });
        tokio::spawn(async move {
            let _ = handle.await;
        });
        map.insert(
            bot_id,
            BotHandle {
                stop: stop_tx,
                command_tx,
            },
        );
        Ok(())
    }

    pub async fn stop_bot(&self, bot_id: Uuid) {
        let mut map = self.inner.lock().await;
        if let Some(handle) = map.remove(&bot_id) {
            let _ = handle.stop.send(());
        }
    }

    pub async fn is_running(&self, bot_id: Uuid) -> bool {
        let map = self.inner.lock().await;
        map.contains_key(&bot_id)
    }

    pub async fn cancel_order(&self, bot_id: Uuid, order_id: String) -> Result<PaperOrder, String> {
        let sender = {
            let map = self.inner.lock().await;
            map.get(&bot_id).map(|handle| handle.command_tx.clone())
        }
        .ok_or_else(|| "Bot is not running.".to_string())?;

        let (respond, rx) = oneshot::channel();
        sender
            .send(BotCommand::CancelOrder { order_id, respond })
            .await
            .map_err(|_| "Failed to send cancel command.".to_string())?;
        rx.await
            .map_err(|_| "Bot command channel closed.".to_string())?
    }

    pub async fn close_position(&self, bot_id: Uuid) -> Result<BotManualAction, String> {
        let sender = {
            let map = self.inner.lock().await;
            map.get(&bot_id).map(|handle| handle.command_tx.clone())
        }
        .ok_or_else(|| "Bot is not running.".to_string())?;

        let (respond, rx) = oneshot::channel();
        sender
            .send(BotCommand::ClosePosition { respond })
            .await
            .map_err(|_| "Failed to send close command.".to_string())?;
        rx.await
            .map_err(|_| "Bot command channel closed.".to_string())?
    }
}

#[derive(Debug, Clone)]
struct BotOrderMeta {
    side: PaperSide,
    order_type: PaperOrderType,
    qty: f64,
    price: Option<f64>,
}

#[derive(Debug, Default, Clone)]
struct BotPositionState {
    qty: f64,
    avg_price: f64,
    realized_pnl: f64,
    fees_paid: f64,
}

#[derive(Debug, Default, Clone)]
struct BotRuntimeStats {
    realized_pnl: f64,
    unrealized_pnl: f64,
    position_qty: f64,
    position_avg_price: f64,
    fees_paid: f64,
    orders: u64,
    trades: u64,
    last_price: f64,
    last_update: i64,
}

impl BotRuntimeStats {
    fn to_json(&self) -> serde_json::Value {
        json!({
            "realized_pnl": self.realized_pnl,
            "unrealized_pnl": self.unrealized_pnl,
            "net_pnl": self.realized_pnl + self.unrealized_pnl - self.fees_paid,
            "position_qty": self.position_qty,
            "position_avg_price": self.position_avg_price,
            "fees_paid": self.fees_paid,
            "orders": self.orders,
            "trades": self.trades,
            "last_price": if self.last_price == 0.0 { json!(null) } else { json!(self.last_price) },
            "last_update": if self.last_update == 0 { json!(null) } else { json!(self.last_update) },
        })
    }
}

fn emit_bot_update(
    state: &AppState,
    owner_id: Uuid,
    bot_id: Uuid,
    status: &str,
    stats: Option<&BotRuntimeStats>,
) {
    let payload_stats = stats
        .map(|value| value.to_json())
        .unwrap_or_else(|| json!({}));
    state.emit_event(AppEvent::new(
        owner_id,
        AppEventPayload::BotUpdate {
            bot_id: bot_id.to_string(),
            status: status.to_string(),
            stats: payload_stats,
            updated_at: Utc::now().timestamp_millis(),
        },
    ));
}

async fn log_bot_event(
    bot_repo: &BotRepository,
    bot_id: Uuid,
    run_id: Option<Uuid>,
    level: &str,
    message: &str,
    context: serde_json::Value,
) {
    let _ = bot_repo
        .insert_log(bot_id, run_id, level, message, context)
        .await;
}

async fn run_bot_loop(
    state: AppState,
    bot_id: Uuid,
    owner_id: Uuid,
    mut stop_rx: oneshot::Receiver<()>,
    mut command_rx: mpsc::Receiver<BotCommand>,
) {
    let bot_repo = BotRepository::new(state.db().pool().clone());
    let strategy_repo = StrategyRepository::new(state.db().pool().clone());
    let paper_repo = PaperRepository::new(state.db().pool().clone());

    let bot = match bot_repo.get(bot_id).await.ok().flatten() {
        Some(bot) if bot.owner_id == owner_id => bot,
        _ => return,
    };

    let Some(strategy_id) = bot.strategy_id else {
        let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
        emit_bot_update(&state, owner_id, bot_id, "error", None);
        return;
    };
    let strategy = match strategy_repo.get(strategy_id).await.ok().flatten() {
        Some(strategy) => strategy,
        None => {
            let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
            emit_bot_update(&state, owner_id, bot_id, "error", None);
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

    let run_id = bot_repo
        .create_run(bot_id, "running")
        .await
        .ok()
        .map(|run| run.id);
    log_bot_event(
        &bot_repo,
        bot_id,
        run_id,
        "info",
        "run_started",
        json!({
            "symbol": bot.symbol,
            "timeframe": bot.timeframe,
            "mode": bot.mode,
            "strategy_id": strategy_id,
        }),
    )
    .await;

    let compiled = match compile_cached(&state, &strategy.code, &compiler_config).await {
        Ok(output) => {
            log_bot_event(
                &bot_repo,
                bot_id,
                run_id,
                "info",
                "compile_ok",
                json!({ "inputs": output.program.inputs.len() }),
            )
            .await;
            output
        }
        Err(err) => {
            log_bot_event(
                &bot_repo,
                bot_id,
                run_id,
                "error",
                "compile_error",
                json!({ "error": err.to_string() }),
            )
            .await;
            let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
            if let Some(run_id) = run_id {
                let _ = bot_repo
                    .update_run_status(run_id, "error", Some("compile_error"))
                    .await;
            }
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
        Err(err) => {
            log_bot_event(
                &bot_repo,
                bot_id,
                run_id,
                "error",
                "data_load_error",
                json!({ "error": err.to_string() }),
            )
            .await;
            let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
            if let Some(run_id) = run_id {
                let _ = bot_repo
                    .update_run_status(run_id, "error", Some("data_error"))
                    .await;
            }
            return;
        }
    };

    let mut interpreter = Interpreter::new(compiled.program.clone());
    interpreter.set_data_provider(Arc::new(crate::runtime_provider::RuntimeDataProvider::new(
        state.data_provider().clone(),
    )));
    let metadata = state
        .data_provider()
        .get_symbol_metadata(&bot.symbol)
        .await
        .ok();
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
    let mut bot_orders: HashMap<String, BotOrderMeta> = HashMap::new();
    let mut bot_order_ids: HashSet<String> = HashSet::new();
    let mut position_state = BotPositionState::default();
    let mut stats = BotRuntimeStats::default();
    let mut last_bar_time = bars.last().map(|b| b.time).unwrap_or(0);
    let _ = bot_repo.update_status(bot_id, owner_id, "running").await;
    emit_bot_update(&state, owner_id, bot_id, "running", Some(&stats));
    log_bot_event(
        &bot_repo,
        bot_id,
        run_id,
        "info",
        "run_running",
        json!({ "last_bar_time": last_bar_time }),
    )
    .await;

    let mut interval = tokio::time::interval(Duration::from_millis(poll_interval_ms));
    interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

    loop {
        tokio::select! {
            _ = &mut stop_rx => {
                let _ = bot_repo.update_status(bot_id, owner_id, "stopped").await;
                if let Some(run_id) = run_id {
                    let _ = bot_repo.update_run_stats(run_id, stats.to_json()).await;
                    let _ = bot_repo.update_run_status(run_id, "stopped", None).await;
                }
                emit_bot_update(&state, owner_id, bot_id, "stopped", Some(&stats));
                log_bot_event(
                    &bot_repo,
                    bot_id,
                    run_id,
                    "info",
                    "run_stopped",
                    json!({ "reason": "stop_signal" }),
                )
                .await;
                break;
            }
            command = command_rx.recv() => {
                if let Some(command) = command {
                    handle_bot_command(
                        command,
                        &state,
                        &bot_repo,
                        &paper_repo,
                        &bot,
                        owner_id,
                        run_id,
                        &mut bot_orders,
                        &mut bot_order_ids,
                        &mut position_state,
                        &mut stats,
                    ).await;
                }
                continue;
            }
            _ = interval.tick() => {}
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
        let Some(last_bar) = latest.last() else {
            continue;
        };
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

        let Some(strategy_state) = interpreter.strategy_state().cloned() else {
            continue;
        };
        let current_open: HashSet<String> = strategy_state
            .open_trades
            .iter()
            .map(|t| t.entry_id.clone())
            .collect();

        for trade in &strategy_state.open_trades {
            if !open_ids.contains(&trade.entry_id) {
                if trade.qty > 0.0 {
                    if let Some((order, update)) = execute_paper_trade(
                        &state,
                        &paper_repo,
                        owner_id,
                        &bot.symbol,
                        PaperSide::Buy,
                        trade.qty,
                        trade.entry_price,
                        last_bar.time,
                    )
                    .await
                    {
                        record_bot_order(
                            &bot_repo,
                            bot_id,
                            &order,
                            run_id,
                            &mut bot_orders,
                            &mut bot_order_ids,
                            &mut stats,
                        )
                        .await;
                        record_bot_updates(
                            &bot_repo,
                            bot_id,
                            &update,
                            run_id,
                            &bot_order_ids,
                            &mut bot_orders,
                            &mut position_state,
                            &mut stats,
                            last_bar.close,
                            last_bar.time,
                        )
                        .await;
                        if let Some(run_id) = run_id {
                            let _ = bot_repo.update_run_stats(run_id, stats.to_json()).await;
                            emit_bot_update(&state, owner_id, bot_id, "running", Some(&stats));
                        }
                    }
                }
            }
        }

        for closed_id in open_ids
            .difference(&current_open)
            .cloned()
            .collect::<Vec<_>>()
        {
            if let Some(trade) = strategy_state
                .trades
                .iter()
                .find(|t| t.entry_id == closed_id)
            {
                if trade.qty > 0.0 {
                    if let Some((order, update)) = execute_paper_trade(
                        &state,
                        &paper_repo,
                        owner_id,
                        &bot.symbol,
                        PaperSide::Sell,
                        trade.qty,
                        trade.exit_price,
                        trade.exit_time,
                    )
                    .await
                    {
                        record_bot_order(
                            &bot_repo,
                            bot_id,
                            &order,
                            run_id,
                            &mut bot_orders,
                            &mut bot_order_ids,
                            &mut stats,
                        )
                        .await;
                        record_bot_updates(
                            &bot_repo,
                            bot_id,
                            &update,
                            run_id,
                            &bot_order_ids,
                            &mut bot_orders,
                            &mut position_state,
                            &mut stats,
                            last_bar.close,
                            last_bar.time,
                        )
                        .await;
                        if let Some(run_id) = run_id {
                            let _ = bot_repo.update_run_stats(run_id, stats.to_json()).await;
                            emit_bot_update(&state, owner_id, bot_id, "running", Some(&stats));
                        }
                    }
                }
            }
        }

        open_ids = current_open;

        stats.unrealized_pnl = compute_unrealized(&position_state, last_bar.close);
        stats.last_price = last_bar.close;
        stats.last_update = last_bar.time;
        if let Some(run_id) = run_id {
            let _ = bot_repo.update_run_stats(run_id, stats.to_json()).await;
            emit_bot_update(&state, owner_id, bot_id, "running", Some(&stats));
        }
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
) -> Option<(PaperOrder, crate::paper_trade::PaperMarketUpdate)> {
    if qty <= 0.0 {
        return None;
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
    let order = state
        .paper_trade()
        .submit_order(PaperOrderRequest {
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
        })
        .await;
    let update = state
        .paper_trade()
        .process_tick(
            symbol,
            PaperMarketTick {
                time,
                price,
                volume: 0.0,
            },
        )
        .await;
    let _ = paper_repo.upsert_orders(user_id, &[order.clone()]).await;
    let _ = paper_repo
        .upsert_positions(user_id, &update.positions)
        .await;
    let _ = paper_repo.insert_fills(user_id, &update.fills).await;
    let _ = paper_repo.upsert_orders(user_id, &update.orders).await;
    Some((order, update))
}

async fn record_bot_order(
    bot_repo: &BotRepository,
    bot_id: Uuid,
    order: &PaperOrder,
    run_id: Option<Uuid>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    bot_order_ids: &mut HashSet<String>,
    stats: &mut BotRuntimeStats,
) {
    bot_order_ids.insert(order.id.clone());
    bot_orders.insert(
        order.id.clone(),
        BotOrderMeta {
            side: order.side,
            order_type: order.order_type,
            qty: order.qty,
            price: order.price,
        },
    );
    stats.orders = stats.orders.saturating_add(1);
    let status = format!("{:?}", order.status).to_lowercase();
    let side = format!("{:?}", order.side).to_lowercase();
    let order_type = format!("{:?}", order.order_type).to_lowercase();
    let _ = bot_repo
        .upsert_bot_order(
            bot_id,
            Some(order.id.as_str()),
            &side,
            &order_type,
            order.qty,
            order.price,
            &status,
            order.filled_qty,
            order.avg_fill_price,
        )
        .await;
    log_bot_event(
        bot_repo,
        bot_id,
        run_id,
        "info",
        "order_submitted",
        json!({
            "order_id": order.id,
            "side": side,
            "order_type": order_type,
            "qty": order.qty,
            "price": order.price,
            "status": status,
        }),
    )
    .await;
}

async fn record_bot_updates(
    bot_repo: &BotRepository,
    bot_id: Uuid,
    update: &crate::paper_trade::PaperMarketUpdate,
    run_id: Option<Uuid>,
    bot_order_ids: &HashSet<String>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    position: &mut BotPositionState,
    stats: &mut BotRuntimeStats,
    last_price: f64,
    last_time: i64,
) {
    for order in &update.orders {
        if !bot_order_ids.contains(&order.id) {
            continue;
        }
        bot_orders.insert(
            order.id.clone(),
            BotOrderMeta {
                side: order.side,
                order_type: order.order_type,
                qty: order.qty,
                price: order.price,
            },
        );
        let status = format!("{:?}", order.status).to_lowercase();
        let side = format!("{:?}", order.side).to_lowercase();
        let order_type = format!("{:?}", order.order_type).to_lowercase();
        let _ = bot_repo
            .upsert_bot_order(
                bot_id,
                Some(order.id.as_str()),
                &side,
                &order_type,
                order.qty,
                order.price,
                &status,
                order.filled_qty,
                order.avg_fill_price,
            )
            .await;
    }

    let mut bot_fills: Vec<crate::paper_trade::PaperFill> = Vec::new();
    for fill in &update.fills {
        if !bot_order_ids.contains(&fill.order_id) {
            continue;
        }
        bot_fills.push(fill.clone());
        if let Some(meta) = bot_orders.get(&fill.order_id) {
            apply_fill_to_position(position, meta.side, fill.qty, fill.price, fill.commission);
        }
    }

    if !bot_fills.is_empty() {
        let _ = bot_repo.insert_bot_fills(bot_id, &bot_fills).await;
        stats.trades = stats.trades.saturating_add(bot_fills.len() as u64);
        for fill in &bot_fills {
            let side = bot_orders
                .get(&fill.order_id)
                .map(|meta| format!("{:?}", meta.side).to_lowercase());
            log_bot_event(
                bot_repo,
                bot_id,
                run_id,
                "info",
                "order_fill",
                json!({
                    "order_id": fill.order_id,
                    "side": side,
                    "qty": fill.qty,
                    "price": fill.price,
                    "fee": fill.commission,
                    "time": fill.timestamp,
                }),
            )
            .await;
        }
    }

    stats.position_qty = position.qty;
    stats.position_avg_price = position.avg_price;
    stats.realized_pnl = position.realized_pnl;
    stats.fees_paid = position.fees_paid;
    stats.unrealized_pnl = compute_unrealized(position, last_price);
    stats.last_price = last_price;
    stats.last_update = last_time;
}

fn apply_fill_to_position(
    position: &mut BotPositionState,
    side: PaperSide,
    qty: f64,
    price: f64,
    fee: f64,
) {
    if qty <= 0.0 {
        return;
    }
    position.fees_paid += fee;
    let signed_qty = match side {
        PaperSide::Buy => qty,
        PaperSide::Sell => -qty,
    };

    if position.qty.abs() < 1e-12 {
        position.qty = signed_qty;
        position.avg_price = price;
        return;
    }

    if position.qty.signum() == signed_qty.signum() {
        let total_qty = position.qty + signed_qty;
        let prev_cost = position.avg_price * position.qty.abs();
        let add_cost = price * qty;
        position.avg_price = (prev_cost + add_cost) / total_qty.abs();
        position.qty = total_qty;
        return;
    }

    let closing_qty = qty.min(position.qty.abs());
    let pnl = if position.qty > 0.0 {
        (price - position.avg_price) * closing_qty
    } else {
        (position.avg_price - price) * closing_qty
    };
    position.realized_pnl += pnl;
    position.qty += signed_qty;
    if position.qty.abs() < 1e-12 {
        position.qty = 0.0;
        position.avg_price = 0.0;
    } else if position.qty.signum() == signed_qty.signum() && closing_qty < qty {
        position.avg_price = price;
    }
}

fn compute_unrealized(position: &BotPositionState, last_price: f64) -> f64 {
    if position.qty > 0.0 {
        (last_price - position.avg_price) * position.qty
    } else if position.qty < 0.0 {
        (position.avg_price - last_price) * position.qty.abs()
    } else {
        0.0
    }
}

async fn handle_bot_command(
    command: BotCommand,
    state: &AppState,
    bot_repo: &BotRepository,
    paper_repo: &PaperRepository,
    bot: &crate::repositories::bot_repo::BotRecord,
    owner_id: Uuid,
    run_id: Option<Uuid>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    bot_order_ids: &mut HashSet<String>,
    position_state: &mut BotPositionState,
    stats: &mut BotRuntimeStats,
) {
    match command {
        BotCommand::CancelOrder { order_id, respond } => {
            let result =
                cancel_bot_order_runtime(state, bot_repo, paper_repo, bot, owner_id, &order_id)
                    .await;
            match &result {
                Ok(order) => {
                    log_bot_event(
                        bot_repo,
                        bot.id,
                        run_id,
                        "info",
                        "order_canceled",
                        json!({
                            "order_id": order.id,
                            "side": format!("{:?}", order.side).to_lowercase(),
                            "status": format!("{:?}", order.status).to_lowercase(),
                        }),
                    )
                    .await;
                }
                Err(message) => {
                    log_bot_event(
                        bot_repo,
                        bot.id,
                        run_id,
                        "error",
                        "order_cancel_failed",
                        json!({ "order_id": order_id, "error": message }),
                    )
                    .await;
                }
            }
            let _ = respond.send(result);
        }
        BotCommand::ClosePosition { respond } => {
            let result = close_bot_position_runtime(
                state,
                bot_repo,
                paper_repo,
                bot,
                owner_id,
                run_id,
                bot_orders,
                bot_order_ids,
                position_state,
                stats,
            )
            .await;
            match &result {
                Ok(action) => {
                    log_bot_event(
                        bot_repo,
                        bot.id,
                        run_id,
                        "info",
                        "position_closed",
                        json!({
                            "order_id": action.order.id,
                            "fills": action.fills.len(),
                            "qty": action.order.qty,
                        }),
                    )
                    .await;
                }
                Err(message) => {
                    log_bot_event(
                        bot_repo,
                        bot.id,
                        run_id,
                        "error",
                        "position_close_failed",
                        json!({ "error": message }),
                    )
                    .await;
                }
            }
            let _ = respond.send(result);
        }
    }
}

async fn cancel_bot_order_runtime(
    state: &AppState,
    bot_repo: &BotRepository,
    paper_repo: &PaperRepository,
    bot: &crate::repositories::bot_repo::BotRecord,
    owner_id: Uuid,
    order_id: &str,
) -> Result<PaperOrder, String> {
    let bot_order = bot_repo
        .get_bot_order_by_order_id(bot.id, order_id)
        .await
        .map_err(|e| format!("Failed to load bot order: {e}"))?
        .ok_or_else(|| "Order not found.".to_string())?;

    let status = bot_order.status.to_lowercase();
    if status != "new" && status != "partially_filled" {
        return Err("Order is not cancelable.".to_string());
    }

    let order = state
        .paper_trade()
        .cancel_order(order_id)
        .await
        .ok_or_else(|| "Order not found.".to_string())?;
    if order.account_id != owner_id.to_string() {
        return Err("Forbidden.".to_string());
    }

    paper_repo
        .upsert_orders(owner_id, &[order.clone()])
        .await
        .map_err(|e| format!("Failed to persist order: {e}"))?;

    let status = format!("{:?}", order.status).to_lowercase();
    let side = format!("{:?}", order.side).to_lowercase();
    let order_type = format!("{:?}", order.order_type).to_lowercase();
    bot_repo
        .upsert_bot_order(
            bot.id,
            Some(order.id.as_str()),
            &side,
            &order_type,
            order.qty,
            order.price,
            &status,
            order.filled_qty,
            order.avg_fill_price,
        )
        .await
        .map_err(|e| format!("Failed to persist bot order: {e}"))?;

    Ok(order)
}

async fn close_bot_position_runtime(
    state: &AppState,
    bot_repo: &BotRepository,
    paper_repo: &PaperRepository,
    bot: &crate::repositories::bot_repo::BotRecord,
    owner_id: Uuid,
    run_id: Option<Uuid>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    bot_order_ids: &mut HashSet<String>,
    position_state: &mut BotPositionState,
    stats: &mut BotRuntimeStats,
) -> Result<BotManualAction, String> {
    if let Ok(meta) = state.data_provider().get_symbol_metadata(&bot.symbol).await {
        let rules = SymbolRules {
            mintick: meta.mintick,
            min_qty: meta.min_qty,
            max_qty: meta.max_qty,
            qty_step: meta.qty_step,
            min_notional: meta.min_notional,
        };
        let _ = state
            .paper_trade()
            .set_symbol_rules(&bot.symbol, rules)
            .await;
    }

    let account_id = owner_id.to_string();
    let mut account_currency = "USDT".to_string();
    if let Ok(meta) = state.data_provider().get_symbol_metadata(&bot.symbol).await {
        if let Some(currency) = meta.currency.as_ref() {
            if !currency.trim().is_empty() {
                account_currency = currency.clone();
            }
        }
    }
    let _ = state
        .paper_trade()
        .ensure_account(&account_id, &account_currency)
        .await;

    let positions = state.paper_trade().list_positions(Some(&account_id)).await;
    let position = positions
        .iter()
        .find(|pos| pos.symbol == bot.symbol)
        .cloned()
        .ok_or_else(|| "No open position for this symbol.".to_string())?;
    if position.qty.abs() < 1e-12 {
        return Err("Position size is zero.".to_string());
    }

    let bars = state
        .data_provider()
        .get_ohlcv(&bot.symbol, &bot.timeframe, None, None, Some(1))
        .await
        .map_err(|e| format!("Failed to fetch latest price: {e}"))?;
    let last_bar = bars
        .last()
        .ok_or_else(|| "Unable to fetch latest price.".to_string())?;
    let last_price = last_bar.close;
    let last_time = last_bar.time;

    let side = if position.qty > 0.0 {
        PaperSide::Sell
    } else {
        PaperSide::Buy
    };
    let order = state
        .paper_trade()
        .submit_order(PaperOrderRequest {
            account_id: account_id.clone(),
            symbol: bot.symbol.clone(),
            side,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: position.qty.abs(),
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
        })
        .await;
    if order.status == crate::paper_trade::PaperOrderStatus::Rejected {
        return Err("Close order rejected.".to_string());
    }

    let update = state
        .paper_trade()
        .process_tick(
            &bot.symbol,
            PaperMarketTick {
                time: last_time,
                price: last_price,
                volume: 0.0,
            },
        )
        .await;

    paper_repo
        .upsert_orders(owner_id, &[order.clone()])
        .await
        .map_err(|e| format!("Failed to persist order: {e}"))?;
    paper_repo
        .upsert_positions(owner_id, &update.positions)
        .await
        .map_err(|e| format!("Failed to persist position: {e}"))?;
    paper_repo
        .insert_fills(owner_id, &update.fills)
        .await
        .map_err(|e| format!("Failed to persist fills: {e}"))?;
    paper_repo
        .upsert_orders(owner_id, &update.orders)
        .await
        .map_err(|e| format!("Failed to persist order updates: {e}"))?;

    let _ = record_bot_order(
        bot_repo,
        bot.id,
        &order,
        run_id,
        bot_orders,
        bot_order_ids,
        stats,
    )
    .await;
    record_bot_updates(
        bot_repo,
        bot.id,
        &update,
        run_id,
        bot_order_ids,
        bot_orders,
        position_state,
        stats,
        last_price,
        last_time,
    )
    .await;
    if let Some(run_id) = run_id {
        let _ = bot_repo.update_run_stats(run_id, stats.to_json()).await;
        emit_bot_update(&state, owner_id, bot.id, "running", Some(&stats));
    }

    let updated_order = update
        .orders
        .iter()
        .find(|item| item.id == order.id)
        .cloned()
        .unwrap_or(order.clone());
    let fills = update
        .fills
        .iter()
        .filter(|fill| fill.order_id == updated_order.id)
        .cloned()
        .collect();

    Ok(BotManualAction {
        order: updated_order,
        fills,
    })
}
