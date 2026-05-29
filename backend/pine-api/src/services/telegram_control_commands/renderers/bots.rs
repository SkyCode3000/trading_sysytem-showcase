use serde_json::{Map, Value};

use crate::services::ops::OpsExecuteResponse;
use crate::services::telegram_control::ui_preferences::PERCENT_WINRATE;

use super::super::formatting::TelegramFormatContext;
use super::super::helpers::{short_value, str_value, truncate_text};
use super::{html_bold, html_code, html_escape};

pub(in crate::services::telegram_control_commands) fn render_bots_result(
    response: &OpsExecuteResponse,
) -> String {
    let fmt = TelegramFormatContext::from_value(&response.result);
    let bots = response
        .result
        .get("bots")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if bots.is_empty() {
        return "No bots found.".to_string();
    }
    let page_size = bot_page_size(response);

    let mut lines = vec![
        html_bold("Trading bots"),
        format!(
            "Showing {}",
            html_code(&bots.len().min(page_size).to_string())
        ),
        String::new(),
    ];
    for (index, bot) in bots.iter().take(page_size).enumerate() {
        let id = short_value(bot.get("id"));
        let bot_id = str_value(bot.get("id")).unwrap_or(&id);
        let status = str_value(bot.get("status")).unwrap_or("unknown");
        let symbol = str_value(bot.get("symbol")).unwrap_or("-");
        let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
        let strategy = strategy_name(&Value::Null, bot).unwrap_or_else(|| "Strategy".to_string());
        let stats = bot.pointer("/latest_run/stats");
        lines.push(format!(
            "{}. {} - {}",
            index + 1,
            html_code(&format!("{symbol} / {timeframe}")),
            html_escape(status)
        ));
        lines.push(format!(
            "{} {}",
            bot_status_dot(status),
            html_bold(&truncate_text(&strategy, 54))
        ));
        let net = stats
            .and_then(|stats| stats.get("net_pnl"))
            .and_then(Value::as_f64);
        let pos = stats
            .and_then(|stats| stats.get("position_qty"))
            .and_then(Value::as_f64);
        lines.push(format!(
            "{} Net {} - {} Pos {}",
            metric_dot(net),
            html_code(&stat_metric(
                &fmt,
                stats,
                "net_pnl",
                BotMetricKind::SignedMoney
            )),
            metric_dot(pos),
            html_code(&stat_metric(
                &fmt,
                stats,
                "position_qty",
                BotMetricKind::Position
            ))
        ));
        if let Some(open_line) = bot_open_line(&response.result, bot_id) {
            lines.push(open_line);
        }
        lines.push(String::new());
    }
    append_bots_risk_snapshot(&fmt, &mut lines, bots);
    lines.push(String::new());
    lines.push("Open a bot from the buttons below.".to_string());
    lines.join("\n")
}

fn bot_page_size(response: &OpsExecuteResponse) -> usize {
    response
        .result
        .get("page_size")
        .and_then(Value::as_u64)
        .unwrap_or(10)
        .clamp(1, 50) as usize
}

pub(in crate::services::telegram_control_commands) fn render_bot_status_result(
    response: &OpsExecuteResponse,
) -> String {
    render_bot_details_result(response, &Value::Null, 0, 0, None, None, None)
}

pub(in crate::services::telegram_control_commands) fn render_portfolio_risk_summary_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let fmt = TelegramFormatContext::from_value(value);
    let Some(summary) = value.get("summary") else {
        return "Portfolio risk: no data.".to_string();
    };
    let risk = str_value(summary.get("risk_level")).unwrap_or("unknown");
    let score = summary
        .get("risk_score")
        .and_then(Value::as_f64)
        .map(|value| fmt.percent(PERCENT_WINRATE, value * 100.0))
        .unwrap_or_else(|| "-".to_string());
    let bots_total = summary
        .get("bots_total")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let bots_running = summary
        .get("bots_running")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let positions_open = summary
        .get("positions_open")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let net = summary
        .get("total_net_pnl")
        .and_then(Value::as_f64)
        .map(|value| fmt.signed_money(value))
        .unwrap_or_else(|| "-".to_string());
    let unrealized = summary
        .get("total_unrealized_pnl")
        .and_then(Value::as_f64)
        .map(|value| fmt.signed_money(value))
        .unwrap_or_else(|| "-".to_string());
    let exposure = summary
        .get("total_exposure_notional")
        .and_then(Value::as_f64)
        .map(|value| fmt.money(value))
        .unwrap_or_else(|| "-".to_string());

    let mut lines = vec![
        html_bold("Portfolio risk"),
        format!("Risk {} score {}", html_code(risk), html_code(&score)),
        format!(
            "Bots {}",
            html_code(&format!("{bots_running}/{bots_total} running"))
        ),
        format!("Open positions {}", html_code(&positions_open.to_string())),
        format!(
            "Net {} | Unrealized {}",
            html_code(&net),
            html_code(&unrealized)
        ),
        format!("Exposure {}", html_code(&exposure)),
    ];

    let positions = value
        .get("positions")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if !positions.is_empty() {
        lines.push(String::new());
        lines.push(html_bold("Positions"));
        for position in positions.iter().take(5) {
            let symbol = str_value(position.get("symbol")).unwrap_or("-");
            let timeframe = str_value(position.get("timeframe")).unwrap_or("-");
            let side = str_value(position.get("side")).unwrap_or("-");
            let qty = position
                .get("position_qty")
                .and_then(Value::as_f64)
                .map(|value| fmt.position(value.abs()))
                .unwrap_or_else(|| "-".to_string());
            let pnl = position
                .get("net_pnl")
                .and_then(Value::as_f64)
                .map(|value| fmt.signed_money(value))
                .unwrap_or_else(|| "-".to_string());
            let risk = str_value(position.get("risk_level")).unwrap_or("unknown");
            lines.push(format!(
                "{} / {} {} qty {} net {} risk {}",
                html_escape(symbol),
                html_escape(timeframe),
                html_escape(side),
                html_code(&qty),
                html_code(&pnl),
                html_code(risk)
            ));
        }
        if positions.len() > 5 {
            lines.push(format!("Showing 5 of {} open positions.", positions.len()));
        }
    }

    if let Some(checks) = value.get("risk_checks").and_then(Value::as_array) {
        let warnings = checks
            .iter()
            .filter(|check| {
                matches!(
                    str_value(check.get("status")),
                    Some("warn") | Some("high") | Some("error")
                )
            })
            .collect::<Vec<_>>();
        if !warnings.is_empty() {
            lines.push(String::new());
            lines.push(html_bold("Risk notes"));
            for check in warnings.iter().take(3) {
                if let Some(detail) = str_value(check.get("detail")) {
                    lines.push(html_escape(detail));
                }
            }
        }
    }

    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_bot_chart_result(
    response: &OpsExecuteResponse,
    range_label: Option<&str>,
    orders_count: usize,
    fills_count: i64,
    render_error: Option<&str>,
) -> String {
    render_bot_details_result(
        response,
        &Value::Null,
        orders_count,
        fills_count,
        range_label,
        render_error,
        None,
    )
}

pub(in crate::services::telegram_control_commands) fn render_bot_details_result(
    response: &OpsExecuteResponse,
    params: &Value,
    orders_count: usize,
    fills_count: i64,
    range_label: Option<&str>,
    render_error: Option<&str>,
    notice: Option<(bool, &str)>,
) -> String {
    let Some(bot) = response.result.get("bot") else {
        return "Bot details: not found.".to_string();
    };
    let fmt = TelegramFormatContext::from_values(&response.result, Some(params));
    let title = strategy_name(params, bot).unwrap_or_else(|| bot_title(bot));
    let status = str_value(bot.get("status")).unwrap_or("unknown");
    let symbol = str_value(bot.get("symbol")).unwrap_or("-");
    let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
    let stats = bot.pointer("/latest_run/stats");
    let mut lines = Vec::new();
    if let Some((ok, message)) = notice {
        lines.push(format!(
            "{} {}",
            if ok { "\u{1F7E2}" } else { "\u{1F534}" },
            html_bold(message)
        ));
        lines.push(String::new());
    }
    lines.extend([
        html_bold(&title),
        format!(
            "{} {} / {} • {}",
            bot_status_dot(status),
            html_escape(symbol),
            html_escape(timeframe),
            html_escape(status)
        ),
    ]);
    if let Some(range_label) = range_label {
        lines.push(format!("Period {}", html_escape(range_label)));
    }
    lines.push(String::new());
    lines.push(html_bold("Runtime"));
    lines.push(format!(
        "{} {} {}",
        metric_dot(
            stats
                .and_then(|stats| stats.get("net_pnl"))
                .and_then(Value::as_f64)
        ),
        html_bold("Net"),
        html_escape(&stat_metric(
            &fmt,
            stats,
            "net_pnl",
            BotMetricKind::SignedMoney
        )),
    ));
    lines.push(format!(
        "{} {} {}",
        metric_dot(
            stats
                .and_then(|stats| stats.get("position_qty"))
                .and_then(Value::as_f64)
        ),
        html_bold("Position"),
        html_escape(&stat_metric(
            &fmt,
            stats,
            "position_qty",
            BotMetricKind::Position
        ))
    ));
    lines.push(format!(
        "{} {}",
        html_bold("Realized"),
        html_escape(&stat_metric(
            &fmt,
            stats,
            "realized_pnl",
            BotMetricKind::SignedMoney
        ))
    ));
    lines.push(format!(
        "{} {}",
        html_bold("Unrealized"),
        html_escape(&stat_metric(
            &fmt,
            stats,
            "unrealized_pnl",
            BotMetricKind::SignedMoney
        ))
    ));
    lines.push(format!(
        "{} {} • {} {}",
        html_bold("Avg"),
        html_escape(&stat_metric(
            &fmt,
            stats,
            "position_avg_price",
            BotMetricKind::Price
        )),
        html_bold("Last"),
        html_escape(&stat_metric(
            &fmt,
            stats,
            "last_price",
            BotMetricKind::Price
        ))
    ));
    lines.push(String::new());
    lines.push(html_bold("Execution"));
    lines.push(format!(
        "{} {orders_count} • {} {fills_count}",
        html_bold("Orders"),
        html_bold("Fills")
    ));
    lines.push(format!(
        "{} {} • {} {}",
        html_bold("Fees"),
        html_escape(&stat_metric(&fmt, stats, "fees_paid", BotMetricKind::Money)),
        html_bold("Trades"),
        html_escape(&stat_metric(&fmt, stats, "trades", BotMetricKind::Number))
    ));
    if let Some(run) = bot.get("latest_run") {
        let run_status = str_value(run.get("status")).unwrap_or("unknown");
        lines.push(format!(
            "{} {}",
            html_bold("Run status"),
            html_escape(&human_status(run_status))
        ));
        if let Some(reason) = str_value(run.get("reason")).filter(|value| !value.is_empty()) {
            lines.push(format!(
                "Reason {}",
                html_escape(&truncate_text(reason, 120))
            ));
        }
    }
    if let Some(error) = render_error {
        lines.push(String::new());
        lines.push(format!(
            "Chart note: {}",
            html_escape(&truncate_text(error, 160))
        ));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_bot_params_result(
    response: &OpsExecuteResponse,
    params: &Value,
) -> String {
    let Some(bot) = response.result.get("bot") else {
        return "Bot parameters: not found.".to_string();
    };
    let fmt = TelegramFormatContext::from_values(&response.result, Some(params));
    let title = strategy_name(params, bot).unwrap_or_else(|| bot_title(bot));
    let symbol = str_value(bot.get("symbol")).unwrap_or("-");
    let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
    let status = str_value(bot.get("status")).unwrap_or("unknown");
    let overrides = params.get("input_overrides").and_then(Value::as_object);
    let schema = params
        .get("input_schema")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let mut lines = vec![
        html_bold(&title),
        format!(
            "{} {} / {} • {}",
            bot_status_dot(status),
            html_escape(symbol),
            html_escape(timeframe),
            html_escape(status)
        ),
        String::new(),
    ];
    if schema.is_empty() && overrides.is_none_or(|values| values.is_empty()) {
        lines.push("No saved strategy parameters found for this bot.".to_string());
        return lines.join("\n");
    }
    for (index, input) in schema.iter().take(20).enumerate() {
        let id = input_id(input, index);
        let label = input_label(input, &id);
        let value = override_value(overrides, &id, index)
            .or_else(|| input.get("value"))
            .or_else(|| input.get("default"))
            .map(|value| render_param_value(&fmt, value))
            .unwrap_or_else(|| "-".to_string());
        lines.push(format!(
            "{}  {}",
            html_bold(&truncate_text(&label, 28)),
            html_code(&value)
        ));
    }
    if schema.len() > 20 {
        lines.push(format!("Showing first 20 of {} inputs.", schema.len()));
    }
    if schema.is_empty() {
        if let Some(overrides) = overrides {
            let mut values = overrides.iter().collect::<Vec<_>>();
            values.sort_by_key(|(key, _)| input_key_index(key).unwrap_or(usize::MAX));
            for (offset, (key, value)) in values.into_iter().take(20).enumerate() {
                lines.push(format!(
                    "{}  {}",
                    html_bold(&truncate_text(&fallback_param_label(key, offset), 28)),
                    html_code(&render_param_value(&fmt, value))
                ));
            }
        }
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_bot_trades_result(
    response: &OpsExecuteResponse,
    fills: &[Value],
    page: i64,
    page_size: usize,
    total_count: i64,
) -> String {
    let Some(bot) = response.result.get("bot") else {
        return "Bot trades: not found.".to_string();
    };
    let fmt = TelegramFormatContext::from_value(&response.result);
    let total_count = total_count.max(0) as usize;
    let total_pages = total_count.div_ceil(page_size).max(1);
    let page = page.max(0).min(total_pages.saturating_sub(1) as i64) as usize;
    let start = page * page_size;
    let end = (start + fills.len()).min(total_count);
    let symbol = str_value(bot.get("symbol")).unwrap_or("-");
    let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
    let mut lines = vec![html_bold(&format!("{symbol} / {timeframe} fills"))];
    if total_count == 0 {
        lines.push(String::new());
        lines.push("No bot fills recorded yet.".to_string());
        return lines.join("\n");
    }
    lines.push(String::new());
    lines.push(format!("Fills {}-{} of {}", start + 1, end, total_count));
    for (offset, fill) in fills.iter().enumerate() {
        let number = start + offset + 1;
        let price = fill
            .get("price")
            .and_then(Value::as_f64)
            .map(|value| fmt.price(value))
            .unwrap_or_else(|| "-".to_string());
        let qty = fill
            .get("qty")
            .and_then(Value::as_f64)
            .map(|value| fmt.position(value))
            .unwrap_or_else(|| "-".to_string());
        let fee = fill
            .get("fee")
            .and_then(Value::as_f64)
            .map(|value| fmt.money(value))
            .unwrap_or_else(|| "-".to_string());
        let side = str_value(fill.get("side")).unwrap_or("unknown");
        let time = fill
            .get("timestamp")
            .and_then(Value::as_i64)
            .map(|value| fmt.timestamp_ms(value))
            .unwrap_or_else(|| "-".to_string());
        let dot = match side {
            "buy" => "\u{1F535}",
            "sell" => "\u{1F7E0}",
            _ => "\u{26AA}",
        };
        lines.push(String::new());
        lines.push(format!(
            "{dot} {}",
            html_bold(&format!("#{number} {} @ {}", side.to_uppercase(), price))
        ));
        lines.push(format!("Time  {}", html_escape(&time)));
        lines.push(format!(
            "Qty {} • Fee {}",
            html_escape(&qty),
            html_escape(&fee)
        ));
    }
    lines.join("\n")
}

fn bot_title(bot: &Value) -> String {
    let symbol = str_value(bot.get("symbol")).unwrap_or("Bot");
    let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
    format!("{symbol} {timeframe} bot")
}

fn strategy_name(params: &Value, bot: &Value) -> Option<String> {
    str_value(params.get("strategy_name"))
        .or_else(|| str_value(bot.get("strategy_name")))
        .or_else(|| str_value(bot.pointer("/config/script_name")))
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

fn metric_dot(value: Option<f64>) -> &'static str {
    match value {
        Some(value) if value > 0.0 => "\u{1F7E2}",
        Some(value) if value < 0.0 => "\u{1F534}",
        Some(_) => "\u{1F7E1}",
        None => "\u{26AA}",
    }
}

fn input_id(input: &Value, index: usize) -> String {
    str_value(input.get("id"))
        .or_else(|| str_value(input.get("name")))
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| format!("input_{index}"))
}

fn input_label(input: &Value, fallback: &str) -> String {
    str_value(input.get("title"))
        .or_else(|| str_value(input.get("label")))
        .or_else(|| str_value(input.get("name")))
        .unwrap_or(fallback)
        .to_string()
}

fn override_value<'a>(
    overrides: Option<&'a Map<String, Value>>,
    id: &str,
    index: usize,
) -> Option<&'a Value> {
    let values = overrides?;
    values
        .get(id)
        .or_else(|| values.get(&format!("input_{index}")))
        .or_else(|| values.get(&format!("input_{}", index + 1)))
}

fn fallback_param_label(key: &str, offset: usize) -> String {
    input_key_index(key)
        .map(|index| format!("Parameter {}", index + 1))
        .unwrap_or_else(|| format!("Parameter {}", offset + 1))
}

fn input_key_index(key: &str) -> Option<usize> {
    key.strip_prefix("input_")?.parse::<usize>().ok()
}

fn render_param_value(fmt: &TelegramFormatContext, value: &Value) -> String {
    match value {
        Value::Null => "-".to_string(),
        Value::Bool(value) => {
            if *value {
                "On".to_string()
            } else {
                "Off".to_string()
            }
        }
        Value::Number(value) => value
            .as_f64()
            .map(|value| fmt.number(value))
            .unwrap_or_else(|| value.to_string()),
        Value::String(value) => value.clone(),
        Value::Array(values) => values
            .iter()
            .map(|value| render_param_value(fmt, value))
            .collect::<Vec<_>>()
            .join(", "),
        Value::Object(_) => "{...}".to_string(),
    }
}

fn bot_status_dot(status: &str) -> &'static str {
    match status.to_ascii_lowercase().as_str() {
        "running" => "\u{1F7E2}",
        "starting" | "stopping" => "\u{1F7E1}",
        "error" | "failed" => "\u{1F534}",
        _ => "\u{26AA}",
    }
}

fn human_status(status: &str) -> String {
    let status = status.trim().replace(['_', '-'], " ");
    if status.is_empty() {
        return "Unknown".to_string();
    }
    let mut chars = status.chars();
    match chars.next() {
        Some(first) => format!("{}{}", first.to_uppercase(), chars.as_str()),
        None => "Unknown".to_string(),
    }
}

fn bot_open_line(result: &Value, bot_id: &str) -> Option<String> {
    let username = telegram_bot_username(result)?;
    let href = format!("https://t.me/{username}?start=bot_{bot_id}");
    Some(format!("Open {}", html_link("bot", &href)))
}

fn telegram_bot_username(result: &Value) -> Option<String> {
    [
        "telegram_bot_username",
        "control_bot_username",
        "bot_username",
    ]
    .into_iter()
    .filter_map(|key| str_value(result.get(key)))
    .map(|value| value.trim().trim_start_matches('@'))
    .find(|value| {
        !value.is_empty()
            && value
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || ch == '_')
    })
    .map(ToOwned::to_owned)
}

fn html_link(label: &str, href: &str) -> String {
    format!(
        "<a href=\"{}\">{}</a>",
        html_escape(href),
        html_escape(label)
    )
}

fn append_bots_risk_snapshot(fmt: &TelegramFormatContext, lines: &mut Vec<String>, bots: &[Value]) {
    let total = bots.len();
    let running = bots
        .iter()
        .filter(|bot| {
            str_value(bot.get("status"))
                .map(|status| status.eq_ignore_ascii_case("running"))
                .unwrap_or(false)
        })
        .count();
    let open_positions = bots
        .iter()
        .filter_map(|bot| bot.pointer("/latest_run/stats/position_qty"))
        .filter_map(Value::as_f64)
        .filter(|value| value.abs() > f64::EPSILON)
        .count();
    let mut net_total = 0.0;
    let mut net_count = 0;
    for value in bots
        .iter()
        .filter_map(|bot| bot.pointer("/latest_run/stats/net_pnl"))
        .filter_map(Value::as_f64)
        .filter(|value| value.is_finite())
    {
        net_total += value;
        net_count += 1;
    }
    let net = if net_count > 0 {
        fmt.signed_money(net_total)
    } else {
        "-".to_string()
    };

    lines.push(html_bold("Portfolio risk"));
    lines.push(format!(
        "Bots {}",
        html_code(&format!("{running}/{total} running"))
    ));
    lines.push(format!(
        "Open positions {}",
        html_code(&open_positions.to_string())
    ));
    lines.push(format!("Net {}", html_code(&net)));
}

#[derive(Debug, Clone, Copy)]
enum BotMetricKind {
    Number,
    Money,
    SignedMoney,
    Position,
    Price,
}

fn stat_metric(
    fmt: &TelegramFormatContext,
    stats: Option<&Value>,
    key: &str,
    kind: BotMetricKind,
) -> String {
    stats
        .and_then(|value| value.get(key))
        .and_then(Value::as_f64)
        .map(|value| match kind {
            BotMetricKind::Number => fmt.number(value),
            BotMetricKind::Money => fmt.money(value),
            BotMetricKind::SignedMoney => fmt.signed_money(value),
            BotMetricKind::Position => fmt.position(value),
            BotMetricKind::Price => fmt.price(value),
        })
        .unwrap_or_else(|| "-".to_string())
}
