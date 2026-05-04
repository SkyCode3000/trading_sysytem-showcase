//! Data endpoint

use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};

use super::common::{error_response, ErrorResponse};
use crate::services::data as data_service;
use crate::state::AppState;

mod http_cache;

pub use data_service::{
    DataQuery, MarketTicksQuery, MarketTicksResponse, SymbolMarketStatsResponse, SymbolsResponse,
    TimeframesResponse,
};
use http_cache::OhlcvHttpCache;

/// Get available symbols for the data provider
pub async fn get_symbols(
    State(state): State<AppState>,
) -> Result<Json<SymbolsResponse>, (StatusCode, Json<ErrorResponse>)> {
    data_service::list_symbols(&state)
        .await
        .map(Json)
        .map_err(error_response)
}

/// Get 24h market stats for available spot symbols
pub async fn get_symbol_market_stats(
    State(state): State<AppState>,
) -> Result<Json<SymbolMarketStatsResponse>, (StatusCode, Json<ErrorResponse>)> {
    data_service::list_symbol_market_stats(&state)
        .await
        .map(Json)
        .map_err(error_response)
}

/// Get supported timeframes
pub async fn get_timeframes() -> Json<TimeframesResponse> {
    Json(data_service::list_timeframes())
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
    let response = data_service::load_ohlcv(state, symbol, timeframe, query)
        .await
        .map_err(error_response)?;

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
    data_service::load_market_ticks(&state, symbol, query)
        .await
        .map(Json)
        .map_err(error_response)
}
