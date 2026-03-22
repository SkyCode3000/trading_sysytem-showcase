use serde::Serialize;
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct AppEvent {
    pub user_id: Uuid,
    pub payload: AppEventPayload,
}

impl AppEvent {
    pub fn new(user_id: Uuid, payload: AppEventPayload) -> Self {
        Self { user_id, payload }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type")]
pub enum AppEventPayload {
    #[serde(rename = "optimizer_update")]
    OptimizerUpdate {
        run_id: String,
        status: String,
        processed_configs: Option<i64>,
        total_configs: Option<i64>,
        progress: Option<f64>,
        queue_position: Option<i64>,
        eta_ms: Option<i64>,
        execution_time_ms: Option<i64>,
        queued_at: Option<i64>,
        started_at: Option<i64>,
        finished_at: Option<i64>,
        error: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        partial_results: Option<serde_json::Value>,
    },
    #[serde(rename = "bot_update")]
    BotUpdate {
        bot_id: String,
        status: String,
        stats: serde_json::Value,
        updated_at: i64,
    },
}
