use super::*;
use crate::services::auth as auth_service;

pub async fn bootstrap_status(
    State(state): State<AppState>,
) -> Result<Json<BootstrapStatusResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth_service::bootstrap_status(&state)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn bootstrap_super_admin(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<BootstrapSuperAdminRequest>,
) -> Result<Json<AuthResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth_service::bootstrap_super_admin(&state, req, request_context(&headers))
        .await
        .map(Json)
        .map_err(error_response)
}
