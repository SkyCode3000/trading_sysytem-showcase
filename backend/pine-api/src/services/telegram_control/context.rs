use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::ApiError;
use crate::notification_types::parse_notification_preferences;
use crate::repositories::telegram_control_context_repo::TelegramControlContextRepository;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct ClearTelegramControlContextRequest {
    pub chat_id: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ClearTelegramControlContextResponse {
    pub chat_id: Option<String>,
    pub cleared: bool,
    pub message: String,
}

pub async fn clear_control_context(
    state: &AppState,
    user_id: Uuid,
    req: ClearTelegramControlContextRequest,
) -> Result<ClearTelegramControlContextResponse, ApiError> {
    let profile = state
        .user_repo()
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;
    let preferences = parse_notification_preferences(&profile.settings);
    let chat_id = req
        .chat_id
        .and_then(|value| {
            let trimmed = value.trim().to_string();
            (!trimmed.is_empty()).then_some(trimmed)
        })
        .or(preferences.telegram_chat_id)
        .ok_or_else(|| ApiError::invalid_request("Telegram chat is not linked"))?;

    let cleared = TelegramControlContextRepository::new(state.db().pool().clone())
        .clear(user_id, &chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(ClearTelegramControlContextResponse {
        chat_id: Some(chat_id),
        cleared,
        message: if cleared {
            "Telegram Control context cleared".to_string()
        } else {
            "No active Telegram Control context existed for this chat".to_string()
        },
    })
}
