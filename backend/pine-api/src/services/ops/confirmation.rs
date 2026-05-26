use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::ops::OpsCapability;
use crate::repositories::ops_confirmation_repo::{
    CreateOpsConfirmationParams, OpsConfirmationRecord, OpsConfirmationRepository,
};
use crate::repositories::ops_execution_repo::OpsExecutionRecord;
use crate::state::AppState;

use super::types::OpsExecuteResponse;

pub(super) async fn ensure_confirmed(
    state: &AppState,
    user_id: Uuid,
    capability: &OpsCapability,
    surface: &str,
    request_id: &str,
    confirmation_token: Option<&str>,
    params_preview: &Value,
) -> Result<Option<OpsExecuteResponse>, ApiError> {
    const CONFIRMATION_TTL_MINUTES: i64 = 10;

    let repo = OpsConfirmationRepository::new(state.db().pool().clone());
    if let Some(token) = confirmation_token
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        let Some(_record) = repo
            .consume_pending(user_id, capability.id, surface, request_id, token)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
        else {
            return Err(ApiError::invalid_request(
                "Confirmation token is invalid, expired, or already consumed.",
            ));
        };
        return Ok(None);
    }

    repo.expire_pending_by_request_id(user_id, request_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let record = match repo
        .find_pending_by_request_id(user_id, request_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    {
        Some(record) => record,
        None => {
            let token = Uuid::new_v4().to_string();
            repo.create_pending(CreateOpsConfirmationParams {
                user_id,
                capability_id: capability.id,
                surface,
                request_id,
                token: &token,
                params_preview,
                ttl_minutes: CONFIRMATION_TTL_MINUTES,
            })
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
        }
    };
    confirmation_response(capability, surface, record).map(Some)
}

pub(super) fn confirmation_response(
    capability: &OpsCapability,
    surface: &str,
    record: OpsConfirmationRecord,
) -> Result<OpsExecuteResponse, ApiError> {
    if record.capability_id != capability.id {
        return Err(ApiError::invalid_request(format!(
            "Ops request_id is already awaiting confirmation for capability '{}'.",
            record.capability_id
        )));
    }
    if record.surface != surface {
        return Err(ApiError::invalid_request(format!(
            "Ops request_id is already awaiting confirmation on surface '{}'.",
            record.surface
        )));
    }

    Ok(OpsExecuteResponse {
        execution_id: record.id.to_string(),
        capability_id: capability.id.to_string(),
        status: "confirmation_required".to_string(),
        result: json!({
            "confirmation_token": record.token,
            "expires_at": record.expires_at.timestamp_millis(),
            "risk_level": capability.risk.as_str(),
            "surface": record.surface,
            "request_id": record.request_id,
            "message": format!("Confirm '{}' to execute this operation.", capability.id),
        }),
    })
}

pub(super) fn response_from_existing_execution(
    capability: &OpsCapability,
    surface: &str,
    record: OpsExecutionRecord,
) -> Result<OpsExecuteResponse, ApiError> {
    if record.capability_id != capability.id {
        return Err(ApiError::invalid_request(format!(
            "Ops request_id was already used for capability '{}'.",
            record.capability_id
        )));
    }
    if record.surface != surface {
        return Err(ApiError::invalid_request(format!(
            "Ops request_id was already used on surface '{}'.",
            record.surface
        )));
    }

    match record.status.as_str() {
        "succeeded" => Ok(OpsExecuteResponse {
            execution_id: record.id.to_string(),
            capability_id: record.capability_id,
            status: record.status,
            result: record
                .result
                .or(record.result_preview)
                .unwrap_or(Value::Null),
        }),
        "failed" => Err(ApiError::execution_error(
            record
                .error_message
                .unwrap_or_else(|| "Previous ops execution failed.".to_string()),
        )),
        _ => Err(ApiError::invalid_request(format!(
            "Ops request_id is already in progress with status '{}'.",
            record.status
        ))),
    }
}
