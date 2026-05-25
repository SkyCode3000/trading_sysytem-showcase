use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::outbound_delivery_repo::{
    OutboundDeliveryEventRecord, OutboundDeliveryRepository,
};
use crate::repositories::user_repo::UserRepository;
use crate::services::delivery_audit::{delivery_event_summary, DeliveryEventSummary};
use crate::state::AppState;

#[derive(Debug, Deserialize, Default)]
pub struct DeliveryRetryProcessQuery {
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct DeliveryRetryResponse {
    pub event: DeliveryEventSummary,
}

#[derive(Debug, Serialize)]
pub struct DeliveryRetryProcessResponse {
    pub processed: usize,
    pub events: Vec<DeliveryEventSummary>,
}

pub async fn retry_now(
    state: &AppState,
    user_id: Uuid,
    event_id: Uuid,
) -> Result<DeliveryRetryResponse, ApiError> {
    let repo = repo(state);
    let record = repo
        .get_for_user(user_id, event_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Delivery event not found"))?;
    validate_retryable_status(&record)?;
    let settings = load_user_settings(state, user_id).await?;
    let _ = state
        .notification_service()
        .retry_outbound_delivery(state.db().pool(), &settings, record)
        .await
        .map_err(ApiError::invalid_request)?;
    let updated = repo
        .get_for_user(user_id, event_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Delivery event not found"))?;

    Ok(DeliveryRetryResponse {
        event: delivery_event_summary(updated),
    })
}

pub async fn process_due(
    state: &AppState,
    user_id: Uuid,
    query: DeliveryRetryProcessQuery,
) -> Result<DeliveryRetryProcessResponse, ApiError> {
    let repo = repo(state);
    let due = repo
        .list_due_retries_for_user(user_id, query.limit.unwrap_or(25))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let settings = load_user_settings(state, user_id).await?;
    let mut events = Vec::new();

    for record in due {
        let event_id = record.id;
        let _ = state
            .notification_service()
            .retry_outbound_delivery(state.db().pool(), &settings, record)
            .await;
        if let Some(updated) = repo
            .get_for_user(user_id, event_id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
        {
            events.push(delivery_event_summary(updated));
        }
    }

    Ok(DeliveryRetryProcessResponse {
        processed: events.len(),
        events,
    })
}

pub async fn cancel_retry(
    state: &AppState,
    user_id: Uuid,
    event_id: Uuid,
) -> Result<DeliveryRetryResponse, ApiError> {
    let event = repo(state)
        .cancel_retry_for_user(user_id, event_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::invalid_request("Delivery event is not waiting for retry."))?;
    Ok(DeliveryRetryResponse {
        event: delivery_event_summary(event),
    })
}

fn repo(state: &AppState) -> OutboundDeliveryRepository {
    OutboundDeliveryRepository::new(state.db().pool().clone())
}

fn validate_retryable_status(record: &OutboundDeliveryEventRecord) -> Result<(), ApiError> {
    match record.status.as_str() {
        "failed" | "retrying" => Ok(()),
        "sent" => Err(ApiError::invalid_request(
            "Delivery event was already delivered.",
        )),
        "canceled" => Err(ApiError::invalid_request(
            "Delivery retry was canceled and cannot be retried.",
        )),
        _ => Err(ApiError::invalid_request(
            "Delivery event is not ready for manual retry.",
        )),
    }
}

async fn load_user_settings(
    state: &AppState,
    user_id: Uuid,
) -> Result<serde_json::Value, ApiError> {
    let repo = UserRepository::new(state.db().pool().clone());
    Ok(repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?
        .settings)
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;
    use serde_json::json;

    #[test]
    fn retry_now_allows_failed_and_retrying_only() {
        assert!(validate_retryable_status(&record("failed")).is_ok());
        assert!(validate_retryable_status(&record("retrying")).is_ok());
        assert!(validate_retryable_status(&record("sent")).is_err());
        assert!(validate_retryable_status(&record("canceled")).is_err());
    }

    fn record(status: &str) -> OutboundDeliveryEventRecord {
        let at = chrono::DateTime::<Utc>::from_timestamp_millis(0).expect("epoch");
        OutboundDeliveryEventRecord {
            id: Uuid::nil(),
            user_id: Uuid::nil(),
            channel: "telegram".to_string(),
            destination_kind: "chat".to_string(),
            destination_ref: "chat-1".to_string(),
            event_kind: "manual_test".to_string(),
            source_kind: None,
            source_id: None,
            correlation_id: None,
            idempotency_key: None,
            payload_hash: "hash".to_string(),
            payload_preview: json!({"kind": "text", "text": "hello"}),
            payload: json!({"kind": "text", "text": "hello"}),
            status: status.to_string(),
            attempt_count: 1,
            retryable: status == "retrying",
            max_attempts: 3,
            provider_status: None,
            provider_message_id: None,
            provider_response: None,
            error_message: None,
            latency_ms: None,
            next_attempt_at: None,
            last_attempt_at: None,
            created_at: at,
            updated_at: at,
            sent_at: None,
            failed_at: None,
            canceled_at: None,
        }
    }
}
