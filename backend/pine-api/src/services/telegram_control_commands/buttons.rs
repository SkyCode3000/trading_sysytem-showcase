use serde_json::Value;

use crate::delivery::DeliveryButton;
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
        "settings_group" => settings_group_buttons(params),
        "chart_market_pairs" | "chart_market_edit" => strategy_chart_market_pairs_buttons(params),
        "chart_market_timeframes" => strategy_chart_market_timeframe_buttons(params),
        "display_settings" => display_settings_buttons(params),
        "pagination_settings" => pagination_settings_buttons(params),
        "chart_theme_settings" => chart_theme_settings_buttons(params),
        "cleanup_settings" => cleanup_settings_buttons(params),
        "keyboard_settings" => keyboard_settings_buttons(params),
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

fn bot_cockpit_buttons(command: &str, params: &Value) -> Vec<DeliveryButton> {
    let Some(bot_id) = id_param(params, "bot_id") else {
        return menu_buttons();
    };
    let page = int_param(params, "page", 0).max(0);
    let total_pages = int_param(params, "total_pages", 1).max(1);
    let fmt = TelegramFormatContext::from_value(params);
    let mut buttons = Vec::new();
    if command == "bot_trades" {
        if page > 0 {
            buttons.push(callback_button(
                "Prev",
                format!("tgctl:btr:{bot_id}:{}", page - 1),
            ));
        }
        if page + 1 < total_pages {
            buttons.push(callback_button(
                "Next",
                format!("tgctl:btr:{bot_id}:{}", page + 1),
            ));
        }
    }
    buttons.push(bot_toggle_button(bot_id, params));
    buttons.extend(bot_nav_buttons(bot_id, bot_nav_current(command), &fmt));
    buttons.push(bot_refresh_button(command, bot_id, page));
    buttons
}

fn bot_nav_current(command: &str) -> &'static str {
    match command {
        "bot_params" => "Params",
        "bot_trades" => "Fill",
        "bot_details" | "bot_status" | "bot_chart" | "bot_start" | "bot_stop" => "Status",
        _ => "",
    }
}

fn bot_nav_buttons(
    bot_id: &str,
    current: &str,
    fmt: &TelegramFormatContext,
) -> Vec<DeliveryButton> {
    vec![
        callback_button(
            current_page_label_with_icon(fmt, "Status", current == "Status"),
            format!("tgctl:bdet:{bot_id}"),
        ),
        callback_button(
            current_page_label_with_icon(fmt, "Params", current == "Params"),
            format!("tgctl:bparams:{bot_id}"),
        ),
        callback_button(
            current_page_label_with_icon(fmt, "Fill", current == "Fill"),
            format!("tgctl:btr:{bot_id}:0"),
        ),
    ]
}

fn bot_refresh_button(command: &str, bot_id: &str, page: i64) -> DeliveryButton {
    match command {
        "bot_params" => callback_button("Refresh", format!("tgctl:bparams:{bot_id}")),
        "bot_trades" => callback_button("Refresh", format!("tgctl:btr:{bot_id}:{page}")),
        _ => callback_button("Refresh", format!("tgctl:bdet:{bot_id}")),
    }
}

fn bot_toggle_button(bot_id: &str, params: &Value) -> DeliveryButton {
    let fmt = TelegramFormatContext::from_value(params);
    let status = str_value(params.get("bot_status"))
        .unwrap_or("stopped")
        .to_ascii_lowercase();
    if matches!(status.as_str(), "running" | "starting" | "stopping") {
        callback_button(
            format!("{} Stop Bot", fmt.status_icon("error")),
            format!("tgctl:bstop:{bot_id}"),
        )
    } else {
        callback_button(
            format!("{} Start Bot", fmt.status_icon("running")),
            format!("tgctl:bstart:{bot_id}"),
        )
    }
}

fn menu_buttons() -> Vec<DeliveryButton> {
    vec![
        callback_button("Strategies", "tgctl:mnav:strategies:10"),
        callback_button("Bots", "tgctl:mnav:bots:10"),
        callback_button("Chart", "tgctl:mnav:mchart"),
        callback_button("Stats", "tgctl:mnav:stats"),
        callback_button("Settings", "tgctl:mnav:mset"),
    ]
}

fn stats_nav_buttons(params: &Value, current: &str) -> Vec<DeliveryButton> {
    let fmt = TelegramFormatContext::from_value(params);
    vec![
        callback_button(
            current_page_label_with_icon(&fmt, "Stats", current == "Stats"),
            "tgctl:stats",
        ),
        callback_button(
            current_page_label_with_icon(&fmt, "Overview", current == "Overview"),
            "tgctl:stov",
        ),
        callback_button(
            current_page_label_with_icon(&fmt, "Risk", current == "Risk"),
            "tgctl:risk",
        ),
        callback_button(
            current_page_label_with_icon(&fmt, "AI", current == "AI"),
            "tgctl:aihist:10",
        ),
    ]
}

fn strategy_open_buttons(response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
    let offset = strategy_offset(response);
    response
        .result
        .get("strategies")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .take(strategy_page_size(response))
        .enumerate()
        .filter_map(|(index, strategy)| {
            let display_index = offset + index as i64 + 1;
            str_value(strategy.get("id"))
                .filter(|id| is_uuid(id))
                .map(|id| {
                    callback_button(
                        strategy_open_label(display_index, strategy),
                        format!("tgctl:chart:{id}"),
                    )
                })
        })
        .collect()
}

fn bot_list_buttons(response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
    let page_size = bot_page_size(response);
    response
        .result
        .get("bots")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .take(page_size)
        .enumerate()
        .filter_map(|(index, bot)| {
            str_value(bot.get("id")).filter(|id| is_uuid(id)).map(|id| {
                callback_button(bot_open_label(index + 1, bot), format!("tgctl:bdet:{id}"))
            })
        })
        .collect()
}

fn bot_page_size(response: &OpsExecuteResponse) -> usize {
    response
        .result
        .get("page_size")
        .and_then(Value::as_u64)
        .unwrap_or(10)
        .clamp(1, 50) as usize
}

fn bot_open_label(_index: usize, bot: &Value) -> String {
    let symbol = str_value(bot.get("symbol")).unwrap_or("-");
    let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
    let strategy = str_value(bot.get("strategy_name"))
        .or_else(|| str_value(bot.pointer("/config/script_name")))
        .unwrap_or("Strategy");
    truncate_button_label(&format!("{symbol} {timeframe} - {strategy}"), 40)
}

fn strategy_list_buttons(params: &Value, response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
    let page_size = strategy_page_size(response);
    let offset = int_param(params, "offset", 0).max(0);
    let has_prev = offset > 0;
    let has_next = response
        .result
        .get("strategies")
        .and_then(Value::as_array)
        .is_some_and(|items| items.len() > page_size);
    let mut buttons = vec![
        callback_button("Import text", "tgctl:imptxt"),
        callback_button("Import file", "tgctl:impfile"),
    ];
    buttons.extend(strategy_open_buttons(response));
    if has_prev {
        let prev = offset.saturating_sub(page_size as i64);
        buttons.push(callback_button(
            "Prev",
            format!("tgctl:strategies:{page_size}:{prev}"),
        ));
    }
    if has_next {
        let next = offset + page_size as i64;
        buttons.push(callback_button(
            "Next",
            format!("tgctl:strategies:{page_size}:{next}"),
        ));
    }
    buttons
}

fn strategy_import_text_buttons(params: &Value) -> Vec<DeliveryButton> {
    let chunks = params
        .pointer("/pending_input/chunks")
        .and_then(Value::as_array)
        .map(Vec::len)
        .unwrap_or_default();
    let mut buttons = Vec::new();
    if chunks > 0 {
        buttons.push(callback_button("Compile", "tgctl:impgo"));
    }
    buttons.push(callback_button("Cancel", "tgctl:cancel"));
    buttons
}

fn strategy_import_file_buttons() -> Vec<DeliveryButton> {
    vec![callback_button("Cancel", "tgctl:cancel")]
}

fn bot_create_strategy_list_buttons(
    params: &Value,
    response: &OpsExecuteResponse,
) -> Vec<DeliveryButton> {
    let page_size = strategy_page_size(response);
    let offset = int_param(params, "offset", 0).max(0);
    let mut buttons = response
        .result
        .get("strategies")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .take(page_size)
        .enumerate()
        .filter_map(|(index, strategy)| {
            let display_index = offset + index as i64 + 1;
            str_value(strategy.get("id"))
                .filter(|id| is_uuid(id))
                .map(|id| {
                    callback_button(
                        strategy_open_label(display_index, strategy),
                        format!("tgctl:bnewp:{id}"),
                    )
                })
        })
        .collect::<Vec<_>>();
    if offset > 0 {
        let prev = offset.saturating_sub(page_size as i64);
        buttons.push(callback_button(
            "Prev",
            format!("tgctl:bnew:{page_size}:{prev}"),
        ));
    }
    if response
        .result
        .get("strategies")
        .and_then(Value::as_array)
        .is_some_and(|items| items.len() > page_size)
    {
        let next = offset + page_size as i64;
        buttons.push(callback_button(
            "Next",
            format!("tgctl:bnew:{page_size}:{next}"),
        ));
    }
    buttons
}

fn strategy_page_size(response: &OpsExecuteResponse) -> usize {
    response
        .result
        .get("page_size")
        .and_then(Value::as_u64)
        .unwrap_or(10)
        .clamp(1, 25) as usize
}

fn strategy_offset(response: &OpsExecuteResponse) -> i64 {
    response
        .result
        .get("offset")
        .and_then(Value::as_i64)
        .unwrap_or(0)
        .max(0)
}

fn strategy_open_label(index: i64, strategy: &Value) -> String {
    let name = str_value(strategy.get("name")).unwrap_or("Strategy");
    truncate_button_label(&format!("{index}. {name}"), 40)
}

fn truncate_button_label(value: &str, max_chars: usize) -> String {
    let mut chars = value.chars();
    let prefix = chars.by_ref().take(max_chars).collect::<String>();
    if chars.next().is_some() {
        format!("{prefix}...")
    } else {
        prefix
    }
}

fn strategy_nav_buttons(
    script_id: &str,
    symbol: &str,
    timeframe: &str,
    current: &str,
    fmt: &TelegramFormatContext,
) -> Vec<DeliveryButton> {
    vec![
        callback_button(
            current_page_label_with_icon(fmt, "Chart", current == "Chart"),
            chart_callback(script_id, symbol, timeframe),
        ),
        callback_button(
            current_page_label_with_icon(fmt, "Details", current == "Details"),
            status_callback(script_id, symbol, timeframe),
        ),
        callback_button(
            current_page_label_with_icon(fmt, "Trades", current == "Trades"),
            trades_callback(script_id, symbol, timeframe),
        ),
        callback_button(
            current_page_label_with_icon(fmt, "Params", current == "Params"),
            params_callback(script_id, symbol, timeframe),
        ),
        callback_button(
            current_page_label_with_icon(fmt, "Test", current == "Backtest"),
            backtest_callback(script_id, symbol, timeframe),
        ),
    ]
}

fn strategy_chart_buttons(params: &Value, response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
    let Some(script_id) = id_param(params, "script_id") else {
        return menu_buttons();
    };
    let current_symbol = str_value(params.get("symbol")).unwrap_or("");
    let current_timeframe = str_value(params.get("timeframe")).unwrap_or("");
    let fmt = TelegramFormatContext::from_values(params, Some(&response.result));
    let mut buttons = Vec::new();
    buttons.extend(
        chart_symbols_for_params(params, response)
            .into_iter()
            .take(6)
            .map(|symbol| {
                let label = selected_symbol_label(&fmt, &symbol, current_symbol);
                callback_button(label, chart_callback(script_id, &symbol, current_timeframe))
            }),
    );
    buttons.extend(
        chart_timeframes_for_params(params, response)
            .into_iter()
            .take(6)
            .map(|timeframe| {
                let label = selected_timeframe_label(&fmt, &timeframe, current_timeframe);
                callback_button(label, chart_callback(script_id, current_symbol, &timeframe))
            }),
    );
    buttons.extend(strategy_nav_buttons(
        script_id,
        current_symbol,
        current_timeframe,
        "Chart",
        &fmt,
    ));
    buttons
}

fn market_chart_buttons(params: &Value, response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
    let current_symbol = str_value(params.get("symbol")).unwrap_or("BTCUSDT");
    let current_timeframe = str_value(params.get("timeframe")).unwrap_or("1h");
    let fmt = TelegramFormatContext::from_values(params, Some(&response.result));
    let mut buttons = Vec::new();
    buttons.extend(
        chart_symbols_for_params(params, response)
            .into_iter()
            .take(6)
            .map(|symbol| {
                let label = selected_symbol_label(&fmt, &symbol, current_symbol);
                callback_button(label, market_chart_callback(&symbol, current_timeframe))
            }),
    );
    buttons.extend(
        chart_timeframes_for_params(params, response)
            .into_iter()
            .take(6)
            .map(|timeframe| {
                let label = selected_timeframe_label(&fmt, &timeframe, current_timeframe);
                callback_button(label, market_chart_callback(current_symbol, &timeframe))
            }),
    );
    buttons.extend(market_nav_buttons(params, "Chart"));
    buttons
}

fn market_nav_buttons(params: &Value, current: &str) -> Vec<DeliveryButton> {
    let symbol = str_value(params.get("symbol")).unwrap_or("BTCUSDT");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("1h");
    let fmt = TelegramFormatContext::from_value(params);
    vec![
        callback_button(
            current_page_label_with_icon(&fmt, "Chart", current == "Chart"),
            market_chart_callback(symbol, timeframe),
        ),
        callback_button(
            current_page_label_with_icon(&fmt, "Price", current == "Price"),
            format!("tgctl:price:{symbol}"),
        ),
        callback_button(
            current_page_label_with_icon(&fmt, "Quote", current == "Quote"),
            format!("tgctl:quote:{symbol}"),
        ),
        callback_button(
            current_page_label_with_icon(&fmt, "24h", current == "24h"),
            format!("tgctl:ticker:{symbol}"),
        ),
    ]
}

fn strategy_chart_market_buttons(
    params: &Value,
    response: &OpsExecuteResponse,
) -> Vec<DeliveryButton> {
    let Some(script_id) = id_param(params, "script_id") else {
        return menu_buttons();
    };
    let current_symbol = str_value(params.get("symbol")).unwrap_or("");
    let current_timeframe = str_value(params.get("timeframe")).unwrap_or("");
    let fmt = TelegramFormatContext::from_values(params, Some(&response.result));
    let mut buttons = Vec::new();
    buttons.extend(
        chart_symbols_for_params(params, response)
            .into_iter()
            .take(12)
            .map(|symbol| {
                let label = selected_symbol_label(&fmt, &symbol, current_symbol);
                callback_button(label, chart_callback(script_id, &symbol, current_timeframe))
            }),
    );
    buttons.extend(
        chart_timeframes_for_params(params, response)
            .into_iter()
            .take(12)
            .map(|timeframe| {
                let label = selected_timeframe_label(&fmt, &timeframe, current_timeframe);
                callback_button(label, chart_callback(script_id, current_symbol, &timeframe))
            }),
    );
    buttons.extend([
        callback_button("Settings", "tgctl:mset"),
        callback_button(
            "Back",
            chart_callback(script_id, current_symbol, current_timeframe),
        ),
    ]);
    buttons.extend(strategy_nav_buttons(
        script_id,
        current_symbol,
        current_timeframe,
        "Chart",
        &fmt,
    ));
    buttons
}

fn strategy_chart_market_settings_root_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    vec![
        callback_button(t(language, TextKey::Language), "tgctl:mnav:langset"),
        callback_button(t(language, TextKey::Interface), "tgctl:sg:interface"),
        callback_button(t(language, TextKey::Market), "tgctl:sg:market"),
        callback_button(t(language, TextKey::Formats), "tgctl:sg:formats"),
        callback_button(t(language, TextKey::Automation), "tgctl:sg:automation"),
    ]
}

fn settings_group_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let group = str_value(params.get("settings_group")).unwrap_or("");
    let mut buttons = match group {
        "interface" => vec![
            callback_button(t(language, TextKey::DisplayMode), "tgctl:mnav:dset"),
            callback_button(t(language, TextKey::ChartTheme), "tgctl:mnav:ctheme"),
            callback_button(t(language, TextKey::Keyboard), "tgctl:mnav:kset"),
            callback_button(t(language, TextKey::Icons), "tgctl:mnav:iset"),
            callback_button(t(language, TextKey::Time), "tgctl:mnav:tzset"),
            callback_button(t(language, TextKey::Pagination), "tgctl:mnav:pgset"),
        ],
        "market" => vec![
            callback_button(t(language, TextKey::TradingPairs), "tgctl:msym"),
            callback_button(t(language, TextKey::Timeframes), "tgctl:mtf"),
        ],
        "formats" => vec![
            callback_button(t(language, TextKey::Numbers), "tgctl:mnav:numset"),
            callback_button(t(language, TextKey::Percent), "tgctl:mnav:pctset"),
            callback_button(t(language, TextKey::Units), "tgctl:mnav:unitset"),
        ],
        "automation" => vec![
            callback_button(t(language, TextKey::Notifications), "tgctl:mnav:nset"),
            callback_button(t(language, TextKey::Ai), "tgctl:mnav:aiset"),
            callback_button(t(language, TextKey::Voice), "tgctl:mnav:vset"),
            callback_button(t(language, TextKey::AiHistory), "tgctl:mnav:aihist:10"),
            callback_button(t(language, TextKey::ChatCleanup), "tgctl:mnav:clset"),
        ],
        _ => Vec::new(),
    };
    buttons.push(callback_button(t(language, TextKey::Back), "tgctl:mset"));
    buttons
}

fn display_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let mut buttons = Vec::new();
    let default = display_mode_param(params, "default").unwrap_or(TelegramDisplayMode::Smart);
    buttons.extend(display_mode_setting_buttons(
        language,
        "default",
        t(language, TextKey::Default),
        default,
    ));
    for (screen, label) in DISPLAY_SCREEN_OPTIONS {
        let mode = display_mode_param(params, screen).unwrap_or(TelegramDisplayMode::Smart);
        buttons.extend(display_mode_setting_buttons(
            language,
            screen,
            display_screen_label(language, screen, label),
            mode,
        ));
    }
    buttons.push(callback_button(t(language, TextKey::Back), "tgctl:mset"));
    buttons
}

fn display_mode_setting_buttons(
    language: TelegramLanguage,
    screen: &str,
    label: &str,
    mode: TelegramDisplayMode,
) -> [DeliveryButton; 2] {
    [
        callback_button(label, "tgctl:dset"),
        callback_button(
            display_mode_label(language, mode),
            format!("tgctl:dmode:{screen}:{}", mode.next().as_str()),
        ),
    ]
}

fn display_screen_label(
    language: TelegramLanguage,
    screen: &str,
    fallback: &'static str,
) -> &'static str {
    if language == TelegramLanguage::English {
        return fallback;
    }
    match screen {
        "strategy" => t(language, TextKey::StrategyScreens),
        "bot" => t(language, TextKey::Bots),
        "market" => t(language, TextKey::Market),
        "stats" => t(language, TextKey::Stats),
        "ai" => t(language, TextKey::AiHistory),
        _ => fallback,
    }
}

fn display_mode_label(language: TelegramLanguage, mode: TelegramDisplayMode) -> &'static str {
    match mode {
        TelegramDisplayMode::Card => t(language, TextKey::Card),
        TelegramDisplayMode::Messages => t(language, TextKey::Messages),
        TelegramDisplayMode::Smart => t(language, TextKey::Smart),
    }
}

fn pagination_label(language: TelegramLanguage, key: &str, fallback: &'static str) -> &'static str {
    match key {
        "strategies" => t(language, TextKey::StrategyList),
        "bots" => t(language, TextKey::BotList),
        "bot_trades" => t(language, TextKey::BotTrades),
        "strategy_trades" => t(language, TextKey::StrategyScreens),
        "ai_history" => t(language, TextKey::AiHistory),
        _ => fallback,
    }
}

fn cleanup_label(language: TelegramLanguage, key: &str, fallback: &'static str) -> &'static str {
    match key {
        "input_values" => t(language, TextKey::InputValues),
        "files" => t(language, TextKey::Files),
        "ai_prompts" => t(language, TextKey::AiPrompts),
        "commands" => phrase(language, "Commands"),
        "voice" => t(language, TextKey::Voice),
        _ => fallback,
    }
}

fn percent_entity_label(
    language: TelegramLanguage,
    key: &str,
    fallback: &'static str,
) -> &'static str {
    match key {
        "pnl" => "PnL",
        "winrate" => "Winrate",
        "drawdown" => "Drawdown",
        "commission" => "Commission",
        "tiny" => phrase(language, "Tiny values"),
        _ => fallback,
    }
}

fn pagination_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let (decrease_icon, increase_icon) = numeric_adjust_pair(&fmt);
    let mut buttons = Vec::new();
    for option in PAGINATION_LIST_OPTIONS {
        let current = params
            .get("pagination")
            .and_then(|value| value.get(option.key))
            .and_then(Value::as_i64)
            .unwrap_or(option.default)
            .clamp(option.min, option.max);
        let value = current.to_string();
        let decrease_label = if current <= option.min {
            "Min"
        } else {
            decrease_icon
        };
        let increase_label = if current >= option.max {
            "Max"
        } else {
            increase_icon
        };
        buttons.extend([
            callback_button(
                pagination_label(language, option.key, option.label),
                format!("tgctl:pgedit:{}", option.callback_key),
            ),
            callback_button(
                decrease_label,
                format!("tgctl:pgdec:{}", option.callback_key),
            ),
            callback_button(value, format!("tgctl:pgedit:{}", option.callback_key)),
            callback_button(
                increase_label,
                format!("tgctl:pginc:{}", option.callback_key),
            ),
        ]);
    }
    buttons.push(callback_button(t(language, TextKey::Back), "tgctl:mset"));
    buttons
}

fn chart_theme_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let current = str_value(params.get("chart_theme"))
        .and_then(TelegramChartTheme::parse)
        .unwrap_or(TelegramChartTheme::Dark);
    vec![
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::Dark,
                current == TelegramChartTheme::Dark,
            ),
            "tgctl:ctset:dark",
        ),
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::Light,
                current == TelegramChartTheme::Light,
            ),
            "tgctl:ctset:light",
        ),
        callback_button(t(language, TextKey::Back), "tgctl:mset"),
    ]
}

fn cleanup_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let enabled = params
        .pointer("/cleanup/enabled")
        .and_then(Value::as_bool)
        .unwrap_or(true);
    let mut buttons = Vec::new();
    buttons.extend(setting_pair_buttons(
        t(language, TextKey::Cleanup),
        localized_on_off(language, enabled),
        "tgctl:clset",
        "tgctl:cltog:enabled",
    ));
    for option in CLEANUP_OPTIONS {
        let value = params
            .pointer(&format!("/cleanup/categories/{}", option.key))
            .and_then(Value::as_bool)
            .unwrap_or(option.default);
        buttons.extend(setting_pair_buttons(
            cleanup_label(language, option.key, option.label),
            localized_on_off(language, value),
            "tgctl:clset",
            format!("tgctl:cltog:{}", option.callback_key),
        ));
    }
    buttons.push(callback_button(t(language, TextKey::Back), "tgctl:mset"));
    buttons
}

fn keyboard_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let mut buttons = Vec::new();
    if let Some(items) = params
        .pointer("/reply_keyboard/items")
        .and_then(Value::as_array)
    {
        for item in items {
            let callback_key = str_value(item.get("callback_key")).unwrap_or("");
            if callback_key.is_empty() {
                continue;
            }
            let label = str_value(item.get("label")).unwrap_or("Button");
            let key = str_value(item.get("key")).unwrap_or(label);
            let enabled = item.get("enabled").and_then(Value::as_bool).unwrap_or(true);
            buttons.extend([
                callback_button(
                    current_page_label_with_icon(
                        &fmt,
                        &reply_keyboard_label(language, key, label),
                        enabled,
                    ),
                    format!("tgctl:ktog:{callback_key}"),
                ),
                callback_button("\u{2191}", format!("tgctl:kup:{callback_key}")),
                callback_button("\u{2193}", format!("tgctl:kdown:{callback_key}")),
            ]);
        }
    } else {
        for option in REPLY_KEYBOARD_OPTIONS {
            buttons.extend([
                callback_button(
                    current_page_label_with_icon(
                        &fmt,
                        &reply_keyboard_label(language, option.key, option.label),
                        option.default_enabled,
                    ),
                    format!("tgctl:ktog:{}", option.callback_key),
                ),
                callback_button("\u{2191}", format!("tgctl:kup:{}", option.callback_key)),
                callback_button("\u{2193}", format!("tgctl:kdown:{}", option.callback_key)),
            ]);
        }
    }
    buttons.push(callback_button(t(language, TextKey::Back), "tgctl:mset"));
    buttons
}

fn icon_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let mut buttons = Vec::new();
    for option in ICON_OPTIONS {
        let value = params
            .pointer(&format!("/icons/{}/value", option.key))
            .and_then(Value::as_str)
            .unwrap_or(option.default);
        let callback = format!(
            "tgctl:icpick:{}:{}",
            option.callback_key, option.default_group
        );
        buttons.extend(setting_pair_buttons(
            &icon_option_label(language, option.key, option.label),
            value,
            callback.clone(),
            callback,
        ));
    }
    buttons.push(callback_button(t(language, TextKey::Back), "tgctl:mset"));
    buttons
}

fn icon_picker_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let option_callback = str_value(params.get("icon_key")).unwrap_or("pair");
    let group_callback = str_value(params.get("icon_group")).unwrap_or("checks");
    let current = params
        .get("icon_value")
        .and_then(Value::as_str)
        .unwrap_or("");
    let mut buttons = Vec::new();
    buttons.extend(ICON_PALETTE_GROUPS.iter().map(|group| {
        callback_button(
            current_page_label_with_icon(
                &fmt,
                &icon_group_label(language, group.key, group.label),
                group.callback_key == group_callback,
            ),
            format!("tgctl:icpick:{option_callback}:{}", group.callback_key),
        )
    }));
    let group = ICON_PALETTE_GROUPS
        .iter()
        .find(|group| group.callback_key == group_callback)
        .unwrap_or(&ICON_PALETTE_GROUPS[0]);
    buttons.extend(group.items.iter().map(|item| {
        let label = if item.emoji == current {
            format!("{} {}", fmt.option_selected_icon(), item.emoji)
        } else {
            item.emoji.to_string()
        };
        callback_button(
            label,
            format!("tgctl:icset:{option_callback}:{}", item.callback_key),
        )
    }));
    buttons.push(callback_button(t(language, TextKey::Icons), "tgctl:iset"));
    buttons
}

fn time_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let current = str_value(params.get("time_zone"))
        .and_then(TelegramTimeZoneMode::parse)
        .unwrap_or(TelegramTimeZoneMode::Local);
    vec![
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::LocalTime,
                current == TelegramTimeZoneMode::Local,
            ),
            "tgctl:tzmode:local",
        ),
        callback_button(
            current_page_label_with_icon(&fmt, "UTC", current == TelegramTimeZoneMode::Utc),
            "tgctl:tzmode:utc",
        ),
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::ExchangeTime,
                current == TelegramTimeZoneMode::Exchange,
            ),
            "tgctl:tzmode:exchange",
        ),
        callback_button(t(language, TextKey::Back), "tgctl:mset"),
    ]
}

fn language_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let current = str_value(params.get("language"))
        .and_then(TelegramLanguage::parse)
        .unwrap_or(TelegramLanguage::English);
    vec![
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::English,
                current == TelegramLanguage::English,
            ),
            "tgctl:lang:en",
        ),
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::Russian,
                current == TelegramLanguage::Russian,
            ),
            "tgctl:lang:ru",
        ),
        callback_button(t(language, TextKey::Back), "tgctl:mset"),
    ]
}

fn number_format_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let current = str_value(params.get("number_format"))
        .and_then(TelegramNumberFormat::parse)
        .unwrap_or(TelegramNumberFormat::Smart);
    vec![
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::Full,
                current == TelegramNumberFormat::Full,
            ),
            "tgctl:numfmt:full",
        ),
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::Short,
                current == TelegramNumberFormat::Short,
            ),
            "tgctl:numfmt:short",
        ),
        callback_button(
            current_page_label_with_icon(
                &fmt,
                "Compact RU",
                current == TelegramNumberFormat::CompactRu,
            ),
            "tgctl:numfmt:compact_ru",
        ),
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::Smart,
                current == TelegramNumberFormat::Smart,
            ),
            "tgctl:numfmt:smart",
        ),
        callback_button(t(language, TextKey::Back), "tgctl:mset"),
    ]
}

fn percent_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let mut buttons = Vec::new();
    for option in PERCENT_ENTITY_OPTIONS {
        let style = params
            .pointer(&format!("/percent_formats/{}/style", option.key))
            .and_then(Value::as_str)
            .and_then(TelegramPercentStyle::parse)
            .unwrap_or(option.default_style);
        let precision = params
            .pointer(&format!("/percent_formats/{}/precision", option.key))
            .and_then(Value::as_str)
            .and_then(TelegramPercentPrecision::parse)
            .unwrap_or(option.default_precision);
        buttons.extend(setting_pair_buttons(
            &format!(
                "{} style",
                percent_entity_label(language, option.key, option.label)
            ),
            style.label(),
            "tgctl:pctset",
            format!("tgctl:pctstyle:{}:{}", option.key, style.next().as_str()),
        ));
        buttons.extend(setting_pair_buttons(
            &format!(
                "{} precision",
                percent_entity_label(language, option.key, option.label)
            ),
            &precision.label(),
            "tgctl:pctset",
            format!("tgctl:pctprec:{}:{}", option.key, precision.next().as_str()),
        ));
    }
    buttons.push(callback_button(t(language, TextKey::Back), "tgctl:mset"));
    buttons
}

fn units_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let mut buttons = Vec::new();
    buttons.extend(unit_setting_pair(
        params,
        UNIT_CURRENCY,
        t(language, TextKey::Money),
    ));
    buttons.extend(unit_setting_pair(
        params,
        UNIT_DURATION,
        t(language, TextKey::TimeUnits),
    ));
    buttons.extend(unit_setting_pair(
        params,
        UNIT_LARGE_NUMBER,
        t(language, TextKey::LargeNumbers),
    ));
    buttons.extend(unit_setting_pair(
        params,
        UNIT_POSITION,
        t(language, TextKey::PositionUnits),
    ));
    buttons.push(callback_button(t(language, TextKey::Back), "tgctl:mset"));
    buttons
}

fn unit_setting_pair(params: &Value, key: &str, label: &str) -> [DeliveryButton; 2] {
    let value = params
        .pointer(&format!("/units/{key}/label"))
        .and_then(Value::as_str)
        .unwrap_or("Default");
    let next = params
        .pointer(&format!("/units/{key}/next"))
        .and_then(Value::as_str)
        .unwrap_or_default();
    setting_pair_buttons(
        label,
        value,
        "tgctl:unitset",
        format!("tgctl:unit:{key}:{next}"),
    )
}

fn ai_preferences_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let ai_enabled = bool_path(params, &["settings", "ai_enabled"]);
    let group_read_only = bool_path(params, &["settings", "group_chats_read_only"]);
    let ttl = params
        .pointer("/settings/context_ttl_hours")
        .and_then(Value::as_i64)
        .unwrap_or(24);
    let modes = string_array_path(params, &["settings", "allowed_ai_modes"]);
    let mut buttons = Vec::new();
    buttons.extend(setting_pair_buttons(
        t(language, TextKey::Ai),
        localized_on_off(language, ai_enabled),
        "tgctl:aiset",
        "tgctl:aitog:ai_enabled",
    ));
    buttons.extend(setting_pair_buttons(
        t(language, TextKey::GroupSafety),
        if group_read_only {
            "Read-only"
        } else {
            t(language, TextKey::Confirm)
        },
        "tgctl:aiset",
        "tgctl:aitog:group_read_only",
    ));
    buttons.extend(
        [
            ("Route", "route"),
            ("Answer", "answer"),
            ("Explain", "explain"),
            ("Summarize", "summarize"),
            ("Draft", "draft"),
        ]
        .into_iter()
        .flat_map(|(label, mode)| {
            setting_pair_buttons(
                label,
                localized_on_off(language, modes.iter().any(|value| value == mode)),
                "tgctl:aiset",
                format!("tgctl:aimode:{mode}"),
            )
        }),
    );
    buttons.extend(setting_pair_buttons(
        "Memory",
        &format!("{}h", ttl.max(1)),
        "tgctl:aiset",
        format!("tgctl:cttl:{}", next_context_ttl_hours(ttl)),
    ));
    buttons.extend([
        callback_button(t(language, TextKey::AiHistory), "tgctl:aihist:10"),
        callback_button(t(language, TextKey::Voice), "tgctl:vset"),
        callback_button(t(language, TextKey::Back), "tgctl:mset"),
    ]);
    buttons
}

fn voice_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let voice_enabled = bool_path(params, &["settings", "voice_enabled"]);
    let ai_enabled = bool_path(params, &["settings", "ai_enabled"]);
    let speech_ready = bool_path(params, &["speech", "ready"]);
    let mut buttons = Vec::new();
    buttons.extend(setting_pair_buttons(
        t(language, TextKey::Voice),
        localized_on_off(language, voice_enabled),
        "tgctl:vset",
        "tgctl:vtog:voice_enabled",
    ));
    buttons.extend(setting_pair_buttons(
        t(language, TextKey::AiRouting),
        localized_on_off(language, ai_enabled),
        "tgctl:vset",
        "tgctl:vtog:ai_enabled",
    ));
    buttons.extend(setting_pair_buttons(
        t(language, TextKey::Speech),
        if speech_ready { "Ready" } else { "Not ready" },
        "tgctl:vset",
        "tgctl:vset",
    ));
    buttons.push(callback_button(t(language, TextKey::Back), "tgctl:mset"));
    buttons
}

fn setting_pair_buttons(
    label: &str,
    value: &str,
    label_callback_data: impl Into<String>,
    value_callback_data: impl Into<String>,
) -> [DeliveryButton; 2] {
    let label_callback_data = label_callback_data.into();
    let value_callback_data = value_callback_data.into();
    [
        callback_button(label, label_callback_data),
        callback_button(value, value_callback_data),
    ]
}

fn next_context_ttl_hours(current: i64) -> i64 {
    match current {
        6 => 24,
        24 => 72,
        _ => 6,
    }
}

fn notification_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let telegram_available = bool_path(params, &["channels", "telegram_available"]);
    let telegram_enabled = bool_path(params, &["channels", "telegram_enabled"]);
    let current_chat_id = str_path(params, &["current_chat_id"]).unwrap_or("");
    let telegram_chat_id = str_path(params, &["channels", "telegram_chat_id"]);
    let linked_to_current_chat = telegram_enabled
        && !current_chat_id.is_empty()
        && telegram_chat_id == Some(current_chat_id);

    let mut buttons = Vec::new();
    buttons.extend(notification_setting_buttons(
        "In app",
        localized_on_off(language, bool_path(params, &["channels", "in_app_enabled"])),
        "tgctl:ntog:channel_in_app",
    ));
    if telegram_available {
        let value = if linked_to_current_chat {
            "This chat"
        } else if telegram_enabled && telegram_chat_id.is_some() {
            "Other chat"
        } else {
            "Use this chat"
        };
        buttons.extend(notification_setting_buttons(
            "Telegram",
            value,
            "tgctl:nbind",
        ));
    } else {
        buttons.extend(notification_setting_buttons(
            "Telegram",
            "No bot",
            "tgctl:nset",
        ));
    }
    let dedupe_seconds = params
        .pointer("/frequency/telegram_dedupe_window_seconds")
        .and_then(Value::as_i64)
        .unwrap_or(300) as i32;
    buttons.extend(notification_setting_buttons(
        "Spam guard",
        &notification_frequency_label(dedupe_seconds),
        format!(
            "tgctl:nfreq:{}",
            next_notification_frequency(dedupe_seconds)
        ),
    ));

    buttons.extend(
        [
            (
                "Compile",
                "group_compile",
                bool_path(params, &["groups", "script_compile_enabled"]),
            ),
            (
                "Optimizer",
                "group_optimizer",
                bool_path(params, &["groups", "optimizer_enabled"]),
            ),
            (
                "Bot status",
                "group_bot",
                bool_path(params, &["groups", "bot_status_enabled"]),
            ),
        ]
        .into_iter()
        .flat_map(|(label, key, enabled)| {
            notification_setting_buttons(
                label,
                localized_on_off(language, enabled),
                format!("tgctl:ntog:{key}"),
            )
        }),
    );
    buttons.extend(notification_setting_buttons("Test", "Send", "tgctl:ntest"));
    buttons.push(callback_button(t(language, TextKey::Back), "tgctl:mset"));
    buttons
}

fn notification_setting_buttons(
    label: &str,
    value: &str,
    callback_data: impl Into<String>,
) -> [DeliveryButton; 2] {
    let callback_data = callback_data.into();
    [
        callback_button(label, "tgctl:nset"),
        callback_button(value, callback_data),
    ]
}

fn on_off(value: bool) -> &'static str {
    if value {
        "On"
    } else {
        "Off"
    }
}

fn notification_frequency_label(seconds: i32) -> String {
    match seconds {
        0 => "Off".to_string(),
        value if value % 3600 == 0 => format!("{}h", value / 3600),
        value if value % 60 == 0 => format!("{}m", value / 60),
        value => format!("{value}s"),
    }
}

fn next_notification_frequency(seconds: i32) -> i32 {
    match seconds {
        0 => 300,
        300 => 900,
        900 => 3600,
        _ => 0,
    }
}

fn strategy_chart_market_pairs_buttons(params: &Value) -> Vec<DeliveryButton> {
    let mut buttons = Vec::new();
    for symbol in string_array_param(params, "market_symbols")
        .into_iter()
        .take(12)
    {
        buttons.push(callback_button(
            truncate_button_label(&symbol, 18),
            format!("tgctl:msnoop:{symbol}"),
        ));
        buttons.push(callback_button(
            "Remove",
            format!("tgctl:msrm:{}", callback_symbol(&symbol)),
        ));
    }
    buttons.push(callback_button("Add pair", "tgctl:msadd"));
    buttons.push(callback_button("Back", "tgctl:mset"));
    buttons
}

fn strategy_chart_market_timeframe_buttons(params: &Value) -> Vec<DeliveryButton> {
    let fmt = TelegramFormatContext::from_value(params);
    let mut buttons = Vec::new();
    for timeframe in system_timeframes() {
        let selected = string_array_param(params, "market_timeframes")
            .iter()
            .any(|value| value == timeframe);
        let label = if selected {
            selected_timeframe_label(&fmt, timeframe, timeframe)
        } else {
            timeframe.to_string()
        };
        buttons.push(callback_button(label, format!("tgctl:mtog:{timeframe}")));
    }
    buttons.push(callback_button("Back", "tgctl:mset"));
    buttons
}

pub(super) fn chart_symbols_for_params(
    params: &Value,
    response: &OpsExecuteResponse,
) -> Vec<String> {
    let custom = string_array_param(params, "market_symbols");
    if custom.is_empty() {
        chart_symbols(response)
    } else {
        dedupe(custom)
    }
}

pub(super) fn chart_timeframes_for_params(
    params: &Value,
    response: &OpsExecuteResponse,
) -> Vec<String> {
    let custom = string_array_param(params, "market_timeframes");
    if custom.is_empty() {
        chart_timeframes(response)
    } else {
        dedupe(custom)
    }
}

fn system_timeframes() -> Vec<&'static str> {
    vec![
        "1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "6h", "8h", "12h", "1d", "3d", "1w", "1M",
    ]
}

fn string_array_param(params: &Value, key: &str) -> Vec<String> {
    params
        .get(key)
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .filter_map(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
        .collect()
}

fn display_mode_param(params: &Value, screen: &str) -> Option<TelegramDisplayMode> {
    params
        .get("display_modes")
        .and_then(|value| value.get(screen))
        .and_then(Value::as_str)
        .and_then(TelegramDisplayMode::parse)
}

fn bool_path(params: &Value, path: &[&str]) -> bool {
    path.iter()
        .try_fold(params, |value, key| value.get(*key))
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

fn str_path<'a>(params: &'a Value, path: &[&str]) -> Option<&'a str> {
    path.iter()
        .try_fold(params, |value, key| value.get(*key))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
}

fn string_array_path(params: &Value, path: &[&str]) -> Vec<String> {
    path.iter()
        .try_fold(params, |value, key| value.get(*key))
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .filter_map(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
        .collect()
}

fn strategy_cockpit_buttons(params: &Value) -> Vec<DeliveryButton> {
    let Some(script_id) = id_param(params, "script_id") else {
        return menu_buttons();
    };
    let symbol = str_value(params.get("symbol")).unwrap_or("");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("");
    let fmt = TelegramFormatContext::from_value(params);
    let mut buttons = strategy_nav_buttons(script_id, symbol, timeframe, "Details", &fmt);
    buttons.push(callback_button(
        "Optimizer",
        format!("tgctl:optimizer:{script_id}"),
    ));
    buttons
}

fn strategy_params_buttons(params: &Value, response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
    let Some(script_id) = id_param(params, "script_id") else {
        return menu_buttons();
    };
    let symbol = str_value(params.get("symbol")).unwrap_or("");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("");
    let fmt = TelegramFormatContext::from_values(params, Some(&response.result));
    let (left_arrow, right_arrow) = arrow_pair(&fmt);
    let mut buttons = Vec::new();
    buttons.extend(
        merged_strategy_params(&response.result, params.get("input_schema"))
            .into_iter()
            .take(MAX_STRATEGY_PARAM_BUTTONS)
            .enumerate()
            .flat_map(|(index, param)| {
                let label = param_button_label(params, &param);
                let label = truncate_button_label(label, 16);
                let value = param_current_value(response, params, &param)
                    .unwrap_or_else(|| "-".to_string());
                if param_is_bool(params, &param) {
                    return vec![
                        callback_button(label, format!("tgctl:pbool:{index}")),
                        callback_button(
                            truncate_button_label(&value, 12),
                            format!("tgctl:pbool:{index}"),
                        ),
                    ];
                }
                if param_is_select(params, &param) {
                    return vec![
                        callback_button(label, format!("tgctl:pedit:{index}")),
                        callback_button(left_arrow, format!("tgctl:pdec:{index}")),
                        callback_button(
                            truncate_button_label(&value, 16),
                            format!("tgctl:psel:{index}"),
                        ),
                        callback_button(right_arrow, format!("tgctl:pinc:{index}")),
                    ];
                }
                if param_is_numeric(params, &param) {
                    let (decrease_label, increase_label) =
                        numeric_adjust_button_labels(&fmt, response, params, &param);
                    return vec![
                        callback_button(label, format!("tgctl:pedit:{index}")),
                        callback_button(decrease_label, format!("tgctl:pdec:{index}")),
                        callback_button(
                            truncate_button_label(&value, 16),
                            format!("tgctl:pedit:{index}"),
                        ),
                        callback_button(increase_label, format!("tgctl:pinc:{index}")),
                    ];
                }
                if param_is_color(params, &param) {
                    return vec![
                        callback_button(label, format!("tgctl:ptxt:{index}")),
                        callback_button(
                            truncate_button_label(&value, 24),
                            format!("tgctl:ptxt:{index}"),
                        ),
                    ];
                }
                vec![
                    callback_button(label, format!("tgctl:ptxt:{index}")),
                    callback_button(
                        truncate_button_label(&value, 24),
                        format!("tgctl:ptxt:{index}"),
                    ),
                ]
            }),
    );
    if params
        .get("bot_create")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        buttons.extend([
            callback_button("Create Bot", "tgctl:bcreate"),
            callback_button("Strategies", "tgctl:bnew:10:0"),
        ]);
    } else {
        buttons.push(callback_button("Reset", "tgctl:preset"));
        buttons.extend(strategy_nav_buttons(
            script_id, symbol, timeframe, "Params", &fmt,
        ));
    }
    buttons
}

fn strategy_backtest_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let Some(script_id) = id_param(params, "script_id") else {
        return menu_buttons();
    };
    let symbol = str_value(params.get("symbol")).unwrap_or("");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("");
    let settings = params.get("strategy_settings").unwrap_or(&Value::Null);
    let fmt = TelegramFormatContext::from_value(params);
    let mut buttons = Vec::new();
    buttons.extend(numeric_backtest_setting_buttons(
        &fmt,
        "Initial capital",
        "initial_capital",
        settings,
        16,
    ));
    buttons.extend(select_backtest_setting_buttons(
        "Currency", "currency", settings, 16,
    ));
    buttons.extend(numeric_backtest_setting_buttons(
        &fmt,
        "Order size",
        "default_qty_value",
        settings,
        16,
    ));
    buttons.extend(select_backtest_setting_buttons(
        "Qty type",
        "default_qty_type",
        settings,
        16,
    ));
    buttons.extend(numeric_backtest_setting_buttons(
        &fmt,
        "Pyramiding",
        "pyramiding",
        settings,
        12,
    ));
    buttons.extend(numeric_backtest_setting_buttons(
        &fmt,
        "Commission",
        "commission_value",
        settings,
        12,
    ));
    buttons.extend(select_backtest_setting_buttons(
        "Commission type",
        "commission_type",
        settings,
        16,
    ));
    buttons.extend(numeric_backtest_setting_buttons(
        &fmt,
        "Verify price",
        "backtest_fill_limits_assumption",
        settings,
        12,
    ));
    buttons.extend(numeric_backtest_setting_buttons(
        &fmt, "Slippage", "slippage", settings, 12,
    ));
    buttons.extend(numeric_backtest_setting_buttons(
        &fmt,
        "Margin long",
        "margin_long",
        settings,
        12,
    ));
    buttons.extend(numeric_backtest_setting_buttons(
        &fmt,
        "Margin short",
        "margin_short",
        settings,
        12,
    ));
    for (label, key) in [
        ("After fill", "calc_on_order_fills"),
        ("Every tick", "calc_on_every_tick"),
        ("Bar magnifier", "use_bar_magnifier"),
        ("Bar close", "process_orders_on_close"),
        ("Standard OHLC", "fill_orders_on_standard_ohlc"),
    ] {
        let value = if settings.get(key).and_then(Value::as_bool).unwrap_or(false) {
            "On"
        } else {
            "Off"
        };
        buttons.push(callback_button(label, format!("tgctl:bttog:{key}")));
        buttons.push(callback_button(value, format!("tgctl:bttog:{key}")));
    }
    buttons.push(callback_button("Reset backtest", "tgctl:btrst"));
    buttons.extend(strategy_nav_buttons(
        script_id, symbol, timeframe, "Backtest", &fmt,
    ));
    buttons
}

fn numeric_backtest_setting_buttons(
    fmt: &TelegramFormatContext,
    label: &str,
    key: &str,
    settings: &Value,
    value_limit: usize,
) -> Vec<DeliveryButton> {
    let (decrease_icon, increase_icon) = numeric_adjust_pair(fmt);
    vec![
        callback_button(label, format!("tgctl:btval:{key}")),
        callback_button(decrease_icon, format!("tgctl:btdec:{key}")),
        callback_button(
            truncate_button_label(&backtest_setting_value_label(settings, key), value_limit),
            format!("tgctl:btval:{key}"),
        ),
        callback_button(increase_icon, format!("tgctl:btinc:{key}")),
    ]
}

fn select_backtest_setting_buttons(
    label: &str,
    key: &str,
    settings: &Value,
    value_limit: usize,
) -> Vec<DeliveryButton> {
    vec![
        callback_button(label, format!("tgctl:btcy:{key}:1")),
        callback_button(
            truncate_button_label(&backtest_setting_value_label(settings, key), value_limit),
            format!("tgctl:btcy:{key}:1"),
        ),
    ]
}

fn backtest_setting_value_label(settings: &Value, key: &str) -> String {
    if let Some(value) = settings.get(key).and_then(Value::as_str) {
        return match value {
            "percent_of_equity" => "% equity".to_string(),
            "cash_per_order" => "cash/order".to_string(),
            "cash_per_contract" => "cash/contract".to_string(),
            other => other.to_string(),
        };
    }
    settings
        .get(key)
        .and_then(Value::as_f64)
        .map(|value| {
            if value.fract().abs() < f64::EPSILON {
                format!("{}", value as i64)
            } else {
                format!("{value:.2}")
            }
        })
        .unwrap_or_else(|| "-".to_string())
}

fn strategy_details_buttons(params: &Value) -> Vec<DeliveryButton> {
    let Some(script_id) = id_param(params, "script_id") else {
        return menu_buttons();
    };
    let symbol = str_value(params.get("symbol")).unwrap_or("");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("");
    let fmt = TelegramFormatContext::from_value(params);
    strategy_nav_buttons(script_id, symbol, timeframe, "Details", &fmt)
}

fn strategy_trades_buttons(params: &Value) -> Vec<DeliveryButton> {
    let Some(script_id) = id_param(params, "script_id") else {
        return menu_buttons();
    };
    let symbol = str_value(params.get("symbol")).unwrap_or("");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("");
    let page = int_param(params, "page", 0).max(0);
    let total_pages = int_param(params, "total_trade_pages", 1).max(1);
    let view = str_value(params.get("trade_view")).unwrap_or("all");
    let fmt = TelegramFormatContext::from_value(params);
    let mut buttons = Vec::new();
    if page > 0 {
        buttons.push(callback_button(
            "Prev",
            trades_page_callback(script_id, symbol, timeframe, page - 1, view),
        ));
    }
    if page + 1 < total_pages {
        buttons.push(callback_button(
            "Next",
            trades_page_callback(script_id, symbol, timeframe, page + 1, view),
        ));
    }
    buttons.extend(trade_view_buttons(script_id, symbol, timeframe, view, &fmt));
    buttons.extend(strategy_nav_buttons(
        script_id, symbol, timeframe, "Trades", &fmt,
    ));
    buttons
}

fn trade_view_buttons(
    script_id: &str,
    symbol: &str,
    timeframe: &str,
    current_view: &str,
    fmt: &TelegramFormatContext,
) -> Vec<DeliveryButton> {
    [
        ("All", "all"),
        ("Best", "best"),
        ("Worst", "worst"),
        ("Wins", "wins"),
        ("Losses", "losses"),
        ("Analyze", "analyze"),
    ]
    .into_iter()
    .map(|(label, view)| {
        let label = current_page_label_with_icon(fmt, label, view == current_view);
        callback_button(
            label,
            trades_page_callback(script_id, symbol, timeframe, 0, view),
        )
    })
    .collect()
}

pub(super) fn strategy_param_options_buttons(
    params: &Value,
    response: &OpsExecuteResponse,
) -> Vec<DeliveryButton> {
    let Some(script_id) = id_param(params, "script_id") else {
        return menu_buttons();
    };
    let symbol = str_value(params.get("symbol")).unwrap_or("");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("");
    let fmt = TelegramFormatContext::from_values(params, Some(&response.result));
    let param_index = params
        .get("param_index")
        .and_then(Value::as_u64)
        .unwrap_or_default() as usize;
    let merged_params = merged_strategy_params(&response.result, params.get("input_schema"));
    let current = merged_params
        .get(param_index)
        .and_then(|param| param_current_raw_value(response, params, param));
    let mut buttons = merged_params
        .get(param_index)
        .and_then(|param| param.get("options"))
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .enumerate()
        .map(|(index, option)| {
            let option_value = option_callback_value(option);
            let mut label = button_value_label(option);
            if current
                .as_ref()
                .is_some_and(|current| values_match(current, &option_value))
            {
                label = selected_option_label(&fmt, &label);
            }
            callback_button(
                truncate_button_label(&label, 24),
                format!("tgctl:pval:{param_index}:{index}"),
            )
        })
        .collect::<Vec<_>>();
    buttons.push(callback_button(
        "Back",
        params_callback(script_id, symbol, timeframe),
    ));
    buttons
}

fn param_is_select(params: &Value, param: &Value) -> bool {
    param_kind(params, param).eq_ignore_ascii_case("select")
        || param_options(params, param).is_some_and(|items| !items.is_empty())
}

fn param_is_bool(params: &Value, param: &Value) -> bool {
    matches!(param_kind(params, param).as_str(), "bool" | "boolean")
        || param.get("default").and_then(Value::as_bool).is_some()
        || schema_for_param(params, param)
            .and_then(|input| input.get("default"))
            .and_then(Value::as_bool)
            .is_some()
}

fn param_is_numeric(params: &Value, param: &Value) -> bool {
    if param_is_color(params, param) {
        return false;
    }
    matches!(
        param_kind(params, param).as_str(),
        "numeric" | "number" | "float" | "integer" | "int"
    ) || param.get("min").and_then(Value::as_f64).is_some()
        || param.get("max").and_then(Value::as_f64).is_some()
        || param.get("step").and_then(Value::as_f64).is_some()
        || schema_for_param(params, param).is_some_and(|input| {
            input.get("min").and_then(Value::as_f64).is_some()
                || input.get("max").and_then(Value::as_f64).is_some()
                || input.get("step").and_then(Value::as_f64).is_some()
        })
}

fn param_is_color(params: &Value, param: &Value) -> bool {
    matches!(param_kind(params, param).as_str(), "color" | "colour")
}

fn numeric_adjust_button_labels(
    fmt: &TelegramFormatContext,
    response: &OpsExecuteResponse,
    params: &Value,
    param: &Value,
) -> (String, String) {
    let current =
        param_current_raw_value(response, params, param).and_then(|value| value_as_f64(&value));
    let min = param_numeric_bound(params, param, "min");
    let max = param_numeric_bound(params, param, "max");
    let (decrease_icon, increase_icon) = numeric_adjust_pair(fmt);
    let decrease = if at_numeric_bound(current, min, ParamAdjustDirection::Decrease) {
        "Min"
    } else {
        decrease_icon
    };
    let increase = if at_numeric_bound(current, max, ParamAdjustDirection::Increase) {
        "Max"
    } else {
        increase_icon
    };
    (decrease.to_string(), increase.to_string())
}

fn at_numeric_bound(
    current: Option<f64>,
    bound: Option<f64>,
    direction: ParamAdjustDirection,
) -> bool {
    let (Some(current), Some(bound)) = (current, bound) else {
        return false;
    };
    let epsilon = 0.000_000_001_f64.max(bound.abs() * 0.000_000_001);
    match direction {
        ParamAdjustDirection::Decrease => current <= bound + epsilon,
        ParamAdjustDirection::Increase => current >= bound - epsilon,
    }
}

fn param_numeric_bound(params: &Value, param: &Value, key: &str) -> Option<f64> {
    param
        .get(key)
        .and_then(Value::as_f64)
        .or_else(|| schema_for_param(params, param)?.get(key)?.as_f64())
}

fn param_kind(params: &Value, param: &Value) -> String {
    str_value(param.get("kind"))
        .or_else(|| {
            schema_for_param(params, param).and_then(|input| str_value(input.get("input_kind")))
        })
        .or_else(|| schema_for_param(params, param).and_then(|input| str_value(input.get("type"))))
        .unwrap_or("")
        .to_ascii_lowercase()
}

fn param_options<'a>(params: &'a Value, param: &'a Value) -> Option<&'a Vec<Value>> {
    param
        .get("options")
        .and_then(Value::as_array)
        .filter(|items| !items.is_empty())
        .or_else(|| {
            schema_for_param(params, param)?
                .get("options")
                .and_then(Value::as_array)
                .filter(|items| !items.is_empty())
        })
}

fn schema_for_param<'a>(params: &'a Value, param: &Value) -> Option<&'a Value> {
    let id = str_value(param.get("id"))?;
    schema_param(params, id)
}

fn param_button_label<'a>(params: &'a Value, param: &'a Value) -> &'a str {
    let id = str_value(param.get("id")).unwrap_or("");
    let schema_title = schema_param(params, id)
        .and_then(|input| str_value(input.get("title")))
        .map(str::trim)
        .filter(|value| !value.is_empty() && !is_generic_input_label(value));
    if let Some(label) = schema_title.or_else(|| {
        str_value(param.get("label"))
            .map(str::trim)
            .filter(|value| !value.is_empty() && !is_generic_input_label(value))
    }) {
        return label;
    }
    if param_is_color(params, param) {
        return "Color";
    }
    if param_is_numeric(params, param) && is_generic_input_label(id) {
        return "Value";
    }
    (!id.is_empty() && !is_generic_input_label(id))
        .then_some(id)
        .unwrap_or("Input")
}

fn param_current_value(
    response: &OpsExecuteResponse,
    params: &Value,
    param: &Value,
) -> Option<String> {
    let id = str_value(param.get("id"))?;
    params
        .get("input_overrides")
        .and_then(|value| value.get(id))
        .map(|value| param_value_label(params, param, value))
        .or_else(|| {
            response
                .result
                .pointer("/opportunity_radar/best_opportunity/inputs")
                .and_then(Value::as_array)?
                .iter()
                .find(|input| str_value(input.get("id")) == Some(id))
                .and_then(|input| input.get("value"))
                .filter(|value| param_value_matches_type(params, param, value))
                .map(|value| param_value_label(params, param, value))
        })
        .or_else(|| {
            schema_param(params, id)
                .and_then(|input| input.get("default"))
                .or_else(|| param.get("default"))
                .map(|value| param_value_label(params, param, value))
        })
}

fn param_current_raw_value(
    response: &OpsExecuteResponse,
    params: &Value,
    param: &Value,
) -> Option<Value> {
    let id = str_value(param.get("id"))?;
    params
        .get("input_overrides")
        .and_then(|value| value.get(id))
        .cloned()
        .or_else(|| {
            response
                .result
                .pointer("/opportunity_radar/best_opportunity/inputs")
                .and_then(Value::as_array)?
                .iter()
                .find(|input| str_value(input.get("id")) == Some(id))
                .and_then(|input| input.get("value"))
                .filter(|value| param_value_matches_type(params, param, value))
                .cloned()
        })
        .or_else(|| {
            schema_param(params, id)
                .and_then(|input| input.get("default"))
                .or_else(|| param.get("default"))
                .cloned()
        })
}

fn value_as_f64(value: &Value) -> Option<f64> {
    value
        .as_f64()
        .or_else(|| value.as_str()?.trim().replace(',', ".").parse::<f64>().ok())
}

fn param_value_matches_type(params: &Value, param: &Value, value: &Value) -> bool {
    if value.is_null() {
        return false;
    }
    if param_is_select(params, param) {
        return true;
    }
    if param_is_bool(params, param) {
        return value.as_bool().is_some();
    }
    if param_is_color(params, param) {
        return color_value_to_rgba(value).is_some();
    }
    if param_is_numeric(params, param) {
        return value.as_f64().is_some()
            || value
                .as_str()
                .is_some_and(|raw| raw.trim().replace(',', ".").parse::<f64>().is_ok());
    }
    let kind = param_kind(params, param);
    if matches!(kind.as_str(), "string" | "text" | "source") {
        return value.as_str().is_some();
    }
    true
}

fn option_callback_value(option: &Value) -> Value {
    match option {
        Value::Object(object) => object
            .get("value")
            .cloned()
            .unwrap_or_else(|| option.clone()),
        _ => option.clone(),
    }
}

fn values_match(left: &Value, right: &Value) -> bool {
    left == right || button_value_label(left).eq_ignore_ascii_case(&button_value_label(right))
}

fn selected_symbol_label(fmt: &TelegramFormatContext, value: &str, current: &str) -> String {
    selected_label(value, current, fmt.pair_selected_icon())
}

fn selected_timeframe_label(fmt: &TelegramFormatContext, value: &str, current: &str) -> String {
    selected_label(value, current, fmt.timeframe_selected_icon())
}

fn selected_option_label(fmt: &TelegramFormatContext, value: &str) -> String {
    format!("{} {value}", fmt.option_selected_icon())
}

fn current_page_label_with_icon(
    fmt: &TelegramFormatContext,
    value: &str,
    selected: bool,
) -> String {
    if selected {
        format!("{} {value}", fmt.navigation_selected_icon())
    } else {
        value.to_string()
    }
}

fn selected_text_key_label(
    fmt: &TelegramFormatContext,
    language: TelegramLanguage,
    key: TextKey,
    selected: bool,
) -> String {
    current_page_label_with_icon(fmt, t(language, key), selected)
}

fn selected_label(value: &str, current: &str, mark: &str) -> String {
    if !current.is_empty() && value == current {
        format!("{mark} {value}")
    } else {
        value.to_string()
    }
}

fn arrow_pair(fmt: &TelegramFormatContext) -> (&str, &str) {
    split_pair(fmt.arrow_pair_icon(), "‹", "›")
}

fn numeric_adjust_pair(fmt: &TelegramFormatContext) -> (&str, &str) {
    split_pair(fmt.numeric_adjust_icon(), "-", "+")
}

fn split_pair<'a>(
    pair: &'a str,
    default_left: &'static str,
    default_right: &'static str,
) -> (&'a str, &'a str) {
    let mut parts = pair.split_whitespace();
    let left = parts.next().unwrap_or(default_left);
    let right = parts.next().unwrap_or(default_right);
    (left, right)
}

fn param_value_label(params: &Value, param: &Value, value: &Value) -> String {
    if param_is_color(params, param) {
        return color_value_label(value);
    }
    button_value_label(value)
}

fn button_value_label(value: &Value) -> String {
    match value {
        Value::String(value) => value.clone(),
        Value::Number(value) => value.to_string(),
        Value::Bool(value) => {
            if *value {
                "On".to_string()
            } else {
                "Off".to_string()
            }
        }
        Value::Object(object) => object
            .get("label")
            .or_else(|| object.get("name"))
            .or_else(|| object.get("value"))
            .and_then(|value| str_value(Some(value)))
            .map(ToOwned::to_owned)
            .unwrap_or_else(|| value.to_string()),
        Value::Null => "-".to_string(),
        other => other.to_string(),
    }
}

fn color_value_label(value: &Value) -> String {
    let Some((hex, alpha)) = color_value_hex_and_alpha(value) else {
        return button_value_label(value);
    };
    let name = color_name_for_hex(&hex);
    if alpha < 0xff {
        let opacity = ((alpha as f64 / 255.0) * 100.0).round() as u8;
        return format!("{name} {hex} {opacity}%");
    }
    format!("{name} {hex}")
}

fn schema_param<'a>(params: &'a Value, id: &str) -> Option<&'a Value> {
    params
        .get("input_schema")
        .and_then(Value::as_array)?
        .iter()
        .find(|input| str_value(input.get("id")) == Some(id))
}

fn is_generic_input_label(value: &str) -> bool {
    let normalized = value.trim().trim_end_matches(':');
    if let Some(number) = normalized.strip_prefix("Input ") {
        return !number.is_empty() && number.chars().all(|ch| ch.is_ascii_digit());
    }
    if let Some(number) = normalized.strip_prefix("input_") {
        return !number.is_empty() && number.chars().all(|ch| ch.is_ascii_digit());
    }
    false
}

fn chart_symbols(response: &OpsExecuteResponse) -> Vec<String> {
    let mut values = Vec::new();
    push_string_array(
        &mut values,
        response.result.pointer("/passport/evidence/symbols"),
    );
    push_string_array(
        &mut values,
        response
            .result
            .pointer("/latest_optimizer_run/request/symbols"),
    );
    if let Some(symbol) = response
        .result
        .pointer("/opportunity_radar/best_opportunity/symbol")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        values.push(symbol.to_string());
    }
    values.extend(DEFAULT_CHART_SYMBOLS.iter().map(|value| value.to_string()));
    dedupe(values)
}

fn chart_timeframes(response: &OpsExecuteResponse) -> Vec<String> {
    let mut values = Vec::new();
    push_string_array(
        &mut values,
        response.result.pointer("/passport/evidence/timeframes"),
    );
    push_string_array(
        &mut values,
        response
            .result
            .pointer("/latest_optimizer_run/request/timeframes"),
    );
    if let Some(timeframe) = response
        .result
        .pointer("/opportunity_radar/best_opportunity/timeframe")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        values.push(timeframe.to_string());
    }
    values.extend(
        DEFAULT_CHART_TIMEFRAMES
            .iter()
            .map(|value| value.to_string()),
    );
    dedupe(values)
}

fn push_string_array(target: &mut Vec<String>, value: Option<&Value>) {
    if let Some(items) = value.and_then(Value::as_array) {
        target.extend(
            items
                .iter()
                .filter_map(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(ToOwned::to_owned),
        );
    }
}

fn dedupe(values: Vec<String>) -> Vec<String> {
    let mut result = Vec::new();
    for value in values {
        if !result.iter().any(|item| item == &value) {
            result.push(value);
        }
    }
    result
}

fn chart_callback(script_id: &str, symbol: &str, timeframe: &str) -> String {
    if symbol.is_empty() || timeframe.is_empty() {
        return format!("tgctl:chart:{script_id}");
    }
    let callback = format!("tgctl:chart:{script_id}:{symbol}:{timeframe}");
    if callback.as_bytes().len() <= 64 {
        callback
    } else {
        format!("tgctl:chart:{script_id}")
    }
}

fn market_chart_callback(symbol: &str, timeframe: &str) -> String {
    let callback = format!("tgctl:mchart:{symbol}:{timeframe}");
    if callback.as_bytes().len() <= 64 {
        callback
    } else {
        "tgctl:mnav:mchart".to_string()
    }
}

fn status_callback(script_id: &str, symbol: &str, timeframe: &str) -> String {
    if symbol.is_empty() || timeframe.is_empty() {
        return format!("tgctl:status:{script_id}");
    }
    let callback = format!(
        "tgctl:status:{script_id}:{}:{}",
        callback_symbol(symbol),
        callback_symbol(timeframe)
    );
    if callback.as_bytes().len() <= 64 {
        callback
    } else {
        format!("tgctl:status:{script_id}")
    }
}

fn trades_callback(script_id: &str, symbol: &str, timeframe: &str) -> String {
    trades_page_callback(script_id, symbol, timeframe, 0, "all")
}

fn trades_page_callback(
    script_id: &str,
    symbol: &str,
    timeframe: &str,
    page: i64,
    view: &str,
) -> String {
    let view = match view {
        "all" | "recent" => "r",
        "worst" => "w",
        "best" => "b",
        "wins" => "win",
        "losses" => "loss",
        "analyze" => "x",
        _ => "r",
    };
    if symbol.is_empty() || timeframe.is_empty() {
        let callback = format!("tgctl:t:{script_id}:::{page}:{view}");
        return if callback.as_bytes().len() <= 64 {
            callback
        } else {
            format!("tgctl:trades:{script_id}")
        };
    }
    let base = format!(
        "tgctl:t:{script_id}:{}:{}",
        callback_symbol(symbol),
        callback_symbol(timeframe)
    );
    let callback = format!("{base}:{page}:{view}");
    if callback.as_bytes().len() <= 64 {
        callback
    } else {
        format!("tgctl:trades:{script_id}")
    }
}

fn callback_symbol(symbol: &str) -> String {
    symbol
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric())
        .collect()
}

fn params_callback(script_id: &str, symbol: &str, timeframe: &str) -> String {
    if symbol.is_empty() || timeframe.is_empty() {
        return format!("tgctl:params:{script_id}");
    }
    let callback = format!("tgctl:params:{script_id}:{symbol}:{timeframe}");
    if callback.as_bytes().len() <= 64 {
        callback
    } else {
        format!("tgctl:params:{script_id}")
    }
}

fn backtest_callback(script_id: &str, symbol: &str, timeframe: &str) -> String {
    if symbol.is_empty() || timeframe.is_empty() {
        return format!("tgctl:bt:{script_id}");
    }
    let callback = format!("tgctl:bt:{script_id}:{symbol}:{timeframe}");
    if callback.as_bytes().len() <= 64 {
        callback
    } else {
        format!("tgctl:bt:{script_id}")
    }
}

fn callback_button(label: impl Into<String>, callback_data: impl Into<String>) -> DeliveryButton {
    let label = label.into();
    let callback_data = callback_data.into();
    debug_assert!(
        (1..=64).contains(&callback_data.as_bytes().len()),
        "Telegram callback_data must be 1..=64 bytes"
    );
    DeliveryButton::callback(label, callback_data)
}

fn int_param(params: &Value, key: &str, default: i64) -> i64 {
    params.get(key).and_then(Value::as_i64).unwrap_or(default)
}

fn id_param<'a>(params: &'a Value, key: &str) -> Option<&'a str> {
    str_value(params.get(key)).filter(|value| is_uuid(value))
}
