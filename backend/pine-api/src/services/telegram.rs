use serde::Deserialize;
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::user_repo::{UserProfileRecord, UserRepository};
use crate::state::AppState;
use crate::telegram_settings::{
    merge_telegram_settings, parse_telegram_settings, TelegramSettingsResponse,
};

#[derive(Debug, Deserialize)]
pub struct UpdateTelegramSettingsRequest {
    pub bot_token: Option<String>,
}

pub async fn get_settings(
    state: &AppState,
    user_id: Uuid,
) -> Result<TelegramSettingsResponse, ApiError> {
    let repo = UserRepository::new(state.db().pool().clone());
    let profile = repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .unwrap_or_else(|| empty_profile(user_id));

    Ok(TelegramSettingsResponse::from_settings(
        parse_telegram_settings(&profile.settings),
        state.notification_service().telegram_available(),
    ))
}

pub async fn update_settings(
    state: &AppState,
    user_id: Uuid,
    req: UpdateTelegramSettingsRequest,
) -> Result<TelegramSettingsResponse, ApiError> {
    let repo = UserRepository::new(state.db().pool().clone());
    let profile = repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let current_settings = profile
        .map(|profile| profile.settings)
        .unwrap_or_else(|| serde_json::Value::Object(Default::default()));

    let mut telegram = parse_telegram_settings(&current_settings);
    if let Some(token) = req.bot_token {
        let trimmed = token.trim();
        telegram.bot_token = if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        };
    }

    let merged = merge_telegram_settings(&current_settings, &telegram);
    repo.update_profile(user_id, None, None, None, None, Some(merged))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;

    Ok(TelegramSettingsResponse::from_settings(
        telegram,
        state.notification_service().telegram_available(),
    ))
}

fn empty_profile(user_id: Uuid) -> UserProfileRecord {
    UserProfileRecord {
        user_id,
        display_name: None,
        locale: None,
        timezone: None,
        theme_id: None,
        settings: serde_json::Value::Object(Default::default()),
    }
}
