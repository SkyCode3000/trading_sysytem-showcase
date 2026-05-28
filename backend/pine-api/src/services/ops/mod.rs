use uuid::Uuid;

use crate::error::ApiError;
use crate::ops::capability_catalog;
use crate::repositories::ops_execution_repo::{
    CompleteOpsExecutionParams, CreateOpsExecutionParams, OpsExecutionRepository,
};
use crate::state::AppState;

mod confirmation;
mod executors;
mod helpers;
mod market_ai;
mod portfolio_ai;
mod registry;
mod strategy_ai;
mod types;

use confirmation::{ensure_confirmed, response_from_existing_execution};
use helpers::{ensure_surface_allowed, preview_value};
use registry::executor_for;
pub use types::{OpsCapabilitiesResponse, OpsExecuteRequest, OpsExecuteResponse};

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

    let request_id = request
        .request_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let params_preview = preview_value(&request.params);
    let repo = OpsExecutionRepository::new(state.db().pool().clone());

    if capability.requires_confirmation {
        let Some(request_id) = request_id else {
            return Err(ApiError::invalid_request(format!(
                "Ops capability '{}' requires request_id for confirmation.",
                capability.id
            )));
        };
        let confirmation = ensure_confirmed(
            state,
            user_id,
            &capability,
            surface,
            request_id,
            request.confirmation_token.as_deref(),
            request.confirmation_chat_id.as_deref(),
            &params_preview,
        )
        .await?;
        if let Some(response) = confirmation {
            return Ok(response);
        }
    }

    if let Some(request_id) = request_id {
        if let Some(existing) = repo
            .find_by_request_id(user_id, request_id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
        {
            return response_from_existing_execution(&capability, surface, existing);
        }
    }

    let record = repo
        .create_started(CreateOpsExecutionParams {
            user_id,
            capability_id: capability.id,
            capability_kind: capability.kind.as_str(),
            surface,
            risk_level: capability.risk.as_str(),
            request_id,
            params_preview: &params_preview,
        })
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let result = match executor_for(capability.id) {
        Some(executor) => (executor.execute)(state, user_id, &request.params)
            .await
            .map_err(|error| error.message),
        None => Err(format!(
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
                    result: Some(&result),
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
                    result: None,
                    result_preview: None,
                    error_message: Some(&message),
                })
                .await;
            Err(ApiError::execution_error(message))
        }
    }
}

#[cfg(test)]
mod tests;
