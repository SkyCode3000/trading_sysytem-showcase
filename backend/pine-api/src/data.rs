//! Real data provider - fetches from exchange APIs (NO MOCKS)

use std::collections::{HashMap, HashSet};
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

mod external_series;
mod external_requests;
mod file_cache;
mod ohlcv;
mod support;
mod symbols;
mod symbol_metadata;
mod ticks;
mod timeframe;
mod types;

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
const EXCHANGE_SYMBOLS_CACHE_KEY: &str = "binance:exchange_symbols_spot_v1";
const SYMBOL_MARKET_STATS_CACHE_KEY: &str = "binance:symbol_market_stats_spot_v1";
const SYMBOL_MARKET_STATS_TTL_SECS: u64 = 15;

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
    /// Binance API base URL
    binance_api_url: String,
}

impl DataProvider {
    /// Create new data provider
    pub fn new() -> Self {
        let cache_config = CacheConfig::default();
        let cache_store = Arc::new(CacheStore::new_in_memory(&cache_config, "pine"));
        Self::with_config(&DataConfig::default(), cache_store, cache_config, None)
    }

    pub fn with_config(
        config: &DataConfig,
        cache_store: Arc<CacheStore>,
        cache_config: CacheConfig,
        db_pool: Option<PgPool>,
    ) -> Self {
        let timeout = StdDuration::from_secs(config.timeout_secs.max(1));
        let connect_timeout = StdDuration::from_secs(config.connect_timeout_secs.max(1));
        let client = reqwest::Client::builder()
            .timeout(timeout)
            .connect_timeout(connect_timeout)
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self {
            inner: Arc::new(DataProviderInner {
                cache: RwLock::new(HashMap::new()),
                dividends_cache: RwLock::new(HashMap::new()),
                earnings_cache: RwLock::new(HashMap::new()),
                splits_cache: RwLock::new(HashMap::new()),
                financial_cache: RwLock::new(HashMap::new()),
                economic_cache: RwLock::new(HashMap::new()),
                quandl_cache: RwLock::new(HashMap::new()),
                currency_cache: RwLock::new(HashMap::new()),
                seed_cache: RwLock::new(HashMap::new()),
                cache_store,
                cache_config,
                max_retries: config.max_retries.max(1),
                circuit_breaker: Mutex::new(CircuitBreaker::new(
                    config.circuit_breaker_failures,
                    StdDuration::from_secs(config.circuit_breaker_cooldown_secs.max(1)),
                )),
                db_pool,
                client,
                binance_api_url: config.binance_api_url.trim_end_matches('/').to_string(),
            }),
        }
    }

    fn binance_url(&self, path: &str) -> String {
        let path = path.trim_start_matches('/');
        format!("{}/{}", self.inner.binance_api_url, path)
    }

    fn ohlcv_cache_key(
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> String {
        format!(
            "binance:ohlcv:{}:{}:{:?}:{:?}:{:?}",
            symbol, timeframe, start_time, end_time, limit
        )
    }

    fn ticks_cache_key(
        symbol: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> String {
        format!(
            "binance:ticks:{}:{:?}:{:?}:{:?}",
            symbol, start_time, end_time, limit
        )
    }

    fn db_pool(&self) -> Option<&PgPool> {
        self.inner.db_pool.as_ref()
    }

    pub fn ticks_cache_ttl_secs(&self) -> u64 {
        self.inner.cache_config.ticks_ttl_secs
    }

    async fn request_with_retry<F>(&self, mut build: F) -> Result<reqwest::Response, DataError>
    where
        F: FnMut() -> reqwest::RequestBuilder,
    {
        {
            let mut breaker = self.inner.circuit_breaker.lock().await;
            if !breaker.allow() {
                return Err(DataError::FetchError("Circuit breaker open".to_string()));
            }
        }

        let attempts = self.inner.max_retries.max(1) as usize;
        let mut last_error = None;

        for attempt in 0..attempts {
            let response = build().send().await;
            match response {
                Ok(resp) => {
                    if resp.status().is_success() {
                        let mut breaker = self.inner.circuit_breaker.lock().await;
                        breaker.record_success();
                        return Ok(resp);
                    }

                    let status = resp.status();
                    if should_retry_status(status) && attempt + 1 < attempts {
                        let retry_after = retry_after_delay(&resp);
                        sleep_with_backoff(attempt, retry_after).await;
                        continue;
                    }

                    let body = resp.text().await.unwrap_or_default();
                    let mut breaker = self.inner.circuit_breaker.lock().await;
                    breaker.record_failure();
                    return Err(DataError::ApiError {
                        status: status.as_u16(),
                        message: body,
                    });
                }
                Err(err) => {
                    last_error = Some(err.to_string());
                    if attempt + 1 < attempts {
                        sleep_with_backoff(attempt, None).await;
                        continue;
                    }
                    let mut breaker = self.inner.circuit_breaker.lock().await;
                    breaker.record_failure();
                    return Err(DataError::FetchError(
                        last_error.unwrap_or_else(|| "Request failed".to_string()),
                    ));
                }
            }
        }

        let mut breaker = self.inner.circuit_breaker.lock().await;
        breaker.record_failure();
        Err(DataError::FetchError(
            last_error.unwrap_or_else(|| "Request failed".to_string()),
        ))
    }


}

impl Default for DataProvider {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_symbolinfo_metadata_parse() {
        let json = r#"{"timezone":"UTC","symbols":[{"symbol":"BTCUSDT","baseAsset":"BTC","quoteAsset":"USDT","filters":[{"filterType":"PRICE_FILTER","tickSize":"0.00100000"}]}]}"#;
        let info: ExchangeInfo = serde_json::from_str(json).unwrap();
        let meta = info.symbols[0].metadata(info.timezone.as_deref());
        assert_eq!(meta.mintick, Some(0.001));
        assert_eq!(meta.minmove, Some(1));
        assert_eq!(meta.pricescale, Some(1000));
        assert_eq!(meta.basecurrency.as_deref(), Some("BTC"));
        assert_eq!(meta.currency.as_deref(), Some("USDT"));
        assert_eq!(meta.timezone.as_deref(), Some("UTC"));
    }

    #[test]
    fn test_symbol_metadata_integer_tick_size() {
        let meta = SymbolMetadata::from_tick_size("1.00000000").unwrap();
        assert_eq!(meta.mintick, Some(1.0));
        assert_eq!(meta.minmove, Some(1));
        assert_eq!(meta.pricescale, Some(1));
    }

    #[test]
    fn test_bars_cover_request_rejects_gapped_end_only_windows() {
        let bars = vec![
            Bar {
                time: 0,
                open: 1.0,
                high: 1.0,
                low: 1.0,
                close: 1.0,
                close_time: None,
                volume: 1.0,
            },
            Bar {
                time: 60_000,
                open: 2.0,
                high: 2.0,
                low: 2.0,
                close: 2.0,
                close_time: None,
                volume: 1.0,
            },
            Bar {
                time: 180_000,
                open: 3.0,
                high: 3.0,
                low: 3.0,
                close: 3.0,
                close_time: None,
                volume: 1.0,
            },
        ];

        assert!(!bars_cover_request(
            &bars,
            "1m",
            None,
            Some(179_999),
            Some(3)
        ));
    }

    #[test]
    fn test_bars_cover_request_accepts_contiguous_end_only_windows() {
        let bars = vec![
            Bar {
                time: 0,
                open: 1.0,
                high: 1.0,
                low: 1.0,
                close: 1.0,
                close_time: None,
                volume: 1.0,
            },
            Bar {
                time: 60_000,
                open: 2.0,
                high: 2.0,
                low: 2.0,
                close: 2.0,
                close_time: None,
                volume: 1.0,
            },
            Bar {
                time: 120_000,
                open: 3.0,
                high: 3.0,
                low: 3.0,
                close: 3.0,
                close_time: None,
                volume: 1.0,
            },
        ];

        assert!(bars_cover_request(
            &bars,
            "1m",
            None,
            Some(179_999),
            Some(3)
        ));
    }
}
