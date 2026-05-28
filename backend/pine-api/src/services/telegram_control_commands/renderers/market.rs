use serde_json::Value;

use crate::services::ops::OpsExecuteResponse;

use super::super::helpers::str_value;
use super::{format_percent, format_price, format_volume};

pub(in crate::services::telegram_control_commands) fn render_market_price_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let symbol = str_value(value.get("symbol")).unwrap_or("-");
    let exchange = str_value(value.get("exchange")).unwrap_or("binance");
    let fetched_at = str_value(value.get("fetched_at")).unwrap_or("-");
    let price = value
        .get("price")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let bid = value
        .get("bid")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let ask = value
        .get("ask")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let change = value
        .get("change_percent_24h")
        .and_then(Value::as_f64)
        .map(format_percent)
        .unwrap_or_else(|| "-".to_string());
    let spread = value
        .get("spread_percent")
        .and_then(Value::as_f64)
        .map(format_percent)
        .unwrap_or_else(|| "-".to_string());
    let volume = value
        .get("quote_volume_24h")
        .and_then(Value::as_f64)
        .map(format_volume)
        .unwrap_or_else(|| "-".to_string());

    format!(
        "Market price\n\n{symbol} • {exchange} spot\nPrice: {price}\n24h: {change} • volume {volume}\nBid/ask: {bid} / {ask}\nSpread: {spread}\nFetched: {fetched_at}"
    )
}

pub(in crate::services::telegram_control_commands) fn render_market_quote_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let symbol = str_value(value.get("symbol")).unwrap_or("-");
    let exchange = str_value(value.get("exchange")).unwrap_or("binance");
    let fetched_at = str_value(value.get("fetched_at")).unwrap_or("-");
    let bid = value
        .get("bid")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let ask = value
        .get("ask")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let mid = value
        .get("mid")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let spread = value
        .get("spread")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let spread_percent = value
        .get("spread_percent")
        .and_then(Value::as_f64)
        .map(format_percent)
        .unwrap_or_else(|| "-".to_string());
    let last_price = value
        .get("last_price")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());

    format!(
        "Market quote\n\n{symbol} • {exchange} spot\nBid/ask: {bid} / {ask}\nMid: {mid}\nSpread: {spread} ({spread_percent})\nLast: {last_price}\nFetched: {fetched_at}"
    )
}

pub(in crate::services::telegram_control_commands) fn render_market_ticker_24h_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let symbol = str_value(value.get("symbol")).unwrap_or("-");
    let exchange = str_value(value.get("exchange")).unwrap_or("binance");
    let fetched_at = str_value(value.get("fetched_at")).unwrap_or("-");
    let last = value
        .get("last_price")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let open = value
        .get("open_24h")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let high = value
        .get("high_24h")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let low = value
        .get("low_24h")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let change = value
        .get("change_percent_24h")
        .and_then(Value::as_f64)
        .map(format_percent)
        .unwrap_or_else(|| "-".to_string());
    let volume = value
        .get("quote_volume_24h")
        .and_then(Value::as_f64)
        .map(format_volume)
        .unwrap_or_else(|| "-".to_string());
    let volatility = value
        .get("volatility_percent_24h")
        .and_then(Value::as_f64)
        .map(format_percent)
        .unwrap_or_else(|| "-".to_string());

    format!(
        "24h ticker\n\n{symbol} • {exchange} spot\nLast: {last} • change {change}\nRange: {low} - {high}\nOpen: {open}\nVolume: {volume} • volatility {volatility}\nFetched: {fetched_at}"
    )
}

pub(in crate::services::telegram_control_commands) fn render_market_symbol_search_result(
    response: &OpsExecuteResponse,
) -> String {
    let query = str_value(response.result.get("query")).unwrap_or("-");
    let candidates = response
        .result
        .get("candidates")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if candidates.is_empty() {
        return format!("Symbol search\n\nNo market symbols found for '{query}'.");
    }
    let symbols = candidates
        .iter()
        .filter_map(Value::as_str)
        .take(10)
        .collect::<Vec<_>>()
        .join(", ");
    format!("Symbol search\n\nQuery: {query}\nMatches: {symbols}")
}

pub(in crate::services::telegram_control_commands) fn render_market_candles_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let symbol = str_value(value.get("symbol")).unwrap_or("-");
    let timeframe = str_value(value.get("timeframe")).unwrap_or("-");
    let fetched_at = str_value(value.get("fetched_at")).unwrap_or("-");
    let bars_count = value
        .get("bars_count")
        .and_then(Value::as_u64)
        .unwrap_or_default();
    let range = value
        .pointer("/range/label")
        .and_then(Value::as_str)
        .unwrap_or("-");
    format!(
        "Market candles\n\n{symbol} / {timeframe}\nBars: {bars_count}\nRange: {range}\nFetched: {fetched_at}"
    )
}

pub(in crate::services::telegram_control_commands) fn render_market_chart_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let symbol = str_value(value.get("symbol")).unwrap_or("-");
    let timeframe = str_value(value.get("timeframe")).unwrap_or("-");
    let fetched_at = str_value(value.get("fetched_at")).unwrap_or("-");
    let bars_count = value
        .get("bars_count")
        .and_then(Value::as_u64)
        .unwrap_or_default();
    let range = value
        .pointer("/range/label")
        .and_then(Value::as_str)
        .unwrap_or("-");
    format!(
        "Market chart\n\n{symbol} / {timeframe}\nBars: {bars_count}\nRange: {range}\nSource: Binance spot klines\nFetched: {fetched_at}"
    )
}

pub(in crate::services::telegram_control_commands) fn render_market_digest_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let symbol = str_value(value.get("symbol")).unwrap_or("-");
    let digest = str_value(value.get("telegram_digest"))
        .or_else(|| str_value(value.get("summary")))
        .unwrap_or("No digest is available.");
    let fetched_at = str_value(value.get("fetched_at")).unwrap_or("-");
    let sources = value
        .get("sources")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let mut lines = vec![
        format!("Market digest\n\n{symbol}"),
        digest.to_string(),
        format!("Fetched: {fetched_at}"),
    ];
    if !sources.is_empty() {
        lines.push("\nSources:".to_string());
        for source in sources.iter().take(3) {
            let title = str_value(source.get("title")).unwrap_or("source");
            let source_id = str_value(source.get("source_id")).unwrap_or("-");
            let current = source
                .get("current")
                .and_then(Value::as_bool)
                .map(|value| if value { "current" } else { "degraded" })
                .unwrap_or("unknown");
            lines.push(format!("- {title} ({source_id}, {current})"));
        }
    }
    if let Some(policy) = value.get("staleness_policy") {
        let max_age = policy
            .get("max_source_age_hours")
            .and_then(Value::as_i64)
            .map(|value| value.to_string())
            .unwrap_or_else(|| "-".to_string());
        lines.push(format!(
            "Freshness: max source age {max_age}h; old news rejected."
        ));
    }
    lines.join("\n")
}
