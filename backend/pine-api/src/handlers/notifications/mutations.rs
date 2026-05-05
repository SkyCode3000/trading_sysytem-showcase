use super::*;
use crate::services::notifications as notification_service;

pub async fn mark_notification_read(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<NotificationMutationResponse>, (StatusCode, Json<ErrorResponse>)> {
    let notification_id = Uuid::parse_str(&id)
        .map_err(|_| error_response(ApiError::invalid_request("Invalid notification id")))?;

    notification_service::mark_read(&state, auth.id, notification_id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn mark_all_notifications_read(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<NotificationMutationResponse>, (StatusCode, Json<ErrorResponse>)> {
    notification_service::mark_all_read(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}
