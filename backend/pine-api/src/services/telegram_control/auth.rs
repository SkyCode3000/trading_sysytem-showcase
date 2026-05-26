use serde_json::Value;
use uuid::Uuid;

use crate::error::ApiError;
use crate::state::AppState;
use crate::{
    notification_types::parse_notification_preferences, repositories::user_repo::UserProfileRecord,
};

use super::settings::parse_telegram_control_settings;

pub(super) fn telegram_control_allowed_for_profile(
    profile: &UserProfileRecord,
    chat_id: &str,
) -> bool {
    let preferences = parse_notification_preferences(&profile.settings);
    let control = parse_telegram_control_settings(&profile.settings);
    control.enabled
        && preferences.telegram_enabled
        && preferences.telegram_chat_id.as_deref() == Some(chat_id)
}

pub(super) fn validate_webhook_secret(
    configured_secret: Option<&str>,
    provided_secret: Option<&str>,
) -> Result<(), ApiError> {
    let Some(expected) = configured_secret
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return Err(ApiError::invalid_request(
            "Telegram control webhook secret is not configured.",
        ));
    };
    let Some(provided) = provided_secret
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return Err(ApiError::unauthorized(
            "Telegram control webhook secret is required.",
        ));
    };
    if !constant_time_eq(expected.as_bytes(), provided.as_bytes()) {
        return Err(ApiError::unauthorized(
            "Telegram control webhook secret is invalid.",
        ));
    }
    Ok(())
}

fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    let mut diff = left.len() ^ right.len();
    let max_len = left.len().max(right.len());
    for index in 0..max_len {
        let left_byte = left.get(index).copied().unwrap_or(0);
        let right_byte = right.get(index).copied().unwrap_or(0);
        diff |= (left_byte ^ right_byte) as usize;
    }
    diff == 0
}

pub(super) async fn load_user_settings(state: &AppState, user_id: Uuid) -> Result<Value, ApiError> {
    let profile = state
        .user_repo()
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(profile
        .map(|profile| profile.settings)
        .unwrap_or_else(|| Value::Object(Default::default())))
}
