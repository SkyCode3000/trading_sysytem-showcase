use chrono::{DateTime, Utc};
use pine_runtime::interpreter::Bar;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::data::SymbolMarketStat;
use crate::error::ApiError;
use crate::services::chart_snapshots;
use crate::state::AppState;

use super::executors::{load_market_stat, required_market_symbol};
use super::helpers::optional_param;

const DEFAULT_MARKET_TIMEFRAME: &str = "15m";
const DEFAULT_RESEARCH_TIMEFRAME: &str = "1h";
const DEFAULT_CANDLE_LIMIT: u32 = 500;
const MAX_CANDLE_LIMIT: u32 = 1000;

pub(super) async fn execute_market_candles(
    state: &AppState,
    _user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let request = market_bars_request(params, DEFAULT_MARKET_TIMEFRAME, DEFAULT_CANDLE_LIMIT)?;
    let bars = load_market_bars(state, &request).await?;

    Ok(json!({
        "symbol": request.symbol.as_str(),
        "timeframe": request.timeframe.as_str(),
        "exchange": "binance",
        "market_type": "spot",
        "source": "binance_spot_klines",
        "fetched_at": Utc::now().to_rfc3339(),
        "limit": request.limit,
        "bars_count": bars.len(),
        "range": bars_range_json(&bars),
        "bars": bars_to_json(&bars),
    }))
}

pub(super) async fn execute_chart_render_symbol(
    state: &AppState,
    _user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let request = market_bars_request(params, DEFAULT_MARKET_TIMEFRAME, DEFAULT_CANDLE_LIMIT)?;
    let bars = load_market_bars(state, &request).await?;
    let chart_payload = chart_snapshots::market_chart_payload(
        request.symbol.as_str(),
        request.timeframe.as_str(),
        &bars,
    );
    let range = bars_range_json(&bars);

    Ok(json!({
        "symbol": request.symbol.as_str(),
        "timeframe": request.timeframe.as_str(),
        "exchange": "binance",
        "market_type": "spot",
        "source": "binance_spot_klines",
        "fetched_at": Utc::now().to_rfc3339(),
        "bars_count": bars.len(),
        "range": range,
        "chart": {
            "type": "market_chart",
            "render": "lightweight_chart",
            "payload": chart_payload
        },
        "card": {
            "type": "market_chart",
            "symbol": request.symbol.as_str(),
            "timeframe": request.timeframe.as_str(),
            "bars_count": bars.len(),
            "range": range
        }
    }))
}

pub(super) async fn execute_market_news_digest(
    state: &AppState,
    _user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    execute_market_digest(state, params, "news.latest").await
}

pub(super) async fn execute_market_research_digest(
    state: &AppState,
    _user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    execute_market_digest(state, params, "research.market_digest").await
}

#[derive(Debug)]
struct MarketBarsRequest {
    symbol: String,
    timeframe: String,
    limit: u32,
}

fn market_bars_request(
    params: &Value,
    default_timeframe: &str,
    default_limit: u32,
) -> Result<MarketBarsRequest, ApiError> {
    let symbol = required_market_symbol(params)?;
    let timeframe = optional_param(params, "timeframe")
        .or_else(|| optional_param(params, "interval"))
        .unwrap_or_else(|| default_timeframe.to_string());
    let timeframe = timeframe.trim().to_string();
    if timeframe.is_empty() {
        return Err(ApiError::invalid_request("timeframe is empty."));
    }
    let limit = u32_param(params, "limit")
        .or_else(|| u32_param(params, "bars"))
        .unwrap_or(default_limit)
        .clamp(1, MAX_CANDLE_LIMIT);
    Ok(MarketBarsRequest {
        symbol,
        timeframe,
        limit,
    })
}

async fn load_market_bars(
    state: &AppState,
    request: &MarketBarsRequest,
) -> Result<Vec<Bar>, ApiError> {
    let bars = state
        .data_provider()
        .get_ohlcv(
            request.symbol.as_str(),
            request.timeframe.as_str(),
            None,
            None,
            Some(request.limit),
        )
        .await
        .map_err(ApiError::from)?;
    if bars.is_empty() {
        return Err(ApiError::invalid_request(format!(
            "No candles found for {}/{}.",
            request.symbol, request.timeframe
        )));
    }
    Ok(bars)
}

fn u32_param(params: &Value, key: &str) -> Option<u32> {
    params.get(key).and_then(|value| {
        value
            .as_u64()
            .and_then(|value| u32::try_from(value).ok())
            .or_else(|| {
                value
                    .as_i64()
                    .and_then(|value| u32::try_from(value.max(0)).ok())
            })
            .or_else(|| value.as_str().and_then(|value| value.parse::<u32>().ok()))
    })
}

fn bars_to_json(bars: &[Bar]) -> Vec<Value> {
    bars.iter()
        .map(|bar| {
            json!({
                "time": bar.time,
                "open": bar.open,
                "high": bar.high,
                "low": bar.low,
                "close": bar.close,
                "volume": bar.volume,
            })
        })
        .collect()
}

fn bars_range_json(bars: &[Bar]) -> Value {
    let Some(first) = bars.first() else {
        return Value::Null;
    };
    let Some(last) = bars.last() else {
        return Value::Null;
    };
    json!({
        "first_time": first.time,
        "last_time": last.time,
        "first_label": timestamp_label(first.time),
        "last_label": timestamp_label(last.time),
        "label": format!("{} - {} UTC", timestamp_label(first.time), timestamp_label(last.time)),
    })
}

fn timestamp_label(timestamp_ms: i64) -> String {
    DateTime::<Utc>::from_timestamp_millis(timestamp_ms)
        .map(|value| value.format("%Y-%m-%d %H:%M").to_string())
        .unwrap_or_else(|| timestamp_ms.to_string())
}

async fn execute_market_digest(
    state: &AppState,
    params: &Value,
    capability_id: &str,
) -> Result<Value, ApiError> {
    let stat = load_market_stat(state, params).await?;
    let timeframe = optional_param(params, "timeframe")
        .or_else(|| optional_param(params, "interval"))
        .unwrap_or_else(|| DEFAULT_RESEARCH_TIMEFRAME.to_string());
    let lookback_bars = u32_param(params, "lookback_bars")
        .or_else(|| u32_param(params, "limit"))
        .unwrap_or(48)
        .clamp(12, 240);
    let max_source_age_hours = params
        .get("max_source_age_hours")
        .and_then(Value::as_i64)
        .unwrap_or(24)
        .clamp(1, 24 * 7);
    let bars_request = MarketBarsRequest {
        symbol: stat.symbol.clone(),
        timeframe,
        limit: lookback_bars,
    };
    let fetched_at = Utc::now().to_rfc3339();
    let (bars, bars_error) = match load_market_bars(state, &bars_request).await {
        Ok(bars) => (bars, None),
        Err(error) => (Vec::new(), Some(error.message)),
    };
    let recent_change_percent = close_change_percent(&bars);
    let sources = market_digest_sources(
        &stat.symbol,
        bars_request.timeframe.as_str(),
        bars.len(),
        &fetched_at,
        max_source_age_hours,
    );
    let drivers = market_digest_drivers(&stat, recent_change_percent, bars_error.as_deref());
    let summary = market_digest_summary(&stat, recent_change_percent);

    Ok(json!({
        "capability_id": capability_id,
        "symbol": stat.symbol,
        "exchange": "binance",
        "market_type": "spot",
        "fetched_at": fetched_at,
        "summary": summary,
        "drivers": drivers,
        "sources": sources,
        "source_refs": sources,
        "telegram_digest": compact_market_digest(&summary, &drivers),
        "web_digest": {
            "summary": summary,
            "drivers": drivers,
            "sources": sources,
        },
        "staleness_policy": {
            "max_source_age_hours": max_source_age_hours,
            "old_news_rejected": true,
            "external_news_feed": "not_configured",
            "current_market_data_required": true
        },
        "limitations": [
            "External headline/news feed is not configured in this capability yet; digest uses fresh market data sources only."
        ],
        "market": {
            "last_price": stat.last_price,
            "change_percent_24h": stat.price_change_percent,
            "high_24h": stat.high_price,
            "low_24h": stat.low_price,
            "quote_volume_24h": stat.quote_volume,
            "volatility_percent_24h": stat.volatility_percent,
            "spread_percent": stat.spread_percent,
            "recent_change_percent": recent_change_percent,
            "ohlcv_range": bars_range_json(&bars),
        }
    }))
}

fn close_change_percent(bars: &[Bar]) -> Option<f64> {
    let first = bars.first()?;
    let last = bars.last()?;
    (first.close != 0.0).then_some(((last.close - first.close) / first.close) * 100.0)
}

fn market_digest_summary(stat: &SymbolMarketStat, recent_change_percent: Option<f64>) -> String {
    let symbol = stat.symbol.as_str();
    let price = stat
        .last_price
        .map(format_digest_number)
        .unwrap_or_else(|| "-".to_string());
    let change = stat
        .price_change_percent
        .map(format_digest_percent)
        .unwrap_or_else(|| "-".to_string());
    let direction = stat
        .price_change_percent
        .map(|value| {
            if value > 0.0 {
                "up"
            } else if value < 0.0 {
                "down"
            } else {
                "flat"
            }
        })
        .unwrap_or("unknown");
    let recent = recent_change_percent
        .map(|value| format!(", recent OHLCV change {}", format_digest_percent(value)))
        .unwrap_or_default();
    format!(
        "{symbol} is {direction} over 24h ({change}) at {price}{recent}. Main visible drivers are spot momentum, range/volatility, quote volume, and spread quality."
    )
}

fn market_digest_drivers(
    stat: &SymbolMarketStat,
    recent_change_percent: Option<f64>,
    bars_error: Option<&str>,
) -> Vec<Value> {
    let mut drivers = vec![
        json!({
            "label": "24h momentum",
            "value": stat.price_change_percent,
            "detail": format!(
                "24h change is {}.",
                stat.price_change_percent
                    .map(format_digest_percent)
                    .unwrap_or_else(|| "-".to_string())
            )
        }),
        json!({
            "label": "24h range",
            "value": stat.volatility_percent,
            "detail": format!(
                "High/low range implies {} volatility.",
                stat.volatility_percent
                    .map(format_digest_percent)
                    .unwrap_or_else(|| "-".to_string())
            )
        }),
        json!({
            "label": "Liquidity",
            "value": stat.quote_volume,
            "detail": format!(
                "24h quote volume is {}.",
                stat.quote_volume
                    .map(format_digest_compact)
                    .unwrap_or_else(|| "-".to_string())
            )
        }),
        json!({
            "label": "Spread",
            "value": stat.spread_percent,
            "detail": format!(
                "Current bid/ask spread is {}.",
                stat.spread_percent
                    .map(format_digest_percent)
                    .unwrap_or_else(|| "-".to_string())
            )
        }),
    ];
    if let Some(change) = recent_change_percent {
        drivers.push(json!({
            "label": "Recent OHLCV drift",
            "value": change,
            "detail": format!("Recent loaded candles changed {}.", format_digest_percent(change))
        }));
    }
    if let Some(error) = bars_error {
        drivers.push(json!({
            "label": "OHLCV availability",
            "status": "degraded",
            "detail": error,
        }));
    }
    drivers
}

fn market_digest_sources(
    symbol: &str,
    timeframe: &str,
    bars_count: usize,
    fetched_at: &str,
    max_source_age_hours: i64,
) -> Vec<Value> {
    vec![
        json!({
            "kind": "market_data",
            "source_id": "binance_spot_ticker_24h",
            "title": "Binance spot 24h ticker",
            "url": binance_trade_url(symbol),
            "fetched_at": fetched_at,
            "age_hours": 0,
            "max_age_hours": max_source_age_hours,
            "current": true
        }),
        json!({
            "kind": "market_data",
            "source_id": "binance_spot_book_ticker",
            "title": "Binance spot bid/ask ticker",
            "url": binance_trade_url(symbol),
            "fetched_at": fetched_at,
            "age_hours": 0,
            "max_age_hours": max_source_age_hours,
            "current": true
        }),
        json!({
            "kind": "market_data",
            "source_id": "binance_spot_klines",
            "title": "Binance spot OHLCV klines",
            "url": binance_trade_url(symbol),
            "timeframe": timeframe,
            "bars_count": bars_count,
            "fetched_at": fetched_at,
            "age_hours": 0,
            "max_age_hours": max_source_age_hours,
            "current": bars_count > 0
        }),
    ]
}

fn compact_market_digest(summary: &str, drivers: &[Value]) -> String {
    let driver_labels = drivers
        .iter()
        .filter_map(|driver| driver.get("label").and_then(Value::as_str))
        .take(4)
        .collect::<Vec<_>>()
        .join(", ");
    format!("{summary}\nDrivers: {driver_labels}.")
}

fn binance_trade_url(symbol: &str) -> String {
    for quote in ["USDT", "USDC", "BUSD", "BTC", "ETH", "BNB", "USD"] {
        if let Some(base) = symbol.strip_suffix(quote) {
            return format!("https://www.binance.com/en/trade/{base}_{quote}?type=spot");
        }
    }
    format!("https://www.binance.com/en/markets/spot?search={symbol}")
}

fn format_digest_number(value: f64) -> String {
    if !value.is_finite() {
        return "-".to_string();
    }
    if value.abs() >= 1000.0 {
        trim_number(&format!("{value:.2}"))
    } else if value.abs() >= 1.0 {
        trim_number(&format!("{value:.4}"))
    } else {
        trim_number(&format!("{value:.8}"))
    }
}

fn format_digest_percent(value: f64) -> String {
    format!("{}%", trim_number(&format!("{value:.2}")))
}

fn format_digest_compact(value: f64) -> String {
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
