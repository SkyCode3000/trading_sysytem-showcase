use super::*;

#[derive(Debug, Clone)]
pub struct DataConfig {
    /// Binance API base URL
    pub binance_api_url: String,
    /// Additional Binance-compatible public API base URLs for failover
    pub binance_api_fallback_urls: Vec<String>,
    /// Enable automatic historical backfill from Binance Data Vision archives
    pub binance_data_vision_backfill_enabled: bool,
    /// Binance Data Vision base URL
    pub binance_data_vision_url: String,
    /// Maximum monthly archives one automatic request may import
    pub binance_data_vision_max_auto_months: u32,
    /// Reject Data Vision archives with detected kline gaps instead of importing them
    pub binance_data_vision_strict_gaps: bool,
    /// Derive non-1m intraday timeframes from canonical 1m archives instead of importing each timeframe
    pub binance_data_vision_derive_intraday_from_1m: bool,
    /// Request timeout in seconds
    pub timeout_secs: u64,
    /// Connect timeout in seconds
    pub connect_timeout_secs: u64,
    /// Max retries for failed requests
    pub max_retries: u32,
    /// Circuit breaker failure threshold
    pub circuit_breaker_failures: u32,
    /// Circuit breaker cooldown in seconds
    pub circuit_breaker_cooldown_secs: u64,
}

impl Default for DataConfig {
    fn default() -> Self {
        Self {
            binance_api_url: "https://api.binance.com".to_string(),
            binance_api_fallback_urls: default_binance_api_fallback_urls(),
            binance_data_vision_backfill_enabled: true,
            binance_data_vision_url: "https://data.binance.vision".to_string(),
            binance_data_vision_max_auto_months: 240,
            binance_data_vision_strict_gaps: false,
            binance_data_vision_derive_intraday_from_1m: true,
            timeout_secs: 30,
            connect_timeout_secs: 10,
            max_retries: 3,
            circuit_breaker_failures: 5,
            circuit_breaker_cooldown_secs: 30,
        }
    }
}

impl DataConfig {
    /// Load from environment
    pub fn from_env() -> Self {
        let binance_api_url =
            env::var("BINANCE_API_URL").unwrap_or_else(|_| "https://api.binance.com".to_string());
        let binance_api_fallback_urls = env::var("BINANCE_API_FALLBACK_URLS")
            .ok()
            .map(|value| parse_api_urls(&value))
            .filter(|urls| !urls.is_empty())
            .unwrap_or_else(default_binance_api_fallback_urls);
        let binance_data_vision_backfill_enabled =
            env_bool("BINANCE_DATA_VISION_BACKFILL_ENABLED", true);
        let binance_data_vision_url = env::var("BINANCE_DATA_VISION_URL")
            .unwrap_or_else(|_| "https://data.binance.vision".to_string())
            .trim()
            .trim_end_matches('/')
            .to_string();
        let binance_data_vision_max_auto_months = env::var("BINANCE_DATA_VISION_MAX_AUTO_MONTHS")
            .ok()
            .and_then(|value| value.parse().ok())
            .unwrap_or(240);
        let binance_data_vision_strict_gaps = env_bool("BINANCE_DATA_VISION_STRICT_GAPS", false);
        let binance_data_vision_derive_intraday_from_1m =
            env_bool("BINANCE_DATA_VISION_DERIVE_INTRADAY_FROM_1M", true);
        let timeout_secs = env::var("DATA_TIMEOUT_SECS")
            .ok()
            .and_then(|t| t.parse().ok())
            .unwrap_or(30);
        let connect_timeout_secs = env::var("DATA_CONNECT_TIMEOUT_SECS")
            .ok()
            .and_then(|t| t.parse().ok())
            .unwrap_or(10);
        let max_retries = env::var("DATA_MAX_RETRIES")
            .ok()
            .and_then(|r| r.parse().ok())
            .unwrap_or(3);
        let circuit_breaker_failures = env::var("DATA_CIRCUIT_BREAKER_FAILURES")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(5);
        let circuit_breaker_cooldown_secs = env::var("DATA_CIRCUIT_BREAKER_COOLDOWN_SECS")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(30);

        Self {
            binance_api_url,
            binance_api_fallback_urls,
            binance_data_vision_backfill_enabled,
            binance_data_vision_url,
            binance_data_vision_max_auto_months,
            binance_data_vision_strict_gaps,
            binance_data_vision_derive_intraday_from_1m,
            timeout_secs,
            connect_timeout_secs,
            max_retries,
            circuit_breaker_failures,
            circuit_breaker_cooldown_secs,
        }
    }
}

fn env_bool(name: &str, default: bool) -> bool {
    env::var(name)
        .ok()
        .map(|value| {
            matches!(
                value.trim().to_ascii_lowercase().as_str(),
                "1" | "true" | "yes" | "on"
            )
        })
        .unwrap_or(default)
}

fn default_binance_api_fallback_urls() -> Vec<String> {
    vec![
        "https://api1.binance.com".to_string(),
        "https://api2.binance.com".to_string(),
        "https://api3.binance.com".to_string(),
        "https://api4.binance.com".to_string(),
        "https://data-api.binance.vision".to_string(),
    ]
}

fn parse_api_urls(value: &str) -> Vec<String> {
    value
        .split(',')
        .map(|item| item.trim().trim_end_matches('/').to_string())
        .filter(|item| !item.is_empty())
        .collect()
}
