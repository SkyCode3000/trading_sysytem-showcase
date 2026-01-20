//! Data endpoint

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};

use super::backtest::build_syminfo;
use super::common::{error_response, ErrorResponse};
use crate::data::{MarketTick, OhlcvResponse, SymbolMetadata};
use crate::error::ApiError;
use crate::state::AppState;
use crate::runtime_provider::supported_timeframes_list;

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

/// Get supported timeframes
pub async fn get_timeframes() -> Json<TimeframesResponse> {
    Json(TimeframesResponse {
        timeframes: supported_timeframes_list(),
    })
}

/// Get OHLCV data (real data from exchange)
pub async fn get_data(
    State(state): State<AppState>,
    Path((symbol, timeframe)): Path<(String, String)>,
    Query(query): Query<DataQuery>,
) -> Result<Json<OhlcvResponse>, (StatusCode, Json<ErrorResponse>)> {
    let bars = state
        .data_provider()
        .get_ohlcv(
            &symbol,
            &timeframe,
            query.start_time,
            query.end_time,
            query.limit,
        )
        .await
        .map_err(|e| error_response(ApiError::from(e)))?;

    let bar_data: Vec<crate::data::BarData> = bars
        .iter()
        .map(|b| crate::data::BarData {
            time: b.time,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
            volume: b.volume,
        })
        .collect();

    let metadata = state.data_provider().get_symbol_metadata(&symbol).await.ok();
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
    let syminfo = metadata.as_ref().map(|meta| build_syminfo(&symbol, &timeframe, Some(meta)));

    Ok(Json(OhlcvResponse {
        symbol: symbol.clone(),
        timeframe: timeframe.clone(),
        bars: bar_data,
        syminfo,
    }))
}

/// Get recent aggregated trades for realtime ticks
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
