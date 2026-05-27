use serde_json::Value;

use crate::delivery::DeliveryButton;
use crate::services::ops::OpsExecuteResponse;

use super::helpers::{is_uuid, merged_strategy_params, str_value};

const DEFAULT_CHART_SYMBOLS: &[&str] = &[
    "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "DOGEUSDT", "XRPUSDT",
];
const DEFAULT_CHART_TIMEFRAMES: &[&str] = &["1m", "5m", "15m", "1h", "4h", "1d"];

pub(super) fn confirmation_buttons(response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
    str_value(response.result.get("confirmation_token"))
        .map(|token| {
            vec![
                callback_button("Confirm", format!("ops_confirm:{token}")),
                callback_button("Cancel", format!("ops_cancel:{token}")),
                callback_button("Menu", "tgctl:menu"),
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
        "help" => menu_buttons(),
        "bots" => vec![
            callback_button(
                "Refresh",
                format!("tgctl:bots:{}", int_param(params, "limit", 10)),
            ),
            callback_button("Stats", "tgctl:stats"),
            callback_button("Menu", "tgctl:menu"),
        ],
        "strategies" => strategy_list_buttons(params, response),
        "status" => id_param(params, "script_id")
            .map(|script_id| {
                vec![
                    callback_button("Refresh", format!("tgctl:status:{script_id}")),
                    callback_button("Chart", format!("tgctl:chart:{script_id}")),
                    callback_button("Params", format!("tgctl:params:{script_id}")),
                    callback_button("Optimizer", format!("tgctl:optimizer:{script_id}")),
                    callback_button("Market", format!("tgctl:market:{script_id}")),
                    callback_button("Explain", format!("tgctl:explain:{script_id}")),
                    callback_button("Scan", format!("tgctl:scan:{script_id}")),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "chart" => strategy_chart_buttons(params, response),
        "params" => strategy_params_buttons(params, response),
        "params_options" => strategy_param_options_buttons(params, response),
        "optimizer" | "market" | "explain" => strategy_cockpit_buttons(params),
        "scan_status" => id_param(params, "script_id")
            .map(|script_id| {
                vec![
                    callback_button("Refresh", format!("tgctl:scan:{script_id}")),
                    callback_button("Run", format!("tgctl:scanrun:{script_id}")),
                    callback_button("Status", format!("tgctl:status:{script_id}")),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "scan_run" => id_param(params, "script_id")
            .map(|script_id| {
                vec![
                    callback_button("Scan status", format!("tgctl:scan:{script_id}")),
                    callback_button("Jobs", "tgctl:jobs:10"),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "bot_status" => id_param(params, "bot_id")
            .map(|bot_id| {
                vec![
                    callback_button("Refresh", format!("tgctl:bot:{bot_id}")),
                    callback_button("Bots", "tgctl:bots:10"),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "stats" => vec![
            callback_button("Refresh", "tgctl:stats"),
            callback_button("Bots", "tgctl:bots:10"),
            callback_button("Jobs", "tgctl:jobs:10"),
            callback_button("Menu", "tgctl:menu"),
        ],
        "price" => str_value(params.get("symbol"))
            .map(|symbol| {
                vec![
                    callback_button("Refresh", format!("tgctl:price:{symbol}")),
                    callback_button("Quote", format!("tgctl:quote:{symbol}")),
                    callback_button("24h", format!("tgctl:ticker:{symbol}")),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "quote" => str_value(params.get("symbol"))
            .map(|symbol| {
                vec![
                    callback_button("Refresh", format!("tgctl:quote:{symbol}")),
                    callback_button("Price", format!("tgctl:price:{symbol}")),
                    callback_button("24h", format!("tgctl:ticker:{symbol}")),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "ticker" => str_value(params.get("symbol"))
            .map(|symbol| {
                vec![
                    callback_button("Refresh", format!("tgctl:ticker:{symbol}")),
                    callback_button("Price", format!("tgctl:price:{symbol}")),
                    callback_button("Quote", format!("tgctl:quote:{symbol}")),
                    callback_button("Stats", "tgctl:stats"),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "jobs" => vec![
            callback_button(
                "Refresh",
                format!("tgctl:jobs:{}", int_param(params, "limit", 10)),
            ),
            callback_button("Stats", "tgctl:stats"),
            callback_button("Menu", "tgctl:menu"),
        ],
        "job" => id_param(params, "job_id")
            .map(|job_id| {
                vec![
                    callback_button("Refresh", format!("tgctl:job:{job_id}")),
                    callback_button("Jobs", "tgctl:jobs:10"),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "events" => vec![
            callback_button(
                "Refresh",
                format!("tgctl:events:{}", int_param(params, "limit", 5)),
            ),
            callback_button("Jobs", "tgctl:jobs:10"),
            callback_button("Menu", "tgctl:menu"),
        ],
        _ => menu_buttons(),
    }
}

fn menu_buttons() -> Vec<DeliveryButton> {
    vec![
        callback_button("Bots", "tgctl:bots:10"),
        callback_button("Strategies", "tgctl:strategies:10"),
        callback_button("Market", "tgctl:price:BTCUSDT"),
        callback_button("Stats", "tgctl:stats"),
        callback_button("Jobs", "tgctl:jobs:10"),
        callback_button("AI usage", "tgctl:ai_usage:24"),
        callback_button("Delivery", "tgctl:events:5"),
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
    buttons.push(callback_button("Menu", "tgctl:menu"));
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

fn strategy_chart_buttons(params: &Value, response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
    let Some(script_id) = id_param(params, "script_id") else {
        return menu_buttons();
    };
    let current_symbol = str_value(params.get("symbol")).unwrap_or("");
    let current_timeframe = str_value(params.get("timeframe")).unwrap_or("");
    let mut buttons = Vec::new();
    buttons.extend(
        chart_symbols(response)
            .into_iter()
            .filter(|symbol| symbol != current_symbol)
            .take(3)
            .map(|symbol| {
                callback_button(
                    symbol.clone(),
                    chart_callback(script_id, &symbol, current_timeframe),
                )
            }),
    );
    buttons.extend(
        chart_timeframes(response)
            .into_iter()
            .filter(|timeframe| timeframe != current_timeframe)
            .take(3)
            .map(|timeframe| {
                callback_button(
                    timeframe.clone(),
                    chart_callback(script_id, current_symbol, &timeframe),
                )
            }),
    );
    buttons.extend([
        callback_button("Status", format!("tgctl:status:{script_id}")),
        callback_button(
            "Params",
            params_callback(script_id, current_symbol, current_timeframe),
        ),
        callback_button("Menu", "tgctl:menu"),
    ]);
    buttons
}

fn strategy_cockpit_buttons(params: &Value) -> Vec<DeliveryButton> {
    let Some(script_id) = id_param(params, "script_id") else {
        return menu_buttons();
    };
    let symbol = str_value(params.get("symbol")).unwrap_or("");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("");
    vec![
        callback_button("Chart", chart_callback(script_id, symbol, timeframe)),
        callback_button("Status", format!("tgctl:status:{script_id}")),
        callback_button("Params", params_callback(script_id, symbol, timeframe)),
        callback_button("Optimizer", format!("tgctl:optimizer:{script_id}")),
        callback_button("Menu", "tgctl:menu"),
    ]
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
            .take(12)
            .enumerate()
            .flat_map(|(index, param)| {
                let label = param_button_label(params, &param);
                let label = truncate_button_label(label, 16);
                let value = param_current_value(response, params, &param)
                    .unwrap_or_else(|| "-".to_string());
                let is_bool = param_is_bool(&param);
                let value_callback = if is_bool {
                    if param_current_bool(response, params, &param).unwrap_or(false) {
                        format!("tgctl:pdec:{index}")
                    } else {
                        format!("tgctl:pinc:{index}")
                    }
                } else if param_is_select(&param) {
                    format!("tgctl:psel:{index}")
                } else {
                    format!("tgctl:pedit:{index}")
                };
                [
                    callback_button(label, format!("tgctl:pedit:{index}")),
                    callback_button("◀", format!("tgctl:pdec:{index}")),
                    callback_button(truncate_button_label(&value, 16), value_callback),
                    callback_button("▶", format!("tgctl:pinc:{index}")),
                ]
            }),
    );
    buttons.extend([
        callback_button("Chart", chart_callback(script_id, symbol, timeframe)),
        callback_button("Status", format!("tgctl:status:{script_id}")),
        callback_button("Menu", "tgctl:menu"),
    ]);
    buttons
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
    let mut buttons = merged_params
        .get(param_index)
        .and_then(|param| param.get("options"))
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .take(12)
        .enumerate()
        .map(|(index, option)| {
            callback_button(
                truncate_button_label(&button_value_label(option), 24),
                format!("tgctl:pval:{param_index}:{index}"),
            )
        })
        .collect::<Vec<_>>();
    buttons.push(callback_button(
        "Back",
        params_callback(script_id, symbol, timeframe),
    ));
    buttons.push(callback_button("Menu", "tgctl:menu"));
    buttons
}

fn param_is_select(param: &Value) -> bool {
    str_value(param.get("kind")).is_some_and(|kind| kind.eq_ignore_ascii_case("select"))
        || param
            .get("options")
            .and_then(Value::as_array)
            .is_some_and(|items| !items.is_empty())
}

fn param_is_bool(param: &Value) -> bool {
    str_value(param.get("kind"))
        .is_some_and(|kind| matches!(kind.to_ascii_lowercase().as_str(), "bool" | "boolean"))
        || param.get("default").and_then(Value::as_bool).is_some()
}

fn param_button_label<'a>(params: &'a Value, param: &'a Value) -> &'a str {
    let id = str_value(param.get("id")).unwrap_or("");
    let schema_title = schema_param(params, id)
        .and_then(|input| str_value(input.get("title")))
        .map(str::trim)
        .filter(|value| !value.is_empty() && !is_generic_input_label(value));
    schema_title
        .or_else(|| {
            str_value(param.get("label"))
                .map(str::trim)
                .filter(|value| !value.is_empty() && !is_generic_input_label(value))
        })
        .or_else(|| {
            str_value(param.get("label"))
                .map(str::trim)
                .filter(|value| !value.is_empty())
        })
        .or_else(|| (!id.is_empty()).then_some(id))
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
        .map(button_value_label)
        .or_else(|| {
            response
                .result
                .pointer("/opportunity_radar/best_opportunity/inputs")
                .and_then(Value::as_array)?
                .iter()
                .find(|input| str_value(input.get("id")) == Some(id))
                .and_then(|input| input.get("value"))
                .map(button_value_label)
        })
        .or_else(|| {
            param
                .get("default")
                .or_else(|| schema_param(params, id).and_then(|input| input.get("default")))
                .map(button_value_label)
        })
}

fn param_current_bool(
    response: &OpsExecuteResponse,
    params: &Value,
    param: &Value,
) -> Option<bool> {
    let id = str_value(param.get("id"))?;
    params
        .get("input_overrides")
        .and_then(|value| value.get(id))
        .and_then(Value::as_bool)
        .or_else(|| {
            response
                .result
                .pointer("/opportunity_radar/best_opportunity/inputs")
                .and_then(Value::as_array)?
                .iter()
                .find(|input| str_value(input.get("id")) == Some(id))
                .and_then(|input| input.get("value"))
                .and_then(Value::as_bool)
        })
        .or_else(|| {
            param
                .get("default")
                .or_else(|| schema_param(params, id).and_then(|input| input.get("default")))
                .and_then(Value::as_bool)
        })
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

fn schema_param<'a>(params: &'a Value, id: &str) -> Option<&'a Value> {
    params
        .get("input_schema")
        .and_then(Value::as_array)?
        .iter()
        .find(|input| str_value(input.get("id")) == Some(id))
}

fn is_generic_input_label(value: &str) -> bool {
    let Some(number) = value.trim().strip_prefix("Input ") else {
        return false;
    };
    !number.is_empty() && number.chars().all(|ch| ch.is_ascii_digit())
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
