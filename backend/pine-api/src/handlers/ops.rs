use axum::{extract::State, http::StatusCode, Json};

use crate::auth::AuthUser;
use crate::handlers::common::{error_response, ErrorResponse};
use crate::services::ops as ops_service;
pub use crate::services::ops::{OpsCapabilitiesResponse, OpsExecuteRequest, OpsExecuteResponse};
use crate::state::AppState;

pub async fn ops_capabilities(
    State(_state): State<AppState>,
    _auth: AuthUser,
) -> Result<Json<OpsCapabilitiesResponse>, (StatusCode, Json<ErrorResponse>)> {
    Ok(Json(ops_service::list_capabilities().await))
}

pub async fn ops_execute(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(request): Json<OpsExecuteRequest>,
) -> Result<Json<OpsExecuteResponse>, (StatusCode, Json<ErrorResponse>)> {
    ops_service::execute(&state, auth.id, request)
        .await
        .map(Json)
        .map_err(error_response)
}
