//! Real data provider - fetches from exchange APIs (NO MOCKS)

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration as StdDuration, Instant};
use tokio::sync::{Mutex, RwLock};

use chrono::{Datelike, Duration, NaiveDate, NaiveDateTime, Utc};
use pine_runtime::data_provider::{
    DividendData, EarningsData, FinancialData, SplitData, TimeSeriesData,
};
use pine_runtime::interpreter::Bar;
use pine_runtime::syminfo::Syminfo;
use serde::{Deserialize, Serialize};
use sqlx::{PgPool, QueryBuilder};
use tracing::warn;

use crate::cache::CacheStore;
use crate::config::{CacheConfig, DataConfig};

mod cache_keys;
mod external_requests;
mod external_series;
mod file_cache;
mod ohlcv;
mod provider;
mod request_retry;
mod support;
mod symbol_metadata;
mod symbols;
mod ticks;
mod timeframe;
mod types;

#[cfg(test)]
mod tests;

use cache_keys::{
    ohlcv_cache_key, ticks_cache_key, EXCHANGE_SYMBOLS_CACHE_KEY, SYMBOL_MARKET_STATS_CACHE_KEY,
    SYMBOL_MARKET_STATS_TTL_SECS,
};
use external_series::*;
use file_cache::{cache_root, load_cached_symbols, pick_cached_file, CachedBarsFile};
use support::*;
use symbol_metadata::{BinanceBookTicker, BinanceTicker24h, ExchangeInfo, SymbolInfo};
pub use symbol_metadata::{SymbolMarketStat, SymbolMetadata};
use ticks::{build_tick_bars, parse_tick_count, AggTrade, BinanceAggTrade};
use timeframe::{bars_cover_request, normalize_binance_interval, timeframe_millis};
use types::BinanceKline;
pub use types::{BarData, DataError, MarketTick, OhlcvResponse};

pub(super) const REALTIME_CACHE_LIMIT: u32 = 5;

/// Normalize timeframe to Binance-compatible interval format
pub(crate) fn normalize_binance_symbol(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let without_prefix = trimmed
        .split_once(':')
        .map(|(_, symbol)| symbol)
        .unwrap_or(trimmed);
    let without_suffix = without_prefix.split('@').next().unwrap_or(without_prefix);
    without_suffix.trim().to_uppercase()
}

/// Data provider for real market data
#[derive(Clone)]
pub struct DataProvider {
    inner: Arc<DataProviderInner>,
}

struct DataProviderInner {
    /// Cache for OHLCV data
    cache: RwLock<HashMap<String, Vec<Bar>>>,
    /// Cache for dividends
    dividends_cache: RwLock<HashMap<String, Vec<DividendData>>>,
    /// Cache for earnings
    earnings_cache: RwLock<HashMap<String, Vec<EarningsData>>>,
    /// Cache for splits
    splits_cache: RwLock<HashMap<String, Vec<SplitData>>>,
    /// Cache for financial data
    financial_cache: RwLock<HashMap<String, Vec<FinancialData>>>,
    /// Cache for economic data
    economic_cache: RwLock<HashMap<String, Vec<TimeSeriesData>>>,
    /// Cache for quandl data
    quandl_cache: RwLock<HashMap<String, Vec<TimeSeriesData>>>,
    /// Cache for currency rates
    currency_cache: RwLock<HashMap<String, Vec<TimeSeriesData>>>,
    /// Cache for seed bars
    seed_cache: RwLock<HashMap<String, Vec<Bar>>>,
    /// Negative cache for symbols Binance has explicitly rejected.
    invalid_binance_symbols: RwLock<HashSet<String>>,
    /// Cache store (redis + local)
    cache_store: Arc<CacheStore>,
    /// Cache settings
    cache_config: CacheConfig,
    /// Max retries for external requests
    max_retries: u32,
    /// Circuit breaker state
    circuit_breaker: Mutex<CircuitBreaker>,
    /// Database pool for market data cache
    db_pool: Option<PgPool>,
    /// HTTP client
    client: reqwest::Client,
    /// Binance-compatible API base URLs, ordered by preference
    binance_api_urls: Vec<String>,
    /// Last successful Binance-compatible endpoint index
    binance_api_url_cursor: AtomicUsize,
    /// Whether missing historical OHLCV ranges may be backfilled from Binance Data Vision.
    binance_data_vision_backfill_enabled: bool,
    /// Binance Data Vision base URL for monthly archive imports.
    binance_data_vision_url: String,
    /// Safety cap for automatic monthly archive imports per request.
    binance_data_vision_max_auto_months: u32,
    /// Whether automatic archive imports should reject detected kline gaps.
    binance_data_vision_strict_gaps: bool,
    /// Whether intraday OHLCV requests should prefer canonical 1m archive data.
    binance_data_vision_derive_intraday_from_1m: bool,
}
