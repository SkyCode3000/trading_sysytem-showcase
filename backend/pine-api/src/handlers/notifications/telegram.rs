use super::*;
use crate::services::notifications as notification_service;

pub async fn send_test_telegram_notification(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<TelegramTestResponse>, (StatusCode, Json<ErrorResponse>)> {
    notification_service::send_test_telegram(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}
