use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::ops::{capability_catalog, OpsCapability};
use crate::repositories::ops_execution_repo::{
    CompleteOpsExecutionParams, CreateOpsExecutionParams, OpsExecutionRepository,
};
use crate::repositories::outbound_delivery_repo::{
    ListOutboundDeliveryEventsParams, OutboundDeliveryEventRecord, OutboundDeliveryRepository,
};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct OpsCapabilitiesResponse {
    pub capabilities: Vec<OpsCapability>,
}

#[derive(Debug, Deserialize)]
pub struct OpsExecuteRequest {
    pub capability_id: String,
    pub surface: Option<String>,
    pub request_id: Option<String>,
    #[serde(default)]
    pub params: Value,
}

#[derive(Debug, Serialize)]
pub struct OpsExecuteResponse {
    pub execution_id: String,
    pub capability_id: String,
    pub status: String,
    pub result: Value,
}

pub async fn list_capabilities() -> OpsCapabilitiesResponse {
    OpsCapabilitiesResponse {
        capabilities: capability_catalog(),
    }
}

pub async fn execute(
    state: &AppState,
    user_id: Uuid,
    request: OpsExecuteRequest,
) -> Result<OpsExecuteResponse, ApiError> {
    let capability = capability_catalog()
        .into_iter()
        .find(|item| item.id == request.capability_id)
        .ok_or_else(|| ApiError::not_found("Ops capability not found"))?;

    if !capability.implemented {
        return Err(ApiError::invalid_request(format!(
            "Ops capability '{}' is not implemented yet.",
            capability.id
        )));
    }

    let surface = request
        .surface
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("api");
    ensure_surface_allowed(&capability, surface)?;

    let params_preview = preview_value(&request.params);
    let repo = OpsExecutionRepository::new(state.db().pool().clone());
    let record = repo
        .create_started(CreateOpsExecutionParams {
            user_id,
            capability_id: capability.id,
            capability_kind: capability.kind.as_str(),
            surface,
            risk_level: capability.risk.as_str(),
            request_id: request.request_id.as_deref(),
            params_preview: &params_preview,
        })
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let result = match capability.id {
        "delivery.latest_events" => execute_delivery_latest_events(state, user_id, &request.params)
            .await
            .map_err(|error| error.message),
        _ => Err(format!(
            "Ops capability '{}' has no executor registered.",
            capability.id
        )),
    };

    match result {
        Ok(result) => {
            let result_preview = preview_value(&result);
            let completed = repo
                .complete(CompleteOpsExecutionParams {
                    id: record.id,
                    status: "succeeded",
                    result_preview: Some(&result_preview),
                    error_message: None,
                })
                .await
                .map_err(|error| ApiError::internal(error.to_string()))?;
            Ok(OpsExecuteResponse {
                execution_id: completed.id.to_string(),
                capability_id: capability.id.to_string(),
                status: completed.status,
                result,
            })
        }
        Err(message) => {
            let _ = repo
                .complete(CompleteOpsExecutionParams {
                    id: record.id,
                    status: "failed",
                    result_preview: None,
                    error_message: Some(&message),
                })
                .await;
            Err(ApiError::execution_error(message))
        }
    }
}

async fn execute_delivery_latest_events(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let limit = params
        .get("limit")
        .and_then(Value::as_i64)
        .unwrap_or(25)
        .clamp(1, 100);
    let channel = optional_param(params, "channel");
    let status = optional_param(params, "status");

    let repo = OutboundDeliveryRepository::new(state.db().pool().clone());
    let events = repo
        .list_for_user(ListOutboundDeliveryEventsParams {
            user_id,
            limit,
            channel: channel.as_deref(),
            status: status.as_deref(),
        })
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(json!({
        "events": events.into_iter().map(delivery_event_json).collect::<Vec<_>>(),
    }))
}

fn delivery_event_json(record: OutboundDeliveryEventRecord) -> Value {
    json!({
        "id": record.id.to_string(),
        "channel": record.channel,
        "destination_kind": record.destination_kind,
        "destination_ref": record.destination_ref,
        "event_kind": record.event_kind,
        "source_kind": record.source_kind,
        "source_id": record.source_id,
        "correlation_id": record.correlation_id,
        "idempotency_key": record.idempotency_key,
        "payload_hash": record.payload_hash,
        "payload_preview": record.payload_preview,
        "status": record.status,
        "attempt_count": record.attempt_count,
        "provider_status": record.provider_status,
        "provider_response": record.provider_response,
        "error_message": record.error_message,
        "latency_ms": record.latency_ms,
        "created_at": record.created_at.timestamp_millis(),
        "updated_at": record.updated_at.timestamp_millis(),
        "sent_at": record.sent_at.map(|value| value.timestamp_millis()),
        "failed_at": record.failed_at.map(|value| value.timestamp_millis()),
    })
}

fn ensure_surface_allowed(capability: &OpsCapability, surface: &str) -> Result<(), ApiError> {
    if capability
        .surfaces
        .iter()
        .any(|allowed| allowed.as_str() == surface)
    {
        return Ok(());
    }
    Err(ApiError::invalid_request(format!(
        "Surface '{}' is not allowed for capability '{}'.",
        surface, capability.id
    )))
}

fn optional_param(params: &Value, key: &str) -> Option<String> {
    params
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

fn preview_value(value: &Value) -> Value {
    const MAX_CHARS: usize = 2000;
    let text = value.to_string();
    if text.chars().count() <= MAX_CHARS {
        return value.clone();
    }
    let preview: String = text.chars().take(MAX_CHARS).collect();
    json!({
        "truncated": true,
        "preview": format!("{preview}..."),
    })
}
