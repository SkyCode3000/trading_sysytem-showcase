use super::*;
use crate::services::auth as auth_service;

pub async fn register(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<RegisterRequest>,
) -> Result<Json<AuthResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth_service::register(&state, req, request_context(&headers))
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn login(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<LoginRequest>,
) -> Result<Json<AuthResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth_service::login(&state, req, request_context(&headers))
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn me(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<MeResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth_service::current_user(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}
