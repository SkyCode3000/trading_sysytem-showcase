use super::*;
use crate::services::notifications as notification_service;

pub async fn get_notification_settings(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<NotificationSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    notification_service::get_settings(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn update_notification_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateNotificationSettingsRequest>,
) -> Result<Json<NotificationSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    notification_service::update_settings(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}
