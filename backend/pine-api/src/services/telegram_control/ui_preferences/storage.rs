use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::telegram_control_user_settings_repo::{
    empty_telegram_control_user_settings, TelegramControlUserSettingsRepository,
};
use crate::state::AppState;

pub(super) async fn load_settings(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<Value, ApiError> {
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    load_settings_with_repo(&repo, user_id, chat_id).await
}

pub(super) async fn load_settings_with_repo(
    repo: &TelegramControlUserSettingsRepository,
    user_id: Uuid,
    chat_id: &str,
) -> Result<Value, ApiError> {
    Ok(repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(|record| record.settings)
        .unwrap_or_else(empty_telegram_control_user_settings))
}

pub(super) async fn save_settings(
    repo: &TelegramControlUserSettingsRepository,
    user_id: Uuid,
    chat_id: &str,
    settings: &Value,
) -> Result<(), ApiError> {
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map(|_| ())
        .map_err(|error| ApiError::internal(error.to_string()))
}

pub(super) fn ensure_object(value: &mut Value) -> Result<(), ApiError> {
    if value.is_object() {
        return Ok(());
    }
    if value.is_null() {
        *value = json!({});
        return Ok(());
    }
    Err(ApiError::internal(
        "Telegram UI settings are not an object.",
    ))
}
