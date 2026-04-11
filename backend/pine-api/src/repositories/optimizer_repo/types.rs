use chrono::{DateTime, Utc};
use serde_json::Value;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct OptimizerRunRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub name: Option<String>,
    pub trigger_source: String,
    pub schedule_id: Option<Uuid>,
    pub status: String,
    pub request: Value,
    pub result: Option<Value>,
    pub total_configs: Option<i64>,
    pub execution_time_ms: Option<i64>,
    pub created_at: DateTime<Utc>,
    pub queued_at: DateTime<Utc>,
    pub started_at: Option<DateTime<Utc>>,
    pub finished_at: Option<DateTime<Utc>>,
    pub updated_at: DateTime<Utc>,
    pub processed_configs: Option<i64>,
    pub progress: Option<f64>,
    pub error: Option<String>,
}
