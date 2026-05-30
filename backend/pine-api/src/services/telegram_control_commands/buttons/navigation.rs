use super::*;

pub(super) fn bot_cockpit_buttons(command: &str, params: &Value) -> Vec<DeliveryButton> {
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

pub(super) fn bot_nav_current(command: &str) -> &'static str {
    match command {
        "bot_params" => "Params",
        "bot_trades" => "Fill",
        "bot_details" | "bot_status" | "bot_chart" | "bot_start" | "bot_stop" => "Status",
        _ => "",
    }
}

pub(super) fn bot_nav_buttons(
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

pub(super) fn bot_refresh_button(command: &str, bot_id: &str, page: i64) -> DeliveryButton {
    match command {
        "bot_params" => callback_button("Refresh", format!("tgctl:bparams:{bot_id}")),
        "bot_trades" => callback_button("Refresh", format!("tgctl:btr:{bot_id}:{page}")),
        _ => callback_button("Refresh", format!("tgctl:bdet:{bot_id}")),
    }
}

pub(super) fn bot_toggle_button(bot_id: &str, params: &Value) -> DeliveryButton {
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

pub(super) fn menu_buttons() -> Vec<DeliveryButton> {
    vec![
        callback_button("Strategies", "tgctl:mnav:strategies:10"),
        callback_button("Bots", "tgctl:mnav:bots:10"),
        callback_button("Chart", "tgctl:mnav:mchart"),
        callback_button("Stats", "tgctl:mnav:stats"),
        callback_button("Settings", "tgctl:mnav:mset"),
    ]
}

pub(super) fn stats_nav_buttons(params: &Value, current: &str) -> Vec<DeliveryButton> {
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

pub(super) fn strategy_open_buttons(response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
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

pub(super) fn bot_list_buttons(response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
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

pub(super) fn bot_page_size(response: &OpsExecuteResponse) -> usize {
    response
        .result
        .get("page_size")
        .and_then(Value::as_u64)
        .unwrap_or(10)
        .clamp(1, 50) as usize
}

pub(super) fn bot_open_label(_index: usize, bot: &Value) -> String {
    let symbol = str_value(bot.get("symbol")).unwrap_or("-");
    let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
    let strategy = str_value(bot.get("strategy_name"))
        .or_else(|| str_value(bot.pointer("/config/script_name")))
        .unwrap_or("Strategy");
    truncate_button_label(&format!("{symbol} {timeframe} - {strategy}"), 40)
}

pub(super) fn strategy_list_buttons(
    params: &Value,
    response: &OpsExecuteResponse,
) -> Vec<DeliveryButton> {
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

pub(super) fn strategy_import_text_buttons(params: &Value) -> Vec<DeliveryButton> {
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

pub(super) fn strategy_import_file_buttons() -> Vec<DeliveryButton> {
    vec![callback_button("Cancel", "tgctl:cancel")]
}

pub(super) fn bot_create_strategy_list_buttons(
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

pub(super) fn strategy_page_size(response: &OpsExecuteResponse) -> usize {
    response
        .result
        .get("page_size")
        .and_then(Value::as_u64)
        .unwrap_or(10)
        .clamp(1, 25) as usize
}

pub(super) fn strategy_offset(response: &OpsExecuteResponse) -> i64 {
    response
        .result
        .get("offset")
        .and_then(Value::as_i64)
        .unwrap_or(0)
        .max(0)
}

pub(super) fn strategy_open_label(index: i64, strategy: &Value) -> String {
    let name = str_value(strategy.get("name")).unwrap_or("Strategy");
    truncate_button_label(&format!("{index}. {name}"), 40)
}

pub(super) fn truncate_button_label(value: &str, max_chars: usize) -> String {
    let mut chars = value.chars();
    let prefix = chars.by_ref().take(max_chars).collect::<String>();
    if chars.next().is_some() {
        format!("{prefix}...")
    } else {
        prefix
    }
}

pub(super) fn strategy_nav_buttons(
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

pub(super) fn strategy_chart_buttons(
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

pub(super) fn market_chart_buttons(
    params: &Value,
    response: &OpsExecuteResponse,
) -> Vec<DeliveryButton> {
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

pub(super) fn market_nav_buttons(params: &Value, current: &str) -> Vec<DeliveryButton> {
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

pub(super) fn strategy_chart_market_buttons(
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

pub(super) fn strategy_chart_market_settings_root_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let hints_enabled = params
        .pointer("/telegram_ui/hints_enabled")
        .or_else(|| params.get("hints_enabled"))
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let mut buttons = vec![
        callback_button(t(language, TextKey::Language), "tgctl:mnav:langset"),
        callback_button(t(language, TextKey::Interface), "tgctl:sg:interface"),
        callback_button(t(language, TextKey::Market), "tgctl:sg:market"),
        callback_button(t(language, TextKey::Formats), "tgctl:sg:formats"),
        callback_button(t(language, TextKey::Automation), "tgctl:sg:automation"),
        callback_button(t(language, TextKey::About), "tgctl:mnav:about"),
    ];
    let hints_label = if hints_enabled {
        format!("\u{2713} {}", t(language, TextKey::Hints))
    } else {
        t(language, TextKey::Hints).to_string()
    };
    buttons.push(callback_button(hints_label, "tgctl:hinttog"));
    buttons
}
