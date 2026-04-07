//! Real data provider - fetches from exchange APIs (NO MOCKS)

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration as StdDuration, Instant};
use tokio::sync::{Mutex, RwLock};
use tokio::time::sleep;

use chrono::{Datelike, Duration, NaiveDate, NaiveDateTime, Utc};
use metrics::{counter, histogram};
use pine_runtime::data_provider::{
    DividendData, EarningsData, FinancialData, SplitData, TimeSeriesData,
};
use pine_runtime::interpreter::Bar;
use pine_runtime::syminfo::Syminfo;
use rand::Rng;
use serde::{Deserialize, Serialize};
use sqlx::{PgPool, QueryBuilder};
use tracing::warn;

use crate::cache::CacheStore;
use crate::config::{CacheConfig, DataConfig};

const REALTIME_CACHE_LIMIT: u32 = 5;
const EXCHANGE_SYMBOLS_CACHE_KEY: &str = "binance:exchange_symbols_spot_v1";
const SYMBOL_MARKET_STATS_CACHE_KEY: &str = "binance:symbol_market_stats_spot_v1";
const SYMBOL_MARKET_STATS_TTL_SECS: u64 = 15;

fn record_cache_result(dataset: &'static str, layer: &'static str, hit: bool) {
    let result = if hit { "hit" } else { "miss" };
    let labels = [("dataset", dataset), ("layer", layer), ("result", result)];
    counter!("cache_requests_total", &labels).increment(1);
}

fn record_cache_error(dataset: &'static str, layer: &'static str) {
    let labels = [("dataset", dataset), ("layer", layer)];
    counter!("cache_errors_total", &labels).increment(1);
}

fn record_external_latency(
    provider: &'static str,
    endpoint: &'static str,
    outcome: &'static str,
    elapsed_secs: f64,
) {
    let labels = [
        ("provider", provider),
        ("endpoint", endpoint),
        ("outcome", outcome),
    ];
    counter!("external_api_requests_total", &labels).increment(1);
    histogram!("external_api_latency_seconds", &labels).record(elapsed_secs);
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CachedBar {
    time: i64,
    open: f64,
    high: f64,
    low: f64,
    close: f64,
    close_time: Option<i64>,
    volume: f64,
}

impl From<&Bar> for CachedBar {
    fn from(bar: &Bar) -> Self {
        Self {
            time: bar.time,
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
            close_time: bar.close_time,
            volume: bar.volume,
        }
    }
}

impl From<CachedBar> for Bar {
    fn from(bar: CachedBar) -> Self {
        Bar {
            time: bar.time,
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
            close_time: bar.close_time,
            volume: bar.volume,
        }
    }
}

#[derive(Debug, sqlx::FromRow)]
struct OhlcvRow {
    time: i64,
    open: f64,
    high: f64,
    low: f64,
    close: f64,
    volume: f64,
}

#[derive(Debug, sqlx::FromRow)]
struct TickRow {
    agg_id: i64,
    time: i64,
    price: f64,
    volume: f64,
}

struct CircuitBreaker {
    failures: u32,
    opened_at: Option<Instant>,
    threshold: u32,
    cooldown: StdDuration,
}

impl CircuitBreaker {
    fn new(threshold: u32, cooldown: StdDuration) -> Self {
        Self {
            failures: 0,
            opened_at: None,
            threshold: threshold.max(1),
            cooldown,
        }
    }

    fn allow(&mut self) -> bool {
        if let Some(opened_at) = self.opened_at {
            if opened_at.elapsed() < self.cooldown {
                return false;
            }
            self.opened_at = None;
            self.failures = 0;
        }
        true
    }

    fn record_success(&mut self) {
        self.failures = 0;
        self.opened_at = None;
    }

    fn record_failure(&mut self) {
        self.failures = self.failures.saturating_add(1);
        if self.failures >= self.threshold {
            self.opened_at = Some(Instant::now());
        }
    }
}

fn should_use_cache(start_time: Option<i64>, end_time: Option<i64>, limit: Option<u32>) -> bool {
    if start_time.is_some() || end_time.is_some() {
        return true;
    }
    match limit {
        Some(limit) => limit > REALTIME_CACHE_LIMIT,
        None => true,
    }
}

fn should_retry_status(status: reqwest::StatusCode) -> bool {
    status.as_u16() == 429 || status.is_server_error()
}

fn retry_after_delay(response: &reqwest::Response) -> Option<StdDuration> {
    let header = response.headers().get(reqwest::header::RETRY_AFTER)?;
    let value = header.to_str().ok()?.trim();
    if value.is_empty() {
        return None;
    }
    if let Ok(seconds) = value.parse::<u64>() {
        return Some(StdDuration::from_secs(seconds.min(60)));
    }
    None
}

async fn sleep_with_backoff(attempt: usize, retry_after: Option<StdDuration>) {
    if let Some(delay) = retry_after {
        sleep(delay).await;
        return;
    }
    let base_ms = 200_u64;
    let max_ms = 2_000_u64;
    let exp = 1_u64 << attempt.min(6);
    let mut delay_ms = base_ms.saturating_mul(exp);
    if delay_ms > max_ms {
        delay_ms = max_ms;
    }
    let jitter_ms = rand::thread_rng().gen_range(0..=100);
    delay_ms = delay_ms.saturating_add(jitter_ms);
    sleep(StdDuration::from_millis(delay_ms)).await;
}

/// Normalize timeframe to Binance-compatible interval format
fn normalize_binance_interval(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.chars().all(|c| c.is_ascii_digit()) {
        let minutes = trimmed.parse::<i64>().ok()?;
        return map_minutes_interval(minutes);
    }
    let last = trimmed.chars().last()?;
    let number = &trimmed[..trimmed.len().saturating_sub(1)];
    let multiplier = if number.is_empty() {
        1
    } else {
        number.parse::<i64>().ok()?
    };
    match last {
        'm' => map_minutes_interval(multiplier),
        'h' | 'H' => map_minutes_interval(multiplier * 60),
        'd' | 'D' => match multiplier {
            1 => Some("1d".to_string()),
            3 => Some("3d".to_string()),
            _ => None,
        },
        'w' | 'W' => (multiplier == 1).then_some("1w".to_string()),
        'M' => (multiplier == 1).then_some("1M".to_string()),
        _ => None,
    }
}

fn map_minutes_interval(minutes: i64) -> Option<String> {
    match minutes {
        1 | 3 | 5 | 15 | 30 => Some(format!("{minutes}m")),
        60 => Some("1h".to_string()),
        120 => Some("2h".to_string()),
        240 => Some("4h".to_string()),
        360 => Some("6h".to_string()),
        480 => Some("8h".to_string()),
        720 => Some("12h".to_string()),
        1440 => Some("1d".to_string()),
        4320 => Some("3d".to_string()),
        10080 => Some("1w".to_string()),
        43200 => Some("1M".to_string()),
        _ => None,
    }
}

fn timeframe_millis(raw: &str) -> Option<i64> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.chars().all(|c| c.is_ascii_digit()) {
        let minutes = trimmed.parse::<i64>().ok()?;
        if minutes <= 0 {
            return None;
        }
        return minutes.checked_mul(60_000);
    }
    let last = trimmed.chars().last()?;
    if last == 'T' || last == 't' {
        return None;
    }
    let number = &trimmed[..trimmed.len().saturating_sub(1)];
    let multiplier = if number.is_empty() {
        1
    } else {
        number.parse::<i64>().ok()?
    };
    let minutes = match last {
        'm' => multiplier,
        'h' | 'H' => multiplier * 60,
        'd' | 'D' => multiplier * 1440,
        'w' | 'W' => multiplier * 10080,
        'M' => return None,
        _ => return None,
    };
    minutes.checked_mul(60_000)
}

fn bars_are_contiguous(bars: &[Bar], timeframe_ms: i64) -> bool {
    if timeframe_ms <= 0 || bars.len() <= 1 {
        return true;
    }

    bars.windows(2).all(|window| {
        window[1]
            .time
            .checked_sub(window[0].time)
            .map(|delta| delta == timeframe_ms)
            .unwrap_or(false)
    })
}

fn bars_cover_request(
    bars: &[Bar],
    timeframe: &str,
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
) -> bool {
    if bars.is_empty() {
        return false;
    }

    if let Some(tf_ms) = timeframe_millis(timeframe) {
        if !bars_are_contiguous(bars, tf_ms) {
            return false;
        }
    }

    match (start_time, end_time) {
        (Some(start), Some(end)) => {
            let first_time = bars.first().map(|bar| bar.time).unwrap_or(i64::MAX);
            let last_time = bars.last().map(|bar| bar.time).unwrap_or(i64::MIN);
            if first_time > start || last_time < end {
                return false;
            }

            if let Some(tf_ms) = timeframe_millis(timeframe) {
                if end >= start {
                    let span = end - start;
                    if span % tf_ms == 0 {
                        let expected = ((span / tf_ms) + 1) as usize;
                        let required = limit
                            .map(|value| expected.min(value as usize))
                            .unwrap_or(expected);
                        return bars.len() >= required;
                    }
                }
            }

            true
        }
        (Some(start), None) => {
            bars.first().map(|bar| bar.time <= start).unwrap_or(false)
                && limit
                    .map(|value| bars.len() >= value as usize)
                    .unwrap_or(true)
        }
        (None, Some(end)) => {
            bars.last().map(|bar| bar.time <= end).unwrap_or(false)
                && limit
                    .map(|value| bars.len() >= value as usize)
                    .unwrap_or(true)
        }
        (None, None) => limit
            .map(|value| bars.len() >= value as usize)
            .unwrap_or(!bars.is_empty()),
    }
}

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

    /// Get OHLCV data for symbol and timeframe
    /// Fetches from Binance API (real data, no mocks)
    #[tracing::instrument(
        skip(self),
        fields(
            symbol = %symbol,
            timeframe = %timeframe,
            start_time = ?start_time,
            end_time = ?end_time,
            limit = ?limit
        )
    )]
    pub async fn get_ohlcv(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Result<Vec<Bar>, DataError> {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            return Err(DataError::InvalidRequest("Symbol is empty".to_string()));
        }
        if let Some(tick_count) = parse_tick_count(timeframe) {
            return self
                .get_tick_bars(symbol.as_str(), tick_count, start_time, end_time, limit)
                .await;
        }

        // Normalize timeframe to Binance format (e.g., "1W" -> "1w")
        let binance_interval = normalize_binance_interval(timeframe)
            .ok_or_else(|| DataError::InvalidTimeframe(timeframe.to_string()))?;

        let prefer_authoritative_fetch = start_time.is_some() && end_time.is_some();
        let effective_limit = if prefer_authoritative_fetch {
            limit
        } else {
            limit.or(Some(1000))
        };
        let cache_key = Self::ohlcv_cache_key(
            symbol.as_str(),
            &binance_interval,
            start_time,
            end_time,
            effective_limit,
        );
        let use_cache = should_use_cache(start_time, end_time, effective_limit);
        let historical = start_time.is_some() || end_time.is_some();
        let cache_ttl = self.inner.cache_config.ohlcv_ttl_secs;

        if cache_ttl > 0 {
            if let Some(cached) = self
                .inner
                .cache_store
                .get_json::<Vec<CachedBar>>(&cache_key, cache_ttl)
                .await
            {
                record_cache_result("ohlcv", "cache_store", true);
                let bars: Vec<Bar> = cached.into_iter().map(Bar::from).collect();
                if (!prefer_authoritative_fetch
                    || bars_cover_request(
                        &bars,
                        &binance_interval,
                        start_time,
                        end_time,
                        effective_limit,
                    ))
                    && historical
                    && use_cache
                {
                    let mut cache = self.inner.cache.write().await;
                    cache.insert(cache_key.clone(), bars.clone());
                }
                if !prefer_authoritative_fetch
                    || bars_cover_request(
                        &bars,
                        &binance_interval,
                        start_time,
                        end_time,
                        effective_limit,
                    )
                {
                    return Ok(bars);
                }
            }
            record_cache_result("ohlcv", "cache_store", false);
        }

        if historical && use_cache {
            let cache = self.inner.cache.read().await;
            if let Some(bars) = cache.get(&cache_key) {
                record_cache_result("ohlcv", "memory", true);
                if !prefer_authoritative_fetch
                    || bars_cover_request(
                        bars,
                        &binance_interval,
                        start_time,
                        end_time,
                        effective_limit,
                    )
                {
                    return Ok(bars.clone());
                }
            }
            record_cache_result("ohlcv", "memory", false);
        }

        match self
            .load_ohlcv_from_db(
                symbol.as_str(),
                &binance_interval,
                start_time,
                end_time,
                effective_limit,
            )
            .await
        {
            Ok(Some(bars)) => {
                let covers_request = bars_cover_request(
                    &bars,
                    &binance_interval,
                    start_time,
                    end_time,
                    effective_limit,
                );
                // For live requests (no end_time), check if data is fresh enough
                let is_fresh = if !historical {
                    // Check if last bar is within 2x timeframe interval from now
                    let now_ms = std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .map(|d| d.as_millis() as i64)
                        .unwrap_or(0);
                    let tf_ms = timeframe_millis(&binance_interval).unwrap_or(60_000);
                    let max_age = tf_ms * 2;
                    bars.last()
                        .map(|b| now_ms - b.time < max_age)
                        .unwrap_or(false)
                } else {
                    covers_request
                };

                if is_fresh {
                    record_cache_result("ohlcv", "db", true);
                    if cache_ttl > 0 {
                        let cached: Vec<CachedBar> = bars.iter().map(CachedBar::from).collect();
                        self.inner
                            .cache_store
                            .set_json(&cache_key, &cached, cache_ttl)
                            .await;
                    }
                    if historical && use_cache {
                        let mut cache = self.inner.cache.write().await;
                        cache.insert(cache_key.clone(), bars.clone());
                    }
                    return Ok(bars);
                } else {
                    tracing::debug!(
                        symbol = %symbol,
                        timeframe = %binance_interval,
                        last_bar_time = ?bars.last().map(|b| b.time),
                        "DB cache stale for live request, fetching fresh data"
                    );
                    record_cache_result("ohlcv", "db", false);
                }
            }
            Ok(None) => {
                record_cache_result("ohlcv", "db", false);
            }
            Err(err) => {
                record_cache_error("ohlcv", "db");
                warn!("DB OHLCV cache read failed: {}", err);
            }
        }

        // Fetch from Binance, fallback to cached bars if unavailable
        let bars = match self
            .fetch_binance_klines(
                symbol.as_str(),
                &binance_interval,
                start_time,
                end_time,
                effective_limit,
            )
            .await
        {
            Ok(bars) => bars,
            Err(err) => {
                if let Some(cached) = self
                    .try_load_cached_bars(
                        symbol.as_str(),
                        timeframe,
                        start_time,
                        end_time,
                        effective_limit,
                    )
                    .await
                {
                    record_cache_result("ohlcv", "file", true);
                    cached
                } else {
                    record_cache_result("ohlcv", "file", false);
                    return Err(err);
                }
            }
        };

        if let Err(err) = self
            .store_ohlcv_to_db(symbol.as_str(), &binance_interval, &bars)
            .await
        {
            warn!("DB OHLCV cache write failed: {}", err);
        }
        if cache_ttl > 0 {
            let cached: Vec<CachedBar> = bars.iter().map(CachedBar::from).collect();
            self.inner
                .cache_store
                .set_json(&cache_key, &cached, cache_ttl)
                .await;
        }
        if historical && use_cache {
            let mut cache = self.inner.cache.write().await;
            cache.insert(cache_key, bars.clone());
        }

        Ok(bars)
    }

    pub async fn get_market_ticks(
        &self,
        symbol: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Result<Vec<MarketTick>, DataError> {
        self.get_market_ticks_internal(symbol, start_time, end_time, limit, true)
            .await
    }

    pub async fn get_market_ticks_live(
        &self,
        symbol: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Result<Vec<MarketTick>, DataError> {
        self.get_market_ticks_internal(symbol, start_time, end_time, limit, false)
            .await
    }

    #[tracing::instrument(
        skip(self),
        fields(
            symbol = %symbol,
            start_time = ?start_time,
            end_time = ?end_time,
            limit = ?limit,
            use_cache = use_cache
        )
    )]
    async fn get_market_ticks_internal(
        &self,
        symbol: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
        use_cache: bool,
    ) -> Result<Vec<MarketTick>, DataError> {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            return Err(DataError::InvalidRequest("Symbol is empty".to_string()));
        }
        let capped_limit = limit.unwrap_or(500).min(1000);
        let cache_ttl = self.inner.cache_config.ticks_ttl_secs;
        let allow_cache = use_cache && cache_ttl > 0;
        let cache_key = allow_cache.then(|| {
            Self::ticks_cache_key(symbol.as_str(), start_time, end_time, Some(capped_limit))
        });
        if let Some(cache_key) = cache_key.as_ref() {
            if let Some(cached) = self
                .inner
                .cache_store
                .get_json::<Vec<MarketTick>>(cache_key, cache_ttl)
                .await
            {
                record_cache_result("ticks", "cache_store", true);
                return Ok(cached);
            }
            record_cache_result("ticks", "cache_store", false);
        }

        if use_cache {
            match self
                .load_ticks_from_db(
                    symbol.as_str(),
                    start_time,
                    end_time,
                    Some(capped_limit as usize),
                )
                .await
            {
                Ok(Some(trades)) => {
                    record_cache_result("ticks", "db", true);
                    let ticks: Vec<MarketTick> =
                        trades.iter().map(|trade| trade.to_tick()).collect();
                    if let Some(cache_key) = cache_key.as_ref() {
                        self.inner
                            .cache_store
                            .set_json(cache_key, &ticks, cache_ttl)
                            .await;
                    }
                    return Ok(ticks);
                }
                Ok(None) => {
                    record_cache_result("ticks", "db", false);
                }
                Err(err) => {
                    record_cache_error("ticks", "db");
                    warn!("DB ticks cache read failed: {}", err);
                }
            }
        }

        let trades = self
            .fetch_binance_agg_trades(symbol.as_str(), start_time, end_time, Some(capped_limit), 1)
            .await?;
        if let Err(err) = self.store_ticks_to_db(symbol.as_str(), &trades).await {
            warn!("DB ticks cache write failed: {}", err);
        }
        let ticks: Vec<MarketTick> = trades.iter().map(|trade| trade.to_tick()).collect();
        if let Some(cache_key) = cache_key.as_ref() {
            self.inner
                .cache_store
                .set_json(cache_key, &ticks, cache_ttl)
                .await;
        }
        Ok(ticks)
    }

    async fn try_load_cached_bars(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Option<Vec<Bar>> {
        let cache_root = cache_root()?;
        let path = pick_cached_file(&cache_root, symbol, timeframe)?;
        let raw = tokio::fs::read_to_string(&path).await.ok()?;
        let payload: CachedBarsFile = serde_json::from_str(&raw).ok()?;
        let mut bars: Vec<Bar> = payload
            .bars
            .into_iter()
            .filter_map(|bar| bar.to_bar())
            .collect();
        if bars.is_empty() {
            return None;
        }
        bars.sort_by_key(|bar| bar.time);
        let start = start_time.unwrap_or(0);
        let end = end_time.unwrap_or(0);
        bars.retain(|bar| time_in_range(bar.time, start, end));
        if let Some(limit) = limit {
            let limit = limit as usize;
            if bars.len() > limit {
                if end_time.is_some() || start_time.is_none() {
                    bars = bars[bars.len().saturating_sub(limit)..].to_vec();
                } else {
                    bars.truncate(limit);
                }
            }
        }
        Some(bars)
    }

    /// Fetch klines from Binance API
    #[tracing::instrument(
        skip(self),
        fields(
            symbol = %symbol,
            timeframe = %timeframe,
            start_time = ?start_time,
            end_time = ?end_time,
            limit = ?limit
        )
    )]
    async fn fetch_binance_klines(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Result<Vec<Bar>, DataError> {
        const BINANCE_LIMIT: u32 = 1000;
        let fetch_full_bounded_range =
            limit.is_none() && start_time.is_some() && end_time.is_some();
        let requested = limit.unwrap_or(BINANCE_LIMIT);
        if !fetch_full_bounded_range && requested <= BINANCE_LIMIT {
            return self
                .fetch_binance_klines_page(symbol, timeframe, start_time, end_time, Some(requested))
                .await;
        }

        let mut remaining = requested;
        let mut collected: Vec<Bar> = Vec::new();
        if start_time.is_some() {
            let mut cursor = start_time;
            while fetch_full_bounded_range || remaining > 0 {
                let batch_limit = if fetch_full_bounded_range {
                    BINANCE_LIMIT
                } else {
                    remaining.min(BINANCE_LIMIT)
                };
                let batch = self
                    .fetch_binance_klines_page(
                        symbol,
                        timeframe,
                        cursor,
                        end_time,
                        Some(batch_limit),
                    )
                    .await?;
                if batch.is_empty() {
                    break;
                }
                if !fetch_full_bounded_range {
                    remaining = remaining.saturating_sub(batch.len() as u32);
                }
                if let Some(last) = batch.last() {
                    cursor = Some(last.time + 1);
                }
                let batch_len = batch.len();
                collected.extend(batch);
                if batch_len < batch_limit as usize {
                    break;
                }
                if let Some(end) = end_time {
                    if cursor.unwrap_or(end + 1) > end {
                        break;
                    }
                }
            }
        } else {
            let mut cursor = end_time;
            while remaining > 0 {
                let batch_limit = remaining.min(BINANCE_LIMIT);
                let batch = self
                    .fetch_binance_klines_page(symbol, timeframe, None, cursor, Some(batch_limit))
                    .await?;
                if batch.is_empty() {
                    break;
                }
                remaining = remaining.saturating_sub(batch.len() as u32);
                if let Some(first) = batch.first() {
                    cursor = first.time.checked_sub(1);
                }
                let batch_len = batch.len();
                collected.extend(batch);
                if batch_len < batch_limit as usize {
                    break;
                }
                if cursor.is_none() {
                    break;
                }
            }
        }

        if collected.is_empty() {
            return Ok(collected);
        }
        collected.sort_by_key(|bar| bar.time);
        collected.dedup_by_key(|bar| bar.time);
        Ok(collected)
    }

    /// Fetch a single page of klines from Binance API
    #[tracing::instrument(
        skip(self),
        fields(
            symbol = %symbol,
            timeframe = %timeframe,
            start_time = ?start_time,
            end_time = ?end_time,
            limit = ?limit
        )
    )]
    async fn fetch_binance_klines_page(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Result<Vec<Bar>, DataError> {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            return Err(DataError::InvalidRequest("Symbol is empty".to_string()));
        }
        let mut url = format!(
            "{}?symbol={}&interval={}",
            self.binance_url("api/v3/klines"),
            symbol,
            timeframe
        );

        if let Some(start) = start_time {
            url.push_str(&format!("&startTime={}", start));
        }
        if let Some(end) = end_time {
            url.push_str(&format!("&endTime={}", end));
        }
        url.push_str(&format!("&limit={}", limit.unwrap_or(1000)));

        tracing::debug!("Fetching data from Binance: {}", url);

        let start = Instant::now();
        let response = match self
            .request_with_retry(|| self.inner.client.get(&url))
            .await
        {
            Ok(response) => {
                record_external_latency("binance", "klines", "ok", start.elapsed().as_secs_f64());
                response
            }
            Err(err) => {
                record_external_latency(
                    "binance",
                    "klines",
                    "error",
                    start.elapsed().as_secs_f64(),
                );
                return Err(err);
            }
        };

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }

        let klines: Vec<BinanceKline> = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;

        let mut bars: Vec<Bar> = Vec::with_capacity(klines.len());
        for k in klines {
            let open: f64 = k
                .open
                .parse()
                .map_err(|e: std::num::ParseFloatError| DataError::ParseError(e.to_string()))?;
            let high: f64 = k
                .high
                .parse()
                .map_err(|e: std::num::ParseFloatError| DataError::ParseError(e.to_string()))?;
            let low: f64 = k
                .low
                .parse()
                .map_err(|e: std::num::ParseFloatError| DataError::ParseError(e.to_string()))?;
            let close: f64 = k
                .close
                .parse()
                .map_err(|e: std::num::ParseFloatError| DataError::ParseError(e.to_string()))?;
            let volume: f64 = k
                .volume
                .parse()
                .map_err(|e: std::num::ParseFloatError| DataError::ParseError(e.to_string()))?;
            bars.push(Bar {
                time: k.open_time,
                open,
                high,
                low,
                close,
                close_time: Some(k.close_time),
                volume,
            });
        }

        tracing::info!("Fetched {} bars for {}/{}", bars.len(), symbol, timeframe);

        Ok(bars)
    }

    #[tracing::instrument(
        skip(self),
        fields(
            symbol = %symbol,
            ticks_per_bar = ticks_per_bar,
            start_time = ?start_time,
            end_time = ?end_time,
            limit = ?limit
        )
    )]
    async fn get_tick_bars(
        &self,
        symbol: &str,
        ticks_per_bar: u64,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Result<Vec<Bar>, DataError> {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            return Err(DataError::InvalidRequest("Symbol is empty".to_string()));
        }
        let cache_key = format!(
            "binance:tickbars:{}:{}:{:?}:{:?}:{:?}",
            symbol, ticks_per_bar, start_time, end_time, limit
        );
        let use_cache = should_use_cache(start_time, end_time, limit);
        let historical = start_time.is_some() || end_time.is_some();
        let cache_ttl = self.inner.cache_config.ohlcv_ttl_secs;

        if cache_ttl > 0 {
            if let Some(cached) = self
                .inner
                .cache_store
                .get_json::<Vec<CachedBar>>(&cache_key, cache_ttl)
                .await
            {
                record_cache_result("tick_bars", "cache_store", true);
                let bars: Vec<Bar> = cached.into_iter().map(Bar::from).collect();
                if historical && use_cache {
                    let mut cache = self.inner.cache.write().await;
                    cache.insert(cache_key.clone(), bars.clone());
                }
                return Ok(bars);
            }
            record_cache_result("tick_bars", "cache_store", false);
        }

        if historical && use_cache {
            let cache = self.inner.cache.read().await;
            if let Some(bars) = cache.get(&cache_key) {
                record_cache_result("tick_bars", "memory", true);
                return Ok(bars.clone());
            }
            record_cache_result("tick_bars", "memory", false);
        }

        let trade_limit = match limit {
            Some(lim) => {
                let limit = lim as usize;
                Some(limit.saturating_mul(ticks_per_bar as usize))
            }
            None => Some(10_000),
        };
        match self
            .load_ticks_from_db(symbol.as_str(), start_time, end_time, trade_limit)
            .await
        {
            Ok(Some(trades)) => {
                record_cache_result("tick_bars", "db", true);
                let bars = build_tick_bars(&trades, ticks_per_bar, limit);
                if cache_ttl > 0 {
                    let cached: Vec<CachedBar> = bars.iter().map(CachedBar::from).collect();
                    self.inner
                        .cache_store
                        .set_json(&cache_key, &cached, cache_ttl)
                        .await;
                }
                if historical && use_cache {
                    let mut cache = self.inner.cache.write().await;
                    cache.insert(cache_key.clone(), bars.clone());
                }
                return Ok(bars);
            }
            Ok(None) => {
                record_cache_result("tick_bars", "db", false);
            }
            Err(err) => {
                record_cache_error("tick_bars", "db");
                warn!("DB ticks cache read failed: {}", err);
            }
        }

        let trades = self
            .fetch_binance_agg_trades(symbol.as_str(), start_time, end_time, limit, ticks_per_bar)
            .await?;
        if let Err(err) = self.store_ticks_to_db(symbol.as_str(), &trades).await {
            warn!("DB ticks cache write failed: {}", err);
        }
        let bars = build_tick_bars(&trades, ticks_per_bar, limit);

        if cache_ttl > 0 {
            let cached: Vec<CachedBar> = bars.iter().map(CachedBar::from).collect();
            self.inner
                .cache_store
                .set_json(&cache_key, &cached, cache_ttl)
                .await;
        }
        if historical && use_cache {
            let mut cache = self.inner.cache.write().await;
            cache.insert(cache_key, bars.clone());
        }

        Ok(bars)
    }

    #[tracing::instrument(
        skip(self),
        fields(
            symbol = %symbol,
            start_time = ?start_time,
            end_time = ?end_time,
            limit = ?limit,
            ticks_per_bar = ticks_per_bar
        )
    )]
    async fn fetch_binance_agg_trades(
        &self,
        symbol: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
        ticks_per_bar: u64,
    ) -> Result<Vec<AggTrade>, DataError> {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            return Err(DataError::InvalidRequest("Symbol is empty".to_string()));
        }
        let max_trades = limit
            .map(|lim| {
                let limit = lim as usize;
                limit.saturating_mul(ticks_per_bar as usize)
            })
            .unwrap_or(10_000);
        let mut collected: Vec<AggTrade> = Vec::new();
        if max_trades == 0 {
            return Ok(Vec::new());
        }
        let request_limit = max_trades.min(1000);
        let mut cursor = start_time;
        loop {
            let mut url = format!("{}?symbol={}", self.binance_url("api/v3/aggTrades"), symbol);
            if let Some(start) = cursor {
                url.push_str(&format!("&startTime={}", start));
            }
            if let Some(end) = end_time {
                url.push_str(&format!("&endTime={}", end));
            }
            url.push_str(&format!("&limit={}", request_limit));

            let start = Instant::now();
            let response = match self
                .request_with_retry(|| self.inner.client.get(&url))
                .await
            {
                Ok(response) => {
                    record_external_latency(
                        "binance",
                        "agg_trades",
                        "ok",
                        start.elapsed().as_secs_f64(),
                    );
                    response
                }
                Err(err) => {
                    record_external_latency(
                        "binance",
                        "agg_trades",
                        "error",
                        start.elapsed().as_secs_f64(),
                    );
                    return Err(err);
                }
            };

            let trades: Vec<BinanceAggTrade> = response
                .json()
                .await
                .map_err(|e| DataError::ParseError(e.to_string()))?;
            if trades.is_empty() {
                break;
            }
            cursor = trades.last().map(|t| t.time + 1);
            for trade in trades {
                let price: f64 = trade
                    .price
                    .parse()
                    .map_err(|e: std::num::ParseFloatError| DataError::ParseError(e.to_string()))?;
                let qty: f64 = trade
                    .qty
                    .parse()
                    .map_err(|e: std::num::ParseFloatError| DataError::ParseError(e.to_string()))?;
                collected.push(AggTrade {
                    agg_id: trade.agg_id,
                    time: trade.time,
                    price,
                    qty,
                });
            }
            if collected.len() >= max_trades {
                break;
            }
            if let Some(end) = end_time {
                if cursor.unwrap_or(end + 1) > end {
                    break;
                }
            }
        }

        if collected.len() > max_trades {
            collected.truncate(max_trades);
        }
        Ok(collected)
    }

    async fn load_ohlcv_from_db(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Result<Option<Vec<Bar>>, sqlx::Error> {
        let pool = match self.db_pool() {
            Some(pool) => pool,
            None => return Ok(None),
        };
        let use_desc = limit.is_some() && (end_time.is_some() || start_time.is_none());
        let mut builder = QueryBuilder::new(
            "SELECT time, open, high, low, close, volume FROM ohlcv WHERE symbol = ",
        );
        builder.push_bind(symbol);
        builder.push(" AND timeframe = ");
        builder.push_bind(timeframe);
        if let Some(start) = start_time {
            builder.push(" AND time >= ");
            builder.push_bind(start);
        }
        if let Some(end) = end_time {
            builder.push(" AND time <= ");
            builder.push_bind(end);
        }
        if use_desc {
            builder.push(" ORDER BY time DESC");
        } else {
            builder.push(" ORDER BY time ASC");
        }
        if let Some(limit) = limit {
            builder.push(" LIMIT ");
            builder.push_bind(limit as i64);
        }

        let rows: Vec<OhlcvRow> = builder.build_query_as().fetch_all(pool).await?;
        if rows.is_empty() {
            return Ok(None);
        }
        let close_delta = timeframe_millis(timeframe);
        let mut bars: Vec<Bar> = rows
            .into_iter()
            .map(|row| Bar {
                time: row.time,
                open: row.open,
                high: row.high,
                low: row.low,
                close: row.close,
                close_time: close_delta.map(|delta| row.time.saturating_add(delta)),
                volume: row.volume,
            })
            .collect();
        if use_desc {
            bars.reverse();
        }
        Ok(Some(bars))
    }

    async fn store_ohlcv_to_db(
        &self,
        symbol: &str,
        timeframe: &str,
        bars: &[Bar],
    ) -> Result<(), sqlx::Error> {
        let pool = match self.db_pool() {
            Some(pool) => pool,
            None => return Ok(()),
        };
        if bars.is_empty() {
            return Ok(());
        }
        let mut builder = QueryBuilder::new(
            "INSERT INTO ohlcv (symbol, timeframe, time, open, high, low, close, volume) ",
        );
        builder.push_values(bars, |mut row, bar| {
            row.push_bind(symbol)
                .push_bind(timeframe)
                .push_bind(bar.time)
                .push_bind(bar.open)
                .push_bind(bar.high)
                .push_bind(bar.low)
                .push_bind(bar.close)
                .push_bind(bar.volume);
        });
        builder.push(
            " ON CONFLICT (symbol, timeframe, time) DO UPDATE SET \
open = EXCLUDED.open, \
high = EXCLUDED.high, \
low = EXCLUDED.low, \
close = EXCLUDED.close, \
volume = EXCLUDED.volume",
        );
        builder.build().execute(pool).await?;
        Ok(())
    }

    async fn load_ticks_from_db(
        &self,
        symbol: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<usize>,
    ) -> Result<Option<Vec<AggTrade>>, sqlx::Error> {
        let pool = match self.db_pool() {
            Some(pool) => pool,
            None => return Ok(None),
        };
        let use_desc = limit.is_some() && (end_time.is_some() || start_time.is_none());
        let mut builder =
            QueryBuilder::new("SELECT agg_id, time, price, volume FROM ticks WHERE symbol = ");
        builder.push_bind(symbol);
        if let Some(start) = start_time {
            builder.push(" AND time >= ");
            builder.push_bind(start);
        }
        if let Some(end) = end_time {
            builder.push(" AND time <= ");
            builder.push_bind(end);
        }
        if use_desc {
            builder.push(" ORDER BY time DESC, agg_id DESC");
        } else {
            builder.push(" ORDER BY time ASC, agg_id ASC");
        }
        if let Some(limit) = limit {
            builder.push(" LIMIT ");
            builder.push_bind(limit as i64);
        }

        let rows: Vec<TickRow> = builder.build_query_as().fetch_all(pool).await?;
        if rows.is_empty() {
            return Ok(None);
        }
        let mut trades: Vec<AggTrade> = rows
            .into_iter()
            .map(|row| AggTrade {
                agg_id: row.agg_id,
                time: row.time,
                price: row.price,
                qty: row.volume,
            })
            .collect();
        if use_desc {
            trades.reverse();
        }
        if let Some(limit) = limit {
            if trades.len() < limit {
                return Ok(None);
            }
        }
        Ok(Some(trades))
    }

    async fn store_ticks_to_db(
        &self,
        symbol: &str,
        trades: &[AggTrade],
    ) -> Result<(), sqlx::Error> {
        let pool = match self.db_pool() {
            Some(pool) => pool,
            None => return Ok(()),
        };
        if trades.is_empty() {
            return Ok(());
        }
        let mut builder =
            QueryBuilder::new("INSERT INTO ticks (symbol, time, price, volume, agg_id) ");
        builder.push_values(trades, |mut row, trade| {
            row.push_bind(symbol)
                .push_bind(trade.time)
                .push_bind(trade.price)
                .push_bind(trade.qty)
                .push_bind(trade.agg_id);
        });
        builder.push(" ON CONFLICT DO NOTHING");
        builder.build().execute(pool).await?;
        Ok(())
    }

    /// Get available symbols
    #[tracing::instrument(skip(self))]
    pub async fn get_symbols(&self) -> Result<Vec<String>, DataError> {
        let cache_ttl = self.inner.cache_config.exchange_info_ttl_secs;
        if cache_ttl > 0 {
            if let Some(symbols) = self
                .inner
                .cache_store
                .get_json(EXCHANGE_SYMBOLS_CACHE_KEY, cache_ttl)
                .await
            {
                record_cache_result("exchange_symbols", "cache_store", true);
                return Ok(symbols);
            }
            record_cache_result("exchange_symbols", "cache_store", false);
        }

        let url = self.binance_url("api/v3/exchangeInfo");

        let start = Instant::now();
        let response = match self
            .request_with_retry(|| self.inner.client.get(&url))
            .await
        {
            Ok(response) => {
                record_external_latency(
                    "binance",
                    "exchange_info",
                    "ok",
                    start.elapsed().as_secs_f64(),
                );
                response
            }
            Err(err) => {
                record_external_latency(
                    "binance",
                    "exchange_info",
                    "error",
                    start.elapsed().as_secs_f64(),
                );
                if let Some(symbols) = load_cached_symbols() {
                    record_cache_result("exchange_symbols", "file", true);
                    if cache_ttl > 0 {
                        self.inner
                            .cache_store
                            .set_json(EXCHANGE_SYMBOLS_CACHE_KEY, &symbols, cache_ttl)
                            .await;
                    }
                    return Ok(symbols);
                }
                record_cache_result("exchange_symbols", "file", false);
                return Err(err);
            }
        };

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            if let Some(symbols) = load_cached_symbols() {
                record_cache_result("exchange_symbols", "file", true);
                if cache_ttl > 0 {
                    self.inner
                        .cache_store
                        .set_json(EXCHANGE_SYMBOLS_CACHE_KEY, &symbols, cache_ttl)
                        .await;
                }
                return Ok(symbols);
            }
            record_cache_result("exchange_symbols", "file", false);
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }

        let info: ExchangeInfo = match response.json().await {
            Ok(info) => info,
            Err(err) => {
                if let Some(symbols) = load_cached_symbols() {
                    record_cache_result("exchange_symbols", "file", true);
                    if cache_ttl > 0 {
                        self.inner
                            .cache_store
                            .set_json(EXCHANGE_SYMBOLS_CACHE_KEY, &symbols, cache_ttl)
                            .await;
                    }
                    return Ok(symbols);
                }
                record_cache_result("exchange_symbols", "file", false);
                return Err(DataError::ParseError(err.to_string()));
            }
        };

        let symbols: Vec<String> = info
            .symbols
            .into_iter()
            .filter(|symbol| symbol.is_spot_tradeable())
            .map(|symbol| symbol.symbol)
            .collect();
        if cache_ttl > 0 {
            self.inner
                .cache_store
                .set_json(EXCHANGE_SYMBOLS_CACHE_KEY, &symbols, cache_ttl)
                .await;
        }
        Ok(symbols)
    }

    /// Get cached 24h market stats for available spot symbols.
    #[tracing::instrument(skip(self))]
    pub async fn get_symbol_market_stats(&self) -> Result<Vec<SymbolMarketStat>, DataError> {
        if let Some(stats) = self
            .inner
            .cache_store
            .get_json(SYMBOL_MARKET_STATS_CACHE_KEY, SYMBOL_MARKET_STATS_TTL_SECS)
            .await
        {
            record_cache_result("symbol_market_stats", "cache_store", true);
            return Ok(stats);
        }
        record_cache_result("symbol_market_stats", "cache_store", false);

        let exchange_info_url = self.binance_url("api/v3/exchangeInfo");
        let exchange_info_response = self
            .request_with_retry(|| self.inner.client.get(&exchange_info_url))
            .await?;

        if !exchange_info_response.status().is_success() {
            let status = exchange_info_response.status();
            let body = exchange_info_response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }

        let exchange_info: ExchangeInfo = exchange_info_response
            .json()
            .await
            .map_err(|err| DataError::ParseError(err.to_string()))?;

        let metadata_by_symbol: HashMap<String, SymbolMetadata> = exchange_info
            .symbols
            .into_iter()
            .filter(|symbol| symbol.is_spot_tradeable())
            .map(|symbol| {
                let name = symbol.symbol.clone();
                let meta = symbol.metadata(exchange_info.timezone.as_deref());
                (name, meta)
            })
            .collect();
        let allowed_symbols: HashSet<String> = metadata_by_symbol.keys().cloned().collect();

        let url = self.binance_url("api/v3/ticker/24hr");

        let start = Instant::now();
        let response = match self
            .request_with_retry(|| self.inner.client.get(&url))
            .await
        {
            Ok(response) => {
                record_external_latency(
                    "binance",
                    "ticker_24hr",
                    "ok",
                    start.elapsed().as_secs_f64(),
                );
                response
            }
            Err(err) => {
                record_external_latency(
                    "binance",
                    "ticker_24hr",
                    "error",
                    start.elapsed().as_secs_f64(),
                );
                return Err(err);
            }
        };

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }

        let raw_stats: Vec<BinanceTicker24h> = response
            .json()
            .await
            .map_err(|err| DataError::ParseError(err.to_string()))?;

        let book_ticker_url = self.binance_url("api/v3/ticker/bookTicker");
        let book_ticker_response = self
            .request_with_retry(|| self.inner.client.get(&book_ticker_url))
            .await?;

        if !book_ticker_response.status().is_success() {
            let status = book_ticker_response.status();
            let body = book_ticker_response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }

        let book_tickers: Vec<BinanceBookTicker> = book_ticker_response
            .json()
            .await
            .map_err(|err| DataError::ParseError(err.to_string()))?;
        let book_by_symbol: HashMap<String, BinanceBookTicker> = book_tickers
            .into_iter()
            .map(|ticker| (ticker.symbol.clone(), ticker))
            .collect();

        let mut stats: Vec<SymbolMarketStat> = raw_stats
            .into_iter()
            .filter(|item| allowed_symbols.contains(&item.symbol))
            .map(|item| {
                let symbol = item.symbol.clone();
                SymbolMarketStat::from_sources(
                    item,
                    book_by_symbol.get(&symbol),
                    metadata_by_symbol.get(&symbol),
                )
            })
            .collect();

        stats.sort_by(|left, right| {
            right
                .quote_volume
                .partial_cmp(&left.quote_volume)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| left.symbol.cmp(&right.symbol))
        });

        self.inner
            .cache_store
            .set_json(
                SYMBOL_MARKET_STATS_CACHE_KEY,
                &stats,
                SYMBOL_MARKET_STATS_TTL_SECS,
            )
            .await;

        Ok(stats)
    }

    /// Get symbol mintick (tick size) if available
    pub async fn get_symbol_mintick(&self, symbol: &str) -> Result<Option<f64>, DataError> {
        Ok(self.get_symbol_metadata(symbol).await?.mintick)
    }

    /// Get symbol metadata if available
    #[tracing::instrument(skip(self), fields(symbol = %symbol))]
    pub async fn get_symbol_metadata(&self, symbol: &str) -> Result<SymbolMetadata, DataError> {
        let key = normalize_binance_symbol(symbol);
        if key.is_empty() {
            return Err(DataError::InvalidRequest("Symbol is empty".to_string()));
        }
        let cache_key = format!("binance:symbol_meta:{}", key);
        let cache_ttl = self.inner.cache_config.symbol_meta_ttl_secs;
        if cache_ttl > 0 {
            if let Some(value) = self.inner.cache_store.get_json(&cache_key, cache_ttl).await {
                record_cache_result("symbol_meta", "cache_store", true);
                return Ok(value);
            }
            record_cache_result("symbol_meta", "cache_store", false);
        }

        let (info, timezone) = self.fetch_binance_symbol_info(&key).await?;
        let meta = info.metadata(timezone.as_deref());

        if cache_ttl > 0 {
            self.inner
                .cache_store
                .set_json(&cache_key, &meta, cache_ttl)
                .await;
        }

        Ok(meta)
    }

    #[tracing::instrument(skip(self), fields(symbol = %symbol))]
    pub async fn get_syminfo(
        &self,
        symbol: &str,
    ) -> Result<pine_runtime::syminfo::Syminfo, DataError> {
        let yahoo = yahoo_symbol(symbol);
        let url = format!(
            "https://query1.finance.yahoo.com/v10/finance/quoteSummary/{}?modules=summaryProfile,price,financialData,defaultKeyStatistics",
            yahoo
        );
        let start = Instant::now();
        let response = match self
            .request_with_retry(|| self.inner.client.get(&url))
            .await
        {
            Ok(response) => {
                record_external_latency(
                    "binance",
                    "exchange_info",
                    "ok",
                    start.elapsed().as_secs_f64(),
                );
                response
            }
            Err(err) => {
                record_external_latency(
                    "binance",
                    "exchange_info",
                    "error",
                    start.elapsed().as_secs_f64(),
                );
                return Err(err);
            }
        };
        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        let data = payload
            .get("quoteSummary")
            .and_then(|v| v.get("result"))
            .and_then(|v| v.get(0))
            .ok_or_else(|| DataError::ParseError("Missing quoteSummary data".to_string()))?;
        let mut info = pine_runtime::syminfo::Syminfo::default();
        info.ticker = Some(symbol.to_string());
        info.tickerid = Some(symbol.to_string());
        info.main_tickerid = Some(symbol.to_string());
        if let Some(price) = data.get("price") {
            info.currency = price
                .get("currency")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.prefix = price
                .get("exchangeName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.symbol_type = price
                .get("quoteType")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.description = price
                .get("longName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.timezone = price
                .get("exchangeTimezoneName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
        }
        if let Some(profile) = data.get("summaryProfile") {
            info.sector = profile
                .get("sector")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.industry = profile
                .get("industry")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.country = profile
                .get("country")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.employees = profile.get("fullTimeEmployees").and_then(|v| v.as_i64());
        }
        if let Some(stats) = data.get("defaultKeyStatistics") {
            info.shares_outstanding_total = stats
                .get("sharesOutstanding")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.shares_outstanding_float = stats
                .get("floatShares")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.earnings_per_share_ttm = stats
                .get("trailingEps")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
        }
        if let Some(financial) = data.get("financialData") {
            info.target_price_average = financial
                .get("targetMeanPrice")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.target_price_high = financial
                .get("targetHighPrice")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.target_price_low = financial
                .get("targetLowPrice")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.target_price_median = financial
                .get("targetMedianPrice")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
        }
        Ok(info)
    }

    pub async fn get_dividends(
        &self,
        symbol: &str,
        start_time: i64,
        end_time: i64,
    ) -> Result<Vec<DividendData>, DataError> {
        let key = format!("{}:{start_time}:{end_time}", symbol.to_uppercase());
        {
            let cache = self.inner.dividends_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let events = self
            .fetch_yahoo_events(symbol, start_time, end_time)
            .await?;
        let dividends = events.dividends;
        let mut cache = self.inner.dividends_cache.write().await;
        cache.insert(key, dividends.clone());
        Ok(dividends)
    }

    pub async fn get_splits(
        &self,
        symbol: &str,
        start_time: i64,
        end_time: i64,
    ) -> Result<Vec<SplitData>, DataError> {
        let key = format!("{}:{start_time}:{end_time}", symbol.to_uppercase());
        {
            let cache = self.inner.splits_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let events = self
            .fetch_yahoo_events(symbol, start_time, end_time)
            .await?;
        let splits = events.splits;
        let mut cache = self.inner.splits_cache.write().await;
        cache.insert(key, splits.clone());
        Ok(splits)
    }

    pub async fn get_earnings(
        &self,
        symbol: &str,
        start_time: i64,
        end_time: i64,
    ) -> Result<Vec<EarningsData>, DataError> {
        let key = format!("{}:{start_time}:{end_time}", symbol.to_uppercase());
        {
            let cache = self.inner.earnings_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let earnings = self
            .fetch_yahoo_earnings(symbol, start_time, end_time)
            .await?;
        let mut cache = self.inner.earnings_cache.write().await;
        cache.insert(key, earnings.clone());
        Ok(earnings)
    }

    pub async fn get_financial(
        &self,
        symbol: &str,
        financial_id: &str,
        period: &str,
    ) -> Result<Vec<FinancialData>, DataError> {
        let key = format!(
            "{}:{}:{}",
            symbol.to_uppercase(),
            financial_id.to_uppercase(),
            period.to_uppercase()
        );
        {
            let cache = self.inner.financial_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let financial = self
            .fetch_yahoo_financial(symbol, financial_id, period)
            .await?;
        let mut cache = self.inner.financial_cache.write().await;
        cache.insert(key, financial.clone());
        Ok(financial)
    }

    pub async fn get_economic(
        &self,
        country_code: &str,
        field: &str,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let key = format!("{}:{}", country_code.to_uppercase(), field.to_uppercase());
        {
            let cache = self.inner.economic_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let series = self.fetch_fred_series(country_code, field).await?;
        let mut cache = self.inner.economic_cache.write().await;
        cache.insert(key, series.clone());
        Ok(series)
    }

    pub async fn get_quandl(
        &self,
        ticker: &str,
        index: i64,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let key = format!("{}:{}", ticker.to_uppercase(), index);
        {
            let cache = self.inner.quandl_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let series = self.fetch_quandl_series(ticker, index).await?;
        let mut cache = self.inner.quandl_cache.write().await;
        cache.insert(key, series.clone());
        Ok(series)
    }

    pub async fn get_currency_rate(
        &self,
        from: &str,
        to: &str,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let key = format!("{}:{}", from.to_uppercase(), to.to_uppercase());
        {
            let cache = self.inner.currency_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let series = self.fetch_currency_rates(from, to).await?;
        let mut cache = self.inner.currency_cache.write().await;
        cache.insert(key, series.clone());
        Ok(series)
    }

    pub async fn get_seed_bars(&self, source: &str, symbol: &str) -> Result<Vec<Bar>, DataError> {
        let key = format!("{}:{}", source, symbol);
        {
            let cache = self.inner.seed_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let bars = self.load_seed_bars(source, symbol).await?;
        let mut cache = self.inner.seed_cache.write().await;
        cache.insert(key, bars.clone());
        Ok(bars)
    }

    #[tracing::instrument(skip(self), fields(symbol = %symbol))]
    async fn fetch_binance_symbol_info(
        &self,
        symbol: &str,
    ) -> Result<(SymbolInfo, Option<String>), DataError> {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            return Err(DataError::InvalidRequest("Symbol is empty".to_string()));
        }
        let url = format!(
            "{}?symbol={}",
            self.binance_url("api/v3/exchangeInfo"),
            symbol
        );

        let start = Instant::now();
        let response = match self
            .request_with_retry(|| self.inner.client.get(&url))
            .await
        {
            Ok(response) => {
                record_external_latency(
                    "yahoo",
                    "quote_summary",
                    "ok",
                    start.elapsed().as_secs_f64(),
                );
                response
            }
            Err(err) => {
                record_external_latency(
                    "yahoo",
                    "quote_summary",
                    "error",
                    start.elapsed().as_secs_f64(),
                );
                return Err(err);
            }
        };

        let info: ExchangeInfo = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;

        let timezone = info.timezone.clone();
        let symbol_info = info
            .symbols
            .into_iter()
            .find(|s| s.symbol == symbol)
            .ok_or_else(|| DataError::SymbolNotFound(symbol.to_string()))?;

        Ok((symbol_info, timezone))
    }

    #[tracing::instrument(
        skip(self),
        fields(symbol = %symbol, start_time = start_time, end_time = end_time)
    )]
    async fn fetch_yahoo_events(
        &self,
        symbol: &str,
        start_time: i64,
        end_time: i64,
    ) -> Result<YahooEvents, DataError> {
        let yahoo_symbol = yahoo_symbol(symbol);
        let (start_sec, end_sec) = normalize_time_range(start_time, end_time);
        let url = format!(
            "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval=1d&events=div%2Csplits&includeAdjustedClose=true&period1={}&period2={}",
            yahoo_symbol, start_sec, end_sec
        );
        let start = Instant::now();
        let response = self.inner.client.get(&url).send().await.map_err(|e| {
            record_external_latency("yahoo", "events", "error", start.elapsed().as_secs_f64());
            DataError::FetchError(e.to_string())
        })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("yahoo", "events", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("yahoo", "events", "ok", elapsed);
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        let mut dividends = Vec::new();
        let mut splits = Vec::new();
        if let Some(events) = payload
            .get("chart")
            .and_then(|v| v.get("result"))
            .and_then(|v| v.get(0))
            .and_then(|v| v.get("events"))
        {
            if let Some(divs) = events.get("dividends").and_then(|v| v.as_object()) {
                for entry in divs.values() {
                    let date = entry.get("date").and_then(|v| v.as_i64()).unwrap_or(0);
                    let amount = entry.get("amount").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    dividends.push(DividendData {
                        ex_date: date.saturating_mul(1000),
                        pay_date: None,
                        amount,
                        currency: String::new(),
                    });
                }
            }
            if let Some(splits_map) = events.get("splits").and_then(|v| v.as_object()) {
                for entry in splits_map.values() {
                    let date = entry.get("date").and_then(|v| v.as_i64()).unwrap_or(0);
                    let numerator = entry
                        .get("numerator")
                        .and_then(|v| v.as_f64())
                        .unwrap_or(1.0);
                    let denominator = entry
                        .get("denominator")
                        .and_then(|v| v.as_f64())
                        .unwrap_or(1.0);
                    splits.push(SplitData {
                        date: date.saturating_mul(1000),
                        numerator,
                        denominator,
                    });
                }
            }
        }
        Ok(YahooEvents { dividends, splits })
    }

    #[tracing::instrument(
        skip(self),
        fields(symbol = %symbol, start_time = start_time, end_time = end_time)
    )]
    async fn fetch_yahoo_earnings(
        &self,
        symbol: &str,
        start_time: i64,
        end_time: i64,
    ) -> Result<Vec<EarningsData>, DataError> {
        let yahoo_symbol = yahoo_symbol(symbol);
        let url = format!(
            "https://query1.finance.yahoo.com/v10/finance/quoteSummary/{}?modules=earningsHistory",
            yahoo_symbol
        );
        let start = Instant::now();
        let response = self.inner.client.get(&url).send().await.map_err(|e| {
            record_external_latency(
                "yahoo",
                "earnings_history",
                "error",
                start.elapsed().as_secs_f64(),
            );
            DataError::FetchError(e.to_string())
        })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("yahoo", "earnings_history", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("yahoo", "earnings_history", "ok", elapsed);
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        let mut results = Vec::new();
        if let Some(history) = payload
            .get("quoteSummary")
            .and_then(|v| v.get("result"))
            .and_then(|v| v.get(0))
            .and_then(|v| v.get("earningsHistory"))
            .and_then(|v| v.get("history"))
            .and_then(|v| v.as_array())
        {
            for entry in history {
                let quarter = entry
                    .get("quarter")
                    .and_then(|v| v.get("raw"))
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0)
                    .saturating_mul(1000);
                if !time_in_range(quarter, start_time, end_time) {
                    continue;
                }
                let actual = entry
                    .get("epsActual")
                    .and_then(|v| v.get("raw"))
                    .and_then(|v| v.as_f64());
                let estimate = entry
                    .get("epsEstimate")
                    .and_then(|v| v.get("raw"))
                    .and_then(|v| v.as_f64());
                let revenue = entry
                    .get("revenue")
                    .and_then(|v| v.get("raw"))
                    .and_then(|v| v.as_f64());
                results.push(EarningsData {
                    report_date: quarter,
                    actual,
                    estimate,
                    standardized: None,
                    revenue,
                    period_end_time: None,
                });
            }
        }
        Ok(results)
    }

    #[tracing::instrument(
        skip(self),
        fields(symbol = %symbol, financial_id = %financial_id, period = %period)
    )]
    async fn fetch_yahoo_financial(
        &self,
        symbol: &str,
        financial_id: &str,
        period: &str,
    ) -> Result<Vec<FinancialData>, DataError> {
        let yahoo_symbol = yahoo_symbol(symbol);
        let period_upper = period.trim().to_uppercase();
        let modules = if period_upper == "FQ" {
            "incomeStatementHistoryQuarterly,balanceSheetHistoryQuarterly,cashflowStatementHistoryQuarterly,price,financialData"
        } else {
            "incomeStatementHistory,balanceSheetHistory,cashflowStatementHistory,price,financialData"
        };
        let url = format!(
            "https://query1.finance.yahoo.com/v10/finance/quoteSummary/{}?modules={}",
            yahoo_symbol, modules
        );
        let start = Instant::now();
        let response = self.inner.client.get(&url).send().await.map_err(|e| {
            record_external_latency(
                "yahoo",
                "financials",
                "error",
                start.elapsed().as_secs_f64(),
            );
            DataError::FetchError(e.to_string())
        })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("yahoo", "financials", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("yahoo", "financials", "ok", elapsed);
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        let data = payload
            .get("quoteSummary")
            .and_then(|v| v.get("result"))
            .and_then(|v| v.get(0))
            .ok_or_else(|| DataError::ParseError("Missing quoteSummary data".to_string()))?;
        let currency = data
            .get("price")
            .and_then(|v| v.get("currency"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let mut series_map: HashMap<String, Vec<FinancialData>> = HashMap::new();
        collect_financial_section(
            data.get("incomeStatementHistory")
                .and_then(|v| v.get("incomeStatementHistory")),
            &currency,
            &mut series_map,
        );
        collect_financial_section(
            data.get("incomeStatementHistoryQuarterly")
                .and_then(|v| v.get("incomeStatementHistory")),
            &currency,
            &mut series_map,
        );
        collect_financial_section(
            data.get("balanceSheetHistory")
                .and_then(|v| v.get("balanceSheetStatements")),
            &currency,
            &mut series_map,
        );
        collect_financial_section(
            data.get("balanceSheetHistoryQuarterly")
                .and_then(|v| v.get("balanceSheetStatements")),
            &currency,
            &mut series_map,
        );
        collect_financial_section(
            data.get("cashflowStatementHistory")
                .and_then(|v| v.get("cashflowStatements")),
            &currency,
            &mut series_map,
        );
        collect_financial_section(
            data.get("cashflowStatementHistoryQuarterly")
                .and_then(|v| v.get("cashflowStatements")),
            &currency,
            &mut series_map,
        );
        if let Some(financial_data) = data.get("financialData") {
            collect_financial_point(financial_data, &currency, &mut series_map);
        }

        let key = normalize_financial_id(financial_id);
        let mut out = series_map.remove(&key).unwrap_or_default();
        out.sort_by_key(|item| item.period_end);
        Ok(out)
    }

    #[tracing::instrument(skip(self), fields(country_code = %country_code, field = %field))]
    async fn fetch_fred_series(
        &self,
        country_code: &str,
        field: &str,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let series_id = fred_series_id(country_code, field)?;
        let end_date = Utc::now().date_naive();
        let start_date = end_date.with_year(end_date.year() - 10).unwrap_or(end_date);
        let url = format!(
            "https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}&cosd={}&coed={}",
            start_date.format("%Y-%m-%d"),
            end_date.format("%Y-%m-%d")
        );
        let start = Instant::now();
        let response = self.inner.client.get(&url).send().await.map_err(|e| {
            record_external_latency("fred", "series", "error", start.elapsed().as_secs_f64());
            DataError::FetchError(e.to_string())
        })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("fred", "series", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("fred", "series", "ok", elapsed);
        let body = response
            .text()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        Ok(parse_fred_csv(&body))
    }

    #[tracing::instrument(skip(self), fields(ticker = %ticker, index = index))]
    async fn fetch_quandl_series(
        &self,
        ticker: &str,
        index: i64,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let api_key = std::env::var("NASDAQ_DATA_LINK_API_KEY")
            .or_else(|_| std::env::var("QUANDL_API_KEY"))
            .ok();
        let mut url =
            format!("https://data.nasdaq.com/api/v3/datasets/{ticker}.json?order=asc&limit=10000");
        if let Some(key) = api_key {
            url.push_str(&format!("&api_key={}", key));
        }
        let start = Instant::now();
        let response = self.inner.client.get(&url).send().await.map_err(|e| {
            record_external_latency("quandl", "dataset", "error", start.elapsed().as_secs_f64());
            DataError::FetchError(e.to_string())
        })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("quandl", "dataset", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("quandl", "dataset", "ok", elapsed);
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        Ok(parse_quandl_dataset(&payload, index))
    }

    #[tracing::instrument(skip(self), fields(from = %from, to = %to))]
    async fn fetch_currency_rates(
        &self,
        from: &str,
        to: &str,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let end_date = Utc::now().date_naive();
        let start_date = end_date
            .checked_sub_signed(Duration::days(365))
            .unwrap_or(end_date);
        let url = format!(
            "https://api.exchangerate.host/timeseries?start_date={}&end_date={}&base={}&symbols={}",
            start_date.format("%Y-%m-%d"),
            end_date.format("%Y-%m-%d"),
            from.to_uppercase(),
            to.to_uppercase()
        );
        let start = Instant::now();
        let response = self.inner.client.get(&url).send().await.map_err(|e| {
            record_external_latency(
                "exchangerate",
                "timeseries",
                "error",
                start.elapsed().as_secs_f64(),
            );
            DataError::FetchError(e.to_string())
        })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("exchangerate", "timeseries", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("exchangerate", "timeseries", "ok", elapsed);
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        Ok(parse_exchange_rates(&payload))
    }

    async fn load_seed_bars(&self, source: &str, symbol: &str) -> Result<Vec<Bar>, DataError> {
        let mut path = std::path::PathBuf::from("data");
        path.push("seed");
        if source.starts_with("file:") {
            let raw = source.trim_start_matches("file:");
            path = std::path::PathBuf::from(raw);
        } else if source.ends_with(".csv") {
            path = std::path::PathBuf::from(source);
        } else {
            path.push(source);
            path.push(format!("{symbol}.csv"));
        }
        let content =
            std::fs::read_to_string(&path).map_err(|e| DataError::InvalidRequest(e.to_string()))?;
        Ok(parse_seed_csv(&content))
    }
}

impl Default for DataProvider {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Debug, Deserialize)]
struct CachedBarsFile {
    #[serde(default)]
    symbol: Option<String>,
    #[serde(default)]
    timeframe: Option<String>,
    bars: Vec<FileCachedBar>,
}

#[derive(Debug, Deserialize)]
struct FileCachedBar {
    time: i64,
    #[serde(default)]
    open: Option<f64>,
    #[serde(default, rename = "o")]
    open_short: Option<f64>,
    #[serde(default)]
    high: Option<f64>,
    #[serde(default, rename = "h")]
    high_short: Option<f64>,
    #[serde(default)]
    low: Option<f64>,
    #[serde(default, rename = "l")]
    low_short: Option<f64>,
    #[serde(default)]
    close: Option<f64>,
    #[serde(default, rename = "c")]
    close_short: Option<f64>,
    #[serde(default)]
    volume: Option<f64>,
    #[serde(default, rename = "v")]
    volume_short: Option<f64>,
    #[serde(default, rename = "close_time")]
    close_time: Option<i64>,
}

impl FileCachedBar {
    fn to_bar(self) -> Option<Bar> {
        let open = self.open.or(self.open_short)?;
        let high = self.high.or(self.high_short)?;
        let low = self.low.or(self.low_short)?;
        let close = self.close.or(self.close_short)?;
        let volume = self.volume.or(self.volume_short)?;
        Some(Bar {
            time: self.time,
            open,
            high,
            low,
            close,
            volume,
            close_time: self.close_time,
        })
    }
}

fn cache_root() -> Option<PathBuf> {
    if let Ok(raw) = std::env::var("PINE_CACHE_DIR") {
        let path = PathBuf::from(raw);
        if path.is_dir() {
            return Some(path);
        }
    }
    let mut current = std::env::current_dir().ok()?;
    for _ in 0..6 {
        let candidate = current.join("pine-test").join("data").join("cache");
        if candidate.is_dir() {
            return Some(candidate);
        }
        if !current.pop() {
            break;
        }
    }
    None
}

fn timeframe_candidates(timeframe: &str) -> Vec<String> {
    let trimmed = timeframe.trim().to_lowercase();
    if trimmed.is_empty() {
        return Vec::new();
    }
    let mut out = vec![trimmed.clone()];
    if let Some(stripped) = trimmed.strip_suffix('m') {
        out.push(stripped.to_string());
    }
    if let Some(stripped) = trimmed.strip_suffix('h') {
        if let Ok(hours) = stripped.parse::<u64>() {
            out.push((hours * 60).to_string());
        }
    }
    out.sort();
    out.dedup();
    out
}

fn pick_cached_file(cache_root: &Path, symbol: &str, timeframe: &str) -> Option<PathBuf> {
    let symbol = normalize_external_symbol(symbol).to_lowercase();
    let candidates = timeframe_candidates(timeframe);
    if candidates.is_empty() {
        return None;
    }

    let mut best: Option<(usize, usize, PathBuf)> = None;
    let entries = std::fs::read_dir(cache_root).ok()?;

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(file_name) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        if !file_name.ends_with(".json") {
            continue;
        }
        let file_lower = file_name.to_lowercase();
        if !file_lower.starts_with(&symbol) {
            continue;
        }
        let mut matched = None;
        for candidate in &candidates {
            let exact = format!("{}_{}.json", symbol, candidate);
            if file_lower == exact {
                matched = Some(0);
                break;
            }
            if file_lower.contains(&format!("_{}", candidate)) {
                matched = Some(1);
            }
        }
        let Some(priority) = matched else {
            continue;
        };
        let len = file_lower.len();
        let replace = match best {
            None => true,
            Some((best_priority, best_len, _)) => {
                priority < best_priority || (priority == best_priority && len < best_len)
            }
        };
        if replace {
            best = Some((priority, len, path));
        }
    }

    best.map(|(_, _, path)| path)
}

fn load_cached_symbols() -> Option<Vec<String>> {
    let cache_root = cache_root()?;
    let entries = std::fs::read_dir(cache_root).ok()?;
    let mut symbols = HashSet::new();

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(file_name) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        if !file_name.ends_with(".json") {
            continue;
        }
        let stem = file_name.trim_end_matches(".json");
        let symbol = stem.split('_').next().unwrap_or("");
        if symbol.is_empty() {
            continue;
        }
        let normalized = normalize_external_symbol(symbol).to_uppercase();
        if !normalized.is_empty() {
            symbols.insert(normalized);
        }
    }

    if symbols.is_empty() {
        return None;
    }

    let mut list: Vec<String> = symbols.into_iter().collect();
    list.sort();
    Some(list)
}

/// Binance kline response format
#[derive(Debug)]
struct BinanceKline {
    open_time: i64,
    close_time: i64,
    open: String,
    high: String,
    low: String,
    close: String,
    volume: String,
}

// Custom deserializer for Binance array format
impl<'de> Deserialize<'de> for BinanceKline {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: serde::Deserializer<'de>,
    {
        let arr: Vec<serde_json::Value> = Vec::deserialize(deserializer)?;
        if arr.len() < 7 {
            return Err(serde::de::Error::custom("Invalid kline format"));
        }

        Ok(BinanceKline {
            open_time: arr[0].as_i64().unwrap_or(0),
            close_time: arr[6].as_i64().unwrap_or(0),
            open: arr[1].as_str().unwrap_or("0").to_string(),
            high: arr[2].as_str().unwrap_or("0").to_string(),
            low: arr[3].as_str().unwrap_or("0").to_string(),
            close: arr[4].as_str().unwrap_or("0").to_string(),
            volume: arr[5].as_str().unwrap_or("0").to_string(),
        })
    }
}

/// Exchange info response
#[derive(Debug, Deserialize)]
struct ExchangeInfo {
    #[serde(default)]
    timezone: Option<String>,
    symbols: Vec<SymbolInfo>,
}

#[derive(Debug, Deserialize)]
struct BinanceTicker24h {
    symbol: String,
    #[serde(rename = "openPrice")]
    open_price: String,
    #[serde(rename = "highPrice")]
    high_price: String,
    #[serde(rename = "lowPrice")]
    low_price: String,
    #[serde(rename = "lastPrice")]
    last_price: String,
    #[serde(rename = "priceChangePercent")]
    price_change_percent: String,
    #[serde(rename = "quoteVolume")]
    quote_volume: String,
}

#[derive(Debug, Deserialize)]
struct BinanceBookTicker {
    symbol: String,
    #[serde(rename = "bidPrice")]
    bid_price: String,
    #[serde(rename = "askPrice")]
    ask_price: String,
}

/// Symbol info
#[derive(Debug, Deserialize)]
struct SymbolInfo {
    symbol: String,
    #[serde(default)]
    status: Option<String>,
    #[serde(default, rename = "isSpotTradingAllowed")]
    is_spot_trading_allowed: Option<bool>,
    #[serde(default)]
    permissions: Vec<String>,
    #[serde(default, rename = "baseAsset")]
    base_asset: Option<String>,
    #[serde(default, rename = "quoteAsset")]
    quote_asset: Option<String>,
    #[serde(default)]
    filters: Vec<SymbolFilter>,
}

impl SymbolInfo {
    fn is_spot_tradeable(&self) -> bool {
        let status_ok = self
            .status
            .as_deref()
            .map(|status| status.eq_ignore_ascii_case("TRADING"))
            .unwrap_or(true);
        if !status_ok {
            return false;
        }

        let mut spot_allowed = self.is_spot_trading_allowed.unwrap_or(true);
        if !self.permissions.is_empty() {
            let has_spot = self
                .permissions
                .iter()
                .any(|permission| permission.eq_ignore_ascii_case("SPOT"));
            spot_allowed = spot_allowed && has_spot;
        }
        spot_allowed
    }

    fn metadata(&self, exchange_timezone: Option<&str>) -> SymbolMetadata {
        let mut meta = SymbolMetadata::default();
        meta.basecurrency = self.base_asset.clone();
        meta.currency = self.quote_asset.clone();
        meta.timezone = exchange_timezone.map(str::to_string);

        if let Some(tick_size) = self.tick_size() {
            if let Some(info) = SymbolMetadata::from_tick_size(tick_size) {
                meta.mintick = info.mintick;
                meta.minmove = info.minmove;
                meta.pricescale = info.pricescale;
            }
        }
        if let Some((min_qty, max_qty, step)) = self.lot_size() {
            meta.min_qty = min_qty;
            meta.max_qty = max_qty;
            meta.qty_step = step;
        }
        if let Some(min_notional) = self.min_notional() {
            meta.min_notional = Some(min_notional);
        }

        meta
    }

    fn tick_size(&self) -> Option<&str> {
        self.filters.iter().find_map(|filter| match filter {
            SymbolFilter::PriceFilter { tick_size } => Some(tick_size.as_str()),
            SymbolFilter::LotSize { .. }
            | SymbolFilter::MinNotional { .. }
            | SymbolFilter::Notional { .. }
            | SymbolFilter::Unknown => None,
        })
    }

    fn lot_size(&self) -> Option<(Option<f64>, Option<f64>, Option<f64>)> {
        self.filters.iter().find_map(|filter| match filter {
            SymbolFilter::LotSize {
                min_qty,
                max_qty,
                step_size,
            } => {
                let min = min_qty.parse::<f64>().ok();
                let max = max_qty.parse::<f64>().ok();
                let step = step_size.parse::<f64>().ok();
                Some((min, max, step))
            }
            SymbolFilter::PriceFilter { .. }
            | SymbolFilter::MinNotional { .. }
            | SymbolFilter::Notional { .. }
            | SymbolFilter::Unknown => None,
        })
    }

    fn min_notional(&self) -> Option<f64> {
        self.filters.iter().find_map(|filter| match filter {
            SymbolFilter::MinNotional { min_notional } => min_notional.parse::<f64>().ok(),
            SymbolFilter::Notional { min_notional } => min_notional.parse::<f64>().ok(),
            SymbolFilter::PriceFilter { .. }
            | SymbolFilter::LotSize { .. }
            | SymbolFilter::Unknown => None,
        })
    }
}

/// Symbol metadata (subset of syminfo.*)
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct SymbolMetadata {
    pub mintick: Option<f64>,
    pub minmove: Option<i64>,
    pub pricescale: Option<i64>,
    pub min_qty: Option<f64>,
    pub max_qty: Option<f64>,
    pub qty_step: Option<f64>,
    pub min_notional: Option<f64>,
    pub basecurrency: Option<String>,
    pub currency: Option<String>,
    pub timezone: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SymbolMarketStat {
    pub symbol: String,
    pub open_price: Option<f64>,
    pub high_price: Option<f64>,
    pub low_price: Option<f64>,
    pub last_price: Option<f64>,
    pub price_change_percent: Option<f64>,
    pub quote_volume: Option<f64>,
    pub volatility_percent: Option<f64>,
    pub bid_price: Option<f64>,
    pub ask_price: Option<f64>,
    pub spread_percent: Option<f64>,
    pub tick_size: Option<f64>,
    pub min_notional: Option<f64>,
}

impl SymbolMarketStat {
    fn from_sources(
        value: BinanceTicker24h,
        book_ticker: Option<&BinanceBookTicker>,
        metadata: Option<&SymbolMetadata>,
    ) -> Self {
        let open_price = value.open_price.parse::<f64>().ok();
        let high_price = value.high_price.parse::<f64>().ok();
        let low_price = value.low_price.parse::<f64>().ok();
        let last_price = value.last_price.parse::<f64>().ok();
        let price_change_percent = value.price_change_percent.parse::<f64>().ok();
        let quote_volume = value.quote_volume.parse::<f64>().ok();
        let bid_price = book_ticker.and_then(|item| item.bid_price.parse::<f64>().ok());
        let ask_price = book_ticker.and_then(|item| item.ask_price.parse::<f64>().ok());
        let volatility_percent = match (open_price, high_price, low_price) {
            (Some(open), Some(high), Some(low)) if open > 0.0 => {
                Some(((high - low) / open) * 100.0)
            }
            _ => None,
        };
        let spread_percent = match (bid_price, ask_price) {
            (Some(bid), Some(ask)) if bid > 0.0 && ask > 0.0 => {
                let mid = (bid + ask) / 2.0;
                if mid > 0.0 {
                    Some(((ask - bid) / mid) * 100.0)
                } else {
                    None
                }
            }
            _ => None,
        };
        let tick_size = metadata.and_then(|item| item.mintick);
        let min_notional = metadata.and_then(|item| item.min_notional);

        Self {
            symbol: value.symbol,
            open_price,
            high_price,
            low_price,
            last_price,
            price_change_percent,
            quote_volume,
            volatility_percent,
            bid_price,
            ask_price,
            spread_percent,
            tick_size,
            min_notional,
        }
    }
}

impl SymbolMetadata {
    const MAX_DECIMALS: usize = 8;

    fn decimals_from_value(value: f64) -> usize {
        if !value.is_finite() {
            return 0;
        }
        let fixed = format!("{value:.8}");
        let trimmed = fixed.trim_end_matches('0').trim_end_matches('.');
        if let Some(dot) = trimmed.find('.') {
            trimmed.len().saturating_sub(dot + 1)
        } else {
            0
        }
    }

    fn from_mintick_value(mintick: f64) -> Option<Self> {
        if !mintick.is_finite() || mintick <= 0.0 {
            return None;
        }
        let fixed = format!("{mintick:.8}");
        let trimmed = fixed.trim_end_matches('0').trim_end_matches('.');
        let (minmove, pricescale) = if let Some((_, frac)) = trimmed.split_once('.') {
            if frac.is_empty() {
                (mintick.round().max(1.0) as i64, 1)
            } else {
                let digits = frac.len().min(Self::MAX_DECIMALS);
                let pricescale = 10_i64.pow(digits as u32);
                let minmove = (mintick * pricescale as f64).round() as i64;
                (minmove.max(1), pricescale.max(1))
            }
        } else {
            (mintick.round().max(1.0) as i64, 1)
        };

        Some(SymbolMetadata {
            mintick: Some(mintick),
            minmove: Some(minmove),
            pricescale: Some(pricescale),
            min_qty: None,
            max_qty: None,
            qty_step: None,
            min_notional: None,
            basecurrency: None,
            currency: None,
            timezone: None,
        })
    }

    fn infer_mintick_from_values(values: &[f64]) -> Option<f64> {
        if values.is_empty() {
            return None;
        }
        let mut max_decimals = 0usize;
        let mut numeric = Vec::new();
        for value in values {
            if !value.is_finite() {
                continue;
            }
            numeric.push(*value);
            max_decimals = max_decimals.max(Self::decimals_from_value(*value));
        }
        if numeric.is_empty() {
            return None;
        }
        let decimals = max_decimals.min(Self::MAX_DECIMALS) as i32;
        let scale = 10_f64.powi(decimals);
        if !scale.is_finite() || scale <= 0.0 {
            return None;
        }
        let mut scaled: Vec<i64> = numeric
            .into_iter()
            .map(|value| (value * scale).round() as i64)
            .collect();
        scaled.sort_unstable();
        scaled.dedup();
        if scaled.len() < 2 {
            return Some(1.0 / scale);
        }
        let mut min_diff = i64::MAX;
        for window in scaled.windows(2) {
            let diff = window[1] - window[0];
            if diff > 0 && diff < min_diff {
                min_diff = diff;
            }
        }
        if min_diff == i64::MAX || min_diff <= 0 {
            return Some(1.0 / scale);
        }
        Some(min_diff as f64 / scale)
    }

    fn from_tick_size(tick_size: &str) -> Option<Self> {
        let trimmed = tick_size.trim();
        let mintick = trimmed.parse::<f64>().ok()?;
        if mintick <= 0.0 {
            return None;
        }

        let (minmove, pricescale) = if let Some((_, frac)) = trimmed.split_once('.') {
            let trimmed_frac = frac.trim_end_matches('0');
            if trimmed_frac.is_empty() {
                (mintick.round().max(1.0) as i64, 1)
            } else {
                let digits = trimmed_frac.len();
                let pricescale = 10_i64.pow(digits as u32);
                let minmove = (mintick * pricescale as f64).round() as i64;
                (minmove.max(1), pricescale.max(1))
            }
        } else {
            (mintick.round().max(1.0) as i64, 1)
        };

        Some(SymbolMetadata {
            mintick: Some(mintick),
            minmove: Some(minmove),
            pricescale: Some(pricescale),
            min_qty: None,
            max_qty: None,
            qty_step: None,
            min_notional: None,
            basecurrency: None,
            currency: None,
            timezone: None,
        })
    }

    pub fn infer_from_bars(bars: &[Bar]) -> Option<Self> {
        if bars.is_empty() {
            return None;
        }
        let mut values = Vec::with_capacity(bars.len() * 4);
        for bar in bars {
            values.push(bar.open);
            values.push(bar.high);
            values.push(bar.low);
            values.push(bar.close);
        }
        let mintick = Self::infer_mintick_from_values(&values)?;
        Self::from_mintick_value(mintick)
    }

    pub fn infer_from_bar_data(bars: &[BarData]) -> Option<Self> {
        if bars.is_empty() {
            return None;
        }
        let mut values = Vec::with_capacity(bars.len() * 4);
        for bar in bars {
            values.push(bar.open);
            values.push(bar.high);
            values.push(bar.low);
            values.push(bar.close);
        }
        let mintick = Self::infer_mintick_from_values(&values)?;
        Self::from_mintick_value(mintick)
    }

    pub fn merge_missing(&mut self, mut other: SymbolMetadata) {
        macro_rules! merge_field {
            ($field:ident) => {
                if self.$field.is_none() {
                    self.$field = other.$field.take();
                }
            };
        }

        merge_field!(mintick);
        merge_field!(minmove);
        merge_field!(pricescale);
        merge_field!(min_qty);
        merge_field!(max_qty);
        merge_field!(qty_step);
        merge_field!(min_notional);
        merge_field!(basecurrency);
        merge_field!(currency);
        merge_field!(timezone);
    }
}

/// Symbol filter (subset)
#[derive(Debug, Deserialize)]
#[serde(tag = "filterType")]
enum SymbolFilter {
    #[serde(rename = "PRICE_FILTER")]
    PriceFilter {
        #[serde(rename = "tickSize")]
        tick_size: String,
    },
    #[serde(rename = "LOT_SIZE")]
    LotSize {
        #[serde(rename = "minQty")]
        min_qty: String,
        #[serde(rename = "maxQty")]
        max_qty: String,
        #[serde(rename = "stepSize")]
        step_size: String,
    },
    #[serde(rename = "MIN_NOTIONAL")]
    MinNotional {
        #[serde(rename = "minNotional")]
        min_notional: String,
    },
    #[serde(rename = "NOTIONAL")]
    Notional {
        #[serde(rename = "minNotional")]
        min_notional: String,
    },
    #[serde(other)]
    Unknown,
}

#[derive(Debug, Deserialize)]
struct BinanceAggTrade {
    #[serde(rename = "a")]
    agg_id: i64,
    #[serde(rename = "p")]
    price: String,
    #[serde(rename = "q")]
    qty: String,
    #[serde(rename = "T")]
    time: i64,
}

#[derive(Debug, Clone)]
struct AggTrade {
    agg_id: i64,
    time: i64,
    price: f64,
    qty: f64,
}

impl AggTrade {
    fn to_tick(&self) -> MarketTick {
        MarketTick {
            time: self.time,
            price: self.price,
            volume: self.qty,
        }
    }
}

/// Data provider errors
#[derive(Debug, thiserror::Error)]
pub enum DataError {
    #[error("Failed to fetch data: {0}")]
    FetchError(String),

    #[error("API error: status={status}, message={message}")]
    ApiError { status: u16, message: String },

    #[error("Failed to parse response: {0}")]
    ParseError(String),

    #[error("Symbol not found: {0}")]
    SymbolNotFound(String),

    #[error("Provider not configured: {0}")]
    NotConfigured(String),

    #[error("Invalid request: {0}")]
    InvalidRequest(String),

    #[error("Invalid timeframe: {0}")]
    InvalidTimeframe(String),
}

/// OHLCV response for API
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OhlcvResponse {
    pub symbol: String,
    pub timeframe: String,
    pub bars: Vec<BarData>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub syminfo: Option<Syminfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MarketTick {
    pub time: i64,
    pub price: f64,
    pub volume: f64,
}

/// Bar data for API response
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BarData {
    pub time: i64,
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub close: f64,
    pub volume: f64,
}

fn parse_tick_count(raw: &str) -> Option<u64> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let upper = trimmed.to_uppercase();
    if !upper.ends_with('T') {
        return None;
    }
    let number = &upper[..upper.len().saturating_sub(1)];
    if number.is_empty() {
        return Some(1);
    }
    let ticks = number.parse::<u64>().ok()?;
    if ticks == 0 {
        return None;
    }
    Some(ticks)
}

fn build_tick_bars(trades: &[AggTrade], ticks_per_bar: u64, limit: Option<u32>) -> Vec<Bar> {
    let mut bars = Vec::new();
    let mut open = 0.0;
    let mut high = 0.0;
    let mut low = 0.0;
    let mut close = 0.0;
    let mut volume = 0.0;
    let mut bar_time = 0;
    let mut bar_close_time = 0;
    let mut ticks_in_bar = 0u64;

    for trade in trades {
        let price = trade.price;
        let qty = trade.qty;
        if ticks_in_bar == 0 {
            bar_time = trade.time;
            bar_close_time = trade.time;
            open = price;
            high = price;
            low = price;
            close = price;
            volume = 0.0;
        } else {
            high = high.max(price);
            low = low.min(price);
            close = price;
            bar_close_time = trade.time;
        }
        volume += qty;
        ticks_in_bar += 1;

        if ticks_in_bar >= ticks_per_bar {
            bars.push(Bar {
                time: bar_time,
                open,
                high,
                low,
                close,
                close_time: Some(bar_close_time),
                volume,
            });
            ticks_in_bar = 0;
            if let Some(limit) = limit {
                if bars.len() >= limit as usize {
                    break;
                }
            }
        }
    }

    if ticks_in_bar > 0 && limit.map(|lim| bars.len() < lim as usize).unwrap_or(true) {
        bars.push(Bar {
            time: bar_time,
            open,
            high,
            low,
            close,
            close_time: Some(bar_close_time),
            volume,
        });
    }

    bars
}

struct YahooEvents {
    dividends: Vec<DividendData>,
    splits: Vec<SplitData>,
}

fn normalize_time_range(start_time: i64, end_time: i64) -> (i64, i64) {
    let now_sec = Utc::now().timestamp();
    let mut start_sec = if start_time > 0 {
        start_time / 1000
    } else {
        now_sec.saturating_sub(10 * 365 * 86_400)
    };
    let mut end_sec = if end_time > 0 {
        end_time / 1000
    } else {
        now_sec
    };
    if start_sec >= end_sec {
        std::mem::swap(&mut start_sec, &mut end_sec);
    }
    (start_sec, end_sec.max(start_sec + 1))
}

fn time_in_range(value: i64, start_time: i64, end_time: i64) -> bool {
    if start_time > 0 && value < start_time {
        return false;
    }
    if end_time > 0 && value > end_time {
        return false;
    }
    true
}

fn yahoo_symbol(raw: &str) -> String {
    let symbol = normalize_external_symbol(raw).to_uppercase();
    if symbol.contains('-') || symbol.ends_with("=X") {
        return symbol;
    }
    if symbol.len() == 6 && symbol.chars().all(|c| c.is_ascii_alphabetic()) {
        return format!("{symbol}=X");
    }
    for quote in ["USDT", "USDC", "BUSD", "USD"] {
        if symbol.ends_with(quote) && symbol.len() > quote.len() {
            let base = &symbol[..symbol.len() - quote.len()];
            let mapped_quote = if quote == "USD" { "USD" } else { "USD" };
            return format!("{base}-{mapped_quote}");
        }
    }
    symbol
}

fn normalize_external_symbol(raw: &str) -> String {
    let mut value = raw.trim();
    for ch in ['#', '$', '^', '~', '@'] {
        if let Some(idx) = value.find(ch) {
            value = &value[..idx];
            break;
        }
    }
    if let Some((_exchange, symbol)) = value.split_once(':') {
        return symbol.to_string();
    }
    value.to_string()
}

fn normalize_financial_id(raw: &str) -> String {
    raw.chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() {
                ch.to_ascii_uppercase()
            } else {
                '_'
            }
        })
        .collect()
}

fn collect_financial_section(
    section: Option<&serde_json::Value>,
    currency: &str,
    out: &mut HashMap<String, Vec<FinancialData>>,
) {
    let Some(entries) = section.and_then(|v| v.as_array()) else {
        return;
    };
    for entry in entries {
        let end_date = entry
            .get("endDate")
            .and_then(|v| v.get("raw"))
            .and_then(|v| v.as_i64())
            .unwrap_or(0)
            .saturating_mul(1000);
        let Some(obj) = entry.as_object() else {
            continue;
        };
        for (key, value) in obj {
            if key == "endDate" {
                continue;
            }
            let Some(number) = extract_raw_number(value) else {
                continue;
            };
            let field_id = camel_to_upper_snake(key);
            out.entry(field_id).or_default().push(FinancialData {
                period_end: end_date,
                value: number,
                currency: currency.to_string(),
            });
        }
    }
}

fn collect_financial_point(
    section: &serde_json::Value,
    currency: &str,
    out: &mut HashMap<String, Vec<FinancialData>>,
) {
    let Some(obj) = section.as_object() else {
        return;
    };
    let period_end = Utc::now().timestamp_millis();
    for (key, value) in obj {
        let Some(number) = extract_raw_number(value) else {
            continue;
        };
        let field_id = camel_to_upper_snake(key);
        out.entry(field_id).or_default().push(FinancialData {
            period_end,
            value: number,
            currency: currency.to_string(),
        });
    }
}

fn extract_raw_number(value: &serde_json::Value) -> Option<f64> {
    if let Some(raw) = value.get("raw").and_then(|v| v.as_f64()) {
        return Some(raw);
    }
    if let Some(raw) = value.as_f64() {
        return Some(raw);
    }
    None
}

fn camel_to_upper_snake(raw: &str) -> String {
    let mut out = String::new();
    for (idx, ch) in raw.chars().enumerate() {
        if ch.is_ascii_uppercase() && idx > 0 {
            out.push('_');
        }
        out.push(ch.to_ascii_uppercase());
    }
    out
}

fn fred_series_id(country_code: &str, field: &str) -> Result<String, DataError> {
    let field_upper = field.trim().to_uppercase();
    if field_upper.is_empty() {
        return Err(DataError::InvalidRequest(
            "Empty economic field".to_string(),
        ));
    }
    if let Some((_, series)) = field_upper.split_once(':') {
        return Ok(series.to_string());
    }
    let country_upper = country_code.trim().to_uppercase();
    let id = match (country_upper.as_str(), field_upper.as_str()) {
        ("US", "GDP") => "GDP",
        ("US", "CPI") => "CPIAUCSL",
        ("US", "UNEMPLOYMENT") => "UNRATE",
        ("US", "FEDFUNDS") => "FEDFUNDS",
        ("US", "INTEREST") => "FEDFUNDS",
        ("US", "INFLATION") => "CPIAUCSL",
        ("", series) => series,
        _ => field_upper.as_str(),
    };
    Ok(id.to_string())
}

fn parse_fred_csv(body: &str) -> Vec<TimeSeriesData> {
    let mut out = Vec::new();
    for (idx, line) in body.lines().enumerate() {
        if idx == 0 {
            continue;
        }
        let mut parts = line.split(',');
        let date_str = match parts.next() {
            Some(value) => value.trim(),
            None => continue,
        };
        let value_str = match parts.next() {
            Some(value) => value.trim(),
            None => continue,
        };
        if value_str == "." || value_str.is_empty() {
            continue;
        }
        let date = match NaiveDate::parse_from_str(date_str, "%Y-%m-%d") {
            Ok(date) => date,
            Err(_) => continue,
        };
        let value = match value_str.parse::<f64>() {
            Ok(value) => value,
            Err(_) => continue,
        };
        let time = NaiveDateTime::new(date, chrono::NaiveTime::from_hms_opt(0, 0, 0).unwrap())
            .and_utc()
            .timestamp_millis();
        out.push(TimeSeriesData { time, value });
    }
    out
}

fn parse_quandl_dataset(payload: &serde_json::Value, index: i64) -> Vec<TimeSeriesData> {
    let mut out = Vec::new();
    let data = payload
        .get("dataset")
        .and_then(|v| v.get("data"))
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let value_idx = if index < 0 { 1 } else { 1 + index as usize };
    for row in data {
        let Some(items) = row.as_array() else {
            continue;
        };
        if items.len() <= value_idx {
            continue;
        }
        let date_str = items.get(0).and_then(|v| v.as_str()).unwrap_or("");
        let date = match NaiveDate::parse_from_str(date_str, "%Y-%m-%d") {
            Ok(date) => date,
            Err(_) => continue,
        };
        let value = items.get(value_idx).and_then(|v| v.as_f64()).unwrap_or(0.0);
        let time = NaiveDateTime::new(date, chrono::NaiveTime::from_hms_opt(0, 0, 0).unwrap())
            .and_utc()
            .timestamp_millis();
        out.push(TimeSeriesData { time, value });
    }
    out
}

fn parse_exchange_rates(payload: &serde_json::Value) -> Vec<TimeSeriesData> {
    let mut out = Vec::new();
    let rates = payload.get("rates").and_then(|v| v.as_object());
    let Some(rates) = rates else {
        return out;
    };
    for (date_str, value_obj) in rates {
        let date = match NaiveDate::parse_from_str(date_str, "%Y-%m-%d") {
            Ok(date) => date,
            Err(_) => continue,
        };
        let value = value_obj
            .as_object()
            .and_then(|obj| obj.values().next())
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0);
        let time = NaiveDateTime::new(date, chrono::NaiveTime::from_hms_opt(0, 0, 0).unwrap())
            .and_utc()
            .timestamp_millis();
        out.push(TimeSeriesData { time, value });
    }
    out
}

fn parse_seed_csv(body: &str) -> Vec<Bar> {
    let mut out = Vec::new();
    for line in body.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.starts_with('#') {
            continue;
        }
        let parts: Vec<&str> = trimmed.split(',').map(|p| p.trim()).collect();
        if parts.len() < 6 {
            continue;
        }
        if parts[0].chars().any(|c| !c.is_ascii_digit()) && parts[0].len() > 4 {
            continue;
        }
        let time = parts[0].parse::<i64>().unwrap_or(0);
        let open = parts[1].parse::<f64>().unwrap_or(0.0);
        let high = parts[2].parse::<f64>().unwrap_or(0.0);
        let low = parts[3].parse::<f64>().unwrap_or(0.0);
        let close = parts[4].parse::<f64>().unwrap_or(0.0);
        let volume = parts[5].parse::<f64>().unwrap_or(0.0);
        out.push(Bar {
            time,
            open,
            high,
            low,
            close,
            close_time: None,
            volume,
        });
    }
    out
}

impl From<&Bar> for BarData {
    fn from(bar: &Bar) -> Self {
        Self {
            time: bar.time,
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
            volume: bar.volume,
        }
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
