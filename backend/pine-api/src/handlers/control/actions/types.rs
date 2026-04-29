use serde_json::json;
use uuid::Uuid;

#[derive(Debug, Clone)]
pub(super) struct ActionExecution {
    pub action: String,
    pub outcome: String,
    pub applied: bool,
    pub reason: String,
    pub error: Option<String>,
    pub bot_id: Option<Uuid>,
    pub optimizer_run_id: Option<Uuid>,
    pub schedule_id: Option<Uuid>,
    pub compile_job_id: Option<String>,
    pub metadata: serde_json::Value,
}

impl ActionExecution {
    pub fn accepted(action: &str, reason: impl Into<String>) -> Self {
        Self {
            action: action.to_string(),
            outcome: "accepted".to_string(),
            applied: true,
            reason: reason.into(),
            error: None,
            bot_id: None,
            optimizer_run_id: None,
            schedule_id: None,
            compile_job_id: None,
            metadata: json!({}),
        }
    }

    pub fn rejected(action: &str, reason: impl Into<String>) -> Self {
        Self {
            action: action.to_string(),
            outcome: "rejected".to_string(),
            applied: false,
            reason: reason.into(),
            error: None,
            bot_id: None,
            optimizer_run_id: None,
            schedule_id: None,
            compile_job_id: None,
            metadata: json!({}),
        }
    }

    pub fn failed(action: &str, reason: impl Into<String>, error: impl Into<String>) -> Self {
        Self {
            action: action.to_string(),
            outcome: "failed".to_string(),
            applied: false,
            reason: reason.into(),
            error: Some(error.into()),
            bot_id: None,
            optimizer_run_id: None,
            schedule_id: None,
            compile_job_id: None,
            metadata: json!({}),
        }
    }
}
