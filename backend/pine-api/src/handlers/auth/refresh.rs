use super::*;
use crate::services::auth as auth_service;

pub async fn refresh(
    State(state): State<AppState>,
    Json(req): Json<RefreshRequest>,
) -> Result<Json<AuthResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth_service::refresh(&state, req)
        .await
        .map(Json)
        .map_err(error_response)
}
