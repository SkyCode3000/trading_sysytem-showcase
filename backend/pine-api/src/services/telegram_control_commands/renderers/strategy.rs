use serde_json::Value;

use crate::data::SymbolMarketStat;
use crate::services::ops::OpsExecuteResponse;

use super::super::helpers::{
    format_score, merged_strategy_params, short_text, str_value, truncate_text,
};
use super::super::metric_cards::{
    render_chart_backtest_summary, render_chart_period_lines, render_compact_backtest_summary,
};
use super::{
    format_percent, format_price, html_bold, html_code, html_escape, html_line, strategy_name,
    string_array_label,
};

pub(in crate::services::telegram_control_commands) fn render_strategy_list_result(
    response: &OpsExecuteResponse,
) -> String {
    let strategies = response
        .result
        .get("strategies")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if strategies.is_empty() {
        return format!("{}\nNo strategies found.", html_bold("Recent strategies"));
    }

    let page_size = response
        .result
        .get("page_size")
        .and_then(Value::as_i64)
        .unwrap_or(10)
        .clamp(1, 25);
    let offset = response
        .result
        .get("offset")
        .and_then(Value::as_i64)
        .unwrap_or(0)
        .max(0);
    let visible = strategies.len().min(page_size as usize);
    let start = offset + 1;
    let end = offset + visible as i64;
    let query = str_value(response.result.get("query"));
    let mut lines = vec![html_bold("Recent strategies")];
    lines.push(format!("Showing {start}-{end}"));
    if let Some(query) = query.filter(|value| !value.is_empty()) {
        lines.push(html_line("Filter", query));
    }
    lines.push("\nOpen a strategy from the buttons below.".to_string());
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_status_result(
    response: &OpsExecuteResponse,
) -> String {
    let result = &response.result;
    let script = result.get("script");
    let passport = result.get("passport");
    let compile = result.get("compile");
    let health = result.get("latest_health");
    let decision = result.get("decision");
    let bots = result
        .get("bots")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    let name = script
        .and_then(|value| str_value(value.get("name")))
        .unwrap_or("-");
    let script_id = script
        .and_then(|value| str_value(value.get("id")))
        .map(short_text)
        .unwrap_or_else(|| "-".to_string());
    let compile_status = compile
        .and_then(|value| str_value(value.get("status")))
        .unwrap_or("unknown");
    let compile_stage = compile
        .and_then(|value| str_value(value.get("stage")))
        .unwrap_or("-");
    let readiness = passport
        .and_then(|value| str_value(value.get("readiness_label")))
        .or_else(|| passport.and_then(|value| str_value(value.get("readiness_state"))))
        .unwrap_or("unknown");
    let risk = passport
        .and_then(|value| str_value(value.get("risk_level")))
        .unwrap_or("unknown");
    let decision_label = decision
        .and_then(|value| str_value(value.get("label")))
        .or_else(|| decision.and_then(|value| str_value(value.get("state"))))
        .unwrap_or("unknown");

    let mut lines = vec![
        html_bold("Strategy"),
        html_bold(name),
        format!("id: {}", html_code(&script_id)),
        String::new(),
        html_line("Compile", &format!("{compile_status} | {compile_stage}")),
        html_line("Passport", &format!("{readiness} | risk {risk}")),
        html_line("Decision", decision_label),
        html_line("Bots", &bots.len().to_string()),
    ];
    if let Some(health) = health.and_then(Value::as_object) {
        let state = health
            .get("monitor_state")
            .and_then(Value::as_str)
            .unwrap_or("unknown");
        let score = health
            .get("health_score")
            .and_then(Value::as_f64)
            .map(format_score)
            .unwrap_or_else(|| "-".to_string());
        lines.push(html_line("Health", &format!("{state} | score {score}")));
    }
    if let Some(reason) = decision.and_then(|value| str_value(value.get("reason"))) {
        lines.push(format!(
            "\n{}: {}",
            html_bold("Reason"),
            html_escape(&truncate_text(reason, 180))
        ));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_chart_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    range_label: Option<&str>,
    backtest_summary: Option<&Value>,
    render_error: Option<&str>,
) -> String {
    let script = response.result.get("script");
    let name = script
        .and_then(|value| str_value(value.get("name")))
        .unwrap_or("Strategy");
    let symbol = symbol.unwrap_or("-");
    let timeframe = timeframe.unwrap_or("-");
    let mut lines = vec![
        format!("{} {}", "\u{1f4c8}", html_bold(name)),
        chart_caption_row("Market", &format!("{symbol} / {timeframe}")),
    ];
    if let Some(range_label) = range_label {
        lines.extend(render_chart_period_lines(range_label));
    }
    if let Some(backtest_lines) = render_chart_backtest_summary(backtest_summary) {
        lines.extend(backtest_lines);
    }
    if let Some(error) = render_error {
        lines.push(format!(
            "\n{}: {}",
            html_bold("Chart image is unavailable"),
            html_escape(&truncate_text(error, 160))
        ));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_params_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    input_overrides: Option<&Value>,
    input_schema: Option<&Value>,
    backtest_summary: Option<&Value>,
) -> String {
    let name = strategy_name(&response.result);
    let has_params = !merged_strategy_params(&response.result, input_schema).is_empty();
    let _ = input_overrides;
    let mut lines = vec![html_bold(&format!("{name} params"))];
    if let (Some(symbol), Some(timeframe)) = (symbol, timeframe) {
        let summary = render_compact_backtest_summary(backtest_summary)
            .map(|summary| format!(" {}", html_escape(&summary)))
            .unwrap_or_default();
        lines.push(format!(
            "{}{summary}",
            chart_caption_row("Market", &format!("{symbol} / {timeframe}"))
        ));
    }
    if !has_params {
        lines.push("\nNo editable parameter grid is stored for this strategy yet.".to_string());
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_param_edit_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    input_overrides: Option<&Value>,
    input_schema: Option<&Value>,
    param_index: usize,
) -> String {
    let Some(param) = strategy_param(&response.result, input_schema, param_index) else {
        return "Input is unavailable.".to_string();
    };
    let id = str_value(param.get("id")).unwrap_or("-");
    let label = strategy_param_label(&param, input_schema).unwrap_or(id);
    let current = current_strategy_inputs(&response.result, input_overrides, input_schema)
        .get(id)
        .map(telegram_value_label)
        .unwrap_or_else(|| "-".to_string());
    let mut lines = vec![html_bold(label), html_code(&current)];
    if let (Some(symbol), Some(timeframe)) = (symbol, timeframe) {
        lines.push(html_code(&format!("{symbol} / {timeframe}")));
    }
    lines.push("\nSend an exact value as the next message.".to_string());
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_param_options_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    input_overrides: Option<&Value>,
    input_schema: Option<&Value>,
    param_index: usize,
) -> String {
    let Some(param) = strategy_param(&response.result, input_schema, param_index) else {
        return "Input is unavailable.".to_string();
    };
    let id = str_value(param.get("id")).unwrap_or("-");
    let label = strategy_param_label(&param, input_schema).unwrap_or(id);
    let current = current_strategy_inputs(&response.result, input_overrides, input_schema)
        .get(id)
        .map(telegram_value_label)
        .unwrap_or_else(|| "-".to_string());
    let mut lines = vec![html_bold(label), html_line("Selected", &current)];
    if let (Some(symbol), Some(timeframe)) = (symbol, timeframe) {
        lines.push(html_code(&format!("{symbol} / {timeframe}")));
    }
    lines.push("\nChoose a value below.".to_string());
    lines.join("\n")
}

fn strategy_param(
    result: &Value,
    input_schema: Option<&Value>,
    param_index: usize,
) -> Option<Value> {
    merged_strategy_params(result, input_schema)
        .into_iter()
        .nth(param_index)
}

fn current_strategy_inputs(
    result: &Value,
    input_overrides: Option<&Value>,
    input_schema: Option<&Value>,
) -> serde_json::Map<String, Value> {
    let mut inputs = serde_json::Map::new();
    if let Some(best_inputs) = result
        .pointer("/opportunity_radar/best_opportunity/inputs")
        .and_then(Value::as_array)
    {
        for input in best_inputs {
            let Some(id) = str_value(input.get("id")) else {
                continue;
            };
            if let Some(value) = input.get("value").filter(|value| !value.is_null()) {
                inputs.insert(id.to_string(), value.clone());
            }
        }
    }
    if let Some(schema) = input_schema.and_then(Value::as_array) {
        for input in schema {
            let Some(id) = str_value(input.get("id")) else {
                continue;
            };
            if inputs.contains_key(id) {
                continue;
            }
            if let Some(default) = input.get("default").filter(|value| !value.is_null()) {
                inputs.insert(id.to_string(), default.clone());
            }
        }
    }
    if let Some(object) = input_overrides.and_then(Value::as_object) {
        for (id, value) in object {
            if !value.is_null() {
                inputs.insert(id.clone(), value.clone());
            }
        }
    }
    inputs
}

fn strategy_param_label<'a>(param: &'a Value, input_schema: Option<&'a Value>) -> Option<&'a str> {
    let id = str_value(param.get("id")).unwrap_or("");
    schema_param(input_schema, id)
        .and_then(|input| str_value(input.get("title")))
        .map(str::trim)
        .filter(|value| !value.is_empty() && !is_generic_input_label(value))
        .or_else(|| {
            str_value(param.get("label"))
                .map(str::trim)
                .filter(|value| !value.is_empty())
        })
}

fn schema_param<'a>(input_schema: Option<&'a Value>, id: &str) -> Option<&'a Value> {
    input_schema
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

fn telegram_value_label(value: &Value) -> String {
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
        Value::Null => "-".to_string(),
        other => truncate_text(&other.to_string(), 48),
    }
}

pub(in crate::services::telegram_control_commands) fn render_strategy_optimizer_result(
    response: &OpsExecuteResponse,
) -> String {
    let name = strategy_name(&response.result);
    let Some(run) = response
        .result
        .get("latest_optimizer_run")
        .filter(|value| !value.is_null())
    else {
        return format!("Optimizer\n\n{name}\nNo optimizer run is stored yet.");
    };
    let status = str_value(run.get("status")).unwrap_or("unknown");
    let source = str_value(run.get("trigger_source")).unwrap_or("-");
    let progress = run
        .get("progress")
        .and_then(Value::as_f64)
        .map(|value| format!("{:.0}%", value * 100.0))
        .unwrap_or_else(|| "-".to_string());
    let processed = run.get("processed_configs").and_then(Value::as_i64);
    let total = run.get("total_configs").and_then(Value::as_i64);
    let configs = match (processed, total) {
        (Some(processed), Some(total)) => format!("{processed}/{total} configs"),
        _ => "-".to_string(),
    };
    let mut lines = vec![
        format!("Optimizer\n\n{name}"),
        format!("Status: {status} | {progress}"),
        format!("Source: {source}"),
        format!("Progress: {configs}"),
    ];
    if let Some(request) = run.get("request") {
        let symbols = string_array_label(request.get("symbols"), 5);
        let timeframes = string_array_label(request.get("timeframes"), 5);
        let sort_by = str_value(request.get("sort_by")).unwrap_or("-");
        let top_k = request
            .get("top_k")
            .and_then(Value::as_i64)
            .map(|value| value.to_string())
            .unwrap_or_else(|| "-".to_string());
        lines.push(format!("\nScope: {symbols} / {timeframes}"));
        lines.push(format!("Sort: {sort_by} | top {top_k}"));
    }
    if let Some(error) = str_value(run.get("error")) {
        lines.push(format!("\nError: {}", truncate_text(error, 160)));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_market_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    market_stat: Option<&SymbolMarketStat>,
) -> String {
    let name = strategy_name(&response.result);
    let symbol = symbol.unwrap_or("-");
    let timeframe = timeframe.unwrap_or("-");
    let mut lines = vec![
        format!("Strategy market\n\n{name}"),
        format!("Selected: {symbol} / {timeframe}"),
    ];
    if let Some(stat) = market_stat {
        let price = stat
            .last_price
            .map(format_price)
            .unwrap_or_else(|| "-".to_string());
        let change = stat
            .price_change_percent
            .map(format_percent)
            .unwrap_or_else(|| "-".to_string());
        let volume = stat
            .quote_volume
            .map(super::format_volume)
            .unwrap_or_else(|| "-".to_string());
        let spread = stat
            .spread_percent
            .map(format_percent)
            .unwrap_or_else(|| "-".to_string());
        lines.push(format!("Price: {price} | 24h {change}"));
        lines.push(format!("Volume: {volume} | spread {spread}"));
    } else {
        lines.push("Market stats are unavailable for the selected symbol.".to_string());
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_chart_market_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
) -> String {
    let name = strategy_name(&response.result);
    let symbol = symbol.unwrap_or("-");
    let timeframe = timeframe.unwrap_or("-");
    [
        html_bold("Market settings"),
        html_bold(name),
        html_code(&format!("{symbol} / {timeframe}")),
        String::new(),
        "Choose a symbol or timeframe below.".to_string(),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_chart_market_settings_result(
    response: &OpsExecuteResponse,
    params: &Value,
) -> String {
    let name = strategy_name(&response.result);
    let symbol = str_value(params.get("symbol")).unwrap_or("-");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("-");
    [
        html_bold("Market button settings"),
        html_bold(name),
        html_code(&format!("{symbol} / {timeframe}")),
        String::new(),
        "Choose what to configure.".to_string(),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_chart_market_pairs_settings_result(
    response: &OpsExecuteResponse,
    params: &Value,
) -> String {
    let name = strategy_name(&response.result);
    let symbol = str_value(params.get("symbol")).unwrap_or("-");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("-");
    let symbols = market_setting_label(params, "market_symbols");
    [
        html_bold("Trading pairs"),
        html_bold(name),
        html_code(&format!("{symbol} / {timeframe}")),
        String::new(),
        html_code(&symbols),
        String::new(),
        "These pairs appear as quick buttons under the chart.".to_string(),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_chart_market_timeframes_settings_result(
    response: &OpsExecuteResponse,
    params: &Value,
) -> String {
    let name = strategy_name(&response.result);
    let symbol = str_value(params.get("symbol")).unwrap_or("-");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("-");
    let timeframes = market_setting_label(params, "market_timeframes");
    [
        html_bold("Timeframes"),
        html_bold(name),
        html_code(&format!("{symbol} / {timeframe}")),
        String::new(),
        html_code(&timeframes),
        String::new(),
        "Toggle the timeframes that appear as quick buttons under the chart.".to_string(),
    ]
    .join("\n")
}

fn market_setting_label(params: &Value, key: &str) -> String {
    let value = string_array_label(params.get(key), 12);
    if value == "-" {
        "Default list".to_string()
    } else {
        value
    }
}

pub(in crate::services::telegram_control_commands) fn render_strategy_explain_result(
    response: &OpsExecuteResponse,
) -> String {
    let result = &response.result;
    let name = strategy_name(result);
    let evidence = result.pointer("/passport/evidence");
    let symbols = string_array_label(evidence.and_then(|value| value.get("symbols")), 6);
    let timeframes = string_array_label(evidence.and_then(|value| value.get("timeframes")), 6);
    let market_slots = evidence
        .and_then(|value| value.get("market_slots"))
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let optimizer = result
        .get("latest_optimizer_run")
        .filter(|value| !value.is_null());
    let optimizer_status = optimizer
        .and_then(|value| str_value(value.get("status")))
        .unwrap_or("not run");
    let best = result.pointer("/opportunity_radar/best_opportunity");
    let best_label = best
        .and_then(|value| {
            Some(format!(
                "{} / {}",
                str_value(value.get("symbol"))?,
                str_value(value.get("timeframe"))?
            ))
        })
        .unwrap_or_else(|| "not selected yet".to_string());
    let bots = result
        .get("bots")
        .and_then(Value::as_array)
        .map(Vec::len)
        .unwrap_or_default();

    format!(
        "Strategy explain\n\n{name}\nMarkets: {symbols}\nTimeframes: {timeframes}\nMarket slots: {market_slots}\nOptimizer: {optimizer_status}\nBest candidate: {best_label}\nLinked bots: {bots}\n\nNext useful actions: open Chart, inspect Params, then run Optimizer when the market scope changes."
    )
}

fn chart_caption_row(label: &str, value: &str) -> String {
    let spacer = "\u{00a0}".repeat(9usize.saturating_sub(label.chars().count()));
    format!("{}{}{}", html_bold(label), spacer, html_escape(value))
}
