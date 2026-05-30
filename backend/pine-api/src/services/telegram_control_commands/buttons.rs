use serde_json::Value;

use crate::delivery::{DeliveryButton, DeliveryButtonLayoutHint};
use crate::services::ops::OpsExecuteResponse;
use crate::services::telegram_control::display_preferences::{
    TelegramDisplayMode, DISPLAY_SCREEN_OPTIONS,
};
use crate::services::telegram_control::i18n::{
    icon_group_label, icon_option_label, language_from_params, on_off as localized_on_off, phrase,
    reply_keyboard_label, t, TextKey,
};
use crate::services::telegram_control::ui_preferences::{
    TelegramChartTheme, TelegramLanguage, TelegramNumberFormat, TelegramPercentPrecision,
    TelegramPercentStyle, TelegramTimeZoneMode, CLEANUP_OPTIONS, ICON_OPTIONS, ICON_PALETTE_GROUPS,
    PAGINATION_LIST_OPTIONS, PERCENT_ENTITY_OPTIONS, REPLY_KEYBOARD_OPTIONS, UNIT_CURRENCY,
    UNIT_DURATION, UNIT_LARGE_NUMBER, UNIT_POSITION,
};

use super::formatting::TelegramFormatContext;
use super::helpers::{
    color_name_for_hex, color_value_hex_and_alpha, color_value_to_rgba, is_uuid,
    merged_strategy_params, str_value,
};
use super::types::ParamAdjustDirection;

const DEFAULT_CHART_SYMBOLS: &[&str] = &[
    "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT",
];
const DEFAULT_CHART_TIMEFRAMES: &[&str] = &["5m", "15m", "1h", "4h", "1d", "1w"];
const MAX_STRATEGY_PARAM_BUTTONS: usize = 30;

#[path = "buttons/navigation.rs"]
mod navigation;
#[path = "buttons/settings.rs"]
mod settings;
#[path = "buttons/strategy.rs"]
mod strategy;

use navigation::*;
use settings::*;
pub(super) use strategy::*;
pub(super) fn confirmation_buttons(response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
    str_value(response.result.get("confirmation_token"))
        .map(|token| {
            vec![
                callback_button("Confirm", format!("ops_confirm:{token}")),
                callback_button("Cancel", format!("ops_cancel:{token}")),
            ]
        })
        .unwrap_or_default()
}

pub(super) fn response_buttons(
    command: &str,
    params: &Value,
    response: &OpsExecuteResponse,
) -> Vec<DeliveryButton> {
    if response.status == "confirmation_required" {
        return confirmation_buttons(response);
    }
    match command {
        "menu" => menu_buttons(),
        "help" => Vec::new(),
        "bots" => vec![
            bot_list_buttons(response),
            vec![callback_button("Create new bot", "tgctl:bnew:10:0")],
        ]
        .concat(),
        "bot_create_strategies" => bot_create_strategy_list_buttons(params, response),
        "strategies" => strategy_list_buttons(params, response),
        "strategy_import_text" => strategy_import_text_buttons(params),
        "strategy_import_file" => strategy_import_file_buttons(),
        "status" => id_param(params, "script_id")
            .map(|script_id| {
                let symbol = str_value(params.get("symbol")).unwrap_or("");
                let timeframe = str_value(params.get("timeframe")).unwrap_or("");
                let fmt = TelegramFormatContext::from_values(params, Some(&response.result));
                strategy_nav_buttons(script_id, symbol, timeframe, "Details", &fmt)
            })
            .unwrap_or_else(menu_buttons),
        "chart" => strategy_chart_buttons(params, response),
        "market_chart" => market_chart_buttons(params, response),
        "chart_market" => strategy_chart_market_buttons(params, response),
        "chart_market_settings" => strategy_chart_market_settings_root_buttons(params),
        "settings_about" => vec![callback_button(
            t(language_from_params(params), TextKey::Back),
            "tgctl:mset",
        )],
        "settings_group" => settings_group_buttons(params),
        "chart_market_pairs" | "chart_market_edit" => strategy_chart_market_pairs_buttons(params),
        "chart_market_timeframes" => strategy_chart_market_timeframe_buttons(params),
        "display_settings" => display_settings_buttons(params),
        "pagination_settings" => pagination_settings_buttons(params),
        "chart_theme_settings" => chart_theme_settings_buttons(params),
        "cleanup_settings" => cleanup_settings_buttons(params),
        "keyboard_settings" => keyboard_settings_buttons(params),
        "keyboard_button_edit" => keyboard_button_edit_buttons(params),
        "keyboard_add_sources" => keyboard_add_source_buttons(params),
        "keyboard_source_categories" => keyboard_source_category_buttons(params),
        "keyboard_source_base" => keyboard_source_base_buttons(params),
        "keyboard_source_strategy" => keyboard_source_strategy_buttons(params, response),
        "keyboard_source_bot" => keyboard_source_bot_buttons(params, response),
        "keyboard_source_pair" => keyboard_source_pair_buttons(params),
        "keyboard_source_timeframe" => keyboard_source_timeframe_buttons(params),
        "keyboard_source_tab" => keyboard_source_tab_buttons(params),
        "icon_settings" => icon_settings_buttons(params),
        "icon_picker" => icon_picker_buttons(params),
        "time_settings" => time_settings_buttons(params),
        "language_settings" => language_settings_buttons(params),
        "number_format_settings" => number_format_settings_buttons(params),
        "percent_settings" => percent_settings_buttons(params),
        "units_settings" => units_settings_buttons(params),
        "ai_preferences" => ai_preferences_buttons(params),
        "voice_settings" => voice_settings_buttons(params),
        "notification_settings" => notification_settings_buttons(params),
        "ai_history" => stats_nav_buttons(params, "AI"),
        "params" | "bot_create_params" => strategy_params_buttons(params, response),
        "params_options" => strategy_param_options_buttons(params, response),
        "backtest_settings" => strategy_backtest_settings_buttons(params),
        "trades" => strategy_trades_buttons(params),
        "optimizer" | "market" | "explain" => strategy_cockpit_buttons(params),
        "scan_status" => id_param(params, "script_id")
            .map(|script_id| {
                vec![
                    callback_button("Refresh", format!("tgctl:scan:{script_id}")),
                    callback_button("Run", format!("tgctl:scanrun:{script_id}")),
                    callback_button("Details", format!("tgctl:status:{script_id}")),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "scan_run" => id_param(params, "script_id")
            .map(|script_id| {
                vec![callback_button(
                    "Scan status",
                    format!("tgctl:scan:{script_id}"),
                )]
            })
            .unwrap_or_else(menu_buttons),
        "bot_chart" | "bot_details" | "bot_params" | "bot_trades" | "bot_status" | "bot_start"
        | "bot_stop" => bot_cockpit_buttons(command, params),
        "stats_root" => stats_nav_buttons(params, "Stats"),
        "stats" => stats_nav_buttons(params, "Overview"),
        "risk" => stats_nav_buttons(params, "Risk"),
        "price" => market_nav_buttons(params, "Price"),
        "quote" => market_nav_buttons(params, "Quote"),
        "ticker" => market_nav_buttons(params, "24h"),
        _ => menu_buttons(),
    }
}
