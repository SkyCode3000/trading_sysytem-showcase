use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::notification_types::NotificationSettingsResponse;
use crate::services::notifications::{
    self as notification_service, UpdateNotificationChannelsRequest,
    UpdateNotificationEventsRequest, UpdateNotificationFrequencyRequest,
    UpdateNotificationGroupsRequest, UpdateNotificationSettingsRequest,
};
use crate::services::ops::OpsExecuteResponse;
use crate::services::telegram_control::display_preferences::{
    load_display_preferences, normalize_display_screen, save_display_mode, TelegramDisplayMode,
    TelegramDisplayPreferences, DISPLAY_SCREEN_OPTIONS,
};
use crate::services::telegram_control::ui_preferences::{
    adjust_page_size, load_ui_preferences, move_reply_keyboard_button,
    pagination_option_by_callback, percent_entity_option_by_key, save_chart_theme, save_language,
    save_number_format, save_percent_precision, save_percent_style, save_time_zone_mode,
    save_unit_preference, set_page_size, toggle_cleanup_preference, toggle_reply_keyboard_button,
    TelegramChartTheme, TelegramLanguage, TelegramNumberFormat, TelegramPercentPrecision,
    TelegramPercentStyle, TelegramTimeZoneMode, TelegramUiPreferences, UNIT_CURRENCY,
    UNIT_DURATION, UNIT_LARGE_NUMBER, UNIT_POSITION,
};
use crate::state::AppState;

use super::buttons::response_buttons;
use super::renderers::{
    render_ai_history_result, render_chart_theme_settings_result, render_cleanup_settings_result,
    render_display_mode_updated_result, render_display_settings_result,
    render_keyboard_settings_result, render_language_settings_result,
    render_notification_settings_result, render_number_format_settings_result,
    render_pagination_settings_result, render_percent_settings_result, render_time_settings_result,
    render_units_settings_result,
};
use super::strategy_chart::cached_chart_theme_preview_photo;
use super::types::{ParamAdjustDirection, TelegramControlCommandPreview};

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

pub(super) async fn execute_pagination_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(ui_settings_preview(
        "pagination_settings",
        "telegram.pagination_settings",
        ui_settings_params(&preferences),
        render_pagination_settings_result(&preferences),
    ))
}

pub(super) async fn execute_pagination_page_size_adjust_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    list: &str,
    direction: ParamAdjustDirection,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let delta = match direction {
        ParamAdjustDirection::Decrease => -1,
        ParamAdjustDirection::Increase => 1,
    };
    let preferences = adjust_page_size(state, user_id, chat_id, list, delta).await?;
    Ok(ui_settings_preview(
        "pagination_settings",
        "telegram.pagination_settings",
        ui_settings_params(&preferences),
        render_pagination_settings_result(&preferences),
    ))
}

pub(super) async fn execute_pagination_page_size_edit_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    list: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(option) = pagination_option_by_callback(list) else {
        return Ok(static_settings_preview(
            "pagination_settings",
            "invalid_params",
            "Unknown pagination setting.",
        ));
    };
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let mut params = ui_settings_params(&preferences);
    params["pending_input"] = json!({
        "kind": "pagination_page_size",
        "list": option.callback_key,
        "expires_at": (chrono::Utc::now() + chrono::Duration::minutes(5)).to_rfc3339(),
    });
    Ok(TelegramControlCommandPreview {
        command: "pagination_settings".to_string(),
        status: "succeeded".to_string(),
        capability_id: Some("telegram.pagination_settings".to_string()),
        reply_text: format!(
            "Send rows per page for {} ({}-{}).",
            option.label, option.min, option.max
        ),
        buttons: Vec::new(),
        params,
        photo: None,
        ops: None,
    })
}

pub(super) async fn execute_pagination_page_size_set_exact_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    list: &str,
    value: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(option) = pagination_option_by_callback(list) else {
        return Ok(static_settings_preview(
            "pagination_settings",
            "invalid_params",
            "Unknown pagination setting.",
        ));
    };
    let Some(value) = value.trim().parse::<i64>().ok() else {
        let mut preview =
            execute_pagination_page_size_edit_command(state, user_id, chat_id, list).await?;
        preview.status = "invalid_params".to_string();
        preview.reply_text = format!(
            "Send a whole number for {} ({}-{}).",
            option.label, option.min, option.max
        );
        return Ok(preview);
    };
    let preferences = set_page_size(state, user_id, chat_id, list, value).await?;
    Ok(ui_settings_preview(
        "pagination_settings",
        "telegram.pagination_settings",
        ui_settings_params(&preferences),
        render_pagination_settings_result(&preferences),
    ))
}

pub(super) async fn execute_chart_theme_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let mut preview = ui_settings_preview(
        "chart_theme_settings",
        "telegram.chart_theme",
        ui_settings_params(&preferences),
        render_chart_theme_settings_result(&preferences),
    );
    preview.photo =
        cached_chart_theme_preview_photo(state, user_id, chat_id, preferences.chart_theme).await;
    Ok(preview)
}

pub(super) async fn execute_chart_theme_set_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    theme: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(theme) = TelegramChartTheme::parse(theme) else {
        return Ok(static_settings_preview(
            "chart_theme_settings",
            "invalid_params",
            "Unknown chart theme.",
        ));
    };
    let preferences = save_chart_theme(state, user_id, chat_id, theme).await?;
    let mut preview = ui_settings_preview(
        "chart_theme_settings",
        "telegram.chart_theme",
        ui_settings_params(&preferences),
        render_chart_theme_settings_result(&preferences),
    );
    preview.photo =
        cached_chart_theme_preview_photo(state, user_id, chat_id, preferences.chart_theme).await;
    Ok(preview)
}

pub(super) async fn execute_cleanup_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(ui_settings_preview(
        "cleanup_settings",
        "telegram.cleanup_settings",
        ui_settings_params(&preferences),
        render_cleanup_settings_result(&preferences),
    ))
}

pub(super) async fn execute_cleanup_toggle_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = toggle_cleanup_preference(state, user_id, chat_id, key).await?;
    Ok(ui_settings_preview(
        "cleanup_settings",
        "telegram.cleanup_settings",
        ui_settings_params(&preferences),
        render_cleanup_settings_result(&preferences),
    ))
}

pub(super) async fn execute_keyboard_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(ui_settings_preview(
        "keyboard_settings",
        "telegram.keyboard_settings",
        ui_settings_params(&preferences),
        render_keyboard_settings_result(&preferences),
    ))
}

pub(super) async fn execute_keyboard_button_toggle_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = toggle_reply_keyboard_button(state, user_id, chat_id, key).await?;
    Ok(ui_settings_preview(
        "keyboard_settings",
        "telegram.keyboard_settings",
        ui_settings_params(&preferences),
        render_keyboard_settings_result(&preferences),
    ))
}

pub(super) async fn execute_keyboard_button_move_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
    direction: ParamAdjustDirection,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let delta = match direction {
        ParamAdjustDirection::Decrease => -1,
        ParamAdjustDirection::Increase => 1,
    };
    let preferences = move_reply_keyboard_button(state, user_id, chat_id, key, delta).await?;
    Ok(ui_settings_preview(
        "keyboard_settings",
        "telegram.keyboard_settings",
        ui_settings_params(&preferences),
        render_keyboard_settings_result(&preferences),
    ))
}

pub(super) async fn execute_time_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(ui_settings_preview(
        "time_settings",
        "telegram.time_settings",
        ui_settings_params(&preferences),
        render_time_settings_result(&preferences),
    ))
}

pub(super) async fn execute_time_zone_set_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    mode: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(mode) = TelegramTimeZoneMode::parse(mode) else {
        return Ok(static_settings_preview(
            "time_settings",
            "invalid_params",
            "Unknown time setting.",
        ));
    };
    let preferences = save_time_zone_mode(state, user_id, chat_id, mode).await?;
    Ok(ui_settings_preview(
        "time_settings",
        "telegram.time_settings",
        ui_settings_params(&preferences),
        render_time_settings_result(&preferences),
    ))
}

pub(super) async fn execute_language_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(ui_settings_preview(
        "language_settings",
        "telegram.language_settings",
        ui_settings_params(&preferences),
        render_language_settings_result(&preferences),
    ))
}

pub(super) async fn execute_language_set_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    language: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(language) = TelegramLanguage::parse(language) else {
        return Ok(static_settings_preview(
            "language_settings",
            "invalid_params",
            "Unknown language setting.",
        ));
    };
    let preferences = save_language(state, user_id, chat_id, language).await?;
    Ok(ui_settings_preview(
        "language_settings",
        "telegram.language_settings",
        ui_settings_params(&preferences),
        render_language_settings_result(&preferences),
    ))
}

pub(super) async fn execute_number_format_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(ui_settings_preview(
        "number_format_settings",
        "telegram.number_format_settings",
        ui_settings_params(&preferences),
        render_number_format_settings_result(&preferences),
    ))
}

pub(super) async fn execute_number_format_set_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    format: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(format) = TelegramNumberFormat::parse(format) else {
        return Ok(static_settings_preview(
            "number_format_settings",
            "invalid_params",
            "Unknown number format.",
        ));
    };
    let preferences = save_number_format(state, user_id, chat_id, format).await?;
    Ok(ui_settings_preview(
        "number_format_settings",
        "telegram.number_format_settings",
        ui_settings_params(&preferences),
        render_number_format_settings_result(&preferences),
    ))
}

pub(super) async fn execute_percent_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(ui_settings_preview(
        "percent_settings",
        "telegram.percent_settings",
        ui_settings_params(&preferences),
        render_percent_settings_result(&preferences),
    ))
}

pub(super) async fn execute_percent_style_set_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    entity: &str,
    style: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(style) = TelegramPercentStyle::parse(style) else {
        return Ok(static_settings_preview(
            "percent_settings",
            "invalid_params",
            "Unknown percent style.",
        ));
    };
    let preferences = save_percent_style(state, user_id, chat_id, entity, style).await?;
    Ok(ui_settings_preview(
        "percent_settings",
        "telegram.percent_settings",
        ui_settings_params(&preferences),
        render_percent_settings_result(&preferences),
    ))
}

pub(super) async fn execute_percent_precision_set_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    entity: &str,
    precision: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(precision) = TelegramPercentPrecision::parse(precision) else {
        return Ok(static_settings_preview(
            "percent_settings",
            "invalid_params",
            "Unknown percent precision.",
        ));
    };
    let preferences = save_percent_precision(state, user_id, chat_id, entity, precision).await?;
    Ok(ui_settings_preview(
        "percent_settings",
        "telegram.percent_settings",
        ui_settings_params(&preferences),
        render_percent_settings_result(&preferences),
    ))
}

pub(super) async fn execute_units_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(ui_settings_preview(
        "units_settings",
        "telegram.units_settings",
        ui_settings_params(&preferences),
        render_units_settings_result(&preferences),
    ))
}

pub(super) async fn execute_unit_format_set_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
    value: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = save_unit_preference(state, user_id, chat_id, key, value).await?;
    Ok(ui_settings_preview(
        "units_settings",
        "telegram.units_settings",
        ui_settings_params(&preferences),
        render_units_settings_result(&preferences),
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

pub(super) async fn execute_notification_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let settings = notification_service::get_settings(state, user_id).await?;
    Ok(notification_settings_preview(
        &settings,
        chat_id,
        None,
        "succeeded",
    ))
}

pub(super) async fn execute_notification_bind_chat_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let settings = notification_service::update_settings(
        state,
        user_id,
        UpdateNotificationSettingsRequest {
            channels: Some(UpdateNotificationChannelsRequest {
                in_app_enabled: None,
                telegram_enabled: Some(true),
                telegram_chat_id: Some(chat_id.to_string()),
            }),
            ..Default::default()
        },
    )
    .await?;
    Ok(notification_settings_preview(
        &settings,
        chat_id,
        Some("Telegram notifications now use this chat.".to_string()),
        "succeeded",
    ))
}

pub(super) async fn execute_notification_toggle_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let current = notification_service::get_settings(state, user_id).await?;
    let Some((label, request)) = notification_toggle_request(&current, key) else {
        return Ok(static_settings_preview(
            "notification_settings",
            "invalid_params",
            "Unknown notification setting.",
        ));
    };
    let settings = notification_service::update_settings(state, user_id, request).await?;
    Ok(notification_settings_preview(
        &settings,
        chat_id,
        Some(format!("{label} updated.")),
        "succeeded",
    ))
}

pub(super) async fn execute_notification_frequency_set_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    seconds: i32,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let settings = notification_service::update_settings(
        state,
        user_id,
        UpdateNotificationSettingsRequest {
            frequency: Some(UpdateNotificationFrequencyRequest {
                telegram_dedupe_window_seconds: Some(seconds),
            }),
            ..Default::default()
        },
    )
    .await?;
    Ok(notification_settings_preview(
        &settings,
        chat_id,
        Some("Notification spam guard updated.".to_string()),
        "notification_frequency",
    ))
}

pub(super) async fn execute_notification_test_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let (status, notice) = match notification_service::send_test_telegram(state, user_id).await {
        Ok(_) => ("succeeded", "Test notification sent.".to_string()),
        Err(error) => ("test_failed", format!("Test failed: {}", error.message)),
    };
    let settings = notification_service::get_settings(state, user_id).await?;
    Ok(notification_settings_preview(
        &settings,
        chat_id,
        Some(notice),
        status,
    ))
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

fn ui_settings_preview(
    command: &str,
    capability_id: &str,
    params: Value,
    reply_text: String,
) -> TelegramControlCommandPreview {
    let ops = settings_ops(capability_id, json!({}));
    TelegramControlCommandPreview {
        command: command.to_string(),
        status: "succeeded".to_string(),
        capability_id: None,
        reply_text,
        buttons: response_buttons(command, &params, &ops),
        params,
        photo: None,
        ops: None,
    }
}

fn ui_settings_params(preferences: &TelegramUiPreferences) -> Value {
    let percent_formats = preferences
        .percent_formats
        .iter()
        .filter_map(|(key, value)| {
            let option = percent_entity_option_by_key(key)?;
            Some((
                key.clone(),
                json!({
                    "label": option.label,
                    "style": value.style.as_str(),
                    "style_label": value.style.label(),
                    "style_next": value.style.next().as_str(),
                    "precision": value.precision.as_str(),
                    "precision_label": value.precision.label(),
                    "precision_next": value.precision.next().as_str(),
                }),
            ))
        })
        .collect::<serde_json::Map<_, _>>();
    json!({
        "pagination": preferences.page_sizes.clone(),
        "chart_theme": preferences.chart_theme.as_str(),
        "cleanup": preferences.cleanup,
        "reply_keyboard": preferences.reply_keyboard,
        "time_zone": preferences.time_zone.as_str(),
        "time_zone_label": preferences.time_zone.label(),
        "time_zone_next": preferences.time_zone.next().as_str(),
        "language": preferences.language.as_str(),
        "language_label": preferences.language.label(),
        "number_format": preferences.number_format.as_str(),
        "number_format_label": preferences.number_format.label(),
        "number_format_next": preferences.number_format.next().as_str(),
        "percent_formats": Value::Object(percent_formats),
        "units": {
            UNIT_CURRENCY: {
                "value": preferences.units.currency.as_str(),
                "label": preferences.units.currency.label(),
                "next": preferences.units.currency.next().as_str(),
            },
            UNIT_DURATION: {
                "value": preferences.units.duration.as_str(),
                "label": preferences.units.duration.label(),
                "next": preferences.units.duration.next().as_str(),
            },
            UNIT_LARGE_NUMBER: {
                "value": preferences.units.large_number.as_str(),
                "label": preferences.units.large_number.label(),
                "next": preferences.units.large_number.next().as_str(),
            },
            UNIT_POSITION: {
                "value": preferences.units.position.as_str(),
                "label": preferences.units.position.label(),
                "next": preferences.units.position.next().as_str(),
            },
        },
    })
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

fn notification_settings_preview(
    settings: &NotificationSettingsResponse,
    chat_id: &str,
    notice: Option<String>,
    status: &str,
) -> TelegramControlCommandPreview {
    let params = notification_settings_params(settings, chat_id);
    let ops = settings_ops(
        "telegram.notifications",
        json!({ "notice": notice.as_deref() }),
    );
    TelegramControlCommandPreview {
        command: "notification_settings".to_string(),
        status: status.to_string(),
        capability_id: None,
        reply_text: render_notification_settings_result(settings, chat_id, notice.as_deref()),
        buttons: response_buttons("notification_settings", &params, &ops),
        params,
        photo: None,
        ops: None,
    }
}

fn notification_settings_params(
    settings: &NotificationSettingsResponse,
    current_chat_id: &str,
) -> Value {
    let mut params = serde_json::to_value(settings).unwrap_or_else(|_| json!({}));
    if let Some(object) = params.as_object_mut() {
        object.insert("current_chat_id".to_string(), json!(current_chat_id));
    }
    params
}

fn notification_toggle_request(
    settings: &NotificationSettingsResponse,
    key: &str,
) -> Option<(&'static str, UpdateNotificationSettingsRequest)> {
    let channels = |request: UpdateNotificationChannelsRequest| UpdateNotificationSettingsRequest {
        channels: Some(request),
        ..Default::default()
    };
    let groups = |request: UpdateNotificationGroupsRequest| UpdateNotificationSettingsRequest {
        groups: Some(request),
        ..Default::default()
    };
    let events = |request: UpdateNotificationEventsRequest| UpdateNotificationSettingsRequest {
        events: Some(request),
        ..Default::default()
    };

    match key {
        "channel_in_app" => Some((
            "In-app notifications",
            channels(UpdateNotificationChannelsRequest {
                in_app_enabled: Some(!settings.channels.in_app_enabled),
                ..Default::default()
            }),
        )),
        "group_compile" => Some((
            "Compile alerts",
            groups(UpdateNotificationGroupsRequest {
                script_compile_enabled: Some(!settings.groups.script_compile_enabled),
                ..Default::default()
            }),
        )),
        "group_optimizer" => Some((
            "Optimizer alerts",
            groups(UpdateNotificationGroupsRequest {
                optimizer_enabled: Some(!settings.groups.optimizer_enabled),
                ..Default::default()
            }),
        )),
        "group_bot" => Some((
            "Bot status alerts",
            groups(UpdateNotificationGroupsRequest {
                bot_status_enabled: Some(!settings.groups.bot_status_enabled),
                ..Default::default()
            }),
        )),
        "event_compile_queued" => Some((
            "Compile queued alerts",
            events(UpdateNotificationEventsRequest {
                script_compile_queued_enabled: Some(!settings.events.script_compile_queued_enabled),
                ..Default::default()
            }),
        )),
        "event_compile_started" => Some((
            "Compile started alerts",
            events(UpdateNotificationEventsRequest {
                script_compile_started_enabled: Some(
                    !settings.events.script_compile_started_enabled,
                ),
                ..Default::default()
            }),
        )),
        "event_compile_completed" => Some((
            "Compile completed alerts",
            events(UpdateNotificationEventsRequest {
                script_compile_completed_enabled: Some(
                    !settings.events.script_compile_completed_enabled,
                ),
                ..Default::default()
            }),
        )),
        "event_compile_failed" => Some((
            "Compile failed alerts",
            events(UpdateNotificationEventsRequest {
                script_compile_failed_enabled: Some(!settings.events.script_compile_failed_enabled),
                ..Default::default()
            }),
        )),
        "event_optimizer_queued" => Some((
            "Optimizer queued alerts",
            events(UpdateNotificationEventsRequest {
                optimizer_queued_enabled: Some(!settings.events.optimizer_queued_enabled),
                ..Default::default()
            }),
        )),
        "event_optimizer_started" => Some((
            "Optimizer started alerts",
            events(UpdateNotificationEventsRequest {
                optimizer_started_enabled: Some(!settings.events.optimizer_started_enabled),
                ..Default::default()
            }),
        )),
        "event_optimizer_canceling" => Some((
            "Optimizer canceling alerts",
            events(UpdateNotificationEventsRequest {
                optimizer_canceling_enabled: Some(!settings.events.optimizer_canceling_enabled),
                ..Default::default()
            }),
        )),
        "event_optimizer_completed" => Some((
            "Optimizer completed alerts",
            events(UpdateNotificationEventsRequest {
                optimizer_completed_enabled: Some(!settings.events.optimizer_completed_enabled),
                ..Default::default()
            }),
        )),
        "event_optimizer_failed" => Some((
            "Optimizer failed alerts",
            events(UpdateNotificationEventsRequest {
                optimizer_failed_enabled: Some(!settings.events.optimizer_failed_enabled),
                ..Default::default()
            }),
        )),
        "event_optimizer_canceled" => Some((
            "Optimizer canceled alerts",
            events(UpdateNotificationEventsRequest {
                optimizer_canceled_enabled: Some(!settings.events.optimizer_canceled_enabled),
                ..Default::default()
            }),
        )),
        "event_bot_running" => Some((
            "Bot running alerts",
            events(UpdateNotificationEventsRequest {
                bot_running_enabled: Some(!settings.events.bot_running_enabled),
                ..Default::default()
            }),
        )),
        "event_bot_stopped" => Some((
            "Bot stopped alerts",
            events(UpdateNotificationEventsRequest {
                bot_stopped_enabled: Some(!settings.events.bot_stopped_enabled),
                ..Default::default()
            }),
        )),
        "event_bot_error" => Some((
            "Bot error alerts",
            events(UpdateNotificationEventsRequest {
                bot_error_enabled: Some(!settings.events.bot_error_enabled),
                ..Default::default()
            }),
        )),
        _ => None,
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
