//! Data endpoint

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};

use super::common::{error_response, ErrorResponse};
use crate::data::OhlcvResponse;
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

#[derive(Debug, Serialize)]
pub struct SymbolsResponse {
    pub symbols: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct TimeframesResponse {
    pub timeframes: Vec<String>,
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

    Ok(Json(OhlcvResponse {
        symbol: symbol.clone(),
        timeframe: timeframe.clone(),
        bars: bar_data,
    }))
}
