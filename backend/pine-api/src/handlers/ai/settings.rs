use super::*;
use crate::authorization::permissions;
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

pub async fn get_admin_ai_settings(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<AdminAiSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::AI_MANAGE)
        .map_err(error_response)?;
    ai_service::get_admin_settings(&state)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn update_admin_ai_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateAdminAiSettingsRequest>,
) -> Result<Json<AdminAiSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::AI_MANAGE)
        .map_err(error_response)?;
    ai_service::update_admin_settings(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}
