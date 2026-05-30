use serde_json::{Map, Value};

use crate::services::ops::OpsExecuteResponse;
use super::super::formatting::TelegramFormatContext;
use super::super::helpers::{short_value, str_value, truncate_text};
use super::{html_bold, html_code, html_escape};

const SECTION_DOT: &str = "\u{25CF}";
const DOT: &str = "\u{00B7}";
const EN_DASH: &str = "\u{2013}";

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
        format!("Showing {}", bots.len().min(page_size)),
        String::new(),
    ];
    for (index, bot) in bots.iter().take(page_size).enumerate() {
        let id = short_value(bot.get("id"));
        let bot_id = str_value(bot.get("id")).unwrap_or(&id);
        let status = str_value(bot.get("status")).unwrap_or("unknown");
        let symbol = str_value(bot.get("symbol")).unwrap_or("-");
        let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
        let strategy = strategy_name(&Value::Null, bot).unwrap_or_else(|| "Strategy".to_string());
        let stats = bot_stats(bot);
        lines.push(format!(
            "{} #{} {} {} {}",
            fmt.status_icon(status),
            index + 1,
            html_escape(symbol),
            DOT,
            html_escape(timeframe)
        ));
        lines.push(html_escape(&truncate_text(&strategy, 54)));
        let net = stats
            .and_then(|stats| stats.get("net_pnl"))
            .and_then(Value::as_f64);
        let pos = stats
            .and_then(|stats| stats.get("position_qty"))
            .and_then(Value::as_f64);
        lines.push(format!(
            "{} {} {} {} {}",
            html_bold("Net"),
            html_escape(&signed_money_with_usdt(&fmt, net)),
            DOT,
            html_bold("Pos"),
            html_escape(&position_qty_with_asset(&fmt, symbol, pos))
        ));
        if let Some(open_line) = bot_open_line(&response.result, bot_id) {
            lines.push(open_line);
        }
        lines.push(String::new());
    }
    append_bots_risk_snapshot(&fmt, &mut lines, bots);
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
        return "Statistics overview: no data.".to_string();
    };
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
        .map(|value| with_usdt(fmt.signed_money(value)))
        .unwrap_or_else(|| "-".to_string());

    let mut lines = vec![
        format!("{} {}", SECTION_DOT, html_bold("Statistics overview")),
        String::new(),
        format!("{} {}", SECTION_DOT, html_bold("Portfolio")),
        format!(
            "{} {} {} / {}",
            html_bold("Running"),
            DOT,
            bots_running,
            bots_total
        ),
        format!("{} {} {}", html_bold("Positions"), DOT, positions_open),
        format!("{} {} {}", html_bold("Net"), DOT, html_escape(&net)),
    ];

    if let Some(bots) = value.get("bots").and_then(Value::as_array) {
        if !bots.is_empty() {
            lines.push(String::new());
            lines.push(format!("{} {}", SECTION_DOT, html_bold("Bots")));
            for (index, bot) in bots.iter().take(8).enumerate() {
                let status = str_value(bot.get("status")).unwrap_or("unknown");
                let symbol = str_value(bot.get("symbol")).unwrap_or("-");
                let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
                let strategy =
                    strategy_name(&Value::Null, bot).unwrap_or_else(|| "Strategy".to_string());
                let stats = bot_stats(bot);
                let net = stats
                    .and_then(|stats| stats.get("net_pnl"))
                    .and_then(Value::as_f64);
                let pos = stats
                    .and_then(|stats| stats.get("position_qty"))
                    .and_then(Value::as_f64);
                lines.push(String::new());
                lines.push(format!(
                    "{} #{} {} {} {}",
                    fmt.status_icon(status),
                    index + 1,
                    html_escape(symbol),
                    DOT,
                    html_escape(timeframe)
                ));
                lines.push(html_escape(&truncate_text(&strategy, 54)));
                lines.push(format!(
                    "{} {} {}",
                    html_escape(&signed_money_with_usdt(&fmt, net)),
                    DOT,
                    html_escape(&position_qty_with_asset(&fmt, symbol, pos))
                ));
            }
            return lines.join("\n");
        }
    }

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
    let stats = bot_stats(bot);
    let mut lines = Vec::new();
    if let Some((ok, message)) = notice {
        lines.push(format!(
            "{} {}",
            if ok {
                fmt.status_icon("running")
            } else {
                fmt.status_icon("error")
            },
            html_bold(message)
        ));
        lines.push(String::new());
    }
    lines.extend([
        format!("{} {}", SECTION_DOT, html_bold(&title)),
        format!(
            "{} {} {} {} {} {}",
            fmt.status_icon(status),
            html_escape(symbol),
            DOT,
            html_escape(timeframe),
            DOT,
            html_escape(status)
        ),
    ]);
    if let Some(range_label) = range_label {
        lines.push(html_escape(range_label));
    } else if let Some(range) = bot_run_range_line(&fmt, bot) {
        lines.push(range);
    }
    lines.push(String::new());
    lines.push(format!("{} {}", SECTION_DOT, html_bold("Result")));
    lines.push(format!(
        "{} {} {}",
        fmt.signed_icon(
            stats
                .and_then(|stats| stats.get("net_pnl"))
                .and_then(Value::as_f64)
        ),
        html_bold("Net"),
        html_escape(&signed_money_with_usdt(
            &fmt,
            stats.and_then(|stats| stats.get("net_pnl"))
                .and_then(Value::as_f64)
        )),
    ));
    lines.push(format!(
        "{} {} {}",
        fmt.signed_icon(
            stats
                .and_then(|stats| stats.get("realized_pnl"))
                .and_then(Value::as_f64)
        ),
        html_bold("Realized"),
        html_escape(&signed_money_with_usdt(
            &fmt,
            stats
                .and_then(|stats| stats.get("realized_pnl"))
                .and_then(Value::as_f64)
        ))
    ));
    lines.push(format!(
        "{} {} {}",
        fmt.signed_icon(
            stats
                .and_then(|stats| stats.get("unrealized_pnl"))
                .and_then(Value::as_f64)
        ),
        html_bold("Unrealized"),
        html_escape(&signed_money_with_usdt(
            &fmt,
            stats
                .and_then(|stats| stats.get("unrealized_pnl"))
                .and_then(Value::as_f64)
        ))
    ));
    let position_qty = stats
        .and_then(|stats| stats.get("position_qty"))
        .and_then(Value::as_f64);
    lines.push(String::new());
    lines.push(format!("{} {}", SECTION_DOT, html_bold("Position")));
    lines.push(format!(
        "{} {} {}",
        fmt.signed_icon(position_qty),
        html_bold(position_side(position_qty)),
        html_escape(&position_qty_with_asset(&fmt, symbol, position_qty))
    ));
    lines.push(format!(
        "{} {}",
        html_bold("Avg"),
        html_escape(&stat_metric(
            &fmt,
            stats,
            "position_avg_price",
            BotMetricKind::Price
        ))
    ));
    lines.push(format!(
        "{} {}",
        html_bold("Last"),
        html_escape(&stat_metric(
            &fmt,
            stats,
            "last_price",
            BotMetricKind::Price
        ))
    ));
    lines.push(String::new());
    lines.push(format!("{} {}", SECTION_DOT, html_bold("Activity")));
    lines.push(format!(
        "{} {}",
        html_bold("Orders"),
        html_escape(&activity_count(stats, "orders", orders_count as i64))
    ));
    lines.push(format!(
        "{} {}",
        html_bold("Fills"),
        html_escape(&activity_count(stats, "fills", fills_count))
    ));
    lines.push(format!(
        "{} {}",
        html_bold("Trades"),
        html_escape(&stat_metric(&fmt, stats, "trades", BotMetricKind::Number))
    ));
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
            fmt.status_icon(status),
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
    let mut lines = vec![format!(
        "{} {}",
        SECTION_DOT,
        html_bold(&format!("{symbol} {DOT} {timeframe} {DOT} Fills"))
    )];
    if total_count == 0 {
        lines.push(String::new());
        lines.push("No bot fills recorded yet.".to_string());
        return lines.join("\n");
    }
    lines.push(format!(
        "{}{}{} / {}",
        start + 1,
        EN_DASH,
        end,
        fmt.integer(total_count as i64)
    ));
    for fill in fills {
        let price = fill
            .get("price")
            .and_then(Value::as_f64)
            .map(|value| fmt.price(value))
            .unwrap_or_else(|| "-".to_string());
        let qty = fill
            .get("qty")
            .and_then(Value::as_f64)
            .map(|value| fmt.number(value))
            .unwrap_or_else(|| "-".to_string());
        let fee = fill
            .get("fee")
            .and_then(Value::as_f64)
            .map(|value| money_with_usdt(&fmt, value))
            .unwrap_or_else(|| "-".to_string());
        let side = str_value(fill.get("side")).unwrap_or("unknown");
        let fill_count = fill
            .get("fills_count")
            .or_else(|| fill.get("fill_count"))
            .or_else(|| fill.get("fills"))
            .and_then(Value::as_i64)
            .unwrap_or(1)
            .max(1);
        let exchange = str_value(fill.get("exchange"))
            .or_else(|| str_value(fill.get("source")))
            .unwrap_or("exchange");
        let time = fill
            .get("timestamp")
            .and_then(Value::as_i64)
            .map(|value| fmt.timestamp_ms(value))
            .unwrap_or_else(|| "-".to_string());
        let dot = fmt.trade_side_icon(side);
        lines.push(String::new());
        lines.push(format!(
            "{} {dot} {} {} {}",
            SECTION_DOT,
            html_bold(&side.to_uppercase()),
            DOT,
            html_escape(&price)
        ));
        lines.push(format!(
            "{} {} {}",
            html_escape(&time),
            DOT,
            html_escape(exchange)
        ));
        lines.push(format!(
            "{} {} {} {} {}",
            html_bold("Qty"),
            html_escape(&qty_with_asset(symbol, &qty)),
            DOT,
            fill_count,
            if fill_count == 1 { "fill" } else { "fills" }
        ));
        lines.push(format!(
            "{} {}",
            html_bold("Fee"),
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

fn bot_stats(bot: &Value) -> Option<&Value> {
    bot.pointer("/latest_run/stats").or_else(|| bot.get("stats"))
}

fn base_asset(symbol: &str) -> &str {
    symbol
        .strip_suffix("USDT")
        .or_else(|| symbol.strip_suffix("USD"))
        .filter(|asset| !asset.is_empty())
        .unwrap_or(symbol)
}

fn with_usdt(value: String) -> String {
    if value == "-" || value.contains("USDT") {
        value
    } else {
        format!("{value} USDT")
    }
}

fn signed_money_with_usdt(fmt: &TelegramFormatContext, value: Option<f64>) -> String {
    value
        .map(|value| with_usdt(fmt.signed_money(value)))
        .unwrap_or_else(|| "-".to_string())
}

fn money_with_usdt(fmt: &TelegramFormatContext, value: f64) -> String {
    with_usdt(fmt.money(value))
}

fn position_qty_with_asset(
    fmt: &TelegramFormatContext,
    symbol: &str,
    value: Option<f64>,
) -> String {
    value
        .map(|value| format!("{} {}", fmt.number(value), base_asset(symbol)))
        .unwrap_or_else(|| "-".to_string())
}

fn qty_with_asset(symbol: &str, qty: &str) -> String {
    if qty == "-" {
        qty.to_string()
    } else {
        format!("{qty} {}", base_asset(symbol))
    }
}

fn position_side(value: Option<f64>) -> &'static str {
    match value.unwrap_or_default() {
        value if value > 0.0 => "Long",
        value if value < 0.0 => "Short",
        _ => "Flat",
    }
}

fn activity_count(stats: Option<&Value>, key: &str, fallback: i64) -> String {
    stats
        .and_then(|stats| stats.get(key))
        .and_then(Value::as_i64)
        .unwrap_or(fallback.max(0))
        .to_string()
}

fn bot_run_range_line(fmt: &TelegramFormatContext, bot: &Value) -> Option<String> {
    let started = bot
        .get("latest_run_started_at")
        .or_else(|| bot.pointer("/latest_run/started_at"))
        .and_then(Value::as_i64)?;
    let updated = bot
        .get("updated_at")
        .or_else(|| bot.pointer("/latest_run/updated_at"))
        .or_else(|| bot.pointer("/latest_run/ended_at"))
        .and_then(Value::as_i64)
        .unwrap_or(started);
    Some(format!(
        "{}{}{}",
        html_escape(&fmt.timestamp_ms(started)),
        EN_DASH,
        html_escape(&fmt.timestamp_ms(updated))
    ))
}

fn strategy_name(params: &Value, bot: &Value) -> Option<String> {
    str_value(params.get("strategy_name"))
        .or_else(|| str_value(bot.get("strategy_name")))
        .or_else(|| str_value(bot.pointer("/config/script_name")))
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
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
        .filter_map(bot_stats)
        .filter_map(|stats| stats.get("position_qty"))
        .filter_map(Value::as_f64)
        .filter(|value| value.abs() > f64::EPSILON)
        .count();
    let mut net_total = 0.0;
    let mut net_count = 0;
    for value in bots
        .iter()
        .filter_map(bot_stats)
        .filter_map(|stats| stats.get("net_pnl"))
        .filter_map(Value::as_f64)
        .filter(|value| value.is_finite())
    {
        net_total += value;
        net_count += 1;
    }
    let net = if net_count > 0 {
        with_usdt(fmt.signed_money(net_total))
    } else {
        "-".to_string()
    };

    lines.push(format!("{} {}", SECTION_DOT, html_bold("Portfolio")));
    lines.push(format!(
        "{} {} {} {}",
        html_bold("Running"),
        DOT,
        running,
        format!("/ {total}")
    ));
    lines.push(format!(
        "{} {}",
        html_bold("Positions"),
        open_positions
    ));
    lines.push(format!("{} {}", html_bold("Net"), html_escape(&net)));
}

#[derive(Debug, Clone, Copy)]
enum BotMetricKind {
    Number,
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
            BotMetricKind::Price => fmt.price(value),
        })
        .unwrap_or_else(|| "-".to_string())
}
