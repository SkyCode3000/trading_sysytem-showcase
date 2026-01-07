//! Data endpoint

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::Deserialize;

use super::common::ErrorResponse;
use crate::data::OhlcvResponse;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct DataQuery {
    #[serde(rename = "startTime")]
    pub start_time: Option<i64>,
    #[serde(rename = "endTime")]
    pub end_time: Option<i64>,
    pub limit: Option<u32>,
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
        .map_err(|e| {
            (
                StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "DATA_ERROR".to_string(),
                    message: e.to_string(),
                }),
            )
        })?;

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
