use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::outbound_delivery_repo::{
    ListOutboundDeliveryEventsParams, OutboundDeliveryEventRecord, OutboundDeliveryRepository,
};
use crate::services::query::bounded_limit;
use crate::state::AppState;

#[derive(Debug, Deserialize, Default)]
pub struct DeliveryEventsQuery {
    pub limit: Option<i64>,
    pub channel: Option<String>,
    pub status: Option<String>,
    pub source_kind: Option<String>,
    pub source_id: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct DeliveryEventsResponse {
    pub events: Vec<DeliveryEventSummary>,
}

#[derive(Debug, Serialize)]
pub struct DeliveryEventResponse {
    pub event: DeliveryEventSummary,
}

#[derive(Debug, Serialize)]
pub struct DeliveryEventSummary {
    pub id: String,
    pub evidence_url: String,
    pub channel: String,
    pub destination_kind: String,
    pub destination_ref: String,
    pub event_kind: String,
    pub source_kind: Option<String>,
    pub source_id: Option<String>,
    pub correlation_id: Option<String>,
    pub idempotency_key: Option<String>,
    pub payload_hash: String,
    pub payload_preview: Value,
    pub status: String,
    pub attempt_count: i32,
    pub retryable: bool,
    pub max_attempts: i32,
    pub provider_status: Option<i32>,
    pub provider_message_id: Option<String>,
    pub provider_response: Option<Value>,
    pub error_message: Option<String>,
    pub latency_ms: Option<i64>,
    pub next_attempt_at: Option<i64>,
    pub last_attempt_at: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
    pub sent_at: Option<i64>,
    pub failed_at: Option<i64>,
    pub canceled_at: Option<i64>,
}

pub async fn list_events(
    state: &AppState,
    user_id: Uuid,
    query: DeliveryEventsQuery,
) -> Result<DeliveryEventsResponse, ApiError> {
    let repo = OutboundDeliveryRepository::new(state.db().pool().clone());
    let channel = optional_filter(query.channel.as_deref());
    let status = optional_filter(query.status.as_deref());
    let source_kind = optional_filter(query.source_kind.as_deref());
    let source_id = optional_filter(query.source_id.as_deref());
    let events = repo
        .list_for_user(ListOutboundDeliveryEventsParams {
            user_id,
            limit: bounded_limit(query.limit, 25, 100),
            channel: channel.as_deref(),
            status: status.as_deref(),
            source_kind: source_kind.as_deref(),
            source_id: source_id.as_deref(),
        })
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(DeliveryEventsResponse {
        events: events.into_iter().map(delivery_event_summary).collect(),
    })
}

pub async fn get_event(
    state: &AppState,
    user_id: Uuid,
    event_id: Uuid,
) -> Result<DeliveryEventResponse, ApiError> {
    let repo = OutboundDeliveryRepository::new(state.db().pool().clone());
    let event = repo
        .get_for_user(user_id, event_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Delivery event not found"))?;

    Ok(DeliveryEventResponse {
        event: delivery_event_summary(event),
    })
}

pub fn delivery_event_summary(record: OutboundDeliveryEventRecord) -> DeliveryEventSummary {
    DeliveryEventSummary {
        evidence_url: delivery_evidence_url(record.id),
        id: record.id.to_string(),
        channel: record.channel,
        destination_kind: record.destination_kind,
        destination_ref: record.destination_ref,
        event_kind: record.event_kind,
        source_kind: record.source_kind,
        source_id: record.source_id,
        correlation_id: record.correlation_id,
        idempotency_key: record.idempotency_key,
        payload_hash: record.payload_hash,
        payload_preview: record.payload_preview,
        status: record.status,
        attempt_count: record.attempt_count,
        retryable: record.retryable,
        max_attempts: record.max_attempts,
        provider_status: record.provider_status,
        provider_message_id: record.provider_message_id,
        provider_response: record
            .provider_response
            .as_ref()
            .map(sanitize_sensitive_json),
        error_message: record.error_message,
        latency_ms: record.latency_ms,
        next_attempt_at: record.next_attempt_at.map(|value| value.timestamp_millis()),
        last_attempt_at: record.last_attempt_at.map(|value| value.timestamp_millis()),
        created_at: record.created_at.timestamp_millis(),
        updated_at: record.updated_at.timestamp_millis(),
        sent_at: record.sent_at.map(|value| value.timestamp_millis()),
        failed_at: record.failed_at.map(|value| value.timestamp_millis()),
        canceled_at: record.canceled_at.map(|value| value.timestamp_millis()),
    }
}

fn delivery_evidence_url(event_id: Uuid) -> String {
    format!("/v1/delivery/events/{event_id}")
}

fn sanitize_sensitive_json(value: &Value) -> Value {
    match value {
        Value::Object(map) => Value::Object(
            map.iter()
                .map(|(key, value)| {
                    let sanitized = if is_sensitive_key(key) {
                        Value::String("[redacted]".to_string())
                    } else {
                        sanitize_sensitive_json(value)
                    };
                    (key.clone(), sanitized)
                })
                .collect(),
        ),
        Value::Array(values) => Value::Array(values.iter().map(sanitize_sensitive_json).collect()),
        _ => value.clone(),
    }
}

fn is_sensitive_key(key: &str) -> bool {
    let normalized = key.to_ascii_lowercase();
    normalized.contains("token")
        || normalized.contains("secret")
        || normalized.contains("password")
        || normalized.contains("authorization")
        || normalized.contains("api_key")
}

fn optional_filter(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;
    use serde_json::json;

    #[test]
    fn delivery_event_summary_contains_evidence_url() {
        let event_id = Uuid::nil();
        let summary = delivery_event_summary(record(event_id));

        assert_eq!(summary.id, event_id.to_string());
        assert_eq!(
            summary.evidence_url,
            format!("/v1/delivery/events/{event_id}")
        );
        assert_eq!(
            summary.payload_preview,
            json!({"kind": "text", "text": "hello"})
        );
        assert_eq!(summary.created_at, 0);
        assert_eq!(summary.sent_at, Some(0));
        assert_eq!(summary.provider_message_id.as_deref(), Some("42"));
    }

    #[test]
    fn delivery_event_summary_redacts_provider_response_secrets() {
        let summary = delivery_event_summary(OutboundDeliveryEventRecord {
            provider_response: Some(json!({
                "ok": true,
                "bot_token": "123:secret",
                "nested": {
                    "authorization": "Bearer secret",
                    "message_id": 42
                }
            })),
            ..record(Uuid::nil())
        });

        assert_eq!(
            summary.provider_response.as_ref().unwrap()["bot_token"],
            "[redacted]"
        );
        assert_eq!(
            summary.provider_response.as_ref().unwrap()["nested"]["authorization"],
            "[redacted]"
        );
        assert_eq!(
            summary.provider_response.as_ref().unwrap()["nested"]["message_id"],
            42
        );
    }

    fn record(id: Uuid) -> OutboundDeliveryEventRecord {
        let at = chrono::DateTime::<Utc>::from_timestamp_millis(0).expect("epoch");
        OutboundDeliveryEventRecord {
            id,
            user_id: Uuid::nil(),
            channel: "telegram".to_string(),
            destination_kind: "chat".to_string(),
            destination_ref: "chat-1".to_string(),
            event_kind: "manual_test".to_string(),
            source_kind: Some("notification_settings".to_string()),
            source_id: None,
            correlation_id: Some("corr-1".to_string()),
            idempotency_key: Some("idem-1".to_string()),
            payload_hash: "hash".to_string(),
            payload_preview: json!({"kind": "text", "text": "hello"}),
            payload: json!({"kind": "text", "text": "hello"}),
            status: "sent".to_string(),
            attempt_count: 1,
            retryable: false,
            max_attempts: 3,
            provider_status: Some(200),
            provider_message_id: Some("42".to_string()),
            provider_response: Some(json!({"ok": true})),
            error_message: None,
            latency_ms: Some(12),
            next_attempt_at: None,
            last_attempt_at: Some(at),
            created_at: at,
            updated_at: at,
            sent_at: Some(at),
            failed_at: None,
            canceled_at: None,
        }
    }
}
