use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::telegram_control_inbound_repo::{
    TelegramControlInboundEventRecord, TelegramControlInboundRepository,
};
use crate::services::query::optional_trimmed_owned;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct TelegramControlInboundEventsQuery {
    #[serde(default)]
    pub limit: Option<i64>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub event_kind: Option<String>,
    #[serde(default)]
    pub chat_id: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct TelegramControlInboundEventsResponse {
    pub events: Vec<TelegramControlInboundEventSummary>,
}

#[derive(Debug, Serialize)]
pub struct TelegramControlInboundEventResponse {
    pub event: TelegramControlInboundEventDetail,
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

#[derive(Debug, Serialize)]
pub struct TelegramControlInboundEventDetail {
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
    pub updated_at: DateTime<Utc>,
    pub finished_at: Option<DateTime<Utc>>,
}

pub async fn list_inbound_events(
    state: &AppState,
    user_id: Uuid,
    query: TelegramControlInboundEventsQuery,
) -> Result<TelegramControlInboundEventsResponse, ApiError> {
    let repo = TelegramControlInboundRepository::new(state.db().pool().clone());
    let status = clean_filter(query.status);
    let event_kind = clean_filter(query.event_kind);
    let chat_id = clean_plain_filter(query.chat_id);
    let events = repo
        .list_recent_for_user(
            user_id,
            query.limit.unwrap_or(20),
            status.as_deref(),
            event_kind.as_deref(),
            chat_id.as_deref(),
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .map(summary_from_record)
        .collect();

    Ok(TelegramControlInboundEventsResponse { events })
}

pub async fn get_inbound_event(
    state: &AppState,
    user_id: Uuid,
    event_id: Uuid,
) -> Result<TelegramControlInboundEventResponse, ApiError> {
    let repo = TelegramControlInboundRepository::new(state.db().pool().clone());
    let event = repo
        .get_for_user(user_id, event_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Telegram Control inbound event not found"))?;

    Ok(TelegramControlInboundEventResponse {
        event: detail_from_record(event),
    })
}

fn clean_filter(value: Option<String>) -> Option<String> {
    value
        .map(|value| value.trim().to_ascii_lowercase())
        .filter(|value| !value.is_empty() && value != "all")
}

fn detail_from_record(
    record: TelegramControlInboundEventRecord,
) -> TelegramControlInboundEventDetail {
    TelegramControlInboundEventDetail {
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
        updated_at: record.updated_at,
        finished_at: record.finished_at,
    }
}

fn clean_plain_filter(value: Option<String>) -> Option<String> {
    value
        .and_then(|value| optional_trimmed_owned(Some(&value)))
        .filter(|value| !value.is_empty() && value != "all")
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
