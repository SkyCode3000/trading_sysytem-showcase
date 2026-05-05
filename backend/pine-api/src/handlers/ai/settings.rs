use super::*;
use crate::services::ai as ai_service;

pub async fn get_ai_settings(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<AiSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    ai_service::get_settings(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn update_ai_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateAiSettingsRequest>,
) -> Result<Json<AiSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    ai_service::update_settings(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}
