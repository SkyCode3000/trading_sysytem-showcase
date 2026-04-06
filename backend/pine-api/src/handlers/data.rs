//! Data endpoint

use std::collections::HashMap;

use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use chrono::{DateTime, TimeZone, Utc};
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::sync::{oneshot, Mutex};

use super::backtest::build_syminfo;
use super::common::{error_response, ErrorResponse};
use crate::data::{
    normalize_binance_symbol, BarData, MarketTick, OhlcvResponse, SymbolMarketStat,
    SymbolMetadata,
};
use crate::error::ApiError;
use crate::runtime_provider::supported_timeframes_list;
use crate::state::AppState;

type OhlcvResult = Result<OhlcvResponse, ApiError>;

#[derive(Debug, Clone, Hash, PartialEq, Eq)]
struct OhlcvRequestKey {
    symbol: String,
    timeframe: String,
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
}

static OHLVC_INFLIGHT: Lazy<Mutex<HashMap<OhlcvRequestKey, Vec<oneshot::Sender<OhlcvResult>>>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

#[derive(Debug, Deserialize)]
pub struct DataQuery {
    #[serde(rename = "startTime")]
    pub start_time: Option<i64>,
    #[serde(rename = "endTime")]
    pub end_time: Option<i64>,
    pub limit: Option<u32>,
}

#[derive(Debug, Deserialize)]
pub struct MarketTicksQuery {
    #[serde(rename = "startTime")]
    pub start_time: Option<i64>,
    #[serde(rename = "endTime")]
    pub end_time: Option<i64>,
    pub limit: Option<u32>,
}

#[derive(Debug, Serialize)]
pub struct SymbolsResponse {
    pub symbols: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct SymbolMarketStatsResponse {
    pub stats: Vec<SymbolMarketStat>,
}

#[derive(Debug, Serialize)]
pub struct TimeframesResponse {
    pub timeframes: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct MarketTicksResponse {
    pub symbol: String,
    pub ticks: Vec<MarketTick>,
}

/// Get available symbols for the data provider
pub async fn get_symbols(
    State(state): State<AppState>,
) -> Result<Json<SymbolsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let symbols = state
        .data_provider()
        .get_symbols()
        .await
        .map_err(|e| error_response(ApiError::from(e)))?;

    Ok(Json(SymbolsResponse { symbols }))
}

/// Get 24h market stats for available spot symbols
pub async fn get_symbol_market_stats(
    State(state): State<AppState>,
) -> Result<Json<SymbolMarketStatsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let stats = state
        .data_provider()
        .get_symbol_market_stats()
        .await
        .map_err(|e| error_response(ApiError::from(e)))?;

    Ok(Json(SymbolMarketStatsResponse { stats }))
}

/// Get supported timeframes
pub async fn get_timeframes() -> Json<TimeframesResponse> {
    Json(TimeframesResponse {
        timeframes: supported_timeframes_list(),
    })
}

/// Get OHLCV data (real data from exchange)
#[tracing::instrument(
    skip(state, headers),
    fields(
        symbol = %symbol,
        timeframe = %timeframe,
        start_time = ?query.start_time,
        end_time = ?query.end_time,
        limit = ?query.limit
    )
)]
pub async fn get_data(
    State(state): State<AppState>,
    Path((symbol, timeframe)): Path<(String, String)>,
    Query(query): Query<DataQuery>,
    headers: HeaderMap,
) -> Result<Response, (StatusCode, Json<ErrorResponse>)> {
    let symbol_key = normalize_binance_symbol(&symbol);
    let timeframe_key = timeframe.trim().to_string();
    let key = OhlcvRequestKey {
        symbol: symbol_key,
        timeframe: timeframe_key,
        start_time: query.start_time,
        end_time: query.end_time,
        limit: query.limit,
    };

    let result = coalesce_ohlcv(
        state.clone(),
        key,
        symbol.clone(),
        timeframe.clone(),
        query.start_time,
        query.end_time,
        query.limit,
    )
    .await;

    let response = match result {
        Ok(response) => response,
        Err(err) => return Err(error_response(err)),
    };

    let etag = compute_etag(
        &response.symbol,
        &response.timeframe,
        query.start_time,
        query.end_time,
        query.limit,
        &response.bars,
    );
    let last_modified = last_modified_from_bars(&response.bars);
    let cache_control = HeaderValue::from_static("private, max-age=0, must-revalidate");
    let etag_value = HeaderValue::from_str(&etag).ok();

    if let Some(value) = etag_value.as_ref() {
        if let Some(if_none_match) = headers.get(header::IF_NONE_MATCH) {
            if etag_matches(if_none_match, &etag) {
                let mut resp = StatusCode::NOT_MODIFIED.into_response();
                let headers = resp.headers_mut();
                headers.insert(header::ETAG, value.clone());
                headers.insert(header::CACHE_CONTROL, cache_control.clone());
                if let Some(last_modified) = last_modified.as_ref().and_then(format_http_date) {
                    headers.insert(header::LAST_MODIFIED, last_modified);
                }
                return Ok(resp);
            }
        }
    }

    if query.end_time.is_some() {
        if let (Some(modified_since), Some(last_modified)) =
            (parse_if_modified_since(&headers), last_modified.clone())
        {
            if modified_since >= last_modified {
                let mut resp = StatusCode::NOT_MODIFIED.into_response();
                let headers = resp.headers_mut();
                if let Some(value) = etag_value.as_ref() {
                    headers.insert(header::ETAG, value.clone());
                }
                headers.insert(header::CACHE_CONTROL, cache_control.clone());
                if let Some(last_modified) = format_http_date(&last_modified) {
                    headers.insert(header::LAST_MODIFIED, last_modified);
                }
                return Ok(resp);
            }
        }
    }

    let mut resp = Json(response).into_response();
    let headers = resp.headers_mut();
    headers.insert(header::CACHE_CONTROL, cache_control);
    if let Some(value) = etag_value {
        headers.insert(header::ETAG, value);
    }
    if let Some(last_modified) = last_modified.as_ref().and_then(format_http_date) {
        headers.insert(header::LAST_MODIFIED, last_modified);
    }
    Ok(resp)
}

/// Get recent aggregated trades for realtime ticks
#[tracing::instrument(
    skip(state),
    fields(
        symbol = %symbol,
        start_time = ?query.start_time,
        end_time = ?query.end_time,
        limit = ?query.limit
    )
)]
pub async fn get_market_ticks(
    State(state): State<AppState>,
    Path(symbol): Path<String>,
    Query(query): Query<MarketTicksQuery>,
) -> Result<Json<MarketTicksResponse>, (StatusCode, Json<ErrorResponse>)> {
    let ticks = state
        .data_provider()
        .get_market_ticks(&symbol, query.start_time, query.end_time, query.limit)
        .await
        .map_err(|e| error_response(ApiError::from(e)))?;

    Ok(Json(MarketTicksResponse { symbol, ticks }))
}

async fn coalesce_ohlcv(
    state: AppState,
    key: OhlcvRequestKey,
    symbol: String,
    timeframe: String,
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
) -> OhlcvResult {
    let (tx, rx) = oneshot::channel();
    let should_spawn = {
        let mut inflight = OHLVC_INFLIGHT.lock().await;
        if let Some(waiters) = inflight.get_mut(&key) {
            waiters.push(tx);
            false
        } else {
            inflight.insert(key.clone(), vec![tx]);
            true
        }
    };

    if should_spawn {
        let state = state.clone();
        tokio::spawn(async move {
            let result =
                fetch_ohlcv_response(&state, &symbol, &timeframe, start_time, end_time, limit)
                    .await;
            let waiters = {
                let mut inflight = OHLVC_INFLIGHT.lock().await;
                inflight.remove(&key).unwrap_or_default()
            };
            for waiter in waiters {
                let _ = waiter.send(result.clone());
            }
        });
    }

    rx.await
        .unwrap_or_else(|_| Err(ApiError::internal("Request coalescing failed")))
}

async fn fetch_ohlcv_response(
    state: &AppState,
    symbol: &str,
    timeframe: &str,
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
) -> OhlcvResult {
    let bars = state
        .data_provider()
        .get_ohlcv(symbol, timeframe, start_time, end_time, limit)
        .await
        .map_err(ApiError::from)?;

    let bar_data: Vec<BarData> = bars
        .iter()
        .map(|b| BarData {
            time: b.time,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
            volume: b.volume,
        })
        .collect();

    let metadata = state.data_provider().get_symbol_metadata(symbol).await.ok();
    let inferred = SymbolMetadata::infer_from_bar_data(&bar_data);
    let metadata = match (metadata, inferred) {
        (Some(mut meta), Some(inferred)) => {
            meta.merge_missing(inferred);
            Some(meta)
        }
        (Some(meta), None) => Some(meta),
        (None, Some(inferred)) => Some(inferred),
        (None, None) => None,
    };
    let syminfo = metadata
        .as_ref()
        .map(|meta| build_syminfo(symbol, timeframe, Some(meta)));

    Ok(OhlcvResponse {
        symbol: symbol.to_string(),
        timeframe: timeframe.to_string(),
        bars: bar_data,
        syminfo,
    })
}

fn compute_etag(
    symbol: &str,
    timeframe: &str,
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
    bars: &[BarData],
) -> String {
    let mut hasher = Sha256::new();
    hasher.update(symbol.as_bytes());
    hasher.update(b"|");
    hasher.update(timeframe.as_bytes());
    hash_opt_i64(&mut hasher, start_time);
    hash_opt_i64(&mut hasher, end_time);
    hash_opt_u32(&mut hasher, limit);
    let len = bars.len() as u64;
    hasher.update(len.to_le_bytes());
    if let Some(first) = bars.first() {
        hasher.update(first.time.to_le_bytes());
    }
    if let Some(last) = bars.last() {
        hasher.update(last.time.to_le_bytes());
        hasher.update(last.open.to_le_bytes());
        hasher.update(last.high.to_le_bytes());
        hasher.update(last.low.to_le_bytes());
        hasher.update(last.close.to_le_bytes());
        hasher.update(last.volume.to_le_bytes());
    }
    format!("\"{}\"", hex::encode(hasher.finalize()))
}

fn hash_opt_i64(hasher: &mut Sha256, value: Option<i64>) {
    match value {
        Some(value) => {
            hasher.update([1]);
            hasher.update(value.to_le_bytes());
        }
        None => hasher.update([0]),
    }
}

fn hash_opt_u32(hasher: &mut Sha256, value: Option<u32>) {
    match value {
        Some(value) => {
            hasher.update([1]);
            hasher.update(value.to_le_bytes());
        }
        None => hasher.update([0]),
    }
}

fn etag_matches(value: &HeaderValue, etag: &str) -> bool {
    let Ok(value) = value.to_str() else {
        return false;
    };
    for part in value.split(',') {
        let token = part.trim();
        if token == "*" || token == etag || token == format!("W/{etag}") {
            return true;
        }
    }
    false
}

fn last_modified_from_bars(bars: &[BarData]) -> Option<DateTime<Utc>> {
    let last = bars.last()?;
    Utc.timestamp_millis_opt(last.time).single()
}

fn parse_if_modified_since(headers: &HeaderMap) -> Option<DateTime<Utc>> {
    let value = headers.get(header::IF_MODIFIED_SINCE)?;
    let value = value.to_str().ok()?;
    let parsed = DateTime::parse_from_rfc2822(value).ok()?;
    Some(parsed.with_timezone(&Utc))
}

fn format_http_date(value: &DateTime<Utc>) -> Option<HeaderValue> {
    let formatted = value.format("%a, %d %b %Y %H:%M:%S GMT").to_string();
    HeaderValue::from_str(&formatted).ok()
}
