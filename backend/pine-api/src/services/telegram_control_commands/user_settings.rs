use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::services::ops::OpsExecuteResponse;
use crate::services::telegram_control::display_preferences::{
    load_display_preferences, normalize_display_screen, save_display_mode, TelegramDisplayMode,
    TelegramDisplayPreferences, DISPLAY_SCREEN_OPTIONS,
};
use crate::state::AppState;

use super::buttons::response_buttons;
use super::renderers::{
    render_ai_history_result, render_display_mode_updated_result, render_display_settings_result,
};
use super::types::TelegramControlCommandPreview;

pub(super) async fn execute_display_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_display_preferences(state, user_id, chat_id).await?;
    Ok(display_settings_preview(
        preferences,
        render_display_settings_result,
        "display_settings",
    ))
}

pub(super) async fn execute_display_mode_set_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    screen: &str,
    mode: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(screen) = normalize_display_screen(screen) else {
        return Ok(static_settings_preview(
            "display_settings",
            "invalid_params",
            "Unknown display screen.",
        ));
    };
    let Some(mode) = TelegramDisplayMode::parse(mode) else {
        return Ok(static_settings_preview(
            "display_settings",
            "invalid_params",
            "Unknown display mode.",
        ));
    };
    let preferences = save_display_mode(state, user_id, chat_id, screen, mode).await?;
    Ok(display_settings_preview(
        preferences,
        |preferences| render_display_mode_updated_result(preferences, screen),
        "display_settings",
    ))
}

pub(super) async fn execute_ai_history_command(
    state: &AppState,
    user_id: Uuid,
    limit: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let limit = limit.clamp(1, 30);
    let runs = state
        .ai_gateway_run_repo()
        .list_recent_for_user(user_id, limit, None, None, None, Some("telegram"))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let params = json!({ "limit": limit });
    let ops = settings_ops("system.ai_usage", json!({ "runs": runs.len() }));
    Ok(TelegramControlCommandPreview {
        command: "ai_history".to_string(),
        status: "succeeded".to_string(),
        capability_id: Some("system.ai_usage".to_string()),
        reply_text: render_ai_history_result(&runs),
        buttons: response_buttons("ai_history", &params, &ops),
        params,
        photo: None,
        ops: None,
    })
}

fn display_settings_preview(
    preferences: TelegramDisplayPreferences,
    render: impl FnOnce(&TelegramDisplayPreferences) -> String,
    command: &str,
) -> TelegramControlCommandPreview {
    let params = display_settings_params(&preferences);
    let ops = settings_ops("telegram.display_settings", json!({}));
    TelegramControlCommandPreview {
        command: command.to_string(),
        status: "succeeded".to_string(),
        capability_id: None,
        reply_text: render(&preferences),
        buttons: response_buttons("display_settings", &params, &ops),
        params,
        photo: None,
        ops: None,
    }
}

fn display_settings_params(preferences: &TelegramDisplayPreferences) -> Value {
    let mut modes = serde_json::Map::new();
    modes.insert(
        "default".to_string(),
        json!(preferences.default_mode.as_str()),
    );
    for (screen, _) in DISPLAY_SCREEN_OPTIONS {
        modes.insert(
            (*screen).to_string(),
            json!(preferences.mode_for_screen(screen).as_str()),
        );
    }
    json!({ "display_modes": Value::Object(modes) })
}

fn static_settings_preview(
    command: &str,
    status: &str,
    reply_text: &str,
) -> TelegramControlCommandPreview {
    TelegramControlCommandPreview {
        command: command.to_string(),
        status: status.to_string(),
        capability_id: None,
        params: json!({}),
        reply_text: reply_text.to_string(),
        buttons: Vec::new(),
        photo: None,
        ops: None,
    }
}

fn settings_ops(capability_id: &str, result: Value) -> OpsExecuteResponse {
    OpsExecuteResponse {
        execution_id: String::new(),
        capability_id: capability_id.to_string(),
        status: "succeeded".to_string(),
        result,
    }
}
