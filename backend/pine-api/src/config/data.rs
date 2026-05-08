use super::*;

#[derive(Debug, Clone)]
pub struct DataConfig {
    /// Binance API base URL
    pub binance_api_url: String,
    /// Additional Binance-compatible public API base URLs for failover
    pub binance_api_fallback_urls: Vec<String>,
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
            timeout_secs,
            connect_timeout_secs,
            max_retries,
            circuit_breaker_failures,
            circuit_breaker_cooldown_secs,
        }
    }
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
