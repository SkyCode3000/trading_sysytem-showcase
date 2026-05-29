use serde_json::Value;

use crate::services::ops::OpsExecuteResponse;
use crate::services::telegram_control::ui_preferences::{PERCENT_PNL, PERCENT_TINY};

use super::super::formatting::TelegramFormatContext;
use super::super::helpers::str_value;
use super::super::metric_cards::render_chart_period_lines;
use super::{html_bold, html_code, html_escape};

pub(in crate::services::telegram_control_commands) fn render_market_price_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let fmt = TelegramFormatContext::from_value(value);
    let symbol = str_value(value.get("symbol")).unwrap_or("-");
    let exchange = str_value(value.get("exchange")).unwrap_or("binance");
    let fetched_at = str_value(value.get("fetched_at")).unwrap_or("-");
    let price = value
        .get("price")
        .and_then(Value::as_f64)
        .map(|value| fmt.price(value))
        .unwrap_or_else(|| "-".to_string());
    let bid = value
        .get("bid")
        .and_then(Value::as_f64)
        .map(|value| fmt.price(value))
        .unwrap_or_else(|| "-".to_string());
    let ask = value
        .get("ask")
        .and_then(Value::as_f64)
        .map(|value| fmt.price(value))
        .unwrap_or_else(|| "-".to_string());
    let change = value
        .get("change_percent_24h")
        .and_then(Value::as_f64)
        .map(|value| fmt.percent(PERCENT_PNL, value))
        .unwrap_or_else(|| "-".to_string());
    let spread = value
        .get("spread_percent")
        .and_then(Value::as_f64)
        .map(|value| fmt.percent(PERCENT_TINY, value))
        .unwrap_or_else(|| "-".to_string());
    let volume = value
        .get("quote_volume_24h")
        .and_then(Value::as_f64)
        .map(|value| fmt.volume(value))
        .unwrap_or_else(|| "-".to_string());

    [
        html_bold("Market price"),
        String::new(),
        html_bold(symbol),
        format!("Exchange: {}", html_code(&format!("{exchange} spot"))),
        format!("Price: {}", html_code(&price)),
        String::new(),
        format!(
            "24h: {} - Volume {}",
            html_code(&change),
            html_code(&volume)
        ),
        format!("Bid/ask: {}", html_code(&format!("{bid} / {ask}"))),
        format!("Spread: {}", html_code(&spread)),
        String::new(),
        format!("Fetched: {}", html_code(fetched_at)),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_market_quote_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let fmt = TelegramFormatContext::from_value(value);
    let symbol = str_value(value.get("symbol")).unwrap_or("-");
    let exchange = str_value(value.get("exchange")).unwrap_or("binance");
    let fetched_at = str_value(value.get("fetched_at")).unwrap_or("-");
    let bid = value
        .get("bid")
        .and_then(Value::as_f64)
        .map(|value| fmt.price(value))
        .unwrap_or_else(|| "-".to_string());
    let ask = value
        .get("ask")
        .and_then(Value::as_f64)
        .map(|value| fmt.price(value))
        .unwrap_or_else(|| "-".to_string());
    let mid = value
        .get("mid")
        .and_then(Value::as_f64)
        .map(|value| fmt.price(value))
        .unwrap_or_else(|| "-".to_string());
    let spread = value
        .get("spread")
        .and_then(Value::as_f64)
        .map(|value| fmt.price(value))
        .unwrap_or_else(|| "-".to_string());
    let spread_percent = value
        .get("spread_percent")
        .and_then(Value::as_f64)
        .map(|value| fmt.percent(PERCENT_TINY, value))
        .unwrap_or_else(|| "-".to_string());
    let last_price = value
        .get("last_price")
        .and_then(Value::as_f64)
        .map(|value| fmt.price(value))
        .unwrap_or_else(|| "-".to_string());

    [
        html_bold("Market quote"),
        String::new(),
        html_bold(symbol),
        format!("Exchange: {}", html_code(&format!("{exchange} spot"))),
        format!("Bid/ask: {}", html_code(&format!("{bid} / {ask}"))),
        format!("Mid: {}", html_code(&mid)),
        String::new(),
        format!(
            "Spread: {}",
            html_code(&format!("{spread} ({spread_percent})"))
        ),
        format!("Last: {}", html_code(&last_price)),
        String::new(),
        format!("Fetched: {}", html_code(fetched_at)),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_market_ticker_24h_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let fmt = TelegramFormatContext::from_value(value);
    let symbol = str_value(value.get("symbol")).unwrap_or("-");
    let exchange = str_value(value.get("exchange")).unwrap_or("binance");
    let fetched_at = str_value(value.get("fetched_at")).unwrap_or("-");
    let last = value
        .get("last_price")
        .and_then(Value::as_f64)
        .map(|value| fmt.price(value))
        .unwrap_or_else(|| "-".to_string());
    let open = value
        .get("open_24h")
        .and_then(Value::as_f64)
        .map(|value| fmt.price(value))
        .unwrap_or_else(|| "-".to_string());
    let high = value
        .get("high_24h")
        .and_then(Value::as_f64)
        .map(|value| fmt.price(value))
        .unwrap_or_else(|| "-".to_string());
    let low = value
        .get("low_24h")
        .and_then(Value::as_f64)
        .map(|value| fmt.price(value))
        .unwrap_or_else(|| "-".to_string());
    let change = value
        .get("change_percent_24h")
        .and_then(Value::as_f64)
        .map(|value| fmt.percent(PERCENT_PNL, value))
        .unwrap_or_else(|| "-".to_string());
    let volume = value
        .get("quote_volume_24h")
        .and_then(Value::as_f64)
        .map(|value| fmt.volume(value))
        .unwrap_or_else(|| "-".to_string());
    let volatility = value
        .get("volatility_percent_24h")
        .and_then(Value::as_f64)
        .map(|value| fmt.percent(PERCENT_TINY, value))
        .unwrap_or_else(|| "-".to_string());

    [
        html_bold("24h ticker"),
        String::new(),
        html_bold(symbol),
        format!("Exchange: {}", html_code(&format!("{exchange} spot"))),
        format!("Last: {} - Change {}", html_code(&last), html_code(&change)),
        format!("Range: {}", html_code(&format!("{low} - {high}"))),
        format!("Open: {}", html_code(&open)),
        String::new(),
        format!(
            "Volume: {} - Volatility {}",
            html_code(&volume),
            html_code(&volatility)
        ),
        format!("Fetched: {}", html_code(fetched_at)),
    ]
    .join("\n")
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
        return [
            html_bold("Symbol search"),
            String::new(),
            format!("No market symbols found for {}.", html_code(query)),
        ]
        .join("\n");
    }
    let symbols = candidates
        .iter()
        .filter_map(Value::as_str)
        .take(10)
        .collect::<Vec<_>>()
        .join(", ");
    [
        html_bold("Symbol search"),
        String::new(),
        format!("Query: {}", html_code(query)),
        format!("Matches: {}", html_code(&symbols)),
    ]
    .join("\n")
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
    [
        html_bold("Market candles"),
        String::new(),
        html_code(&format!("{symbol} / {timeframe}")),
        format!("Bars: {}", html_code(&bars_count.to_string())),
        format!("Range: {}", html_code(range)),
        format!("Fetched: {}", html_code(fetched_at)),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_market_chart_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let fmt = TelegramFormatContext::from_value(value);
    let symbol = str_value(value.get("symbol")).unwrap_or("-");
    let timeframe = str_value(value.get("timeframe")).unwrap_or("-");
    let fetched_at = str_value(value.get("fetched_at")).unwrap_or("-");
    let range = value
        .pointer("/range/label")
        .and_then(Value::as_str)
        .unwrap_or("-");
    let chart = market_chart_snapshot(value);
    let current = value.get("current_market");
    let current_change = current
        .and_then(|value| value.get("change_percent_24h"))
        .and_then(Value::as_f64);
    let direction = current_change
        .map(price_change_icon)
        .or_else(|| chart.map(|chart| price_direction_icon(chart.last_close, chart.previous_close)))
        .unwrap_or("\u{1f7e1}");
    let (price_line, movement_line, volume_line) = match chart {
        Some(chart) => {
            let current_price = current
                .and_then(|value| value.get("price"))
                .and_then(Value::as_f64)
                .unwrap_or(chart.last_close);
            let price = fmt.price(current_price);
            let movement = chart
                .previous_close
                .and_then(|previous| percent_change(previous, current_price))
                .map(|value| fmt.percent(PERCENT_PNL, value))
                .unwrap_or_else(|| "-".to_string());
            let day_change = current_change
                .map(|value| fmt.percent(PERCENT_PNL, value))
                .unwrap_or_else(|| "-".to_string());
            let trend = percent_change(chart.first_close, current_price)
                .map(|value| fmt.percent(PERCENT_PNL, value))
                .unwrap_or_else(|| "-".to_string());
            let volume = current
                .and_then(|value| value.get("quote_volume_24h"))
                .and_then(Value::as_f64)
                .unwrap_or(chart.volume);
            (
                format!("Price: {}", html_code(&price)),
                format!(
                    "Move: {} - 24h {} - Trend {}",
                    html_code(&movement),
                    html_code(&day_change),
                    html_code(&trend)
                ),
                format!("Volume: {}", html_code(&fmt.volume(volume))),
            )
        }
        None => {
            let price = current
                .and_then(|value| value.get("price"))
                .and_then(Value::as_f64)
                .map(|value| fmt.price(value))
                .unwrap_or_else(|| "-".to_string());
            let change = current
                .and_then(|value| value.get("change_percent_24h"))
                .and_then(Value::as_f64);
            let change = change
                .map(|value| fmt.percent(PERCENT_PNL, value))
                .unwrap_or_else(|| "-".to_string());
            let volume = current
                .and_then(|value| value.get("quote_volume_24h"))
                .and_then(Value::as_f64)
                .map(|value| fmt.volume(value))
                .unwrap_or_else(|| "-".to_string());
            (
                format!("Price: {}", html_code(&price)),
                format!("24h: {}", html_code(&change)),
                format!("Volume: {}", html_code(&volume)),
            )
        }
    };
    let mut lines = vec![
        html_bold("Market chart"),
        String::new(),
        format!(
            "{direction} {}",
            html_bold(&format!("{symbol} / {timeframe}"))
        ),
        price_line,
        movement_line,
        volume_line,
        String::new(),
    ];
    lines.extend(render_chart_period_lines(range));
    lines.push(String::new());
    lines.push(format!("Fetched: {}", html_code(fetched_at)));
    lines.join("\n")
}

#[derive(Debug, Clone, Copy)]
struct MarketChartSnapshot {
    first_close: f64,
    previous_close: Option<f64>,
    last_close: f64,
    volume: f64,
}

fn market_chart_snapshot(value: &Value) -> Option<MarketChartSnapshot> {
    let bars = value.pointer("/chart/payload/bars")?.as_array()?;
    let last = bars.last()?;
    let first = bars.first()?;
    let last_close = bar_number(last, "close")?;
    let first_close = bar_number(first, "close")?;
    let previous_close = bars
        .iter()
        .rev()
        .nth(1)
        .and_then(|bar| bar_number(bar, "close"));
    Some(MarketChartSnapshot {
        first_close,
        previous_close,
        last_close,
        volume: bar_number(last, "volume").unwrap_or(0.0),
    })
}

fn bar_number<'a>(bar: &'a Value, key: &str) -> Option<f64> {
    bar.get(key).and_then(Value::as_f64)
}

fn percent_change(from: f64, to: f64) -> Option<f64> {
    (from.abs() > f64::EPSILON).then_some(((to - from) / from) * 100.0)
}

fn price_direction_icon(last: f64, previous: Option<f64>) -> &'static str {
    match previous {
        Some(previous) if last >= previous => "\u{1F7E2}",
        Some(_) => "\u{1F534}",
        None => "\u{26AA}",
    }
}

fn price_change_icon(value: f64) -> &'static str {
    if value > 0.0 {
        "\u{1F7E2}"
    } else if value < 0.0 {
        "\u{1F534}"
    } else {
        "\u{1F7E1}"
    }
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
        html_bold("Market digest"),
        String::new(),
        html_bold(symbol),
        html_escape(digest),
        String::new(),
        format!("Fetched: {}", html_code(fetched_at)),
    ];
    if !sources.is_empty() {
        lines.push(String::new());
        lines.push(html_bold("Sources"));
        for source in sources.iter().take(3) {
            let title = str_value(source.get("title")).unwrap_or("source");
            let source_id = str_value(source.get("source_id")).unwrap_or("-");
            let current = source
                .get("current")
                .and_then(Value::as_bool)
                .map(|value| if value { "current" } else { "degraded" })
                .unwrap_or("unknown");
            lines.push(format!(
                "{} {}",
                html_escape(title),
                html_code(&format!("{source_id}, {current}"))
            ));
        }
    }
    if let Some(policy) = value.get("staleness_policy") {
        let max_age = policy
            .get("max_source_age_hours")
            .and_then(Value::as_i64)
            .map(|value| value.to_string())
            .unwrap_or_else(|| "-".to_string());
        lines.push(String::new());
        lines.push(format!(
            "Freshness: {}",
            html_code(&format!("max source age {max_age}h"))
        ));
        lines.push("old news rejected.".to_string());
    }
    lines.join("\n")
}
