use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::services::ops::OpsExecuteResponse;
use crate::services::telegram_control::ui_preferences::{
    load_ui_preferences, ui_preferences_payload, TelegramUiPreferences,
};
use crate::services::telegram_control::{
    get_control_settings, update_control_settings, TelegramControlSettingsResponse,
    UpdateTelegramControlSettingsRequest,
};
use crate::state::AppState;

use super::buttons::response_buttons;
use super::renderers::{render_ai_preferences_result, render_voice_settings_result};
use super::types::TelegramControlCommandPreview;

const AI_MODES: &[&str] = &["route", "answer", "explain", "summarize", "draft"];

pub(super) async fn execute_ai_preferences_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let response = get_control_settings(state, user_id).await?;
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(ai_preferences_preview(
        &response,
        &preferences,
        None,
        "succeeded",
    ))
}

pub(super) async fn execute_ai_preference_toggle_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let current = get_control_settings(state, user_id).await?;
    let Some((notice, request)) = ai_toggle_request(&current, key) else {
        return Ok(static_control_preview(
            "ai_preferences",
            "invalid_params",
            "Unknown AI preference.",
        ));
    };
    let response = update_control_settings(state, user_id, request).await?;
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(ai_preferences_preview(
        &response,
        &preferences,
        Some(notice),
        "succeeded",
    ))
}

pub(super) async fn execute_ai_mode_toggle_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    mode: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mode = mode.trim().to_ascii_lowercase();
    if !AI_MODES.iter().any(|known| known == &mode) {
        return Ok(static_control_preview(
            "ai_preferences",
            "invalid_params",
            "Unknown AI mode.",
        ));
    }
    let current = get_control_settings(state, user_id).await?;
    let mut modes = current.settings.allowed_ai_modes.clone();
    if modes.iter().any(|value| value == &mode) {
        modes.retain(|value| value != &mode);
    } else {
        modes.push(mode.clone());
    }
    if modes.is_empty() {
        modes.push("answer".to_string());
    }
    let response = update_control_settings(
        state,
        user_id,
        UpdateTelegramControlSettingsRequest {
            allowed_ai_modes: Some(modes),
            ..Default::default()
        },
    )
    .await?;
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(ai_preferences_preview(
        &response,
        &preferences,
        Some(format!("AI mode {mode} updated.")),
        "succeeded",
    ))
}

pub(super) async fn execute_voice_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let response = get_control_settings(state, user_id).await?;
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(voice_settings_preview(
        &response,
        &preferences,
        None,
        "succeeded",
    ))
}

pub(super) async fn execute_voice_preference_toggle_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let current = get_control_settings(state, user_id).await?;
    let Some((notice, request)) = voice_toggle_request(&current, key) else {
        return Ok(static_control_preview(
            "voice_settings",
            "invalid_params",
            "Unknown voice setting.",
        ));
    };
    let response = update_control_settings(state, user_id, request).await?;
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(voice_settings_preview(
        &response,
        &preferences,
        Some(notice),
        "succeeded",
    ))
}

pub(super) async fn execute_control_context_ttl_set_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    hours: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let hours = hours.clamp(1, 24 * 30);
    let response = update_control_settings(
        state,
        user_id,
        UpdateTelegramControlSettingsRequest {
            context_ttl_hours: Some(hours),
            ..Default::default()
        },
    )
    .await?;
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(ai_preferences_preview(
        &response,
        &preferences,
        Some(format!("Context memory set to {hours}h.")),
        "succeeded",
    ))
}

fn ai_toggle_request(
    current: &TelegramControlSettingsResponse,
    key: &str,
) -> Option<(String, UpdateTelegramControlSettingsRequest)> {
    match key {
        "enabled" | "control_enabled" => Some((
            "Telegram Control updated.".to_string(),
            UpdateTelegramControlSettingsRequest {
                enabled: Some(!current.settings.enabled),
                ..Default::default()
            },
        )),
        "ai_enabled" | "ai" => Some((
            "AI routing updated.".to_string(),
            UpdateTelegramControlSettingsRequest {
                ai_enabled: Some(!current.settings.ai_enabled),
                ..Default::default()
            },
        )),
        "group_read_only" | "group_chats_read_only" => Some((
            "Group chat safety updated.".to_string(),
            UpdateTelegramControlSettingsRequest {
                group_chats_read_only: Some(!current.settings.group_chats_read_only),
                ..Default::default()
            },
        )),
        _ => None,
    }
}

fn voice_toggle_request(
    current: &TelegramControlSettingsResponse,
    key: &str,
) -> Option<(String, UpdateTelegramControlSettingsRequest)> {
    match key {
        "voice_enabled" | "voice" => Some((
            "Voice commands updated.".to_string(),
            UpdateTelegramControlSettingsRequest {
                voice_enabled: Some(!current.settings.voice_enabled),
                ..Default::default()
            },
        )),
        "ai_enabled" | "ai" => Some((
            "AI routing updated.".to_string(),
            UpdateTelegramControlSettingsRequest {
                ai_enabled: Some(!current.settings.ai_enabled),
                ..Default::default()
            },
        )),
        _ => None,
    }
}

fn ai_preferences_preview(
    response: &TelegramControlSettingsResponse,
    preferences: &TelegramUiPreferences,
    notice: Option<String>,
    status: &str,
) -> TelegramControlCommandPreview {
    control_preview(
        "ai_preferences",
        "telegram.ai_preferences",
        control_settings_params(response, preferences),
        render_ai_preferences_result(
            response,
            notice.as_deref(),
            preferences.language,
            preferences.hints_enabled,
        ),
        status,
    )
}

fn voice_settings_preview(
    response: &TelegramControlSettingsResponse,
    preferences: &TelegramUiPreferences,
    notice: Option<String>,
    status: &str,
) -> TelegramControlCommandPreview {
    control_preview(
        "voice_settings",
        "telegram.voice_settings",
        control_settings_params(response, preferences),
        render_voice_settings_result(
            response,
            notice.as_deref(),
            preferences.language,
            preferences.hints_enabled,
        ),
        status,
    )
}

fn control_settings_params(
    response: &TelegramControlSettingsResponse,
    preferences: &TelegramUiPreferences,
) -> Value {
    let mut params = serde_json::to_value(response).unwrap_or_else(|_| json!({}));
    params["language"] = json!(preferences.language.as_str());
    params[super::formatting::TELEGRAM_UI_KEY] = ui_preferences_payload(preferences);
    params
}

fn control_preview(
    command: &str,
    capability_id: &str,
    params: Value,
    reply_text: String,
    status: &str,
) -> TelegramControlCommandPreview {
    let ops = settings_ops(capability_id, json!({}));
    TelegramControlCommandPreview {
        command: command.to_string(),
        status: status.to_string(),
        capability_id: None,
        reply_text,
        buttons: response_buttons(command, &params, &ops),
        params,
        photo: None,
        ops: None,
    }
}

fn static_control_preview(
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
