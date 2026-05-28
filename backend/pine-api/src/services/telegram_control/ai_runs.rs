use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::ai_gateway_run_repo::AiGatewayRunRecord;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct TelegramControlAiRunsQuery {
    #[serde(default)]
    pub limit: Option<i64>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub source: Option<String>,
    #[serde(default)]
    pub provider: Option<String>,
    #[serde(default)]
    pub surface: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct TelegramControlAiRunsResponse {
    pub runs: Vec<TelegramControlAiRunSummary>,
}

#[derive(Debug, Serialize)]
pub struct TelegramControlAiRunSummary {
    pub id: Uuid,
    pub surface: String,
    pub task: String,
    pub provider: String,
    pub model: Option<String>,
    pub request_id: Option<String>,
    pub conversation_id: Option<Uuid>,
    pub context_hash: Option<String>,
    pub source: String,
    pub status: String,
    pub intent_mode: Option<String>,
    pub proposed_capability_id: Option<String>,
    pub requires_confirmation: bool,
    pub safety_flags: Value,
    pub usage: Option<Value>,
    pub latency_ms: Option<i64>,
    pub error_code: Option<String>,
    pub error: Option<String>,
    pub redacted_preview: Option<String>,
    pub created_at: DateTime<Utc>,
}

pub async fn list_ai_runs(
    state: &AppState,
    user_id: Uuid,
    query: TelegramControlAiRunsQuery,
) -> Result<TelegramControlAiRunsResponse, ApiError> {
    let status = clean_filter(query.status);
    let source = clean_filter(query.source);
    let provider = clean_filter(query.provider);
    let surface = clean_filter(query.surface);
    let runs = state
        .ai_gateway_run_repo()
        .list_recent_for_user(
            user_id,
            query.limit.unwrap_or(20),
            status.as_deref(),
            source.as_deref(),
            provider.as_deref(),
            surface.as_deref(),
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .map(run_from_record)
        .collect();

    Ok(TelegramControlAiRunsResponse { runs })
}

fn clean_filter(value: Option<String>) -> Option<String> {
    value
        .map(|value| value.trim().to_ascii_lowercase())
        .filter(|value| !value.is_empty() && value != "all")
}

fn run_from_record(record: AiGatewayRunRecord) -> TelegramControlAiRunSummary {
    TelegramControlAiRunSummary {
        id: record.id,
        surface: record.surface,
        task: record.task,
        provider: record.provider,
        model: record.model,
        request_id: record.request_id,
        conversation_id: record.conversation_id,
        context_hash: record.context_hash,
        source: record.source,
        status: record.status,
        intent_mode: record.intent_mode,
        proposed_capability_id: record.proposed_capability_id,
        requires_confirmation: record.requires_confirmation,
        safety_flags: record.safety_flags,
        usage: record.usage,
        latency_ms: record.latency_ms,
        error_code: record.error_code,
        error: record.error,
        redacted_preview: record.redacted_preview,
        created_at: record.created_at,
    }
}
