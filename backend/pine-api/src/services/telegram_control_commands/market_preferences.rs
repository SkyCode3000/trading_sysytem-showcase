use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::telegram_control_context_repo::TelegramControlContextRepository;
use crate::repositories::telegram_control_user_settings_repo::{
    empty_telegram_control_user_settings, TelegramControlUserSettingsRepository,
};
use crate::state::AppState;

const MARKET_KEYS: [&str; 2] = ["market_symbols", "market_timeframes"];

pub(super) async fn apply_chart_preferences_from_storage(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    params: &mut Value,
) -> Result<(), ApiError> {
    apply_market_settings_from_storage(state, user_id, chat_id, params).await?;
    apply_strategy_input_overrides_from_storage(state, user_id, chat_id, params).await?;
    Ok(())
}

pub(super) async fn apply_market_settings_from_storage(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    params: &mut Value,
) -> Result<(), ApiError> {
    apply_market_settings_from_user_settings(state, user_id, chat_id, params).await?;
    apply_market_settings_from_context(state, user_id, chat_id, params).await?;
    Ok(())
}

pub(super) async fn save_strategy_input_overrides(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    script_id: &str,
    input_overrides: &Value,
) -> Result<(), ApiError> {
    if !input_overrides.is_object() {
        return Ok(());
    }
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(|record| record.settings)
        .unwrap_or_else(empty_telegram_control_user_settings);
    if !settings.is_object() {
        settings = json!({});
    }
    let Some(object) = settings.as_object_mut() else {
        return Ok(());
    };
    let strategy_inputs = object.entry("strategy_inputs").or_insert_with(|| json!({}));
    if !strategy_inputs.is_object() {
        *strategy_inputs = json!({});
    }
    if let Some(strategy_inputs) = strategy_inputs.as_object_mut() {
        strategy_inputs.insert(
            script_id.to_string(),
            json!({ "input_overrides": input_overrides.clone() }),
        );
    }
    repo.upsert(user_id, chat_id, settings)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(())
}

async fn apply_strategy_input_overrides_from_storage(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    params: &mut Value,
) -> Result<(), ApiError> {
    if params.get("input_overrides").is_some() {
        return Ok(());
    }
    let Some(script_id) = params.get("script_id").and_then(Value::as_str) else {
        return Ok(());
    };
    let settings = TelegramControlUserSettingsRepository::new(state.db().pool().clone())
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(|record| record.settings);
    if let Some(value) = settings
        .as_ref()
        .and_then(|settings| settings.get("strategy_inputs"))
        .and_then(|settings| settings.get(script_id))
        .and_then(|settings| settings.get("input_overrides"))
        .filter(|value| value.is_object())
        .cloned()
    {
        params["input_overrides"] = value;
        return Ok(());
    }
    let context = TelegramControlContextRepository::new(state.db().pool().clone())
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if let Some(value) = context
        .as_ref()
        .and_then(|context| context.last_result_summary.get("params"))
        .and_then(|params| {
            let context_script_id = params.get("script_id").and_then(Value::as_str)?;
            (context_script_id == script_id).then_some(params)
        })
        .and_then(|params| params.get("input_overrides"))
        .filter(|value| value.is_object())
        .cloned()
    {
        params["input_overrides"] = value;
    }
    Ok(())
}

pub(super) async fn save_market_settings(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    params: &Value,
) -> Result<(), ApiError> {
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(|record| record.settings)
        .unwrap_or_else(empty_telegram_control_user_settings);
    if !settings.is_object() {
        settings = json!({});
    }
    let Some(object) = settings.as_object_mut() else {
        return Ok(());
    };
    for key in MARKET_KEYS {
        if let Some(value) = params.get(key).filter(|value| value.is_array()) {
            object.insert(key.to_string(), value.clone());
        }
    }
    repo.upsert(user_id, chat_id, settings)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(())
}

async fn apply_market_settings_from_user_settings(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    params: &mut Value,
) -> Result<(), ApiError> {
    let settings = TelegramControlUserSettingsRepository::new(state.db().pool().clone())
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(|record| record.settings);
    apply_keys(params, settings.as_ref());
    Ok(())
}

async fn apply_market_settings_from_context(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    params: &mut Value,
) -> Result<(), ApiError> {
    let context = TelegramControlContextRepository::new(state.db().pool().clone())
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let stored_params = context
        .as_ref()
        .and_then(|context| context.last_result_summary.get("params"));
    apply_keys(params, stored_params);
    Ok(())
}

fn apply_keys(params: &mut Value, stored: Option<&Value>) {
    let stored = stored.and_then(Value::as_object);
    for key in MARKET_KEYS {
        if params.get(key).is_some() {
            continue;
        }
        if let Some(value) = stored.and_then(|object| object.get(key)).cloned() {
            params[key] = value;
        }
    }
}
