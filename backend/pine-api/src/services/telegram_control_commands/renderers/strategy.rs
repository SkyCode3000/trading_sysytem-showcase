use serde_json::Value;

use crate::services::ops::OpsExecuteResponse;
use crate::services::telegram_control::i18n::{language_from_params, t, TextKey};
use crate::services::telegram_control::ui_preferences::{TelegramLanguage, PERCENT_PNL};

use super::super::formatting::{percent_entity_for_key, TelegramFormatContext};
use super::super::helpers::{
    color_value_hex_and_alpha, color_value_to_rgba, format_score, merged_strategy_params,
    short_text, str_value, truncate_text,
};
use super::super::metric_cards::{
    render_chart_backtest_summary_with_format, render_chart_period_lines,
};
use super::{html_bold, html_code, html_escape, html_line, strategy_name, string_array_label};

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
    let mut lines = vec![
        html_bold("Recent strategies"),
        String::new(),
        format!("Showing {}", html_code(&format!("{start}-{end}"))),
    ];
    if let Some(query) = query.filter(|value| !value.is_empty()) {
        lines.push(html_line("Filter", query));
    }
    lines.push(String::new());
    lines.push("Open a strategy from the buttons below.".to_string());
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
        html_line("Compile", &format!("{compile_status} • {compile_stage}")),
        html_line("Passport", &format!("{readiness} • risk {risk}")),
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
        lines.push(html_line("Health", &format!("{state} • score {score}")));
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

pub(in crate::services::telegram_control_commands) fn render_strategy_audit_result(
    response: &OpsExecuteResponse,
) -> String {
    let result = &response.result;
    let name = result
        .pointer("/script/name")
        .and_then(Value::as_str)
        .unwrap_or("Strategy");
    let summary = str_value(result.get("summary")).unwrap_or("Strategy audit is available.");
    let checks = result
        .get("checks")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let mut lines = vec![
        html_bold("Strategy audit"),
        html_bold(name),
        summary.to_string(),
    ];
    if !checks.is_empty() {
        lines.push(String::new());
        lines.push(html_bold("Checks"));
        for check in checks.iter().take(6) {
            let id = str_value(check.get("id")).unwrap_or("-");
            let status = str_value(check.get("status")).unwrap_or("info");
            let detail = str_value(check.get("detail")).unwrap_or("-");
            lines.push(format!("{id}: {status} - {}", html_escape(detail)));
        }
    }
    if let Some(reason) = result.pointer("/decision/reason").and_then(Value::as_str) {
        lines.push(format!(
            "\n{}: {}",
            html_bold("Decision"),
            html_escape(reason)
        ));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_backtest_summary_result(
    response: &OpsExecuteResponse,
) -> String {
    let result = &response.result;
    let fmt = TelegramFormatContext::from_value(result);
    let name = result
        .pointer("/script/name")
        .and_then(Value::as_str)
        .unwrap_or("Strategy");
    let status = str_value(result.get("status")).unwrap_or("unknown");
    let message = str_value(result.get("message")).unwrap_or("");
    let metrics = result.get("metrics").filter(|value| !value.is_null());
    let mut lines = vec![
        html_bold("Strategy metrics"),
        html_bold(name),
        html_line("Status", status),
    ];
    if !message.is_empty() {
        lines.push(html_escape(message));
    }
    if let Some(metrics) = metrics {
        let symbol = str_value(metrics.get("symbol")).unwrap_or("-");
        let timeframe = str_value(metrics.get("timeframe")).unwrap_or("-");
        lines.push(String::new());
        lines.push(html_line("Market", &format!("{symbol} / {timeframe}")));
        lines.push(html_line(
            "Net",
            &format!(
                "{} ({})",
                summary_metric_signed(&fmt, metrics, "net_profit"),
                summary_metric_percent(&fmt, metrics, "net_profit_percent")
            ),
        ));
        lines.push(html_line(
            "Trades",
            &format!(
                "{} / win {}",
                summary_metric_int(metrics, "total_trades"),
                summary_metric_percent(&fmt, metrics, "win_rate")
            ),
        ));
        lines.push(html_line(
            "Risk",
            &format!(
                "DD {} / Sharpe {} / PF {}",
                summary_metric_percent(&fmt, metrics, "max_drawdown_percent"),
                summary_metric_number(&fmt, metrics, "sharpe_ratio"),
                summary_metric_number(&fmt, metrics, "profit_factor")
            ),
        ));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_details_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    range_label: Option<&str>,
    backtest_summary: Option<&Value>,
) -> String {
    let name = strategy_name(&response.result);
    let fmt = TelegramFormatContext::from_values(&response.result, backtest_summary);
    let symbol = symbol.unwrap_or("-");
    let timeframe = timeframe.unwrap_or("-");
    let mut lines = vec![
        html_bold(&format!("{name} report")),
        chart_caption_row("Market", &format!("{symbol} / {timeframe}")),
    ];
    if let Some(range_label) = range_label {
        lines.push(String::new());
        lines.extend(render_chart_period_lines(range_label));
    }
    lines.push(String::new());
    lines.extend(render_report_details_lines(backtest_summary, &fmt));
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_trades_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    backtest_summary: Option<&Value>,
    page: i64,
    view: &str,
    page_size: usize,
) -> String {
    let name = strategy_name(&response.result);
    let fmt = TelegramFormatContext::from_values(&response.result, backtest_summary);
    let symbol = symbol.unwrap_or("-");
    let timeframe = timeframe.unwrap_or("-");
    let page_size = page_size.max(1);
    let mut lines = vec![
        html_bold(&format!("{name} trades")),
        chart_caption_row("Market", &format!("{symbol} / {timeframe}")),
    ];
    let source_trades = backtest_summary
        .and_then(|summary| summary.get("trades"))
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let trades = trade_view_items(source_trades, view);
    if view == "analyze" {
        return render_strategy_trades_analysis_result(
            &fmt,
            &name,
            symbol,
            timeframe,
            source_trades,
        );
    }
    if trades.is_empty() {
        lines.push(String::new());
        lines.push("No closed trades are available for this backtest.".to_string());
        return lines.join("\n");
    }
    let total_pages = trades.len().div_ceil(page_size).max(1);
    let page = page.max(0).min(total_pages.saturating_sub(1) as i64) as usize;
    let start = page * page_size;
    let end = (start + page_size).min(trades.len());
    lines.extend([
        String::new(),
        format!(
            "{} {}-{} of {}",
            html_bold(trade_view_title(view)),
            start + 1,
            end,
            trades.len()
        ),
    ]);
    for (offset, trade) in trades[start..end].iter().copied().enumerate() {
        let number = start + offset + 1;
        let direction = str_value(trade.get("direction")).unwrap_or("-");
        let pnl = trade
            .get("pnl")
            .and_then(Value::as_f64)
            .map(|value| fmt.signed_money(value))
            .unwrap_or_else(|| "-".to_string());
        let pnl_circle = trade
            .get("pnl")
            .and_then(Value::as_f64)
            .map(trade_pnl_circle)
            .unwrap_or("⚪");
        let entry = trade
            .get("entry_price")
            .and_then(Value::as_f64)
            .map(|value| fmt.price(value))
            .unwrap_or_else(|| "-".to_string());
        let exit = trade
            .get("exit_price")
            .and_then(Value::as_f64)
            .map(|value| fmt.price(value))
            .unwrap_or_else(|| "-".to_string());
        let runup = trade
            .get("max_runup_percent")
            .and_then(Value::as_f64)
            .map(|value| fmt.metric_percent(PERCENT_PNL, value))
            .unwrap_or_else(|| "-".to_string());
        let drawdown = trade
            .get("max_drawdown_percent")
            .and_then(Value::as_f64)
            .map(|value| fmt.metric_percent("drawdown", value))
            .unwrap_or_else(|| "-".to_string());
        let bars = trade
            .get("bars")
            .and_then(Value::as_u64)
            .map(|value| value.to_string())
            .unwrap_or_else(|| "-".to_string());
        let entry_time = str_value(trade.get("entry_time_label"))
            .map(compact_trade_time)
            .unwrap_or_else(|| "-".to_string());
        let exit_time = str_value(trade.get("exit_time_label"))
            .map(compact_trade_time)
            .unwrap_or_else(|| "-".to_string());
        lines.push(String::new());
        lines.push(format!(
            "{pnl_circle} {}",
            html_bold(&format!("#{number} {direction} • PnL {pnl}"))
        ));
        lines.push(format!(
            "Open  {}  @ {}",
            html_escape(&entry_time),
            html_escape(&entry)
        ));
        lines.push(format!(
            "Close {}  @ {}",
            html_escape(&exit_time),
            html_escape(&exit)
        ));
        lines.push(format!(
            "RU {} • DD {} • {} bars",
            html_escape(&runup),
            html_escape(&drawdown),
            html_escape(&bars)
        ));
        if let Some(comment) = str_value(trade.get("exit_comment"))
            .or_else(|| str_value(trade.get("entry_comment")))
            .map(str::trim)
            .filter(|value| !value.is_empty())
        {
            lines.push(format!(
                "Note  {}",
                html_escape(&truncate_text(comment, 48))
            ));
        }
    }
    lines.join("\n")
}

fn trade_view_items<'a>(trades: &'a [Value], view: &str) -> Vec<&'a Value> {
    let mut items = trades.iter().collect::<Vec<_>>();
    match view {
        "wins" => items.retain(|trade| trade_pnl_value(trade) > 0.0),
        "losses" => items.retain(|trade| trade_pnl_value(trade) < 0.0),
        "worst" => items.sort_by(|left, right| {
            trade_pnl_value(left)
                .partial_cmp(&trade_pnl_value(right))
                .unwrap_or(std::cmp::Ordering::Equal)
        }),
        "best" => items.sort_by(|left, right| {
            trade_pnl_value(right)
                .partial_cmp(&trade_pnl_value(left))
                .unwrap_or(std::cmp::Ordering::Equal)
        }),
        _ => {}
    }
    items
}

fn trade_view_title(view: &str) -> &'static str {
    match view {
        "wins" => "Winning trades",
        "losses" => "Losing trades",
        "worst" => "Worst trades",
        "best" => "Best trades",
        _ => "Closed trades",
    }
}

fn trade_pnl_value(trade: &Value) -> f64 {
    trade.get("pnl").and_then(Value::as_f64).unwrap_or(0.0)
}

pub(in crate::services::telegram_control_commands) fn strategy_trade_page_count(
    backtest_summary: Option<&Value>,
    page_size: usize,
    view: &str,
) -> i64 {
    let trades = backtest_summary
        .and_then(|summary| summary.get("trades"))
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let count = if view == "analyze" {
        1
    } else {
        trade_view_items(trades, view).len()
    };
    count.div_ceil(page_size).max(1) as i64
}

fn render_strategy_trades_analysis_result(
    fmt: &TelegramFormatContext,
    name: &str,
    symbol: &str,
    timeframe: &str,
    trades: &[Value],
) -> String {
    let mut lines = vec![
        html_bold(&format!("{name} trade analysis")),
        chart_caption_row("Market", &format!("{symbol} / {timeframe}")),
        String::new(),
    ];
    if trades.is_empty() {
        lines.push("No closed trades are available for analysis.".to_string());
        return lines.join("\n");
    }

    let total = trades.len();
    let wins = trades
        .iter()
        .filter(|trade| trade_pnl_value(trade) > 0.0)
        .count();
    let losses = trades
        .iter()
        .filter(|trade| trade_pnl_value(trade) < 0.0)
        .count();
    let net_pnl = trades.iter().map(trade_pnl_value).sum::<f64>();
    let avg_win = average_pnl(trades.iter().filter(|trade| trade_pnl_value(trade) > 0.0));
    let avg_loss = average_pnl(trades.iter().filter(|trade| trade_pnl_value(trade) < 0.0));
    let best = trades.iter().max_by(|left, right| {
        trade_pnl_value(left)
            .partial_cmp(&trade_pnl_value(right))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let worst = trades.iter().min_by(|left, right| {
        trade_pnl_value(left)
            .partial_cmp(&trade_pnl_value(right))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let drawdown = trades.iter().max_by(|left, right| {
        trade_drawdown_value(left)
            .partial_cmp(&trade_drawdown_value(right))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let loss_streak = longest_loss_streak(trades);
    let pressure = loss_pressure_by_direction(trades);

    lines.push(format!(
        "Net: {} • Trades: {}",
        html_code(&fmt.signed_money(net_pnl)),
        html_code(&total.to_string())
    ));
    lines.push(format!(
        "Wins/losses: {} / {}",
        html_code(&wins.to_string()),
        html_code(&losses.to_string())
    ));
    if let Some(avg_win) = avg_win {
        lines.push(format!("Avg win: {}", html_code(&fmt.money(avg_win))));
    }
    if let Some(avg_loss) = avg_loss {
        lines.push(format!("Avg loss: {}", html_code(&fmt.money(avg_loss))));
    }
    if let Some(best) = best {
        lines.push(format!(
            "Best: {}",
            html_code(&fmt.signed_money(trade_pnl_value(best)))
        ));
    }
    if let Some(worst) = worst {
        lines.push(format!(
            "Worst: {}",
            html_code(&fmt.signed_money(trade_pnl_value(worst)))
        ));
    }
    if let Some(drawdown) = drawdown {
        lines.push(format!(
            "Max trade DD: {}",
            html_code(&fmt.metric_percent("drawdown", trade_drawdown_value(drawdown)))
        ));
    }
    lines.push(format!(
        "Longest loss streak: {}",
        html_code(&loss_streak.to_string())
    ));
    if let Some(pressure) = pressure {
        lines.push(format!("Loss pressure: {}", html_escape(&pressure)));
    }
    lines.extend([
        String::new(),
        "Check next: Worst trades, Losses filter, then Params sensitivity.".to_string(),
    ]);
    lines.join("\n")
}

fn average_pnl<'a>(items: impl Iterator<Item = &'a Value>) -> Option<f64> {
    let mut count = 0usize;
    let mut sum = 0.0;
    for item in items {
        count += 1;
        sum += trade_pnl_value(item);
    }
    (count > 0).then_some(sum / count as f64)
}

fn trade_drawdown_value(trade: &Value) -> f64 {
    trade
        .get("max_drawdown_percent")
        .and_then(Value::as_f64)
        .unwrap_or(0.0)
}

fn longest_loss_streak(trades: &[Value]) -> usize {
    let mut longest = 0usize;
    let mut current = 0usize;
    for trade in trades {
        if trade_pnl_value(trade) < 0.0 {
            current += 1;
            longest = longest.max(current);
        } else {
            current = 0;
        }
    }
    longest
}

fn loss_pressure_by_direction(trades: &[Value]) -> Option<String> {
    let mut long_losses = 0usize;
    let mut short_losses = 0usize;
    for trade in trades.iter().filter(|trade| trade_pnl_value(trade) < 0.0) {
        match str_value(trade.get("direction"))
            .unwrap_or_default()
            .to_ascii_lowercase()
            .as_str()
        {
            "long" => long_losses += 1,
            "short" => short_losses += 1,
            _ => {}
        }
    }
    (long_losses > 0 || short_losses > 0)
        .then(|| format!("Long {long_losses} • Short {short_losses}"))
}

fn compact_trade_time(value: &str) -> String {
    value
        .strip_prefix("2026-")
        .or_else(|| value.strip_prefix("2025-"))
        .unwrap_or(value)
        .to_string()
}

fn trade_pnl_circle(value: f64) -> &'static str {
    if value > 0.0 {
        "🟢"
    } else if value < 0.0 {
        "🔴"
    } else {
        "🟡"
    }
}

pub(in crate::services::telegram_control_commands) fn render_strategy_chart_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    range_label: Option<&str>,
    backtest_summary: Option<&Value>,
    current_market: Option<&Value>,
    render_error: Option<&str>,
) -> String {
    let fmt = TelegramFormatContext::from_values(&response.result, backtest_summary);
    let script = response.result.get("script");
    let name = script
        .and_then(|value| str_value(value.get("name")))
        .unwrap_or("Strategy");
    let symbol = symbol.unwrap_or("-");
    let timeframe = timeframe.unwrap_or("-");
    let mut lines = vec![
        html_bold(name),
        chart_caption_row("Market", &format!("{symbol} / {timeframe}")),
    ];
    if let Some(market_lines) = render_current_market_lines(current_market, &fmt) {
        lines.push(String::new());
        lines.extend(market_lines);
    }
    if let Some(range_label) = range_label {
        lines.push(String::new());
        lines.extend(render_chart_period_lines(range_label));
    }
    if let Some(backtest_lines) = render_chart_backtest_summary_with_format(backtest_summary, &fmt)
    {
        lines.push(String::new());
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

fn render_current_market_lines(
    current_market: Option<&Value>,
    fmt: &TelegramFormatContext,
) -> Option<Vec<String>> {
    let market = current_market?;
    let price = market.get("price").and_then(Value::as_f64)?;
    let change = market.get("change_percent_24h").and_then(Value::as_f64);
    let circle = match change {
        Some(value) if value > 0.0 => "\u{1f7e2}",
        Some(value) if value < 0.0 => "\u{1f534}",
        _ => "\u{1f7e1}",
    };
    let change_label = change
        .map(|value| fmt.percent("pnl", value))
        .unwrap_or_else(|| "-".to_string());
    let mut lines = vec![html_bold("Current market")];
    lines.push(format!(
        "{circle} {}",
        chart_caption_row(
            "Price",
            &format!("{} ({change_label} 24h)", fmt.price(price))
        )
    ));
    if let (Some(bid), Some(ask)) = (
        market.get("bid").and_then(Value::as_f64),
        market.get("ask").and_then(Value::as_f64),
    ) {
        let spread = market
            .get("spread_percent")
            .and_then(Value::as_f64)
            .map(|value| fmt.metric_percent("tiny", value))
            .unwrap_or_else(|| "-".to_string());
        lines.push(chart_caption_row(
            "Bid/Ask",
            &format!(
                "{} / {} \u{2022} Spread {spread}",
                fmt.price(bid),
                fmt.price(ask)
            ),
        ));
    }
    if let (Some(low), Some(high)) = (
        market.get("low_24h").and_then(Value::as_f64),
        market.get("high_24h").and_then(Value::as_f64),
    ) {
        lines.push(chart_caption_row(
            "24h range",
            &format!("{} / {}", fmt.price(low), fmt.price(high)),
        ));
    }
    if let Some(volume) = market.get("quote_volume_24h").and_then(Value::as_f64) {
        lines.push(chart_caption_row("24h volume", &fmt.volume(volume)));
    }
    Some(lines)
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
    let fmt = TelegramFormatContext::from_values(&response.result, backtest_summary);
    let has_params = !merged_strategy_params(&response.result, input_schema).is_empty();
    let _ = input_overrides;
    let mut lines = vec![html_bold(&format!("{name} params"))];
    if let (Some(symbol), Some(timeframe)) = (symbol, timeframe) {
        lines.push(chart_caption_row(
            "Market",
            &format!("{symbol} / {timeframe}"),
        ));
        if let Some(summary) = render_chart_backtest_summary_with_format(backtest_summary, &fmt) {
            lines.push(String::new());
            lines.extend(summary);
        }
    }
    if !has_params {
        lines.push("\nNo editable parameter grid is stored for this strategy yet.".to_string());
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_backtest_settings_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    backtest_summary: Option<&Value>,
) -> String {
    let name = strategy_name(&response.result);
    let fmt = TelegramFormatContext::from_values(&response.result, backtest_summary);
    let mut lines = vec![html_bold(&format!("{name} test"))];
    if let (Some(symbol), Some(timeframe)) = (symbol, timeframe) {
        lines.push(chart_caption_row(
            "Market",
            &format!("{symbol} / {timeframe}"),
        ));
    }
    lines.push(String::new());
    if let Some(summary) = render_chart_backtest_summary_with_format(backtest_summary, &fmt) {
        lines.extend(summary);
    } else {
        lines.push("No backtest metrics are available for this selection.".to_string());
    }
    lines.join("\n")
}

fn render_report_details_lines(
    backtest_summary: Option<&Value>,
    fmt: &TelegramFormatContext,
) -> Vec<String> {
    let Some(summary) = backtest_summary else {
        return vec![
            html_bold("Report"),
            "No backtest metrics are available for this selection.".to_string(),
        ];
    };
    let mut lines = Vec::new();
    lines.push(html_bold("Performance"));
    lines.extend(report_rows(&[
        (
            "Net P&L",
            format!(
                "{} ({})",
                summary_metric_signed(fmt, summary, "net_profit"),
                summary_metric_percent(fmt, summary, "net_profit_percent")
            ),
        ),
        (
            "Gross P/L",
            format!(
                "{} / {}",
                summary_metric_signed(fmt, summary, "gross_profit"),
                summary_metric_signed(fmt, summary, "gross_loss")
            ),
        ),
        (
            "Profit factor",
            summary_metric_number(fmt, summary, "profit_factor"),
        ),
        (
            "Commission",
            summary_metric_signed(fmt, summary, "commission_paid"),
        ),
        (
            "Avg trade",
            summary_metric_signed(fmt, summary, "avg_trade"),
        ),
    ]));
    lines.push(String::new());
    lines.push(html_bold("Trades analysis"));
    lines.extend(report_rows(&[
        (
            "Closed / open",
            format!(
                "{} / {} • W {} / L {}",
                summary_metric_int(summary, "total_trades"),
                summary_metric_int(summary, "open_trades"),
                summary_metric_int(summary, "winning_trades"),
                summary_metric_int(summary, "losing_trades")
            ),
        ),
        ("Win rate", summary_metric_percent(fmt, summary, "win_rate")),
        (
            "Avg winner",
            summary_metric_signed(fmt, summary, "avg_winning_trade"),
        ),
        (
            "Avg loser",
            summary_metric_signed(fmt, summary, "avg_losing_trade"),
        ),
        (
            "Win/Loss",
            summary_metric_number(fmt, summary, "avg_win_loss_ratio"),
        ),
        (
            "Avg bars",
            summary_metric_number(fmt, summary, "avg_bars_in_trade"),
        ),
    ]));
    lines.push(String::new());
    lines.push(html_bold("Risk and efficiency"));
    lines.extend(report_rows(&[
        (
            "Max drawdown",
            format!(
                "{} ({})",
                summary_metric_signed(fmt, summary, "max_drawdown"),
                summary_metric_percent(fmt, summary, "max_drawdown_percent")
            ),
        ),
        (
            "Sharpe",
            summary_metric_number(fmt, summary, "sharpe_ratio"),
        ),
        (
            "Best / worst trade",
            format!(
                "{} / {}",
                summary_metric_signed(fmt, summary, "largest_winning_trade"),
                summary_metric_signed(fmt, summary, "largest_losing_trade")
            ),
        ),
        (
            "Run-up / DD",
            format!(
                "{} / {}",
                summary_metric_percent(fmt, summary, "largest_trade_runup_percent"),
                summary_metric_percent(fmt, summary, "largest_trade_drawdown_percent")
            ),
        ),
        (
            "Recovery",
            summary_metric_number(fmt, summary, "recovery_factor"),
        ),
    ]));
    lines
}

fn report_rows(rows: &[(&str, String)]) -> Vec<String> {
    rows.iter()
        .map(|(label, value)| format!("{}: {}", html_bold(label), html_escape(value)))
        .collect()
}

fn summary_metric_number(fmt: &TelegramFormatContext, summary: &Value, key: &str) -> String {
    summary
        .get(key)
        .and_then(Value::as_f64)
        .map(|value| fmt.number(value))
        .unwrap_or_else(|| "-".to_string())
}

fn summary_metric_signed(fmt: &TelegramFormatContext, summary: &Value, key: &str) -> String {
    summary
        .get(key)
        .and_then(Value::as_f64)
        .map(|value| fmt.signed_money(value))
        .unwrap_or_else(|| "-".to_string())
}

fn summary_metric_percent(fmt: &TelegramFormatContext, summary: &Value, key: &str) -> String {
    summary
        .get(key)
        .and_then(Value::as_f64)
        .map(|value| fmt.metric_percent(percent_entity_for_key(key), value))
        .unwrap_or_else(|| "-".to_string())
}

fn summary_metric_int(summary: &Value, key: &str) -> String {
    summary
        .get(key)
        .and_then(Value::as_u64)
        .map(|value| value.to_string())
        .unwrap_or_else(|| "0".to_string())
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
        .map(|value| telegram_param_value_label(&param, input_schema, value))
        .unwrap_or_else(|| "-".to_string());
    let mut lines = vec![format!("Parameter: {label}"), format!("Current: {current}")];
    if let (Some(symbol), Some(timeframe)) = (symbol, timeframe) {
        lines.push(format!("Market: {symbol} / {timeframe}"));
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
        .map(|value| telegram_param_value_label(&param, input_schema, value))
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
            let schema = schema_param(input_schema, id);
            if let Some(value) = input
                .get("value")
                .filter(|value| input_value_matches_schema(schema, value))
            {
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

fn input_value_matches_schema(schema_param: Option<&Value>, value: &Value) -> bool {
    if value.is_null() {
        return false;
    }
    let kind = schema_param
        .and_then(|input| {
            str_value(input.get("input_kind")).or_else(|| str_value(input.get("type")))
        })
        .unwrap_or("")
        .to_ascii_lowercase();
    let has_options = schema_param
        .and_then(|input| input.get("options"))
        .and_then(Value::as_array)
        .is_some_and(|items| !items.is_empty());
    if has_options || kind == "select" {
        return true;
    }
    match kind.as_str() {
        "bool" | "boolean" => value.as_bool().is_some(),
        "color" | "colour" => color_value_to_rgba(value).is_some(),
        "numeric" | "number" | "float" | "integer" | "int" => {
            value.as_f64().is_some()
                || value
                    .as_str()
                    .is_some_and(|raw| raw.trim().replace(',', ".").parse::<f64>().is_ok())
        }
        "string" | "text" | "source" => value.as_str().is_some(),
        _ => true,
    }
}

fn strategy_param_label<'a>(param: &'a Value, input_schema: Option<&'a Value>) -> Option<&'a str> {
    let id = str_value(param.get("id")).unwrap_or("");
    let label = schema_param(input_schema, id)
        .and_then(|input| str_value(input.get("title")))
        .map(str::trim)
        .filter(|value| !value.is_empty() && !is_generic_input_label(value))
        .or_else(|| {
            str_value(param.get("label"))
                .map(str::trim)
                .filter(|value| !value.is_empty())
        });
    if label.is_some() {
        return label;
    }
    match strategy_param_kind(param, input_schema).as_str() {
        "color" | "colour" => Some("Color"),
        "numeric" | "number" | "float" | "integer" | "int" if is_generic_input_label(id) => {
            Some("Value")
        }
        _ => None,
    }
}

fn strategy_param_kind(param: &Value, input_schema: Option<&Value>) -> String {
    let id = str_value(param.get("id")).unwrap_or("");
    str_value(param.get("kind"))
        .or_else(|| {
            schema_param(input_schema, id).and_then(|input| str_value(input.get("input_kind")))
        })
        .or_else(|| schema_param(input_schema, id).and_then(|input| str_value(input.get("type"))))
        .unwrap_or("")
        .to_ascii_lowercase()
}

fn schema_param<'a>(input_schema: Option<&'a Value>, id: &str) -> Option<&'a Value> {
    input_schema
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

fn telegram_param_value_label(
    param: &Value,
    input_schema: Option<&Value>,
    value: &Value,
) -> String {
    if matches!(
        strategy_param_kind(param, input_schema).as_str(),
        "color" | "colour"
    ) {
        return color_value_label(value);
    }
    telegram_value_label(value)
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

fn color_value_label(value: &Value) -> String {
    let Some((hex, alpha)) = color_value_hex_and_alpha(value) else {
        return telegram_value_label(value);
    };
    if alpha < 0xff {
        let opacity = ((alpha as f64 / 255.0) * 100.0).round() as u8;
        return format!("{hex} {opacity}%");
    }
    hex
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
        format!("Status: {status} • {progress}"),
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
        lines.push(format!("Sort: {sort_by} • top {top_k}"));
    }
    if let Some(error) = str_value(run.get("error")) {
        lines.push(format!("\nError: {}", truncate_text(error, 160)));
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
    _response: &OpsExecuteResponse,
    params: &Value,
) -> String {
    let language = language_from_params(params);
    [
        html_bold(t(language, TextKey::Settings)),
        String::new(),
        settings_root_line(
            language,
            TextKey::Language,
            "choose the interface language.",
            "выбор языка интерфейса.",
        ),
        String::new(),
        settings_root_line(
            language,
            TextKey::Interface,
            "display mode, chart theme, keyboard, time, and pagination.",
            "режим отображения, тема графика, клавиатура, время и пагинация.",
        ),
        String::new(),
        settings_root_line(
            language,
            TextKey::Market,
            "trading pairs and timeframes for chart screens.",
            "торговые пары и таймфреймы для экранов графиков.",
        ),
        String::new(),
        settings_root_line(
            language,
            TextKey::Formats,
            "numbers, percent style, and units.",
            "числа, формат процентов и единицы.",
        ),
        String::new(),
        settings_root_line(
            language,
            TextKey::Automation,
            "notifications, AI, voice, AI history, and chat cleanup.",
            "уведомления, ИИ, голос, история ИИ и очистка чата.",
        ),
    ]
    .join("\n")
}

fn settings_root_line(
    language: TelegramLanguage,
    key: TextKey,
    en_description: &str,
    ru_description: &str,
) -> String {
    let description = match language {
        TelegramLanguage::English => en_description,
        TelegramLanguage::Russian => ru_description,
    };
    format!(
        "{} - {}",
        html_bold(t(language, key)),
        html_escape(description)
    )
}

pub(in crate::services::telegram_control_commands) fn render_strategy_chart_market_pairs_settings_result(
    _response: &OpsExecuteResponse,
    params: &Value,
) -> String {
    let language = language_from_params(params);
    [
        html_bold(t(language, TextKey::TradingPairs)),
        String::new(),
        settings_root_line(
            language,
            TextKey::TradingPairs,
            "sets global quick pair buttons for Chart and strategy chart screens.",
            "задает быстрые кнопки торговых пар для Chart и графиков стратегий.",
        ),
        String::new(),
        settings_plain_line(
            language,
            "Selected pairs",
            "Выбранные пары",
            "stay visible as buttons and are marked with a checkmark.",
            "остаются видимыми как кнопки и отмечаются галочкой.",
        ),
        String::new(),
        settings_plain_line(
            language,
            "Add / remove",
            "Добавить / удалить",
            "changes the global list without tying it to a strategy.",
            "меняет общий список без привязки к стратегии.",
        ),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_strategy_chart_market_timeframes_settings_result(
    _response: &OpsExecuteResponse,
    params: &Value,
) -> String {
    let language = language_from_params(params);
    [
        html_bold(t(language, TextKey::Timeframes)),
        String::new(),
        settings_root_line(
            language,
            TextKey::Timeframes,
            "sets global quick interval buttons for Chart and strategy chart screens.",
            "задает быстрые кнопки интервалов для Chart и графиков стратегий.",
        ),
        String::new(),
        settings_plain_line(
            language,
            "Selected timeframes",
            "Выбранные таймфреймы",
            "stay visible as buttons and are marked with a checkmark.",
            "остаются видимыми как кнопки и отмечаются галочкой.",
        ),
        String::new(),
        settings_plain_line(
            language,
            "Global list",
            "Общий список",
            "applies to chart screens, not to a specific strategy.",
            "применяется к экранам графиков, а не к конкретной стратегии.",
        ),
    ]
    .join("\n")
}

fn settings_plain_line(
    language: TelegramLanguage,
    en_label: &str,
    ru_label: &str,
    en_description: &str,
    ru_description: &str,
) -> String {
    let (label, description) = match language {
        TelegramLanguage::English => (en_label, en_description),
        TelegramLanguage::Russian => (ru_label, ru_description),
    };
    format!("{} - {}", html_bold(label), html_escape(description))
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
        "Strategy explain\n\n{name}\nMarkets: {symbols}\nTimeframes: {timeframes}\nMarket slots: {market_slots}\nOptimizer: {optimizer_status}\nBest candidate: {best_label}\nLinked bots: {bots}\n\nNext useful actions: open Overview, inspect Params, then run Optimizer when the market scope changes."
    )
}

fn chart_caption_row(label: &str, value: &str) -> String {
    format!("{}: {}", html_bold(label), html_escape(value))
}
