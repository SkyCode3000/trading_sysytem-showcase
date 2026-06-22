//! Bot runtime manager

use std::collections::{HashMap, HashSet};
use std::env;
use std::process::Stdio;
use std::sync::{Arc, Mutex as StdMutex};
use std::time::Duration;

use chrono::Utc;
use pine_compiler::CompilerConfig;
use pine_ir::program::PineVersion;
use pine_runtime::interpreter::{Bar, Interpreter};
use pine_runtime::strategy::{
    OrderType as StrategyOrderType, PendingOrder, PendingOrderExecutionContext, StrategyState,
    TradeDirection,
};
use pine_runtime::syminfo::Syminfo;
use serde_json::json;
use tokio::process::{Child, Command};
use tokio::sync::{mpsc, oneshot, Mutex};
use tracing::{info, warn};
use uuid::Uuid;

use crate::compiler_cache::compile_cached;
use crate::config::AppConfig;
use crate::data::SymbolMetadata;
use crate::events::{AppEvent, AppEventPayload};
use crate::exchange_adapter::{ExchangeAdapter, ExchangeVenue, PaperExchangeAdapter};
use crate::paper_trade::{
    PaperFill, PaperLiquidityRole, PaperMarketTick, PaperMarketUpdate, PaperOrder,
    PaperOrderLifecycle, PaperOrderReplaceRequest, PaperOrderRequest, PaperOrderStatus,
    PaperOrderType, PaperSide, PaperTimeInForce, SymbolRules,
};
use crate::realtime_support::TickAggregator;
use crate::repositories::{
    bot_repo::BotRepository, exchange_calibration_repo::ExchangeCalibrationRepository,
    paper_repo::PaperRepository, script_repo::ScriptRepository,
};
use crate::runtime_safety;
use crate::state::{AppState, AppStateInitOptions};

mod calibration;
mod commands;
mod loop_runtime;
mod order_modify;
mod orders;
mod paper_sync;
mod sync;
mod types;
mod worker_ipc;

use calibration::*;
use commands::*;
use loop_runtime::*;
use order_modify::*;
use orders::*;
use paper_sync::*;
use sync::*;
use types::*;
use worker_ipc::*;

const BOT_WORKER_CHILD_ENV: &str = "PINE_BOT_WORKER_CHILD";
const BOT_ISOLATE_ENV: &str = "PINE_BOT_ISOLATE";
const BOT_RESUME_OWNER_FILTER_ENV: &str = "PINE_RESUME_BOT_OWNER_ID";

enum BotHandle {
    Inline {
        stop: oneshot::Sender<()>,
        command_tx: mpsc::Sender<BotCommand>,
    },
    Process {
        handle: BotProcessHandle,
    },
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
    ModifyOrder {
        order_id: String,
        price: Option<f64>,
        stop_price: Option<f64>,
        respond: oneshot::Sender<Result<PaperOrder, String>>,
    },
    ClosePosition {
        respond: oneshot::Sender<Result<BotManualAction, String>>,
    },
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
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
        prune_finished_processes(&mut map);
        if map.contains_key(&bot_id) {
            return Ok(());
        }
        if should_run_bot_in_worker() {
            let handle = spawn_bot_worker(bot_id, owner_id).await?;
            map.insert(bot_id, BotHandle::Process { handle });
            return Ok(());
        }
        if !runtime_safety::inline_bots_allowed() {
            anyhow::bail!(
                "{}",
                runtime_safety::inline_runtime_disabled_message(
                    "Bot Pine execution",
                    runtime_safety::ALLOW_INLINE_BOTS_ENV,
                )
            );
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
            BotHandle::Inline {
                stop: stop_tx,
                command_tx,
            },
        );
        Ok(())
    }

    pub async fn stop_bot(&self, bot_id: Uuid) {
        let mut map = self.inner.lock().await;
        if let Some(handle) = map.remove(&bot_id) {
            match handle {
                BotHandle::Inline { stop, .. } => {
                    let _ = stop.send(());
                }
                BotHandle::Process { handle } => {
                    kill_bot_worker_process(&handle);
                }
            }
        }
    }

    pub async fn is_running(&self, bot_id: Uuid) -> bool {
        let mut map = self.inner.lock().await;
        prune_finished_processes(&mut map);
        map.contains_key(&bot_id)
    }

    pub async fn can_accept_commands(&self, bot_id: Uuid) -> bool {
        let mut map = self.inner.lock().await;
        prune_finished_processes(&mut map);
        matches!(
            map.get(&bot_id),
            Some(BotHandle::Inline { .. } | BotHandle::Process { .. })
        )
    }

    pub async fn cancel_order(&self, bot_id: Uuid, order_id: String) -> Result<PaperOrder, String> {
        let target = {
            let map = self.inner.lock().await;
            map.get(&bot_id).map(|handle| match handle {
                BotHandle::Inline { command_tx, .. } => {
                    BotCommandTarget::Inline(command_tx.clone())
                }
                BotHandle::Process { handle } => {
                    BotCommandTarget::Process(handle.command_tx.clone())
                }
            })
        }
        .ok_or_else(|| "Bot is not running.".to_string())?;

        match target {
            BotCommandTarget::Inline(sender) => {
                let (respond, rx) = oneshot::channel();
                sender
                    .send(BotCommand::CancelOrder { order_id, respond })
                    .await
                    .map_err(|_| "Failed to send cancel command.".to_string())?;
                rx.await
                    .map_err(|_| "Bot command channel closed.".to_string())?
            }
            BotCommandTarget::Process(sender) => {
                match call_bot_worker(&sender, BotWorkerCommandRequest::CancelOrder { order_id })
                    .await?
                {
                    BotWorkerCommandResult::Order(order) => Ok(order),
                    BotWorkerCommandResult::ManualAction(_) => {
                        Err("Bot worker returned an unexpected command result.".to_string())
                    }
                }
            }
        }
    }

    pub async fn modify_order(
        &self,
        bot_id: Uuid,
        order_id: String,
        price: Option<f64>,
        stop_price: Option<f64>,
    ) -> Result<PaperOrder, String> {
        let target = {
            let map = self.inner.lock().await;
            map.get(&bot_id).map(|handle| match handle {
                BotHandle::Inline { command_tx, .. } => {
                    BotCommandTarget::Inline(command_tx.clone())
                }
                BotHandle::Process { handle } => {
                    BotCommandTarget::Process(handle.command_tx.clone())
                }
            })
        }
        .ok_or_else(|| "Bot is not running.".to_string())?;

        match target {
            BotCommandTarget::Inline(sender) => {
                let (respond, rx) = oneshot::channel();
                sender
                    .send(BotCommand::ModifyOrder {
                        order_id,
                        price,
                        stop_price,
                        respond,
                    })
                    .await
                    .map_err(|_| "Failed to send modify command.".to_string())?;
                rx.await
                    .map_err(|_| "Bot command channel closed.".to_string())?
            }
            BotCommandTarget::Process(sender) => {
                match call_bot_worker(
                    &sender,
                    BotWorkerCommandRequest::ModifyOrder {
                        order_id,
                        price,
                        stop_price,
                    },
                )
                .await?
                {
                    BotWorkerCommandResult::Order(order) => Ok(order),
                    BotWorkerCommandResult::ManualAction(_) => {
                        Err("Bot worker returned an unexpected command result.".to_string())
                    }
                }
            }
        }
    }

    pub async fn close_position(&self, bot_id: Uuid) -> Result<BotManualAction, String> {
        let target = {
            let map = self.inner.lock().await;
            map.get(&bot_id).map(|handle| match handle {
                BotHandle::Inline { command_tx, .. } => {
                    BotCommandTarget::Inline(command_tx.clone())
                }
                BotHandle::Process { handle } => {
                    BotCommandTarget::Process(handle.command_tx.clone())
                }
            })
        }
        .ok_or_else(|| "Bot is not running.".to_string())?;

        match target {
            BotCommandTarget::Inline(sender) => {
                let (respond, rx) = oneshot::channel();
                sender
                    .send(BotCommand::ClosePosition { respond })
                    .await
                    .map_err(|_| "Failed to send close command.".to_string())?;
                rx.await
                    .map_err(|_| "Bot command channel closed.".to_string())?
            }
            BotCommandTarget::Process(sender) => {
                match call_bot_worker(&sender, BotWorkerCommandRequest::ClosePosition).await? {
                    BotWorkerCommandResult::ManualAction(action) => Ok(action),
                    BotWorkerCommandResult::Order(_) => {
                        Err("Bot worker returned an unexpected command result.".to_string())
                    }
                }
            }
        }
    }
}

enum BotCommandTarget {
    Inline(mpsc::Sender<BotCommand>),
    Process(mpsc::Sender<BotWorkerCall>),
}

fn prune_finished_processes(map: &mut HashMap<Uuid, BotHandle>) {
    map.retain(|_, handle| match handle {
        BotHandle::Inline { .. } => true,
        BotHandle::Process { handle } => bot_worker_process_is_running(handle),
    });
}

pub async fn run_bot_worker(bot_id: String, owner_id: String) -> anyhow::Result<()> {
    let bot_id = Uuid::parse_str(&bot_id)?;
    let owner_id = Uuid::parse_str(&owner_id)?;
    let mut config = AppConfig::from_env();
    let worker_connections = worker_db_max_connections("PINE_BOT_WORKER_DB_MAX_CONNECTIONS");
    config.database.max_connections = worker_connections;
    config.database.min_connections = 0;
    let state =
        AppState::new_with_options(&config, AppStateInitOptions::collector_service()).await?;
    let (_stop_tx, stop_rx) = oneshot::channel();
    let (command_tx, command_rx) = mpsc::channel(16);
    tokio::spawn(run_bot_worker_stdio(command_tx));
    run_bot_loop(state, bot_id, owner_id, stop_rx, command_rx).await;
    Ok(())
}

pub async fn resume_persisted_bots(state: AppState) {
    let bot_repo = BotRepository::new(state.db().pool().clone());
    let owner_filter = resume_owner_filter();
    let bots = match bot_repo.list_restart_candidates().await {
        Ok(bots) => bots,
        Err(error) => {
            warn!("Failed to load paper bot restart candidates: {error}");
            return;
        }
    };
    if bots.is_empty() {
        return;
    }

    let mut resumed = 0usize;
    let mut failed = 0usize;
    let mut skipped = 0usize;
    for bot in bots {
        if owner_filter
            .map(|owner_id| owner_id != bot.owner_id)
            .unwrap_or(false)
        {
            skipped += 1;
            continue;
        }
        if state.bot_manager().is_running(bot.id).await {
            continue;
        }
        log_bot_event(
            &bot_repo,
            bot.id,
            None,
            "info",
            "Server restarted. Resuming paper bot worker.",
            json!({ "previous_status": bot.status }),
        )
        .await;
        match state
            .bot_manager()
            .start_bot(state.clone(), bot.id, bot.owner_id)
            .await
        {
            Ok(()) => resumed += 1,
            Err(error) => {
                failed += 1;
                warn!(
                    bot_id = %bot.id,
                    owner_id = %bot.owner_id,
                    "Failed to resume paper bot after backend restart: {error}"
                );
                let _ = bot_repo.update_status(bot.id, bot.owner_id, "error").await;
                log_bot_event(
                    &bot_repo,
                    bot.id,
                    None,
                    "error",
                    "Failed to resume paper bot worker after backend restart.",
                    json!({ "error": error.to_string() }),
                )
                .await;
            }
        }
    }

    info!(
        resumed,
        failed, skipped, "Processed paper bot restart candidates after backend restart"
    );
}

fn resume_owner_filter() -> Option<Uuid> {
    let raw = env::var(BOT_RESUME_OWNER_FILTER_ENV).ok()?;
    match Uuid::parse_str(raw.trim()) {
        Ok(owner_id) => Some(owner_id),
        Err(error) => {
            warn!(
                env = BOT_RESUME_OWNER_FILTER_ENV,
                value = %raw,
                "Ignoring invalid paper bot resume owner filter: {error}"
            );
            None
        }
    }
}

fn should_run_bot_in_worker() -> bool {
    if std::env::var_os(BOT_WORKER_CHILD_ENV).is_some() {
        return false;
    }
    matches!(
        std::env::var(BOT_ISOLATE_ENV)
            .ok()
            .as_deref()
            .map(str::trim)
            .map(str::to_ascii_lowercase),
        Some(value) if matches!(value.as_str(), "1" | "true" | "yes" | "on")
    )
}

fn worker_db_max_connections(env_name: &str) -> u32 {
    std::env::var(env_name)
        .ok()
        .and_then(|value| value.parse::<u32>().ok())
        .filter(|value| *value > 0)
        .unwrap_or(1)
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

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_pending_order(
        order_type: StrategyOrderType,
        from_entry: &str,
        qty: f64,
    ) -> PendingOrder {
        PendingOrder {
            id: "o".to_string(),
            direction: TradeDirection::Short,
            qty,
            qty_value: qty,
            qty_type: pine_ir::program::QtyType::Contracts,
            qty_account_to_symbol_rate: 1.0,
            defer_initial_qty_conversion: false,
            defer_initial_profit_conversion: false,
            order_type,
            placed_bar: 1,
            placement_position_direction: None,
            placement_position_qty: 0.0,
            placement_price_for_qty: 0.0,
            placement_entry_count: 0,
            from_entry: from_entry.to_string(),
            target_entry_id: None,
            target_entry_bar: None,
            target_entry_time: None,
            target_trade_instance_id: None,
            entry_lifecycle: from_entry.is_empty(),
            oca_name: None,
            oca_type: pine_runtime::strategy::OcaType::None,
            comment: None,
            alert_message: None,
            disable_alert: false,
            immediate: false,
            defer_same_bar_fill: false,
            placed_after_explicit_market_close: false,
            preserve_repriced_trailing_same_bar: false,
            trailing: None,
        }
    }

    fn sample_strategy_state() -> StrategyState {
        StrategyState::new(100_000.0)
    }

    fn sample_paper_order(status: PaperOrderStatus) -> PaperOrder {
        PaperOrder {
            id: "paper-1".to_string(),
            account_id: "account".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            status,
            lifecycle: match status {
                PaperOrderStatus::New => PaperOrderLifecycle::Open,
                PaperOrderStatus::PartiallyFilled => PaperOrderLifecycle::PartiallyFilled,
                PaperOrderStatus::Filled => PaperOrderLifecycle::Filled,
                PaperOrderStatus::Canceled => PaperOrderLifecycle::Canceled,
                PaperOrderStatus::Rejected => PaperOrderLifecycle::Rejected,
            },
            rejection_reason: None,
            time_in_force: PaperTimeInForce::Gtc,
            post_only: false,
            reduce_only: false,
            liquidity_role: PaperLiquidityRole::Taker,
            qty: 1.0,
            price: None,
            stop_price: None,
            maker_fee_bps: 0.0,
            taker_fee_bps: 0.0,
            slippage_bps: 0.0,
            fee_locked: false,
            stop_triggered: false,
            queue_price: None,
            queue_ahead_qty: None,
            filled_qty: 0.0,
            avg_fill_price: None,
            created_at: 1,
            activate_at: None,
            cancel_requested_at: None,
            cancel_effective_at: None,
            replace_requested_at: None,
            replace_effective_at: None,
            replace_price: None,
            replace_stop_price: None,
            updated_at: 1,
        }
    }

    #[test]
    fn pending_binding_reuses_only_live_paper_order() {
        let binding = PendingOrderBinding {
            paper_order_id: "paper-1".to_string(),
            fingerprint: "same".to_string(),
        };
        for status in [PaperOrderStatus::New, PaperOrderStatus::PartiallyFilled] {
            let mut known = HashMap::new();
            known.insert("paper-1".to_string(), sample_paper_order(status));
            assert!(binding_points_to_active_order(&known, &binding));
        }
    }

    #[test]
    fn pending_binding_does_not_reuse_terminal_or_missing_paper_order() {
        let binding = PendingOrderBinding {
            paper_order_id: "paper-1".to_string(),
            fingerprint: "same".to_string(),
        };
        for status in [
            PaperOrderStatus::Filled,
            PaperOrderStatus::Canceled,
            PaperOrderStatus::Rejected,
        ] {
            let mut known = HashMap::new();
            known.insert("paper-1".to_string(), sample_paper_order(status));
            assert!(!binding_points_to_active_order(&known, &binding));
        }
        assert!(!binding_points_to_active_order(&HashMap::new(), &binding));
    }

    #[test]
    fn exit_order_qty_is_clamped_to_open_position() {
        let order = sample_pending_order(StrategyOrderType::Stop { price: 10.0 }, "L", 1.0);
        let materialized = sample_strategy_state()
            .materialize_pending_order_for_external_execution(
                &order,
                PendingOrderExecutionContext {
                    position_qty: 0.99999,
                    last_price: 10.0,
                    mintick: Some(0.01),
                },
            )
            .unwrap();
        assert!((materialized.qty - 0.99999).abs() < 1e-12);
    }

    #[test]
    fn trailing_exit_qty_is_clamped_to_open_position() {
        let order = sample_pending_order(StrategyOrderType::Stop { price: 10.0 }, "L", 2.0);
        let materialized = sample_strategy_state()
            .materialize_pending_order_for_external_execution(
                &order,
                PendingOrderExecutionContext {
                    position_qty: 0.59776,
                    last_price: 10.0,
                    mintick: Some(0.01),
                },
            )
            .unwrap();
        assert!((materialized.qty - 0.59776).abs() < 1e-12);
    }

    #[test]
    fn cash_sized_pending_entry_qty_uses_order_price() {
        let mut order =
            sample_pending_order(StrategyOrderType::Stop { price: 80_000.0 }, "", 1_000.0);
        order.qty_type = pine_ir::program::QtyType::Cash;
        order.qty_value = 1_000.0;

        let materialized = sample_strategy_state()
            .materialize_pending_order_for_external_execution(
                &order,
                PendingOrderExecutionContext {
                    position_qty: 0.0,
                    last_price: 77_000.0,
                    mintick: Some(0.01),
                },
            )
            .unwrap();
        assert!((materialized.qty - 0.0125).abs() < 1e-12);
    }

    #[test]
    fn percent_sized_pending_entry_qty_uses_account_equity() {
        let mut order =
            sample_pending_order(StrategyOrderType::Limit { price: 50_000.0 }, "", 25.0);
        order.qty_type = pine_ir::program::QtyType::PercentOfEquity;
        order.qty_value = 25.0;

        let mut state = sample_strategy_state();
        state.default_qty_type = pine_ir::program::QtyType::PercentOfEquity;
        let materialized = state
            .materialize_pending_order_for_external_execution(
                &order,
                PendingOrderExecutionContext {
                    position_qty: 0.0,
                    last_price: 77_000.0,
                    mintick: Some(0.01),
                },
            )
            .unwrap();
        assert!((materialized.qty - 0.5).abs() < 1e-12);
    }

    #[test]
    fn pending_order_qty_reference_prefers_placement_snapshot() {
        let mut order = sample_pending_order(StrategyOrderType::Limit { price: 70_000.0 }, "", 1.0);
        order.placement_price_for_qty = 69_500.0;

        let materialized = sample_strategy_state()
            .materialize_pending_order_for_external_execution(
                &order,
                PendingOrderExecutionContext {
                    position_qty: 0.0,
                    last_price: 71_000.0,
                    mintick: Some(0.01),
                },
            )
            .unwrap();
        assert_eq!(materialized.price_for_qty, 69_500.0);
    }

    #[test]
    fn pending_order_prices_are_snapped_to_symbol_tick() {
        let order = sample_pending_order(
            StrategyOrderType::StopLimit {
                stop: 93_165.624,
                limit: 62_110.416,
            },
            "",
            1.0,
        );
        let materialized = sample_strategy_state()
            .materialize_pending_order_for_external_execution(
                &order,
                PendingOrderExecutionContext {
                    position_qty: 0.0,
                    last_price: 71_000.0,
                    mintick: Some(0.01),
                },
            )
            .unwrap();

        assert_eq!(materialized.price, Some(62_110.42));
        assert_eq!(materialized.stop_price, Some(93_165.62));
    }

    #[test]
    fn inactive_trailing_orders_wait_for_runtime_activation() {
        let mut order = sample_pending_order(StrategyOrderType::Stop { price: 95.0 }, "S", 1.0);
        order.trailing = Some(pine_runtime::strategy::TrailingStop {
            activation_price: 95.0,
            offset: 1.0,
            fractional_offset: false,
            sub_tick_offset: false,
            activated: false,
            activated_at_placement: false,
            activated_after_open: false,
            stop_repriced_after_open: false,
            extreme: 95.0,
            position_direction: TradeDirection::Short,
        });

        assert!(!order.is_ready_for_external_execution());
        assert!(sample_strategy_state()
            .materialize_pending_order_for_external_execution(
                &order,
                PendingOrderExecutionContext {
                    position_qty: 1.0,
                    last_price: 100.0,
                    mintick: Some(0.01),
                },
            )
            .is_none());
        order.trailing.as_mut().unwrap().activated = true;
        assert!(order.is_ready_for_external_execution());
    }
}
