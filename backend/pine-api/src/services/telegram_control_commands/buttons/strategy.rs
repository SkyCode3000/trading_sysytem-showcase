use super::*;

pub(super) fn strategy_chart_market_pairs_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let selected = string_array_param(params, "market_symbols_selected");
    let mut buttons = Vec::new();
    for symbol in string_array_param(params, "market_symbols")
        .into_iter()
        .take(12)
    {
        let symbol_key = callback_symbol(&symbol);
        let is_selected = selected.iter().any(|value| value == &symbol);
        let label = current_page_label_with_icon(&fmt, &symbol, is_selected);
        buttons.push(callback_button(
            truncate_button_label(&label, 18),
            format!("tgctl:msel:{symbol_key}"),
        ));
        buttons.push(callback_button(
            "\u{2191}",
            format!("tgctl:msup:{symbol_key}"),
        ));
        buttons.push(callback_button(
            "\u{2193}",
            format!("tgctl:msdown:{symbol_key}"),
        ));
    }
    if !selected.is_empty() {
        buttons.push(callback_button(phrase(language, "Delete"), "tgctl:msdel"));
    }
    buttons.push(callback_button(phrase(language, "Add pair"), "tgctl:msadd"));
    buttons.push(callback_button(
        t(language, TextKey::Back),
        "tgctl:sg:market",
    ));
    buttons
}

pub(super) fn strategy_chart_market_timeframe_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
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
    buttons.push(callback_button(
        t(language, TextKey::Back),
        "tgctl:sg:market",
    ));
    buttons
}

pub(in crate::services::telegram_control_commands) fn chart_symbols_for_params(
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

pub(in crate::services::telegram_control_commands) fn chart_timeframes_for_params(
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

pub(super) fn system_timeframes() -> Vec<&'static str> {
    vec![
        "1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "6h", "8h", "12h", "1d", "3d", "1w", "1M",
    ]
}

pub(super) fn string_array_param(params: &Value, key: &str) -> Vec<String> {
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

pub(super) fn display_mode_param(params: &Value, screen: &str) -> Option<TelegramDisplayMode> {
    params
        .get("display_modes")
        .and_then(|value| value.get(screen))
        .and_then(Value::as_str)
        .and_then(TelegramDisplayMode::parse)
}

pub(super) fn bool_path(params: &Value, path: &[&str]) -> bool {
    path.iter()
        .try_fold(params, |value, key| value.get(*key))
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

pub(super) fn str_path<'a>(params: &'a Value, path: &[&str]) -> Option<&'a str> {
    path.iter()
        .try_fold(params, |value, key| value.get(*key))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
}

pub(super) fn string_array_path(params: &Value, path: &[&str]) -> Vec<String> {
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

pub(super) fn strategy_cockpit_buttons(params: &Value) -> Vec<DeliveryButton> {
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

pub(super) fn strategy_params_buttons(
    params: &Value,
    response: &OpsExecuteResponse,
) -> Vec<DeliveryButton> {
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

pub(super) fn strategy_backtest_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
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

pub(super) fn numeric_backtest_setting_buttons(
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

pub(super) fn select_backtest_setting_buttons(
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

pub(super) fn backtest_setting_value_label(settings: &Value, key: &str) -> String {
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

pub(super) fn strategy_details_buttons(params: &Value) -> Vec<DeliveryButton> {
    let Some(script_id) = id_param(params, "script_id") else {
        return menu_buttons();
    };
    let symbol = str_value(params.get("symbol")).unwrap_or("");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("");
    let fmt = TelegramFormatContext::from_value(params);
    strategy_nav_buttons(script_id, symbol, timeframe, "Details", &fmt)
}

pub(super) fn strategy_trades_buttons(params: &Value) -> Vec<DeliveryButton> {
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

pub(super) fn trade_view_buttons(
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

pub(super) fn param_is_select(params: &Value, param: &Value) -> bool {
    param_kind(params, param).eq_ignore_ascii_case("select")
        || param_options(params, param).is_some_and(|items| !items.is_empty())
}

pub(super) fn param_is_bool(params: &Value, param: &Value) -> bool {
    matches!(param_kind(params, param).as_str(), "bool" | "boolean")
        || param.get("default").and_then(Value::as_bool).is_some()
        || schema_for_param(params, param)
            .and_then(|input| input.get("default"))
            .and_then(Value::as_bool)
            .is_some()
}

pub(super) fn param_is_numeric(params: &Value, param: &Value) -> bool {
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

pub(super) fn param_is_color(params: &Value, param: &Value) -> bool {
    matches!(param_kind(params, param).as_str(), "color" | "colour")
}

pub(super) fn numeric_adjust_button_labels(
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

pub(super) fn at_numeric_bound(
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

pub(super) fn param_numeric_bound(params: &Value, param: &Value, key: &str) -> Option<f64> {
    param
        .get(key)
        .and_then(Value::as_f64)
        .or_else(|| schema_for_param(params, param)?.get(key)?.as_f64())
}

pub(super) fn param_kind(params: &Value, param: &Value) -> String {
    str_value(param.get("kind"))
        .or_else(|| {
            schema_for_param(params, param).and_then(|input| str_value(input.get("input_kind")))
        })
        .or_else(|| schema_for_param(params, param).and_then(|input| str_value(input.get("type"))))
        .unwrap_or("")
        .to_ascii_lowercase()
}

pub(super) fn param_options<'a>(params: &'a Value, param: &'a Value) -> Option<&'a Vec<Value>> {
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

pub(super) fn schema_for_param<'a>(params: &'a Value, param: &Value) -> Option<&'a Value> {
    let id = str_value(param.get("id"))?;
    schema_param(params, id)
}

pub(super) fn param_button_label<'a>(params: &'a Value, param: &'a Value) -> &'a str {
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

pub(super) fn param_current_value(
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

pub(super) fn param_current_raw_value(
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

pub(super) fn value_as_f64(value: &Value) -> Option<f64> {
    value
        .as_f64()
        .or_else(|| value.as_str()?.trim().replace(',', ".").parse::<f64>().ok())
}

pub(super) fn param_value_matches_type(params: &Value, param: &Value, value: &Value) -> bool {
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

pub(super) fn option_callback_value(option: &Value) -> Value {
    match option {
        Value::Object(object) => object
            .get("value")
            .cloned()
            .unwrap_or_else(|| option.clone()),
        _ => option.clone(),
    }
}

pub(super) fn values_match(left: &Value, right: &Value) -> bool {
    left == right || button_value_label(left).eq_ignore_ascii_case(&button_value_label(right))
}

pub(super) fn selected_symbol_label(
    fmt: &TelegramFormatContext,
    value: &str,
    current: &str,
) -> String {
    selected_label(value, current, fmt.pair_selected_icon())
}

pub(super) fn selected_timeframe_label(
    fmt: &TelegramFormatContext,
    value: &str,
    current: &str,
) -> String {
    selected_label(value, current, fmt.timeframe_selected_icon())
}

pub(super) fn selected_option_label(fmt: &TelegramFormatContext, value: &str) -> String {
    format!("{} {value}", fmt.option_selected_icon())
}

pub(super) fn current_page_label_with_icon(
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

pub(super) fn selected_text_key_label(
    fmt: &TelegramFormatContext,
    language: TelegramLanguage,
    key: TextKey,
    selected: bool,
) -> String {
    current_page_label_with_icon(fmt, t(language, key), selected)
}

pub(super) fn selected_label(value: &str, current: &str, mark: &str) -> String {
    if !current.is_empty() && value == current {
        format!("{mark} {value}")
    } else {
        value.to_string()
    }
}

pub(super) fn arrow_pair(fmt: &TelegramFormatContext) -> (&str, &str) {
    split_pair(fmt.arrow_pair_icon(), "‹", "›")
}

pub(super) fn numeric_adjust_pair(fmt: &TelegramFormatContext) -> (&str, &str) {
    split_pair(fmt.numeric_adjust_icon(), "-", "+")
}

pub(super) fn split_pair<'a>(
    pair: &'a str,
    default_left: &'static str,
    default_right: &'static str,
) -> (&'a str, &'a str) {
    let mut parts = pair.split_whitespace();
    let left = parts.next().unwrap_or(default_left);
    let right = parts.next().unwrap_or(default_right);
    (left, right)
}

pub(super) fn param_value_label(params: &Value, param: &Value, value: &Value) -> String {
    if param_is_color(params, param) {
        return color_value_label(value);
    }
    button_value_label(value)
}

pub(super) fn button_value_label(value: &Value) -> String {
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

pub(super) fn color_value_label(value: &Value) -> String {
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

pub(super) fn schema_param<'a>(params: &'a Value, id: &str) -> Option<&'a Value> {
    params
        .get("input_schema")
        .and_then(Value::as_array)?
        .iter()
        .find(|input| str_value(input.get("id")) == Some(id))
}

pub(super) fn is_generic_input_label(value: &str) -> bool {
    let normalized = value.trim().trim_end_matches(':');
    if let Some(number) = normalized.strip_prefix("Input ") {
        return !number.is_empty() && number.chars().all(|ch| ch.is_ascii_digit());
    }
    if let Some(number) = normalized.strip_prefix("input_") {
        return !number.is_empty() && number.chars().all(|ch| ch.is_ascii_digit());
    }
    false
}

pub(super) fn chart_symbols(response: &OpsExecuteResponse) -> Vec<String> {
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

pub(super) fn chart_timeframes(response: &OpsExecuteResponse) -> Vec<String> {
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

pub(super) fn push_string_array(target: &mut Vec<String>, value: Option<&Value>) {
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

pub(super) fn dedupe(values: Vec<String>) -> Vec<String> {
    let mut result = Vec::new();
    for value in values {
        if !result.iter().any(|item| item == &value) {
            result.push(value);
        }
    }
    result
}

pub(super) fn chart_callback(script_id: &str, symbol: &str, timeframe: &str) -> String {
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

pub(super) fn market_chart_callback(symbol: &str, timeframe: &str) -> String {
    let callback = format!("tgctl:mchart:{symbol}:{timeframe}");
    if callback.as_bytes().len() <= 64 {
        callback
    } else {
        "tgctl:mnav:mchart".to_string()
    }
}

pub(super) fn status_callback(script_id: &str, symbol: &str, timeframe: &str) -> String {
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

pub(super) fn trades_callback(script_id: &str, symbol: &str, timeframe: &str) -> String {
    trades_page_callback(script_id, symbol, timeframe, 0, "all")
}

pub(super) fn trades_page_callback(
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

pub(super) fn callback_symbol(symbol: &str) -> String {
    symbol
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric())
        .collect()
}

pub(super) fn params_callback(script_id: &str, symbol: &str, timeframe: &str) -> String {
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

pub(super) fn backtest_callback(script_id: &str, symbol: &str, timeframe: &str) -> String {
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

pub(super) fn callback_button(
    label: impl Into<String>,
    callback_data: impl Into<String>,
) -> DeliveryButton {
    let label = label.into();
    let callback_data = callback_data.into();
    debug_assert!(
        (1..=64).contains(&callback_data.as_bytes().len()),
        "Telegram callback_data must be 1..=64 bytes"
    );
    let layout = layout_hint_for_callback(&callback_data);
    let button = DeliveryButton::callback(label, callback_data);
    match layout {
        Some(layout) => button.with_layout(layout),
        None => button,
    }
}

fn layout_hint_for_callback(callback_data: &str) -> Option<DeliveryButtonLayoutHint> {
    if callback_data.starts_with("tgctl:mnav:") || callback_data.starts_with("tgctl:sg:") {
        return Some(DeliveryButtonLayoutHint::MenuNav);
    }
    if callback_data.starts_with("tgctl:tzmode:")
        || callback_data.starts_with("tgctl:lang:")
        || callback_data.starts_with("tgctl:numfmt:")
        || callback_data.starts_with("tgctl:ctset:")
    {
        return Some(DeliveryButtonLayoutHint::Full);
    }
    if callback_data.starts_with("tgctl:icset:") {
        return Some(DeliveryButtonLayoutHint::IconGrid);
    }
    if callback_data.starts_with("tgctl:msnoop:")
        || callback_data.starts_with("tgctl:msrm:")
        || callback_data.starts_with("tgctl:msel:")
        || callback_data.starts_with("tgctl:msup:")
        || callback_data.starts_with("tgctl:msdown:")
    {
        return Some(DeliveryButtonLayoutHint::PairManage);
    }
    if callback_data == "tgctl:msadd"
        || callback_data == "tgctl:msdel"
        || callback_data == "tgctl:bcreate"
        || callback_data.starts_with("tgctl:bstart:")
        || callback_data.starts_with("tgctl:bstop:")
        || callback_data == "tgctl:hinttog"
        || callback_data == "tgctl:preset"
        || callback_data == "tgctl:btrst"
    {
        return Some(DeliveryButtonLayoutHint::Full);
    }
    if callback_data == "tgctl:dset"
        || callback_data.starts_with("tgctl:dmode:")
        || callback_data == "tgctl:nset"
        || callback_data == "tgctl:nbind"
        || callback_data == "tgctl:ntest"
        || callback_data == "tgctl:ctheme"
        || callback_data == "tgctl:clset"
        || callback_data.starts_with("tgctl:cltog:")
        || callback_data == "tgctl:pctset"
        || callback_data.starts_with("tgctl:pctstyle:")
        || callback_data.starts_with("tgctl:pctprec:")
        || callback_data == "tgctl:unitset"
        || callback_data.starts_with("tgctl:unit:")
        || callback_data == "tgctl:aiset"
        || callback_data.starts_with("tgctl:aitog:")
        || callback_data.starts_with("tgctl:aimode:")
        || callback_data.starts_with("tgctl:cttl:")
        || callback_data == "tgctl:vset"
        || callback_data.starts_with("tgctl:vtog:")
        || callback_data.starts_with("tgctl:ntog:")
        || callback_data.starts_with("tgctl:nfreq:")
        || callback_data == "tgctl:iset"
        || callback_data.starts_with("tgctl:icpick:")
    {
        return Some(DeliveryButtonLayoutHint::SettingsPair);
    }
    None
}

pub(super) fn int_param(params: &Value, key: &str, default: i64) -> i64 {
    params.get(key).and_then(Value::as_i64).unwrap_or(default)
}

pub(super) fn id_param<'a>(params: &'a Value, key: &str) -> Option<&'a str> {
    str_value(params.get(key)).filter(|value| is_uuid(value))
}
