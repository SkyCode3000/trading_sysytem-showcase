use super::helpers::load_preferences;
use super::responses::TelegramTestResponse;
use super::*;

pub async fn send_test_telegram_notification(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<TelegramTestResponse>, (StatusCode, Json<ErrorResponse>)> {
    let (preferences, settings) = load_preferences(&state, auth.id).await?;
    let chat_id = preferences.telegram_chat_id.ok_or_else(|| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Telegram chat id is not configured.".to_string(),
            ErrorMetadata::default(),
        )
    })?;

    state
        .notification_service()
        .send_test_telegram(&settings, &chat_id, auth.id)
        .await
        .map_err(|message| {
            error_response_with_code(
                StatusCode::BAD_REQUEST,
                ErrorCode::ApiInvalidRequest,
                message,
                ErrorMetadata::default(),
            )
        })?;

    Ok(Json(TelegramTestResponse { delivered: true }))
}
