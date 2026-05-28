use serde_json::Value;

use crate::delivery::DeliveryButton;
use crate::services::ops::OpsExecuteResponse;
use crate::services::telegram_control::display_preferences::{
    TelegramDisplayMode, DISPLAY_SCREEN_OPTIONS,
};

use super::helpers::{
    color_name_for_hex, color_value_hex_and_alpha, color_value_to_rgba, is_uuid,
    merged_strategy_params, str_value,
};

const DEFAULT_CHART_SYMBOLS: &[&str] = &[
    "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "DOGEUSDT", "XRPUSDT",
];
const DEFAULT_CHART_TIMEFRAMES: &[&str] = &["1m", "5m", "15m", "1h", "4h", "1d"];
const MAX_STRATEGY_PARAM_BUTTONS: usize = 30;
const SELECTED_SYMBOL_MARK: &str = "\u{2713} ";
const SELECTED_TIMEFRAME_MARK: &str = "\u{2713} ";
const SELECTED_OPTION_MARK: &str = "\u{2713} ";
const CURRENT_PAGE_MARK: &str = "\u{2713} ";

pub(super) fn confirmation_buttons(response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
    str_value(response.result.get("confirmation_token"))
        .map(|token| {
            vec![
                callback_button("Menu", "tgctl:menu"),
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
        "help" => vec![callback_button("Menu", "tgctl:menu")],
        "bots" => vec![
            bot_list_buttons(response),
            vec![
                callback_button("Create new bot", "tgctl:bnew:10:0"),
                callback_button("Menu", "tgctl:menu"),
            ],
        ]
        .concat(),
        "bot_create_strategies" => bot_create_strategy_list_buttons(params, response),
        "strategies" => strategy_list_buttons(params, response),
        "status" => id_param(params, "script_id")
            .map(|script_id| {
                let symbol = str_value(params.get("symbol")).unwrap_or("");
                let timeframe = str_value(params.get("timeframe")).unwrap_or("");
                strategy_nav_buttons(script_id, symbol, timeframe, "Details")
            })
            .unwrap_or_else(menu_buttons),
        "chart" => strategy_chart_buttons(params, response),
        "chart_market" => strategy_chart_market_buttons(params, response),
        "chart_market_settings" => strategy_chart_market_settings_root_buttons(params),
        "chart_market_pairs" | "chart_market_edit" => strategy_chart_market_pairs_buttons(params),
        "chart_market_timeframes" => strategy_chart_market_timeframe_buttons(params),
        "display_settings" => display_settings_buttons(params),
        "ai_preferences" => ai_preferences_buttons(params),
        "voice_settings" => voice_settings_buttons(params),
        "notification_settings" => notification_settings_buttons(params),
        "ai_history" => vec![
            callback_button("Menu", "tgctl:menu"),
            callback_button("Refresh", "tgctl:aihist:10"),
            callback_button("Stats", "tgctl:stats"),
            callback_button("Settings", "tgctl:mset"),
        ],
        "params" | "bot_create_params" => strategy_params_buttons(params, response),
        "params_options" => strategy_param_options_buttons(params, response),
        "trades" => strategy_trades_buttons(params),
        "optimizer" | "market" | "explain" => strategy_cockpit_buttons(params),
        "scan_status" => id_param(params, "script_id")
            .map(|script_id| {
                vec![
                    callback_button("Menu", "tgctl:menu"),
                    callback_button("Refresh", format!("tgctl:scan:{script_id}")),
                    callback_button("Run", format!("tgctl:scanrun:{script_id}")),
                    callback_button("Details", format!("tgctl:status:{script_id}")),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "scan_run" => id_param(params, "script_id")
            .map(|script_id| {
                vec![
                    callback_button("Menu", "tgctl:menu"),
                    callback_button("Scan status", format!("tgctl:scan:{script_id}")),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "bot_chart" | "bot_details" | "bot_params" | "bot_trades" | "bot_status" | "bot_start"
        | "bot_stop" => bot_cockpit_buttons(command, params),
        "stats" => vec![
            callback_button("Menu", "tgctl:menu"),
            callback_button("Refresh", "tgctl:stats"),
            callback_button("AI history", "tgctl:aihist:10"),
        ],
        "risk" => vec![
            callback_button("Menu", "tgctl:menu"),
            callback_button("Refresh", "tgctl:risk"),
            callback_button("Bots", "tgctl:bots:10"),
            callback_button("Stats", "tgctl:stats"),
        ],
        "price" => str_value(params.get("symbol"))
            .map(|symbol| {
                vec![
                    callback_button("Menu", "tgctl:menu"),
                    callback_button("Refresh", format!("tgctl:price:{symbol}")),
                    callback_button("Quote", format!("tgctl:quote:{symbol}")),
                    callback_button("24h", format!("tgctl:ticker:{symbol}")),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "quote" => str_value(params.get("symbol"))
            .map(|symbol| {
                vec![
                    callback_button("Menu", "tgctl:menu"),
                    callback_button("Refresh", format!("tgctl:quote:{symbol}")),
                    callback_button("Price", format!("tgctl:price:{symbol}")),
                    callback_button("24h", format!("tgctl:ticker:{symbol}")),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "ticker" => str_value(params.get("symbol"))
            .map(|symbol| {
                vec![
                    callback_button("Menu", "tgctl:menu"),
                    callback_button("Refresh", format!("tgctl:ticker:{symbol}")),
                    callback_button("Price", format!("tgctl:price:{symbol}")),
                    callback_button("Quote", format!("tgctl:quote:{symbol}")),
                    callback_button("Stats", "tgctl:stats"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        _ => menu_buttons(),
    }
}

fn bot_cockpit_buttons(command: &str, params: &Value) -> Vec<DeliveryButton> {
    let Some(bot_id) = id_param(params, "bot_id") else {
        return menu_buttons();
    };
    let script_id = id_param(params, "script_id").unwrap_or("");
    let page = int_param(params, "page", 0).max(0);
    let total_pages = int_param(params, "total_pages", 1).max(1);
    let mut buttons = Vec::new();
    if !script_id.is_empty() {
        buttons.push(bot_toggle_button(bot_id, params));
    }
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
    buttons.extend(bot_nav_buttons(bot_id, bot_nav_current(command)));
    buttons
}

fn bot_nav_current(command: &str) -> &'static str {
    match command {
        "bot_params" => "Params",
        "bot_trades" => "Fills",
        "bot_details" | "bot_status" | "bot_chart" | "bot_start" | "bot_stop" => "Main",
        _ => "",
    }
}

fn bot_nav_buttons(bot_id: &str, current: &str) -> Vec<DeliveryButton> {
    vec![
        callback_button("Menu", "tgctl:menu"),
        callback_button("Bots", "tgctl:bots:10"),
        callback_button(
            current_page_label("Main", current == "Main"),
            format!("tgctl:bdet:{bot_id}"),
        ),
        callback_button(
            current_page_label("Params", current == "Params"),
            format!("tgctl:bparams:{bot_id}"),
        ),
        callback_button(
            current_page_label("Fills", current == "Fills"),
            format!("tgctl:btr:{bot_id}:0"),
        ),
    ]
}

fn bot_toggle_button(bot_id: &str, params: &Value) -> DeliveryButton {
    let status = str_value(params.get("bot_status"))
        .unwrap_or("stopped")
        .to_ascii_lowercase();
    if matches!(status.as_str(), "running" | "starting" | "stopping") {
        callback_button("Stop paper bot", format!("tgctl:bstop:{bot_id}"))
    } else {
        callback_button("Start paper bot", format!("tgctl:bstart:{bot_id}"))
    }
}

fn menu_buttons() -> Vec<DeliveryButton> {
    vec![
        callback_button("Strategies", "tgctl:mnav:strategies:10"),
        callback_button("Bots", "tgctl:mnav:bots:10"),
        callback_button("Risk", "tgctl:mnav:risk"),
        callback_button("Market", "tgctl:mnav:price:BTCUSDT"),
        callback_button("Stats", "tgctl:mnav:stats"),
        callback_button("Settings", "tgctl:mnav:mset"),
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
    response
        .result
        .get("bots")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .take(10)
        .enumerate()
        .filter_map(|(index, bot)| {
            str_value(bot.get("id")).filter(|id| is_uuid(id)).map(|id| {
                callback_button(bot_open_label(index + 1, bot), format!("tgctl:bdet:{id}"))
            })
        })
        .collect()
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
    let mut buttons = strategy_open_buttons(response);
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
    buttons.insert(0, callback_button("Menu", "tgctl:menu"));
    buttons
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
    buttons.push(callback_button("Menu", "tgctl:menu"));
    buttons.push(callback_button("Bots", "tgctl:bots:10"));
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
) -> Vec<DeliveryButton> {
    vec![
        callback_button("Menu", "tgctl:menu"),
        callback_button(
            current_page_label("Chart", current == "Chart"),
            chart_callback(script_id, symbol, timeframe),
        ),
        callback_button(
            current_page_label("Details", current == "Details"),
            status_callback(script_id, symbol, timeframe),
        ),
        callback_button(
            current_page_label("Trades", current == "Trades"),
            trades_callback(script_id, symbol, timeframe),
        ),
        callback_button(
            current_page_label("Params", current == "Params"),
            params_callback(script_id, symbol, timeframe),
        ),
    ]
}

fn strategy_chart_buttons(params: &Value, response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
    let Some(script_id) = id_param(params, "script_id") else {
        return menu_buttons();
    };
    let current_symbol = str_value(params.get("symbol")).unwrap_or("");
    let current_timeframe = str_value(params.get("timeframe")).unwrap_or("");
    let mut buttons = Vec::new();
    buttons.extend(
        chart_symbols_for_params(params, response)
            .into_iter()
            .take(6)
            .map(|symbol| {
                let label = selected_symbol_label(&symbol, current_symbol);
                callback_button(label, chart_callback(script_id, &symbol, current_timeframe))
            }),
    );
    buttons.extend(
        chart_timeframes_for_params(params, response)
            .into_iter()
            .take(6)
            .map(|timeframe| {
                let label = selected_timeframe_label(&timeframe, current_timeframe);
                callback_button(label, chart_callback(script_id, current_symbol, &timeframe))
            }),
    );
    buttons.extend(strategy_nav_buttons(
        script_id,
        current_symbol,
        current_timeframe,
        "Chart",
    ));
    buttons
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
    let mut buttons = Vec::new();
    buttons.extend(
        chart_symbols_for_params(params, response)
            .into_iter()
            .take(12)
            .map(|symbol| {
                let label = selected_symbol_label(&symbol, current_symbol);
                callback_button(label, chart_callback(script_id, &symbol, current_timeframe))
            }),
    );
    buttons.extend(
        chart_timeframes_for_params(params, response)
            .into_iter()
            .take(12)
            .map(|timeframe| {
                let label = selected_timeframe_label(&timeframe, current_timeframe);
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
    ));
    buttons
}

fn strategy_chart_market_settings_root_buttons(_params: &Value) -> Vec<DeliveryButton> {
    vec![
        callback_button("Trading pairs", "tgctl:mnav:msym"),
        callback_button("Timeframes", "tgctl:mnav:mtf"),
        callback_button("Display mode", "tgctl:mnav:dset"),
        callback_button("Notifications", "tgctl:mnav:nset"),
        callback_button("AI preferences", "tgctl:mnav:aiset"),
        callback_button("Voice", "tgctl:mnav:vset"),
        callback_button("AI history", "tgctl:mnav:aihist:10"),
        callback_button("Menu", "tgctl:menu"),
    ]
}

fn display_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let mut buttons = Vec::new();
    let default = display_mode_param(params, "default").unwrap_or(TelegramDisplayMode::Smart);
    buttons.push(callback_button(
        format!("Default: {}", default.label()),
        format!("tgctl:dmode:default:{}", default.next().as_str()),
    ));
    for (screen, label) in DISPLAY_SCREEN_OPTIONS {
        let mode = display_mode_param(params, screen).unwrap_or(TelegramDisplayMode::Smart);
        buttons.push(callback_button(
            format!("{label}: {}", mode.label()),
            format!("tgctl:dmode:{screen}:{}", mode.next().as_str()),
        ));
    }
    buttons.extend([
        callback_button("Back", "tgctl:mset"),
        callback_button("Menu", "tgctl:menu"),
    ]);
    buttons
}

fn ai_preferences_buttons(params: &Value) -> Vec<DeliveryButton> {
    let ai_enabled = bool_path(params, &["settings", "ai_enabled"]);
    let group_read_only = bool_path(params, &["settings", "group_chats_read_only"]);
    let ttl = params
        .pointer("/settings/context_ttl_hours")
        .and_then(Value::as_i64)
        .unwrap_or(24);
    let modes = string_array_path(params, &["settings", "allowed_ai_modes"]);
    let mut buttons = vec![
        control_toggle_button("AI", "tgctl:aitog:ai_enabled", ai_enabled),
        callback_button(
            format!(
                "Group safety: {}",
                if group_read_only {
                    "Read-only"
                } else {
                    "Confirm"
                }
            ),
            "tgctl:aitog:group_read_only",
        ),
    ];
    buttons.extend(
        [
            ("Route", "route"),
            ("Answer", "answer"),
            ("Explain", "explain"),
            ("Summarize", "summarize"),
            ("Draft", "draft"),
        ]
        .into_iter()
        .map(|(label, mode)| {
            control_toggle_button(
                label,
                format!("tgctl:aimode:{mode}"),
                modes.iter().any(|value| value == mode),
            )
        }),
    );
    buttons.extend([6, 24, 72].into_iter().map(|hours| {
        let label = if ttl == hours {
            format!("Memory: {hours}h")
        } else {
            format!("{hours}h")
        };
        callback_button(label, format!("tgctl:cttl:{hours}"))
    }));
    buttons.extend([
        callback_button("AI history", "tgctl:aihist:10"),
        callback_button("Voice", "tgctl:vset"),
        callback_button("Back", "tgctl:mset"),
        callback_button("Menu", "tgctl:menu"),
    ]);
    buttons
}

fn voice_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let voice_enabled = bool_path(params, &["settings", "voice_enabled"]);
    let ai_enabled = bool_path(params, &["settings", "ai_enabled"]);
    let speech_ready = bool_path(params, &["speech", "ready"]);
    let mut buttons = vec![
        control_toggle_button("Voice", "tgctl:vtog:voice_enabled", voice_enabled),
        control_toggle_button("AI routing", "tgctl:vtog:ai_enabled", ai_enabled),
    ];
    buttons.push(callback_button(
        format!(
            "Speech: {}",
            if speech_ready { "Ready" } else { "Not ready" }
        ),
        "tgctl:vset",
    ));
    buttons.extend([
        callback_button("AI preferences", "tgctl:aiset"),
        callback_button("Back", "tgctl:mset"),
        callback_button("Menu", "tgctl:menu"),
    ]);
    buttons
}

fn control_toggle_button(
    label: &str,
    callback_data: impl Into<String>,
    enabled: bool,
) -> DeliveryButton {
    callback_button(
        format!("{label}: {}", if enabled { "On" } else { "Off" }),
        callback_data,
    )
}

fn notification_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let telegram_available = bool_path(params, &["channels", "telegram_available"]);
    let telegram_enabled = bool_path(params, &["channels", "telegram_enabled"]);
    let current_chat_id = str_path(params, &["current_chat_id"]).unwrap_or("");
    let telegram_chat_id = str_path(params, &["channels", "telegram_chat_id"]);
    let linked_to_current_chat = telegram_enabled
        && !current_chat_id.is_empty()
        && telegram_chat_id == Some(current_chat_id);

    let mut buttons = vec![notification_toggle_button(
        "In app",
        "channel_in_app",
        bool_path(params, &["channels", "in_app_enabled"]),
    )];
    if telegram_available {
        let label = if linked_to_current_chat {
            "Telegram: This chat".to_string()
        } else {
            "Use this chat".to_string()
        };
        buttons.push(callback_button(label, "tgctl:nbind"));
        buttons.push(callback_button("Send test", "tgctl:ntest"));
    } else {
        buttons.push(callback_button("Telegram: No bot", "tgctl:nset"));
    }
    buttons.extend(notification_frequency_buttons(
        params
            .pointer("/frequency/telegram_dedupe_window_seconds")
            .and_then(Value::as_i64)
            .unwrap_or(300) as i32,
    ));

    buttons.extend([
        notification_toggle_button(
            "Compile",
            "group_compile",
            bool_path(params, &["groups", "script_compile_enabled"]),
        ),
        notification_toggle_button(
            "Optimizer",
            "group_optimizer",
            bool_path(params, &["groups", "optimizer_enabled"]),
        ),
        notification_toggle_button(
            "Bot status",
            "group_bot",
            bool_path(params, &["groups", "bot_status_enabled"]),
        ),
    ]);
    buttons.extend([
        notification_toggle_button(
            "Compile queued",
            "event_compile_queued",
            bool_path(params, &["events", "script_compile_queued_enabled"]),
        ),
        notification_toggle_button(
            "Compile started",
            "event_compile_started",
            bool_path(params, &["events", "script_compile_started_enabled"]),
        ),
        notification_toggle_button(
            "Compile done",
            "event_compile_completed",
            bool_path(params, &["events", "script_compile_completed_enabled"]),
        ),
        notification_toggle_button(
            "Compile failed",
            "event_compile_failed",
            bool_path(params, &["events", "script_compile_failed_enabled"]),
        ),
        notification_toggle_button(
            "Opt queued",
            "event_optimizer_queued",
            bool_path(params, &["events", "optimizer_queued_enabled"]),
        ),
        notification_toggle_button(
            "Opt started",
            "event_optimizer_started",
            bool_path(params, &["events", "optimizer_started_enabled"]),
        ),
        notification_toggle_button(
            "Opt canceling",
            "event_optimizer_canceling",
            bool_path(params, &["events", "optimizer_canceling_enabled"]),
        ),
        notification_toggle_button(
            "Opt done",
            "event_optimizer_completed",
            bool_path(params, &["events", "optimizer_completed_enabled"]),
        ),
        notification_toggle_button(
            "Opt failed",
            "event_optimizer_failed",
            bool_path(params, &["events", "optimizer_failed_enabled"]),
        ),
        notification_toggle_button(
            "Opt canceled",
            "event_optimizer_canceled",
            bool_path(params, &["events", "optimizer_canceled_enabled"]),
        ),
        notification_toggle_button(
            "Bot running",
            "event_bot_running",
            bool_path(params, &["events", "bot_running_enabled"]),
        ),
        notification_toggle_button(
            "Bot stopped",
            "event_bot_stopped",
            bool_path(params, &["events", "bot_stopped_enabled"]),
        ),
        notification_toggle_button(
            "Bot error",
            "event_bot_error",
            bool_path(params, &["events", "bot_error_enabled"]),
        ),
    ]);
    buttons.extend([
        callback_button("Back", "tgctl:mset"),
        callback_button("Menu", "tgctl:menu"),
    ]);
    buttons
}

fn notification_frequency_buttons(current_seconds: i32) -> Vec<DeliveryButton> {
    [
        (0, "Spam guard: Off"),
        (300, "Spam guard: 5m"),
        (900, "Spam guard: 15m"),
        (3600, "Spam guard: 1h"),
    ]
    .into_iter()
    .map(|(seconds, label)| {
        let selected = seconds == current_seconds;
        callback_button(
            format!("{label}{}", if selected { " \u{2713}" } else { "" }),
            format!("tgctl:nfreq:{seconds}"),
        )
    })
    .collect()
}

fn notification_toggle_button(label: &str, key: &str, enabled: bool) -> DeliveryButton {
    callback_button(
        format!("{label}: {}", if enabled { "On" } else { "Off" }),
        format!("tgctl:ntog:{key}"),
    )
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
    buttons.extend([
        callback_button("Back", "tgctl:mset"),
        callback_button("Menu", "tgctl:menu"),
    ]);
    buttons
}

fn strategy_chart_market_timeframe_buttons(params: &Value) -> Vec<DeliveryButton> {
    let mut buttons = Vec::new();
    for timeframe in system_timeframes() {
        let selected = string_array_param(params, "market_timeframes")
            .iter()
            .any(|value| value == timeframe);
        let label = if selected {
            format!("✅ {timeframe}")
        } else {
            format!("⬜ {timeframe}")
        };
        buttons.push(callback_button(label, format!("tgctl:mtog:{timeframe}")));
    }
    buttons.extend([
        callback_button("Reset", "tgctl:mclr:timeframes"),
        callback_button("Back", "tgctl:mset"),
        callback_button("Menu", "tgctl:menu"),
    ]);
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
    let mut buttons = strategy_nav_buttons(script_id, symbol, timeframe, "Details");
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
                        callback_button("‹", format!("tgctl:pdec:{index}")),
                        callback_button(
                            truncate_button_label(&value, 16),
                            format!("tgctl:psel:{index}"),
                        ),
                        callback_button("›", format!("tgctl:pinc:{index}")),
                    ];
                }
                if param_is_numeric(params, &param) {
                    return vec![
                        callback_button(label, format!("tgctl:pedit:{index}")),
                        callback_button("-", format!("tgctl:pdec:{index}")),
                        callback_button(
                            truncate_button_label(&value, 16),
                            format!("tgctl:pedit:{index}"),
                        ),
                        callback_button("+", format!("tgctl:pinc:{index}")),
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
        buttons.extend(strategy_nav_buttons(script_id, symbol, timeframe, "Params"));
    } else {
        buttons.extend(strategy_nav_buttons(script_id, symbol, timeframe, "Params"));
    }
    buttons
}

fn strategy_details_buttons(params: &Value) -> Vec<DeliveryButton> {
    let Some(script_id) = id_param(params, "script_id") else {
        return menu_buttons();
    };
    let symbol = str_value(params.get("symbol")).unwrap_or("");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("");
    strategy_nav_buttons(script_id, symbol, timeframe, "Details")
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
    let mut buttons = Vec::new();
    buttons.extend(trade_view_buttons(script_id, symbol, timeframe, view));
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
    buttons.extend(strategy_nav_buttons(script_id, symbol, timeframe, "Trades"));
    buttons
}

fn trade_view_buttons(
    script_id: &str,
    symbol: &str,
    timeframe: &str,
    current_view: &str,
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
        let label = current_page_label(label, view == current_view);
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
                label = selected_option_label(&label);
            }
            callback_button(
                truncate_button_label(&label, 24),
                format!("tgctl:pval:{param_index}:{index}"),
            )
        })
        .collect::<Vec<_>>();
    buttons.push(callback_button("Menu", "tgctl:menu"));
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

fn selected_symbol_label(value: &str, current: &str) -> String {
    selected_label(value, current, SELECTED_SYMBOL_MARK)
}

fn selected_timeframe_label(value: &str, current: &str) -> String {
    selected_label(value, current, SELECTED_TIMEFRAME_MARK)
}

fn selected_option_label(value: &str) -> String {
    format!("{SELECTED_OPTION_MARK}{value}")
}

fn current_page_label(value: &str, selected: bool) -> String {
    if selected {
        format!("{CURRENT_PAGE_MARK}{value}")
    } else {
        value.to_string()
    }
}

fn selected_label(value: &str, current: &str, mark: &str) -> String {
    if !current.is_empty() && value == current {
        format!("{mark}{value}")
    } else {
        value.to_string()
    }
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
