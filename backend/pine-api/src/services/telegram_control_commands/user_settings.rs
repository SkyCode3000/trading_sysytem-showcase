use serde_json::{json, Value};
use uuid::Uuid;

use crate::data::normalize_binance_symbol;
use crate::error::ApiError;
use crate::notification_types::NotificationSettingsResponse;
use crate::repositories::telegram_control_context_repo::TelegramControlContextRepository;
use crate::services::notifications::{
    self as notification_service, UpdateNotificationChannelsRequest,
    UpdateNotificationEventsRequest, UpdateNotificationFrequencyRequest,
    UpdateNotificationGroupsRequest, UpdateNotificationSettingsRequest,
};
use crate::services::ops::OpsExecuteResponse;
use crate::services::query::optional_trimmed_owned;
use crate::services::telegram_control::display_preferences::{
    load_display_preferences, normalize_display_screen, save_display_mode, TelegramDisplayMode,
    TelegramDisplayPreferences, DISPLAY_SCREEN_OPTIONS,
};
use crate::services::telegram_control::i18n::phrase;
use crate::services::telegram_control::ui_preferences::{
    add_reply_keyboard_buttons, add_reply_keyboard_custom_button, adjust_page_size,
    delete_reply_keyboard_buttons, icon_option_by_callback, icon_palette_group_by_callback,
    icon_palette_group_for_item_callback, load_ui_preferences, move_reply_keyboard_button,
    pagination_option_by_callback, rename_reply_keyboard_button,
    replace_reply_keyboard_button_custom_binding, replace_reply_keyboard_button_source,
    reply_keyboard_option_by_callback, save_chart_theme, save_icon_preference, save_language,
    save_number_format, save_percent_precision, save_percent_style, save_time_zone_mode,
    save_unit_preference, set_page_size, toggle_cleanup_preference, ui_preferences_payload,
    TelegramChartTheme, TelegramLanguage, TelegramNumberFormat, TelegramPercentPrecision,
    TelegramPercentStyle, TelegramReplyKeyboardItemPreference, TelegramTimeZoneMode,
    TelegramUiPreferences,
};
use crate::state::AppState;

use super::buttons::response_buttons;
use super::execution_helpers::telegram_menu_photo;
use super::helpers::{command_request_id, str_value, truncate_text};
use super::market_preferences::load_market_settings_params;
use super::renderers::{
    render_ai_history_result, render_chart_theme_settings_result, render_cleanup_settings_result,
    render_display_mode_updated_result, render_display_settings_result, render_icon_picker_result,
    render_icon_settings_result, render_keyboard_add_sources_result,
    render_keyboard_button_edit_result, render_keyboard_settings_result,
    render_language_settings_result, render_notification_settings_result,
    render_number_format_settings_result, render_pagination_settings_result,
    render_percent_settings_result, render_settings_about_result, render_settings_group_result,
    render_time_settings_result, render_units_settings_result, strategy_list_params,
};
use super::strategy_chart::chart_theme_settings_preview_photo;
use super::types::{ParamAdjustDirection, TelegramControlCommandPreview};
use crate::services::ops::{self as ops_service, OpsExecuteRequest};

pub(super) async fn execute_display_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_display_preferences(state, user_id, chat_id).await?;
    let ui_preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(display_settings_preview(
        preferences,
        &ui_preferences,
        |preferences, ui_preferences| {
            render_display_settings_result(
                preferences,
                ui_preferences.language,
                ui_preferences.hints_enabled,
            )
        },
        "display_settings",
    ))
}

pub(super) async fn execute_settings_group_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    group: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let mut params = ui_settings_params(&preferences);
    params["settings_group"] = json!(group);
    let mut preview = ui_settings_preview(
        "settings_group",
        "telegram.settings",
        params,
        render_settings_group_result(group, preferences.language, preferences.hints_enabled),
    );
    preview.photo = Some(telegram_menu_photo());
    Ok(preview)
}

pub(super) async fn execute_settings_about_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(TelegramControlCommandPreview {
        command: "settings_about".to_string(),
        status: "succeeded".to_string(),
        capability_id: None,
        params: ui_settings_params(&preferences),
        reply_text: render_settings_about_result(preferences.language),
        buttons: response_buttons(
            "settings_about",
            &ui_settings_params(&preferences),
            &settings_ops("telegram.settings", json!({})),
        ),
        photo: Some(telegram_menu_photo()),
        ops: None,
    })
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
    let ui_preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(display_settings_preview(
        preferences,
        &ui_preferences,
        |preferences, ui_preferences| {
            render_display_mode_updated_result(
                preferences,
                ui_preferences.language,
                ui_preferences.hints_enabled,
                screen,
            )
        },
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
        chart_theme_settings_preview_photo(state, user_id, chat_id, preferences.chart_theme).await;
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
        chart_theme_settings_preview_photo(state, user_id, chat_id, preferences.chart_theme).await;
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
    let mut params = ui_settings_params(&preferences);
    params["keyboard_selected"] = json!([]);
    params["reply_keyboard_refresh"] = json!(true);
    Ok(ui_settings_preview(
        "keyboard_settings",
        "telegram.keyboard_settings",
        params,
        render_keyboard_settings_result(&preferences),
    ))
}

pub(super) async fn execute_keyboard_button_select_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let mut selected = keyboard_context_array(state, user_id, chat_id, "keyboard_selected").await?;
    toggle_context_value(&mut selected, key);
    let mut params = ui_settings_params(&preferences);
    params["keyboard_selected"] = json!(selected);
    Ok(ui_settings_preview(
        "keyboard_settings",
        "telegram.keyboard_settings",
        params,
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
    let selected = keyboard_context_array(state, user_id, chat_id, "keyboard_selected").await?;
    let preferences = move_reply_keyboard_button(state, user_id, chat_id, key, delta).await?;
    let mut params = ui_settings_params(&preferences);
    params["keyboard_selected"] = json!(selected);
    params["reply_keyboard_refresh"] = json!(true);
    Ok(ui_settings_preview(
        "keyboard_settings",
        "telegram.keyboard_settings",
        params,
        render_keyboard_settings_result(&preferences),
    ))
}

pub(super) async fn execute_keyboard_button_delete_selected_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let selected = keyboard_context_array(state, user_id, chat_id, "keyboard_selected").await?;
    let preferences = delete_reply_keyboard_buttons(state, user_id, chat_id, &selected).await?;
    let mut params = ui_settings_params(&preferences);
    params["keyboard_selected"] = json!([]);
    params["reply_keyboard_refresh"] = json!(true);
    Ok(ui_settings_preview(
        "keyboard_settings",
        "telegram.keyboard_settings",
        params,
        render_keyboard_settings_result(&preferences),
    ))
}

pub(super) async fn execute_keyboard_button_edit_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    keyboard_button_edit_preview(state, user_id, chat_id, key, false).await
}

pub(super) async fn execute_keyboard_button_rename_prompt_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let mut params = ui_settings_params(&preferences);
    params["pending_input"] = json!({
        "kind": "keyboard_button_label",
        "key": key,
        "expires_at": (chrono::Utc::now() + chrono::Duration::minutes(5)).to_rfc3339(),
    });
    Ok(TelegramControlCommandPreview {
        command: "keyboard_button_edit".to_string(),
        status: "succeeded".to_string(),
        capability_id: Some("telegram.keyboard_settings".to_string()),
        reply_text: "Send a new unique button name.".to_string(),
        buttons: Vec::new(),
        params,
        photo: None,
        ops: None,
    })
}

pub(super) async fn execute_keyboard_button_rename_submit_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
    value: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = rename_reply_keyboard_button(state, user_id, chat_id, key, value).await?;
    let mut preview = keyboard_button_edit_preview_from_preferences(preferences, key, false)?;
    preview.params["reply_keyboard_refresh"] = json!(true);
    Ok(preview)
}

pub(super) async fn execute_keyboard_button_source_picker_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    execute_keyboard_source_categories_command(
        state,
        user_id,
        chat_id,
        "edit",
        Some(key.to_string()),
    )
    .await
}

pub(super) async fn execute_keyboard_button_source_set_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
    source: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences =
        replace_reply_keyboard_button_source(state, user_id, chat_id, key, source).await?;
    let mut params = ui_settings_params(&preferences);
    params["keyboard_selected"] = json!([]);
    params["reply_keyboard_refresh"] = json!(true);
    Ok(ui_settings_preview(
        "keyboard_settings",
        "telegram.keyboard_settings",
        params,
        render_keyboard_settings_result(&preferences),
    ))
}

pub(super) async fn execute_keyboard_add_sources_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    execute_keyboard_source_categories_command(state, user_id, chat_id, "add", None).await
}

pub(super) async fn execute_keyboard_source_categories_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    mode: &str,
    key: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let mut params = ui_settings_params(&preferences);
    params["keyboard_source_flow"] = json!({
        "mode": keyboard_source_mode(mode),
        "key": key,
    });
    Ok(ui_settings_preview(
        "keyboard_source_categories",
        "telegram.keyboard_settings",
        params,
        phrase(preferences.language, "Source category").to_string(),
    ))
}

pub(super) async fn execute_keyboard_source_base_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    mode: &str,
    key: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let mut params = ui_settings_params(&preferences);
    let source = key
        .as_deref()
        .and_then(|key| {
            preferences
                .reply_keyboard
                .items
                .iter()
                .find(|item| item.callback_key == key)
                .map(|item| item.label.clone())
        })
        .unwrap_or_default();
    params["keyboard_source_flow"] = json!({
        "mode": keyboard_source_mode(mode),
        "key": key,
        "source": source,
    });
    Ok(ui_settings_preview(
        "keyboard_source_base",
        "telegram.keyboard_settings",
        params,
        phrase(preferences.language, "Base screens").to_string(),
    ))
}

pub(super) async fn execute_keyboard_source_base_set_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    source: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let flow = keyboard_context_value(state, user_id, chat_id, "keyboard_source_flow").await?;
    let mode = flow.get("mode").and_then(Value::as_str).unwrap_or("add");
    let key = flow.get("key").and_then(Value::as_str);
    let preferences = if mode == "edit" {
        replace_reply_keyboard_button_source(
            state,
            user_id,
            chat_id,
            key.unwrap_or_default(),
            source,
        )
        .await?
    } else {
        add_reply_keyboard_buttons(state, user_id, chat_id, &[source.to_string()]).await?
    };
    Ok(keyboard_settings_preview_from_preferences(preferences))
}

pub(super) async fn execute_keyboard_source_strategy_list_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    mode: &str,
    key: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let params = strategy_list_params(10, 0, None);
    let ops = ops_service::execute(
        state,
        user_id,
        OpsExecuteRequest {
            capability_id: "strategy.list".to_string(),
            surface: Some("telegram".to_string()),
            request_id: Some(format!("telegram-keyboard-strategy-{user_id}")),
            confirmation_token: None,
            confirmation_chat_id: Some(chat_id.to_string()),
            params,
        },
    )
    .await?;
    let mut preview_params = ui_settings_params(&preferences);
    preview_params["keyboard_source_flow"] = json!({
        "mode": keyboard_source_mode(mode),
        "key": key,
        "kind": "strategy",
    });
    Ok(ui_settings_preview_with_ops(
        "keyboard_source_strategy",
        "telegram.keyboard_settings",
        preview_params,
        phrase(preferences.language, "Choose strategy").to_string(),
        ops,
    ))
}

pub(super) async fn execute_keyboard_source_strategy_select_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    script_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut flow = keyboard_context_value(state, user_id, chat_id, "keyboard_source_flow").await?;
    flow["kind"] = json!("strategy");
    flow["script_id"] = json!(script_id);
    let ops = ops_service::execute(
        state,
        user_id,
        OpsExecuteRequest {
            capability_id: "strategy.status".to_string(),
            surface: Some("telegram".to_string()),
            request_id: Some(command_request_id(
                update_id,
                message_id,
                "keyboard_strategy",
            )),
            confirmation_token: None,
            confirmation_chat_id: Some(chat_id.to_string()),
            params: json!({ "script_id": script_id }),
        },
    )
    .await?;
    if let Some(name) = ops.result.pointer("/script/name").and_then(Value::as_str) {
        flow["strategy_name"] = json!(name);
    }
    keyboard_source_market_step(state, user_id, chat_id, flow, "keyboard_source_pair").await
}

pub(super) async fn execute_keyboard_source_bot_list_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    mode: &str,
    key: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let ops = ops_service::execute(
        state,
        user_id,
        OpsExecuteRequest {
            capability_id: "bot.list".to_string(),
            surface: Some("telegram".to_string()),
            request_id: Some(format!("telegram-keyboard-bot-{user_id}")),
            confirmation_token: None,
            confirmation_chat_id: Some(chat_id.to_string()),
            params: json!({ "limit": 20 }),
        },
    )
    .await?;
    let mut params = ui_settings_params(&preferences);
    params["keyboard_source_flow"] = json!({
        "mode": keyboard_source_mode(mode),
        "key": key,
        "kind": "bot",
    });
    Ok(ui_settings_preview_with_ops(
        "keyboard_source_bot",
        "telegram.keyboard_settings",
        params,
        phrase(preferences.language, "Choose bot").to_string(),
        ops,
    ))
}

pub(super) async fn execute_keyboard_source_bot_select_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    bot_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut flow = keyboard_context_value(state, user_id, chat_id, "keyboard_source_flow").await?;
    let ops = ops_service::execute(
        state,
        user_id,
        OpsExecuteRequest {
            capability_id: "bot.status".to_string(),
            surface: Some("telegram".to_string()),
            request_id: Some(format!("telegram-keyboard-bot-status-{user_id}")),
            confirmation_token: None,
            confirmation_chat_id: Some(chat_id.to_string()),
            params: json!({ "bot_id": bot_id }),
        },
    )
    .await?;
    flow["kind"] = json!("bot");
    flow["bot_id"] = json!(bot_id);
    flow["bot_label"] = json!(bot_source_label(
        ops.result.get("bot").unwrap_or(&Value::Null)
    ));
    keyboard_source_tab_step(state, user_id, chat_id, flow).await
}

pub(super) async fn execute_keyboard_source_chart_start_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    mode: &str,
    key: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut flow = json!({
        "mode": keyboard_source_mode(mode),
        "key": key,
        "kind": "chart",
    });
    keyboard_source_market_step(state, user_id, chat_id, flow.take(), "keyboard_source_pair").await
}

pub(super) async fn execute_keyboard_source_pair_select_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    symbol: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut flow = keyboard_context_value(state, user_id, chat_id, "keyboard_source_flow").await?;
    flow["symbol"] = json!(normalize_binance_symbol(symbol));
    keyboard_source_market_step(state, user_id, chat_id, flow, "keyboard_source_timeframe").await
}

pub(super) async fn execute_keyboard_source_timeframe_select_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    timeframe: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut flow = keyboard_context_value(state, user_id, chat_id, "keyboard_source_flow").await?;
    flow["timeframe"] = json!(timeframe);
    keyboard_source_tab_step(state, user_id, chat_id, flow).await
}

pub(super) async fn execute_keyboard_source_tab_select_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    tab: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut flow = keyboard_context_value(state, user_id, chat_id, "keyboard_source_flow").await?;
    flow["tab"] = json!(tab);
    let binding = keyboard_binding_from_flow(&flow);
    let label = keyboard_binding_label(&flow);
    let mode = flow.get("mode").and_then(Value::as_str).unwrap_or("add");
    let preferences = if mode == "edit" {
        let key = flow.get("key").and_then(Value::as_str).unwrap_or_default();
        replace_reply_keyboard_button_custom_binding(state, user_id, chat_id, key, &label, binding)
            .await?
    } else {
        add_reply_keyboard_custom_button(state, user_id, chat_id, &label, binding).await?
    };
    Ok(keyboard_settings_preview_from_preferences(preferences))
}

pub(super) async fn execute_keyboard_add_source_toggle_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    source: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let mut selected =
        keyboard_context_array(state, user_id, chat_id, "keyboard_add_selected").await?;
    toggle_context_value(&mut selected, source);
    let mut params = ui_settings_params(&preferences);
    params["keyboard_add_selected"] = json!(selected);
    Ok(ui_settings_preview(
        "keyboard_add_sources",
        "telegram.keyboard_settings",
        params,
        render_keyboard_add_sources_result(preferences.language),
    ))
}

pub(super) async fn execute_keyboard_add_selected_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let selected = keyboard_context_array(state, user_id, chat_id, "keyboard_add_selected").await?;
    let preferences = add_reply_keyboard_buttons(state, user_id, chat_id, &selected).await?;
    let mut params = ui_settings_params(&preferences);
    params["keyboard_selected"] = json!([]);
    params["reply_keyboard_refresh"] = json!(true);
    Ok(ui_settings_preview(
        "keyboard_settings",
        "telegram.keyboard_settings",
        params,
        render_keyboard_settings_result(&preferences),
    ))
}

async fn keyboard_context_array(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
) -> Result<Vec<String>, ApiError> {
    let repo = TelegramControlContextRepository::new(state.db().pool().clone());
    let Some(context) = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Ok(Vec::new());
    };
    Ok(context
        .last_result_summary
        .pointer(&format!("/params/{key}"))
        .and_then(Value::as_array)
        .map(|values| {
            values
                .iter()
                .filter_map(Value::as_str)
                .map(ToOwned::to_owned)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default())
}

async fn keyboard_context_value(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
) -> Result<Value, ApiError> {
    let repo = TelegramControlContextRepository::new(state.db().pool().clone());
    let Some(context) = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Ok(json!({}));
    };
    Ok(context
        .last_result_summary
        .pointer(&format!("/params/{key}"))
        .cloned()
        .unwrap_or_else(|| json!({})))
}

fn toggle_context_value(values: &mut Vec<String>, value: &str) {
    let Some(value) = optional_trimmed_owned(Some(value)) else {
        return;
    };
    if let Some(index) = values.iter().position(|item| item == &value) {
        values.remove(index);
    } else {
        values.push(value);
    }
}

fn keyboard_source_mode(mode: &str) -> &'static str {
    if mode.eq_ignore_ascii_case("edit") {
        "edit"
    } else {
        "add"
    }
}

async fn keyboard_source_market_step(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    flow: Value,
    command: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let market = load_market_settings_params(state, user_id, chat_id).await?;
    let mut params = ui_settings_params(&preferences);
    params["keyboard_source_flow"] = flow;
    params["market_symbols"] = json!(settings_string_array(
        &market,
        "market_symbols",
        &["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT"],
    ));
    params["market_timeframes"] = json!(settings_string_array(
        &market,
        "market_timeframes",
        &["1m", "5m", "15m", "1h", "4h", "1d"],
    ));
    let reply_text = if command == "keyboard_source_timeframe" {
        phrase(preferences.language, "Choose timeframe")
    } else {
        phrase(preferences.language, "Choose pair")
    };
    Ok(ui_settings_preview(
        command,
        "telegram.keyboard_settings",
        params,
        reply_text.to_string(),
    ))
}

async fn keyboard_source_tab_step(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    flow: Value,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let mut params = ui_settings_params(&preferences);
    params["keyboard_source_flow"] = flow;
    Ok(ui_settings_preview(
        "keyboard_source_tab",
        "telegram.keyboard_settings",
        params,
        phrase(preferences.language, "Choose start tab").to_string(),
    ))
}

fn settings_string_array(params: &Value, key: &str, fallback: &[&str]) -> Vec<String> {
    let values = params
        .get(key)
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .filter_map(Value::as_str)
        .filter_map(|value| optional_trimmed_owned(Some(value)))
        .collect::<Vec<_>>();
    if values.is_empty() {
        fallback.iter().map(|value| value.to_string()).collect()
    } else {
        values
    }
}

fn keyboard_binding_from_flow(flow: &Value) -> Value {
    json!({
        "kind": flow.get("kind").and_then(Value::as_str).unwrap_or("chart"),
        "script_id": flow.get("script_id").cloned().unwrap_or(Value::Null),
        "strategy_name": flow.get("strategy_name").cloned().unwrap_or(Value::Null),
        "bot_id": flow.get("bot_id").cloned().unwrap_or(Value::Null),
        "bot_label": flow.get("bot_label").cloned().unwrap_or(Value::Null),
        "symbol": flow.get("symbol").cloned().unwrap_or(Value::Null),
        "timeframe": flow.get("timeframe").cloned().unwrap_or(Value::Null),
        "tab": flow.get("tab").and_then(Value::as_str).unwrap_or("chart"),
    })
}

fn keyboard_binding_label(flow: &Value) -> String {
    let kind = flow.get("kind").and_then(Value::as_str).unwrap_or("chart");
    let tab = title_case_tab(flow.get("tab").and_then(Value::as_str).unwrap_or("chart"));
    let label = match kind {
        "strategy" => {
            let name = flow
                .get("strategy_name")
                .and_then(Value::as_str)
                .unwrap_or("Strategy");
            let symbol = flow.get("symbol").and_then(Value::as_str).unwrap_or("-");
            let timeframe = flow.get("timeframe").and_then(Value::as_str).unwrap_or("-");
            format!("{name} - {symbol} {timeframe} - {tab}")
        }
        "bot" => {
            let label = flow
                .get("bot_label")
                .and_then(Value::as_str)
                .unwrap_or("Bot");
            format!("{label} - {tab}")
        }
        _ => {
            let symbol = flow
                .get("symbol")
                .and_then(Value::as_str)
                .unwrap_or("BTCUSDT");
            let timeframe = flow
                .get("timeframe")
                .and_then(Value::as_str)
                .unwrap_or("1m");
            format!("Chart - {symbol} {timeframe} - {tab}")
        }
    };
    truncate_text(&label, 36)
}

fn bot_source_label(bot: &Value) -> String {
    let symbol = str_value(bot.get("symbol")).unwrap_or("-");
    let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
    let strategy = str_value(bot.get("strategy_name"))
        .or_else(|| str_value(bot.pointer("/config/script_name")))
        .unwrap_or("Bot");
    truncate_text(&format!("{symbol} {timeframe} - {strategy}"), 40)
}

fn keyboard_item_binding_source(item: &TelegramReplyKeyboardItemPreference) -> Option<String> {
    let binding = item.binding.as_ref()?;
    let kind = binding.get("kind").and_then(Value::as_str)?;
    let tab = title_case_tab(
        binding
            .get("tab")
            .and_then(Value::as_str)
            .unwrap_or("chart"),
    );
    match kind {
        "strategy" => {
            let name = binding
                .get("strategy_name")
                .and_then(Value::as_str)
                .unwrap_or("Strategy");
            let symbol = binding.get("symbol").and_then(Value::as_str).unwrap_or("-");
            let timeframe = binding
                .get("timeframe")
                .and_then(Value::as_str)
                .unwrap_or("-");
            Some(format!("Strategy: {name} - {symbol} {timeframe} - {tab}"))
        }
        "bot" => {
            let label = binding
                .get("bot_label")
                .and_then(Value::as_str)
                .unwrap_or("Bot");
            Some(format!("Bot: {label} - {tab}"))
        }
        "chart" => {
            let symbol = binding
                .get("symbol")
                .and_then(Value::as_str)
                .unwrap_or("BTCUSDT");
            let timeframe = binding
                .get("timeframe")
                .and_then(Value::as_str)
                .unwrap_or("1m");
            Some(format!("Chart: {symbol} {timeframe} - {tab}"))
        }
        _ => None,
    }
}

fn title_case_tab(tab: &str) -> &'static str {
    match tab {
        "details" => "Details",
        "trades" => "Trades",
        "params" => "Params",
        "test" | "backtest" => "Test",
        "price" => "Price",
        "quote" => "Quote",
        "24h" | "ticker" => "24h",
        _ => "Chart",
    }
}

fn keyboard_settings_preview_from_preferences(
    preferences: TelegramUiPreferences,
) -> TelegramControlCommandPreview {
    let mut params = ui_settings_params(&preferences);
    params["keyboard_selected"] = json!([]);
    params["reply_keyboard_refresh"] = json!(true);
    ui_settings_preview(
        "keyboard_settings",
        "telegram.keyboard_settings",
        params,
        render_keyboard_settings_result(&preferences),
    )
}

fn ui_settings_preview_with_ops(
    command: &str,
    capability_id: &str,
    params: Value,
    reply_text: String,
    ops: OpsExecuteResponse,
) -> TelegramControlCommandPreview {
    TelegramControlCommandPreview {
        command: command.to_string(),
        status: ops.status.clone(),
        capability_id: Some(capability_id.to_string()),
        reply_text,
        buttons: response_buttons(command, &params, &ops),
        params,
        photo: None,
        ops: Some(ops),
    }
}

async fn keyboard_button_edit_preview(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
    source_picker: bool,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    keyboard_button_edit_preview_from_preferences(preferences, key, source_picker)
}

fn keyboard_button_edit_preview_from_preferences(
    preferences: TelegramUiPreferences,
    key: &str,
    source_picker: bool,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(item) = preferences
        .reply_keyboard
        .items
        .iter()
        .find(|item| item.callback_key == key)
    else {
        return Ok(static_settings_preview(
            "keyboard_button_edit",
            "invalid_params",
            "Unknown keyboard button.",
        ));
    };
    let source = reply_keyboard_option_by_callback(&item.callback_key)
        .map(|option| option.label.to_string())
        .or_else(|| keyboard_item_binding_source(item))
        .unwrap_or_else(|| item.label.clone());
    let mut params = ui_settings_params(&preferences);
    params["keyboard_edit_key"] = json!(item.callback_key);
    params["keyboard_edit_label"] = json!(item.label.clone());
    params["keyboard_edit_source"] = json!(source);
    params["keyboard_source_picker"] = json!(source_picker);
    Ok(ui_settings_preview(
        "keyboard_button_edit",
        "telegram.keyboard_settings",
        params,
        render_keyboard_button_edit_result(
            preferences.language,
            &item.label,
            &source,
            source_picker,
        ),
    ))
}

pub(super) async fn execute_icon_settings_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(ui_settings_preview(
        "icon_settings",
        "telegram.icon_settings",
        ui_settings_params(&preferences),
        render_icon_settings_result(&preferences),
    ))
}

pub(super) async fn execute_icon_picker_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
    group: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(option) = icon_option_by_callback(key) else {
        return Ok(static_settings_preview(
            "icon_settings",
            "invalid_params",
            "Unknown Telegram icon setting.",
        ));
    };
    let group = icon_palette_group_by_callback(group)
        .or_else(|| icon_palette_group_by_callback(option.default_group))
        .map(|group| group.callback_key)
        .unwrap_or("checks");
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let mut params = ui_settings_params(&preferences);
    params["icon_key"] = json!(option.callback_key);
    params["icon_group"] = json!(group);
    params["icon_value"] = json!(preferences.icons.icon(option.key));
    Ok(ui_settings_preview(
        "icon_picker",
        "telegram.icon_settings",
        params,
        render_icon_picker_result(&preferences, option.callback_key, group),
    ))
}

pub(super) async fn execute_icon_set_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
    icon: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = save_icon_preference(state, user_id, chat_id, key, icon).await?;
    let Some(option) = icon_option_by_callback(key) else {
        return Ok(static_settings_preview(
            "icon_settings",
            "invalid_params",
            "Unknown Telegram icon setting.",
        ));
    };
    let mut params = ui_settings_params(&preferences);
    params["icon_key"] = json!(option.callback_key);
    let group = icon_palette_group_for_item_callback(icon)
        .map(|group| group.callback_key)
        .unwrap_or(option.default_group);
    params["icon_group"] = json!(group);
    params["icon_value"] = json!(preferences.icons.icon(option.key));
    Ok(ui_settings_preview(
        "icon_picker",
        "telegram.icon_settings",
        params,
        render_icon_picker_result(&preferences, option.callback_key, group),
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
    let mut params = ui_settings_params(&preferences);
    params["reply_keyboard_refresh"] = json!(true);
    Ok(ui_settings_preview(
        "language_settings",
        "telegram.language_settings",
        params,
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
    chat_id: &str,
    limit: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let limit = limit.clamp(1, 30);
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let runs = state
        .ai_gateway_run_repo()
        .list_recent_for_user(user_id, limit, None, None, None, Some("telegram"))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let mut params = ui_settings_params(&preferences);
    params["limit"] = json!(limit);
    let ops = settings_ops("system.ai_usage", json!({ "runs": runs.len() }));
    Ok(TelegramControlCommandPreview {
        command: "ai_history".to_string(),
        status: "succeeded".to_string(),
        capability_id: Some("system.ai_usage".to_string()),
        reply_text: render_ai_history_result(&runs, &preferences),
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
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(notification_settings_preview(
        &settings,
        chat_id,
        None,
        "succeeded",
        &preferences,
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
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(notification_settings_preview(
        &settings,
        chat_id,
        Some("Telegram notifications now use this chat.".to_string()),
        "succeeded",
        &preferences,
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
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(notification_settings_preview(
        &settings,
        chat_id,
        Some(format!("{label} updated.")),
        "succeeded",
        &preferences,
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
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(notification_settings_preview(
        &settings,
        chat_id,
        Some("Notification spam guard updated.".to_string()),
        "notification_frequency",
        &preferences,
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
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(notification_settings_preview(
        &settings,
        chat_id,
        Some(notice),
        status,
        &preferences,
    ))
}

fn display_settings_preview(
    preferences: TelegramDisplayPreferences,
    ui_preferences: &TelegramUiPreferences,
    render: impl FnOnce(&TelegramDisplayPreferences, &TelegramUiPreferences) -> String,
    command: &str,
) -> TelegramControlCommandPreview {
    let params = display_settings_params(&preferences, ui_preferences);
    let ops = settings_ops("telegram.display_settings", json!({}));
    TelegramControlCommandPreview {
        command: command.to_string(),
        status: "succeeded".to_string(),
        capability_id: None,
        reply_text: render(&preferences, ui_preferences),
        buttons: response_buttons("display_settings", &params, &ops),
        params,
        photo: None,
        ops: None,
    }
}

fn display_settings_params(
    preferences: &TelegramDisplayPreferences,
    ui_preferences: &TelegramUiPreferences,
) -> Value {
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
    let mut params = json!({ "display_modes": Value::Object(modes) });
    params["language"] = json!(ui_preferences.language.as_str());
    params[super::formatting::TELEGRAM_UI_KEY] = ui_preferences_payload(ui_preferences);
    params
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
    let mut params = ui_preferences_payload(preferences);
    params[super::formatting::TELEGRAM_UI_KEY] = params.clone();
    params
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
    preferences: &TelegramUiPreferences,
) -> TelegramControlCommandPreview {
    let mut params = notification_settings_params(settings, chat_id);
    params["language"] = json!(preferences.language.as_str());
    params[super::formatting::TELEGRAM_UI_KEY] = ui_preferences_payload(preferences);
    let ops = settings_ops(
        "telegram.notifications",
        json!({ "notice": notice.as_deref() }),
    );
    TelegramControlCommandPreview {
        command: "notification_settings".to_string(),
        status: status.to_string(),
        capability_id: None,
        reply_text: render_notification_settings_result(
            settings,
            chat_id,
            notice.as_deref(),
            preferences.language,
            preferences.hints_enabled,
        ),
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
