use super::*;
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
pub struct CreateBotRequest {
    pub script_id: Option<String>,
    pub symbol: String,
    pub timeframe: String,
    pub mode: Option<String>,
    pub config: Option<serde_json::Value>,
}

#[derive(Debug, Serialize)]
pub struct BotResponse {
    pub id: String,
    pub script_id: Option<String>,
    pub status: String,
    pub symbol: String,
    pub timeframe: String,
    pub mode: String,
    pub config: serde_json::Value,
    pub created_at: i64,
    pub updated_at: i64,
    pub latest_run_started_at: Option<i64>,
    pub first_run_started_at: Option<i64>,
    pub stats: Option<serde_json::Value>,
}

impl BotResponse {
    pub(super) fn from_record(
        bot: BotRecord,
        stats: Option<serde_json::Value>,
        latest_run_started_at: Option<i64>,
        first_run_started_at: Option<i64>,
    ) -> Self {
        Self {
            id: bot.id.to_string(),
            script_id: bot.script_id.map(|id| id.to_string()),
            status: bot.status,
            symbol: bot.symbol,
            timeframe: bot.timeframe,
            mode: bot.mode,
            config: bot.config,
            created_at: bot.created_at.timestamp_millis(),
            updated_at: bot.updated_at.timestamp_millis(),
            latest_run_started_at,
            first_run_started_at,
            stats,
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct BotListQuery {
    pub limit: Option<i64>,
    pub since: Option<i64>,
    pub before: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct BotLogsQuery {
    pub limit: Option<i64>,
    pub before: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct BotOrderResponse {
    pub id: String,
    pub order_id: Option<String>,
    pub side: String,
    pub order_type: String,
    pub qty: f64,
    pub price: Option<f64>,
    pub stop_price: Option<f64>,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rejection_reason: Option<String>,
    pub filled_qty: f64,
    pub avg_fill_price: Option<f64>,
    pub created_at: i64,
}

#[derive(Debug, Deserialize)]
pub struct ModifyBotOrderRequest {
    pub price: Option<f64>,
    pub stop_price: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct BotFillResponse {
    pub id: String,
    pub order_id: Option<String>,
    pub price: f64,
    pub qty: f64,
    pub fee: f64,
    pub timestamp: i64,
}

#[derive(Debug, Serialize)]
pub struct BotLogResponse {
    pub id: String,
    pub run_id: Option<String>,
    pub level: String,
    pub message: String,
    pub context: serde_json::Value,
    pub created_at: i64,
}

#[derive(Debug, Serialize)]
pub struct BotPositionActionResponse {
    pub order: BotOrderResponse,
    pub fills: Vec<BotFillResponse>,
}

#[derive(Debug, Default, Deserialize, Serialize)]
pub(super) struct BotStatsPayload {
    pub(super) realized_pnl: f64,
    pub(super) unrealized_pnl: f64,
    pub(super) net_pnl: f64,
    pub(super) position_qty: f64,
    pub(super) position_avg_price: f64,
    pub(super) fees_paid: f64,
    pub(super) orders: u64,
    pub(super) trades: u64,
    pub(super) last_price: Option<f64>,
    pub(super) last_update: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) calibration: Option<serde_json::Value>,
}

impl BotStatsPayload {
    pub(super) fn from_value(value: Option<serde_json::Value>) -> Self {
        value
            .and_then(|v| serde_json::from_value(v).ok())
            .unwrap_or_default()
    }

    pub(super) fn apply_position(&mut self, position: Option<&crate::paper_trade::PaperPosition>) {
        if let Some(position) = position {
            self.position_qty = position.qty;
            self.position_avg_price = position.avg_price;
            self.realized_pnl = position.realized_pnl;
            self.unrealized_pnl = position.unrealized_pnl;
        } else {
            self.position_qty = 0.0;
            self.position_avg_price = 0.0;
            self.realized_pnl = 0.0;
            self.unrealized_pnl = 0.0;
        }
    }

    pub(super) fn finalize(&mut self) {
        self.net_pnl = self.realized_pnl + self.unrealized_pnl - self.fees_paid;
    }

    pub(super) fn to_value(&self) -> serde_json::Value {
        serde_json::to_value(self).unwrap_or_else(|_| serde_json::json!({}))
    }
}
