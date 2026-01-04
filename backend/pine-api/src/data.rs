//! Real data provider - fetches from exchange APIs (NO MOCKS)

use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;

use pine_runtime::interpreter::Bar;
use serde::{Deserialize, Serialize};

/// Data provider for real market data
#[derive(Clone)]
pub struct DataProvider {
    inner: Arc<DataProviderInner>,
}

struct DataProviderInner {
    /// Cache for OHLCV data
    cache: RwLock<HashMap<String, Vec<Bar>>>,
    /// Cache for symbol metadata (symbol -> info)
    symbol_meta_cache: RwLock<HashMap<String, SymbolMetadata>>,
    /// HTTP client
    client: reqwest::Client,
}

impl DataProvider {
    /// Create new data provider
    pub fn new() -> Self {
        Self {
            inner: Arc::new(DataProviderInner {
                cache: RwLock::new(HashMap::new()),
                symbol_meta_cache: RwLock::new(HashMap::new()),
                client: reqwest::Client::new(),
            }),
        }
    }

    /// Get OHLCV data for symbol and timeframe
    /// Fetches from Binance API (real data, no mocks)
    pub async fn get_ohlcv(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Result<Vec<Bar>, DataError> {
        let cache_key = format!(
            "{}:{}:{:?}:{:?}:{:?}",
            symbol, timeframe, start_time, end_time, limit
        );

        // Check cache first
        {
            let cache = self.inner.cache.read().await;
            if let Some(bars) = cache.get(&cache_key) {
                return Ok(bars.clone());
            }
        }

        // Fetch from Binance
        let bars = self
            .fetch_binance_klines(symbol, timeframe, start_time, end_time, limit)
            .await?;

        // Store in cache
        {
            let mut cache = self.inner.cache.write().await;
            cache.insert(cache_key, bars.clone());
        }

        Ok(bars)
    }

    /// Fetch klines from Binance API
    async fn fetch_binance_klines(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Result<Vec<Bar>, DataError> {
        let mut url = format!(
            "https://api.binance.com/api/v3/klines?symbol={}&interval={}",
            symbol.to_uppercase(),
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

        let response = self
            .inner
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| DataError::FetchError(e.to_string()))?;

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
                volume,
            });
        }

        tracing::info!("Fetched {} bars for {}/{}", bars.len(), symbol, timeframe);

        Ok(bars)
    }

    /// Get available symbols
    pub async fn get_symbols(&self) -> Result<Vec<String>, DataError> {
        let url = "https://api.binance.com/api/v3/exchangeInfo";

        let response = self
            .inner
            .client
            .get(url)
            .send()
            .await
            .map_err(|e| DataError::FetchError(e.to_string()))?;

        let info: ExchangeInfo = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;

        Ok(info.symbols.into_iter().map(|s| s.symbol).collect())
    }

    /// Get symbol mintick (tick size) if available
    pub async fn get_symbol_mintick(&self, symbol: &str) -> Result<Option<f64>, DataError> {
        Ok(self.get_symbol_metadata(symbol).await?.mintick)
    }

    /// Get symbol metadata if available
    pub async fn get_symbol_metadata(&self, symbol: &str) -> Result<SymbolMetadata, DataError> {
        let key = symbol.to_uppercase();
        {
            let cache = self.inner.symbol_meta_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }

        let info = self.fetch_binance_symbol_info(&key).await?;
        let meta = info.metadata();

        let mut cache = self.inner.symbol_meta_cache.write().await;
        cache.insert(key, meta.clone());

        Ok(meta)
    }

    async fn fetch_binance_symbol_info(&self, symbol: &str) -> Result<SymbolInfo, DataError> {
        let url = format!(
            "https://api.binance.com/api/v3/exchangeInfo?symbol={}",
            symbol.to_uppercase()
        );

        let response = self
            .inner
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| DataError::FetchError(e.to_string()))?;

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }

        let info: ExchangeInfo = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;

        info.symbols
            .into_iter()
            .find(|s| s.symbol == symbol)
            .ok_or_else(|| DataError::SymbolNotFound(symbol.to_string()))
    }
}

impl Default for DataProvider {
    fn default() -> Self {
        Self::new()
    }
}

/// Binance kline response format
#[derive(Debug)]
struct BinanceKline {
    open_time: i64,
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
        if arr.len() < 6 {
            return Err(serde::de::Error::custom("Invalid kline format"));
        }

        Ok(BinanceKline {
            open_time: arr[0].as_i64().unwrap_or(0),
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
    symbols: Vec<SymbolInfo>,
}

/// Symbol info
#[derive(Debug, Deserialize)]
struct SymbolInfo {
    symbol: String,
    #[serde(default, rename = "baseAsset")]
    base_asset: Option<String>,
    #[serde(default, rename = "quoteAsset")]
    quote_asset: Option<String>,
    #[serde(default)]
    filters: Vec<SymbolFilter>,
}

impl SymbolInfo {
    fn metadata(&self) -> SymbolMetadata {
        let mut meta = SymbolMetadata::default();
        meta.basecurrency = self.base_asset.clone();
        meta.currency = self.quote_asset.clone();

        if let Some(tick_size) = self.tick_size() {
            if let Some(info) = SymbolMetadata::from_tick_size(tick_size) {
                meta.mintick = info.mintick;
                meta.minmove = info.minmove;
                meta.pricescale = info.pricescale;
            }
        }

        meta
    }

    fn tick_size(&self) -> Option<&str> {
        self.filters.iter().find_map(|filter| match filter {
            SymbolFilter::PriceFilter { tick_size } => Some(tick_size.as_str()),
            SymbolFilter::Unknown => None,
        })
    }
}

/// Symbol metadata (subset of syminfo.*)
#[derive(Debug, Clone, Default)]
pub struct SymbolMetadata {
    pub mintick: Option<f64>,
    pub minmove: Option<i64>,
    pub pricescale: Option<i64>,
    pub basecurrency: Option<String>,
    pub currency: Option<String>,
}

impl SymbolMetadata {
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
            basecurrency: None,
            currency: None,
        })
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
    #[serde(other)]
    Unknown,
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
}

/// OHLCV response for API
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OhlcvResponse {
    pub symbol: String,
    pub timeframe: String,
    pub bars: Vec<BarData>,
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
        let json = r#"{"symbols":[{"symbol":"BTCUSDT","baseAsset":"BTC","quoteAsset":"USDT","filters":[{"filterType":"PRICE_FILTER","tickSize":"0.00100000"}]}]}"#;
        let info: ExchangeInfo = serde_json::from_str(json).unwrap();
        let meta = info.symbols[0].metadata();
        assert_eq!(meta.mintick, Some(0.001));
        assert_eq!(meta.minmove, Some(1));
        assert_eq!(meta.pricescale, Some(1000));
        assert_eq!(meta.basecurrency.as_deref(), Some("BTC"));
        assert_eq!(meta.currency.as_deref(), Some("USDT"));
    }

    #[test]
    fn test_symbol_metadata_integer_tick_size() {
        let meta = SymbolMetadata::from_tick_size("1.00000000").unwrap();
        assert_eq!(meta.mintick, Some(1.0));
        assert_eq!(meta.minmove, Some(1));
        assert_eq!(meta.pricescale, Some(1));
    }
}
