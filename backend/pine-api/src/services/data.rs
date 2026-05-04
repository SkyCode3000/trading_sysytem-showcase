use serde::{Deserialize, Serialize};

use crate::data::{normalize_binance_symbol, MarketTick, OhlcvResponse, SymbolMarketStat};
use crate::error::ApiError;
use crate::runtime_provider::supported_timeframes_list;
use crate::state::AppState;

mod ohlcv_cache;

use ohlcv_cache::{coalesce_ohlcv, OhlcvRequestKey};

#[derive(Debug, Clone, Copy, Deserialize)]
pub struct DataQuery {
    #[serde(rename = "startTime")]
    pub start_time: Option<i64>,
    #[serde(rename = "endTime")]
    pub end_time: Option<i64>,
    pub limit: Option<u32>,
}

#[derive(Debug, Clone, Copy, Deserialize)]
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

pub async fn list_symbols(state: &AppState) -> Result<SymbolsResponse, ApiError> {
    let symbols = state.data_provider().get_symbols().await?;
    Ok(SymbolsResponse { symbols })
}

pub async fn list_symbol_market_stats(
    state: &AppState,
) -> Result<SymbolMarketStatsResponse, ApiError> {
    let stats = state.data_provider().get_symbol_market_stats().await?;
    Ok(SymbolMarketStatsResponse { stats })
}

pub fn list_timeframes() -> TimeframesResponse {
    TimeframesResponse {
        timeframes: supported_timeframes_list(),
    }
}

pub async fn load_ohlcv(
    state: AppState,
    symbol: String,
    timeframe: String,
    query: DataQuery,
) -> Result<OhlcvResponse, ApiError> {
    let key = OhlcvRequestKey {
        symbol: normalize_binance_symbol(&symbol),
        timeframe: timeframe.trim().to_string(),
        start_time: query.start_time,
        end_time: query.end_time,
        limit: query.limit,
    };

    coalesce_ohlcv(
        state,
        key,
        symbol,
        timeframe,
        query.start_time,
        query.end_time,
        query.limit,
    )
    .await
}

pub async fn load_market_ticks(
    state: &AppState,
    symbol: String,
    query: MarketTicksQuery,
) -> Result<MarketTicksResponse, ApiError> {
    let ticks = state
        .data_provider()
        .get_market_ticks(&symbol, query.start_time, query.end_time, query.limit)
        .await?;

    Ok(MarketTicksResponse { symbol, ticks })
}
