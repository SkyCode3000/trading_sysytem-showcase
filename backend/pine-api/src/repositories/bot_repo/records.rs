use chrono::{DateTime, Utc};
use serde_json::Value;
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct BotRecord {
    pub id: Uuid,
    pub owner_id: Uuid,
    pub script_id: Option<Uuid>,
    pub status: String,
    pub symbol: String,
    pub timeframe: String,
    pub mode: String,
    pub config: Value,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct BotRunRecord {
    pub id: Uuid,
    pub bot_id: Uuid,
    pub status: String,
    pub started_at: DateTime<Utc>,
    pub stopped_at: Option<DateTime<Utc>>,
    pub reason: Option<String>,
    pub stats: Value,
}

#[derive(Debug, Clone)]
pub struct BotOrderRecord {
    pub id: Uuid,
    pub bot_id: Uuid,
    pub order_id: Option<String>,
    pub side: String,
    pub order_type: String,
    pub qty: f64,
    pub price: Option<f64>,
    pub stop_price: Option<f64>,
    pub status: String,
    pub rejection_reason: Option<String>,
    pub filled_qty: f64,
    pub avg_fill_price: Option<f64>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct BotFillRecord {
    pub id: Uuid,
    pub bot_id: Uuid,
    pub order_id: Option<String>,
    pub price: f64,
    pub qty: f64,
    pub fee: f64,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct BotLogRecord {
    pub id: Uuid,
    pub bot_id: Uuid,
    pub run_id: Option<Uuid>,
    pub level: String,
    pub message: String,
    pub context: Value,
    pub created_at: DateTime<Utc>,
}
