mod bots;
mod market;
mod ops;
mod settings;
mod strategy;
mod telegram;

use serde_json::{json, Value};

use crate::services::ops::OpsExecuteResponse;

use super::helpers::str_value;

pub(super) use bots::{
    render_bot_details_result, render_bot_params_result, render_bot_status_result,
    render_bot_trades_result, render_bots_result, render_portfolio_risk_summary_result,
};
pub(super) use market::{
    render_market_candles_result, render_market_chart_result, render_market_digest_result,
    render_market_price_result, render_market_quote_result, render_market_symbol_search_result,
    render_market_ticker_24h_result,
};
pub(super) use ops::{
    command_for_capability, render_confirmation_required, render_generic_result,
    render_scan_status_result, render_stats_root_result, render_workspace_stats_result,
    render_write_result,
};
pub(super) use settings::{
    render_ai_history_result, render_ai_preferences_result, render_chart_theme_settings_result,
    render_cleanup_settings_result, render_display_mode_updated_result,
    render_display_settings_result, render_keyboard_settings_result,
    render_language_settings_result, render_notification_settings_result,
    render_number_format_settings_result, render_pagination_settings_result,
    render_percent_settings_result, render_time_settings_result, render_units_settings_result,
    render_voice_settings_result,
};
pub(super) use strategy::{
    render_strategy_audit_result, render_strategy_backtest_summary_result,
    render_strategy_chart_market_pairs_settings_result, render_strategy_chart_market_result,
    render_strategy_chart_market_settings_result,
    render_strategy_chart_market_timeframes_settings_result, render_strategy_chart_result,
    render_strategy_details_result, render_strategy_explain_result, render_strategy_list_result,
    render_strategy_optimizer_result, render_strategy_param_edit_result,
    render_strategy_param_options_result, render_strategy_params_result,
    render_strategy_status_result, render_strategy_trades_result, strategy_trade_page_count,
};
pub(super) use telegram::{
    render_telegram_help_result, render_telegram_menu_text, render_telegram_session_result,
    telegram_help_commands, telegram_session_params,
};

pub(super) fn html_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn html_bold(value: &str) -> String {
    format!("<b>{}</b>", html_escape(value))
}

fn html_code(value: &str) -> String {
    format!("<code>{}</code>", html_escape(value))
}

fn html_line(label: &str, value: &str) -> String {
    format!("{}: {}", html_bold(label), html_escape(value))
}

pub(super) fn render_capability_result(
    response: &OpsExecuteResponse,
    command: &str,
    params: &Value,
) -> String {
    if response.status == "confirmation_required" {
        return render_confirmation_required(response, command, params);
    }
    match response.capability_id.as_str() {
        "strategy.status" => render_strategy_status_result(response),
        "strategy.audit" => render_strategy_audit_result(response),
        "strategy.backtest_summary" => render_strategy_backtest_summary_result(response),
        "strategy.list" => render_strategy_list_result(response),
        "scan.status" => render_scan_status_result(response),
        "workspace.stats" => render_workspace_stats_result(response),
        "market.price" => render_market_price_result(response),
        "market.quote" => render_market_quote_result(response),
        "market.ticker_24h" => render_market_ticker_24h_result(response),
        "market.symbol_search" => render_market_symbol_search_result(response),
        "market.candles" => render_market_candles_result(response),
        "chart.render_symbol" => render_market_chart_result(response),
        "news.latest" | "research.market_digest" => render_market_digest_result(response),
        "telegram.help" => render_telegram_help_result(response),
        "telegram.session" => render_telegram_session_result(response),
        "bot.status" => render_bot_status_result(response),
        "bot.list" => render_bots_result(response),
        "portfolio.risk_summary" => render_portfolio_risk_summary_result(response),
        "system.ai_usage" => render_workspace_stats_result(response),
        "optimizer.run" | "optimizer.verify_exact" | "bot.start" | "bot.stop" => {
            render_write_result(response, command)
        }
        _ => render_generic_result(response, command),
    }
}

fn strategy_name(result: &Value) -> &str {
    result
        .get("script")
        .and_then(|value| str_value(value.get("name")))
        .unwrap_or("Strategy")
}

fn string_array_label(value: Option<&Value>, limit: usize) -> String {
    let items = value
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .filter_map(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .take(limit)
        .collect::<Vec<_>>();
    if items.is_empty() {
        "-".to_string()
    } else {
        items.join(", ")
    }
}

fn format_price(value: f64) -> String {
    let formatted = if value.abs() >= 1000.0 {
        format!("{value:.2}")
    } else if value.abs() >= 1.0 {
        format!("{value:.4}")
    } else if value.abs() >= 0.01 {
        format!("{value:.6}")
    } else {
        format!("{value:.8}")
    };
    trim_number(&formatted)
}

fn format_percent(value: f64) -> String {
    format!("{}%", trim_number(&format!("{value:.2}")))
}

fn format_volume(value: f64) -> String {
    if value.abs() >= 1_000_000_000.0 {
        format!(
            "{}B",
            trim_number(&format!("{:.2}", value / 1_000_000_000.0))
        )
    } else if value.abs() >= 1_000_000.0 {
        format!("{}M", trim_number(&format!("{:.2}", value / 1_000_000.0)))
    } else if value.abs() >= 1_000.0 {
        format!("{}K", trim_number(&format!("{:.2}", value / 1_000.0)))
    } else {
        trim_number(&format!("{value:.2}"))
    }
}

fn trim_number(value: &str) -> String {
    let trimmed = value
        .trim_end_matches('0')
        .trim_end_matches('.')
        .to_string();
    if trimmed.is_empty() || trimmed == "-" {
        "0".to_string()
    } else {
        trimmed
    }
}

pub(super) fn strategy_list_params(limit: i64, offset: i64, query: Option<String>) -> Value {
    let page_size = limit.clamp(1, 25);
    let mut params = json!({
        "limit": page_size + 1,
        "page_size": page_size,
        "offset": offset.max(0)
    });
    if let Some(query) = query {
        params["query"] = json!(query);
    }
    params
}
