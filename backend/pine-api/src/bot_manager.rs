//! Bot runtime manager

use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::Duration;

use chrono::Utc;
use pine_compiler::CompilerConfig;
use pine_ir::program::PineVersion;
use pine_runtime::interpreter::{Bar, Interpreter};
use pine_runtime::strategy::{OrderType as StrategyOrderType, PendingOrder, TradeDirection};
use pine_runtime::syminfo::Syminfo;
use serde_json::json;
use tokio::sync::{mpsc, oneshot, Mutex};
use uuid::Uuid;

use crate::compiler_cache::compile_cached;
use crate::data::SymbolMetadata;
use crate::events::{AppEvent, AppEventPayload};
use crate::paper_trade::{
    PaperMarketTick, PaperMarketUpdate, PaperOrder, PaperOrderRequest, PaperOrderStatus,
    PaperOrderType, PaperSide, PaperTimeInForce, SymbolRules,
};
use crate::realtime_support::TickAggregator;
use crate::repositories::{
    bot_repo::BotRepository, paper_repo::PaperRepository, script_repo::ScriptRepository,
};
use crate::state::AppState;

mod commands;
mod loop_runtime;
mod orders;
mod paper_sync;
mod sync;
mod types;

use commands::*;
use loop_runtime::*;
use orders::*;
use paper_sync::*;
use sync::*;
use types::*;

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
            trailing: None,
        }
    }

    #[test]
    fn exit_order_qty_is_clamped_to_open_position() {
        let order = sample_pending_order(StrategyOrderType::Stop { price: 10.0 }, "L", 1.0);
        assert!((normalized_pending_order_qty(&order, 0.99999) - 0.99999).abs() < 1e-12);
    }

    #[test]
    fn trailing_exit_qty_is_clamped_to_open_position() {
        let order = sample_pending_order(StrategyOrderType::Stop { price: 10.0 }, "L", 2.0);
        assert!((normalized_pending_order_qty(&order, 0.59776) - 0.59776).abs() < 1e-12);
    }
}
