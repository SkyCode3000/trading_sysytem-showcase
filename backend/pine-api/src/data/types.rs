use super::*;

/// Binance kline response format
#[derive(Debug)]
pub(super) struct BinanceKline {
    pub(super) open_time: i64,
    pub(super) close_time: i64,
    pub(super) open: String,
    pub(super) high: String,
    pub(super) low: String,
    pub(super) close: String,
    pub(super) volume: String,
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
