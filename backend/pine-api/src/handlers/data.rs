//! Data endpoint

use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::{Deserialize, Serialize};

use super::common::{error_response, ErrorResponse};
use crate::data::{normalize_binance_symbol, MarketTick, SymbolMarketStat};
use crate::error::ApiError;
use crate::runtime_provider::supported_timeframes_list;
use crate::state::AppState;

mod http_cache;
mod ohlcv_cache;

use http_cache::OhlcvHttpCache;
use ohlcv_cache::{coalesce_ohlcv, OhlcvRequestKey};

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

    let cache = OhlcvHttpCache::new(
        &response.symbol,
        &response.timeframe,
        query.start_time,
        query.end_time,
        query.limit,
        &response.bars,
    );
    if let Some(resp) = cache.not_modified_response(&headers, query.end_time.is_some()) {
        return Ok(resp);
    }

    let mut resp = Json(response).into_response();
    cache.apply(resp.headers_mut());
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
