use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::telegram_control_inbound_repo::{
    TelegramControlInboundEventRecord, TelegramControlInboundRepository,
};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct TelegramControlInboundEventsQuery {
    #[serde(default)]
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct TelegramControlInboundEventsResponse {
    pub events: Vec<TelegramControlInboundEventSummary>,
}

#[derive(Debug, Serialize)]
pub struct TelegramControlInboundEventSummary {
    pub id: Uuid,
    pub chat_id: Option<String>,
    pub update_id: i64,
    pub message_id: Option<i64>,
    pub event_kind: String,
    pub status: String,
    pub text_preview: Option<String>,
    pub payload_preview: Value,
    pub command_preview: Option<Value>,
    pub ai_preview: Option<Value>,
    pub voice_preview: Option<Value>,
    pub error_message: Option<String>,
    pub created_at: DateTime<Utc>,
    pub finished_at: Option<DateTime<Utc>>,
}

pub async fn list_inbound_events(
    state: &AppState,
    user_id: Uuid,
    query: TelegramControlInboundEventsQuery,
) -> Result<TelegramControlInboundEventsResponse, ApiError> {
    let repo = TelegramControlInboundRepository::new(state.db().pool().clone());
    let events = repo
        .list_recent_for_user(user_id, query.limit.unwrap_or(20))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .map(summary_from_record)
        .collect();

    Ok(TelegramControlInboundEventsResponse { events })
}

fn summary_from_record(
    record: TelegramControlInboundEventRecord,
) -> TelegramControlInboundEventSummary {
    TelegramControlInboundEventSummary {
        id: record.id,
        chat_id: record.chat_id,
        update_id: record.update_id,
        message_id: record.message_id,
        event_kind: record.event_kind,
        status: record.status,
        text_preview: record.text_preview,
        payload_preview: record.payload_preview,
        command_preview: record.command_preview,
        ai_preview: record.ai_preview,
        voice_preview: record.voice_preview,
        error_message: record.error_message,
        created_at: record.created_at,
        finished_at: record.finished_at,
    }
}
