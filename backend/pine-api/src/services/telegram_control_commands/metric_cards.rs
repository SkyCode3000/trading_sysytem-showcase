use serde_json::Value;

use super::formatting::TelegramFormatContext;

pub(super) fn render_chart_period_lines(range_label: &str) -> Vec<String> {
    let range = range_label.strip_suffix(" UTC").unwrap_or(range_label);
    let mut lines = vec![html_bold("Period (UTC)")];
    if let Some((from, to)) = range.split_once(" - ") {
        lines.extend(chart_plain_rows(&[
            ("From", from.to_string()),
            ("To", to.to_string()),
        ]));
    } else if let Some((date, times)) = range.split_once(' ') {
        if let Some((from_time, to_time)) = times.split_once('-') {
            lines.extend(chart_plain_rows(&[
                ("From", format!("{date} {from_time}")),
                ("To", format!("{date} {to_time}")),
            ]));
        } else {
            lines.extend(chart_plain_rows(&[("Range", range_label.to_string())]));
        }
    } else {
        lines.extend(chart_plain_rows(&[("Range", range_label.to_string())]));
    }
    lines
}

pub(super) fn render_chart_backtest_summary(
    backtest_summary: Option<&Value>,
) -> Option<Vec<String>> {
    let fmt = backtest_summary
        .map(TelegramFormatContext::from_value)
        .unwrap_or_default();
    render_chart_backtest_summary_with_format(backtest_summary, &fmt)
}

pub(super) fn render_chart_backtest_summary_with_format(
    backtest_summary: Option<&Value>,
    fmt: &TelegramFormatContext,
) -> Option<Vec<String>> {
    let summary = backtest_summary?;
    let total_trades = summary
        .get("total_trades")
        .and_then(Value::as_u64)
        .unwrap_or_default();
    let net_profit = summary
        .get("net_profit")
        .and_then(Value::as_f64)
        .map(|value| fmt.signed_money(value))
        .unwrap_or_else(|| "-".to_string());
    let net_profit_percent = summary
        .get("net_profit_percent")
        .and_then(Value::as_f64)
        .map(|value| fmt.percent("pnl", value))
        .unwrap_or_else(|| "-".to_string());
    let win_rate = summary
        .get("win_rate")
        .and_then(Value::as_f64)
        .map(|value| fmt.percent("winrate", value))
        .unwrap_or_else(|| "-".to_string());
    let profit_factor = summary
        .get("profit_factor")
        .and_then(Value::as_f64)
        .map(|value| fmt.number(value))
        .unwrap_or_else(|| "-".to_string());
    let max_drawdown_percent = summary
        .get("max_drawdown_percent")
        .and_then(Value::as_f64)
        .map(|value| fmt.percent("drawdown", value))
        .unwrap_or_else(|| "-".to_string());
    let sharpe = summary
        .get("sharpe_ratio")
        .and_then(Value::as_f64)
        .map(|value| fmt.number(value))
        .unwrap_or_else(|| "-".to_string());

    Some(vec![
        html_bold(&format!("Backtest: {}", backtest_quality_label(summary))),
        chart_metric_rows(&[
            (
                metric_circle(
                    summary.get("net_profit_percent").and_then(Value::as_f64),
                    1.0,
                    0.0,
                    -3.0,
                ),
                "Net",
                format!("{net_profit} ({net_profit_percent})"),
            ),
            (
                metric_circle(
                    summary.get("win_rate").and_then(Value::as_f64),
                    50.0,
                    40.0,
                    30.0,
                ),
                "Trades",
                format!("{total_trades} • Win {win_rate}"),
            ),
            (
                metric_circle(
                    summary.get("profit_factor").and_then(Value::as_f64),
                    1.5,
                    1.0,
                    0.7,
                ),
                "PF/DD",
                format!("{profit_factor} / {max_drawdown_percent}"),
            ),
            (
                metric_circle(
                    summary.get("sharpe_ratio").and_then(Value::as_f64),
                    1.0,
                    0.3,
                    0.0,
                ),
                "Sharpe",
                sharpe,
            ),
        ]),
    ])
}

pub(super) fn render_compact_backtest_summary(summary: Option<&Value>) -> Option<String> {
    let fmt = summary
        .map(TelegramFormatContext::from_value)
        .unwrap_or_default();
    render_compact_backtest_summary_with_format(summary, &fmt)
}

pub(super) fn render_compact_backtest_summary_with_format(
    summary: Option<&Value>,
    fmt: &TelegramFormatContext,
) -> Option<String> {
    let summary = summary?;
    let net_profit_percent = summary
        .get("net_profit_percent")
        .and_then(Value::as_f64)
        .map(|value| fmt.percent("pnl", value))?;
    let profit_factor = summary
        .get("profit_factor")
        .and_then(Value::as_f64)
        .map(|value| fmt.number(value))
        .unwrap_or_else(|| "-".to_string());
    let win_rate = summary
        .get("win_rate")
        .and_then(Value::as_f64)
        .map(|value| fmt.percent("winrate", value))
        .unwrap_or_else(|| "-".to_string());
    let total_trades = summary
        .get("total_trades")
        .and_then(Value::as_u64)
        .unwrap_or_default();
    Some(format!(
        "{} Net {net_profit_percent} • PF {profit_factor} • Win {win_rate} • Trades {total_trades}",
        backtest_quality_circle(summary)
    ))
}

pub(super) fn render_two_line_backtest_summary(summary: Option<&Value>) -> Option<Vec<String>> {
    let fmt = summary
        .map(TelegramFormatContext::from_value)
        .unwrap_or_default();
    render_two_line_backtest_summary_with_format(summary, &fmt)
}

pub(super) fn render_two_line_backtest_summary_with_format(
    summary: Option<&Value>,
    fmt: &TelegramFormatContext,
) -> Option<Vec<String>> {
    let summary = summary?;
    let net_profit_percent = summary
        .get("net_profit_percent")
        .and_then(Value::as_f64)
        .map(|value| fmt.percent("pnl", value))
        .unwrap_or_else(|| "-".to_string());
    let profit_factor = summary
        .get("profit_factor")
        .and_then(Value::as_f64)
        .map(|value| fmt.number(value))
        .unwrap_or_else(|| "-".to_string());
    let win_rate = summary
        .get("win_rate")
        .and_then(Value::as_f64)
        .map(|value| fmt.percent("winrate", value))
        .unwrap_or_else(|| "-".to_string());
    let total_trades = summary
        .get("total_trades")
        .and_then(Value::as_u64)
        .unwrap_or_default();
    Some(vec![
        format!(
            "{} Net {net_profit_percent} • PF {profit_factor}",
            backtest_quality_circle(summary)
        ),
        format!("Win {win_rate} • Trades {total_trades}"),
    ])
}

fn chart_plain_rows(rows: &[(&str, String)]) -> Vec<String> {
    rows.iter()
        .map(|(label, value)| chart_row(label, value))
        .collect::<Vec<_>>()
}

fn chart_metric_rows(rows: &[(&str, &str, String)]) -> String {
    rows.iter()
        .map(|(circle, label, value)| format!("{circle} {}", chart_row(label, value)))
        .collect::<Vec<_>>()
        .join("\n")
}

fn chart_row(label: &str, value: &str) -> String {
    format!("{}: {}", html_bold(label), html_escape(value))
}

fn backtest_quality_circle(summary: &Value) -> &'static str {
    match backtest_quality_score(summary) {
        3.. => "\u{1f7e2}",
        1..=2 => "\u{1f7e1}",
        -1..=0 => "\u{1f7e0}",
        _ => "\u{1f534}",
    }
}

fn backtest_quality_label(summary: &Value) -> &'static str {
    match backtest_quality_score(summary) {
        3.. => "Strong",
        1..=2 => "Good",
        -1..=0 => "Mixed",
        _ => "Weak",
    }
}

fn backtest_quality_score(summary: &Value) -> i32 {
    let net = summary
        .get("net_profit_percent")
        .and_then(Value::as_f64)
        .unwrap_or_default();
    let pf = summary
        .get("profit_factor")
        .and_then(Value::as_f64)
        .unwrap_or_default();
    let sharpe = summary
        .get("sharpe_ratio")
        .and_then(Value::as_f64)
        .unwrap_or_default();
    let trades = summary
        .get("total_trades")
        .and_then(Value::as_u64)
        .unwrap_or_default();
    let mut score = 0;
    score += metric_score(net, 1.0, 0.0, -3.0);
    score += metric_score(pf, 1.5, 1.0, 0.7);
    score += metric_score(sharpe, 1.0, 0.3, 0.0);
    if trades == 0 {
        score -= 1;
    }
    score
}

fn metric_circle(value: Option<f64>, green: f64, yellow: f64, orange: f64) -> &'static str {
    match value.map(|value| metric_score(value, green, yellow, orange)) {
        Some(1) => "\u{1f7e2}",
        Some(0) => "\u{1f7e1}",
        Some(-1) => "\u{1f7e0}",
        _ => "\u{1f534}",
    }
}

fn metric_score(value: f64, green: f64, yellow: f64, orange: f64) -> i32 {
    if value >= green {
        1
    } else if value >= yellow {
        0
    } else if value >= orange {
        -1
    } else {
        -2
    }
}

fn html_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn html_bold(value: &str) -> String {
    format!("<b>{}</b>", html_escape(value))
}
