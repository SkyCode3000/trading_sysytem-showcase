use chrono::{DateTime, Utc};
use serde_json::Value;

use crate::services::ops::OpsExecuteResponse;

use super::super::helpers::{short_value, str_value, truncate_text};
use super::{html_bold, html_code, html_escape};

pub(in crate::services::telegram_control_commands) fn render_bots_result(
    response: &OpsExecuteResponse,
) -> String {
    let bots = response
        .result
        .get("bots")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if bots.is_empty() {
        return "No bots found.".to_string();
    }

    let mut lines = vec![
        html_bold("Trading bots"),
        format!("Showing {}", bots.len().min(10)),
        String::new(),
    ];
    for (index, bot) in bots.iter().take(10).enumerate() {
        let id = short_value(bot.get("id"));
        let status = str_value(bot.get("status")).unwrap_or("unknown");
        let symbol = str_value(bot.get("symbol")).unwrap_or("-");
        let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
        let mode = str_value(bot.get("mode")).unwrap_or("-");
        let stats = bot.pointer("/latest_run/stats");
        lines.push(format!(
            "{}. {} {} / {}\n{} | {} | net {} | pos {}\nid: {}",
            index + 1,
            bot_status_dot(status),
            html_escape(symbol),
            html_escape(timeframe),
            html_escape(status),
            html_escape(mode),
            html_escape(&stat_metric(stats, "net_pnl", true)),
            html_escape(&stat_metric(stats, "position_qty", false)),
            html_code(&id)
        ));
        lines.push(String::new());
    }
    lines.push("Open a bot from the buttons below.".to_string());
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_bot_status_result(
    response: &OpsExecuteResponse,
) -> String {
    render_bot_details_result(response, 0, 0)
}

pub(in crate::services::telegram_control_commands) fn render_bot_chart_result(
    response: &OpsExecuteResponse,
    range_label: Option<&str>,
    orders_count: usize,
    fills_count: i64,
    render_error: Option<&str>,
) -> String {
    let Some(bot) = response.result.get("bot") else {
        return "Bot: not found.".to_string();
    };
    let title = bot_title(bot);
    let status = str_value(bot.get("status")).unwrap_or("unknown");
    let symbol = str_value(bot.get("symbol")).unwrap_or("-");
    let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
    let stats = bot.pointer("/latest_run/stats");
    let mut lines = vec![
        html_bold(&title),
        format!(
            "{} Market: {} / {}",
            bot_status_dot(status),
            html_escape(symbol),
            html_escape(timeframe)
        ),
    ];
    if let Some(range_label) = range_label {
        lines.push(format!("Period: {}", html_escape(range_label)));
    }
    lines.push(String::new());
    lines.push(html_bold("Runtime"));
    lines.push(format!(
        "Status {} | Mode {}",
        html_escape(status),
        html_escape(str_value(bot.get("mode")).unwrap_or("-"))
    ));
    lines.push(format!(
        "Net {} | Position {}",
        html_escape(&stat_metric(stats, "net_pnl", true)),
        html_escape(&stat_metric(stats, "position_qty", false))
    ));
    lines.push(format!("Orders {orders_count} | Fills {fills_count}"));
    if let Some(error) = render_error {
        lines.push(String::new());
        lines.push(format!(
            "Chart note: {}",
            html_escape(&truncate_text(error, 160))
        ));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_bot_details_result(
    response: &OpsExecuteResponse,
    orders_count: usize,
    fills_count: i64,
) -> String {
    let Some(bot) = response.result.get("bot") else {
        return "Bot details: not found.".to_string();
    };
    let title = bot_title(bot);
    let status = str_value(bot.get("status")).unwrap_or("unknown");
    let symbol = str_value(bot.get("symbol")).unwrap_or("-");
    let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
    let stats = bot.pointer("/latest_run/stats");
    let mut lines = vec![
        html_bold(&format!("{title} details")),
        format!(
            "{} {} / {} | {}",
            bot_status_dot(status),
            html_escape(symbol),
            html_escape(timeframe),
            html_escape(status)
        ),
        String::new(),
        html_bold("P&L"),
        format!(
            "Net {} | Realized {}",
            html_escape(&stat_metric(stats, "net_pnl", true)),
            html_escape(&stat_metric(stats, "realized_pnl", true))
        ),
        format!(
            "Unrealized {} | Fees {}",
            html_escape(&stat_metric(stats, "unrealized_pnl", true)),
            html_escape(&stat_metric(stats, "fees_paid", false))
        ),
        String::new(),
        html_bold("Position"),
        format!(
            "Qty {} | Avg {} | Last {}",
            html_escape(&stat_metric(stats, "position_qty", false)),
            html_escape(&stat_metric(stats, "position_avg_price", false)),
            html_escape(&stat_metric(stats, "last_price", false))
        ),
        String::new(),
        html_bold("Execution"),
        format!("Orders {orders_count} | Fills {fills_count}"),
        format!(
            "Recorded orders {} | recorded trades {}",
            html_escape(&stat_metric(stats, "orders", false)),
            html_escape(&stat_metric(stats, "trades", false))
        ),
    ];
    if let Some(run) = bot.get("latest_run") {
        let run_status = str_value(run.get("status")).unwrap_or("unknown");
        lines.push(format!("Latest run {}", html_escape(run_status)));
        if let Some(reason) = str_value(run.get("reason")).filter(|value| !value.is_empty()) {
            lines.push(format!(
                "Reason {}",
                html_escape(&truncate_text(reason, 120))
            ));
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
    let total_count = total_count.max(0) as usize;
    let total_pages = total_count.div_ceil(page_size).max(1);
    let page = page.max(0).min(total_pages.saturating_sub(1) as i64) as usize;
    let start = page * page_size;
    let end = (start + fills.len()).min(total_count);
    let mut lines = vec![
        html_bold(&format!("{} fills", bot_title(bot))),
        format!(
            "Market: {} / {}",
            html_escape(str_value(bot.get("symbol")).unwrap_or("-")),
            html_escape(str_value(bot.get("timeframe")).unwrap_or("-"))
        ),
        String::new(),
    ];
    if total_count == 0 {
        lines.push("No bot fills recorded yet.".to_string());
        return lines.join("\n");
    }
    lines.push(format!("Fills {}-{} of {}", start + 1, end, total_count));
    for (offset, fill) in fills.iter().enumerate() {
        let number = start + offset + 1;
        let price = fill
            .get("price")
            .and_then(Value::as_f64)
            .map(format_metric)
            .unwrap_or_else(|| "-".to_string());
        let qty = fill
            .get("qty")
            .and_then(Value::as_f64)
            .map(format_metric)
            .unwrap_or_else(|| "-".to_string());
        let fee = fill
            .get("fee")
            .and_then(Value::as_f64)
            .map(format_metric)
            .unwrap_or_else(|| "-".to_string());
        let side = str_value(fill.get("side")).unwrap_or("unknown");
        let time = fill
            .get("timestamp")
            .and_then(Value::as_i64)
            .map(time_label)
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
            "Qty   {} | Fee {}",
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

fn bot_status_dot(status: &str) -> &'static str {
    match status.to_ascii_lowercase().as_str() {
        "running" => "\u{1F7E2}",
        "starting" | "stopping" => "\u{1F7E1}",
        "error" | "failed" => "\u{1F534}",
        _ => "\u{26AA}",
    }
}

fn stat_metric(stats: Option<&Value>, key: &str, signed: bool) -> String {
    stats
        .and_then(|value| value.get(key))
        .and_then(Value::as_f64)
        .map(|value| {
            if signed {
                format_signed_metric(value)
            } else {
                format_metric(value)
            }
        })
        .unwrap_or_else(|| "-".to_string())
}

fn format_signed_metric(value: f64) -> String {
    if !value.is_finite() {
        return "-".to_string();
    }
    if value > 0.0 {
        format!("+{}", format_metric(value))
    } else {
        format_metric(value)
    }
}

fn format_metric(value: f64) -> String {
    if !value.is_finite() {
        return "-".to_string();
    }
    let abs = value.abs();
    let precision = if abs >= 100.0 {
        2
    } else if abs >= 1.0 {
        4
    } else {
        6
    };
    let mut rendered = format!("{value:.precision$}");
    while rendered.contains('.') && rendered.ends_with('0') {
        rendered.pop();
    }
    if rendered.ends_with('.') {
        rendered.pop();
    }
    rendered
}

fn time_label(timestamp_ms: i64) -> String {
    DateTime::<Utc>::from_timestamp_millis(timestamp_ms)
        .map(|value| value.format("%m-%d %H:%M").to_string())
        .unwrap_or_else(|| "-".to_string())
}
