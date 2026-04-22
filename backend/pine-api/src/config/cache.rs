use super::*;

const DEFAULT_LIVE_OHLCV_TTL_SECS: u64 = 10;
const DEFAULT_HISTORICAL_OHLCV_TTL_SECS: u64 = 30 * 24 * 60 * 60;

#[derive(Debug, Clone)]
pub struct CacheConfig {
    pub exchange_info_ttl_secs: u64,
    pub symbol_meta_ttl_secs: u64,
    pub ohlcv_ttl_secs: u64,
    pub historical_ohlcv_ttl_secs: u64,
    pub ticks_ttl_secs: u64,
    pub backtest_ttl_secs: u64,
    pub cleanup_interval_secs: u64,
    pub local_max_entries: usize,
}

impl Default for CacheConfig {
    fn default() -> Self {
        Self {
            exchange_info_ttl_secs: 600,
            symbol_meta_ttl_secs: 24 * 60 * 60,
            ohlcv_ttl_secs: DEFAULT_LIVE_OHLCV_TTL_SECS,
            historical_ohlcv_ttl_secs: DEFAULT_HISTORICAL_OHLCV_TTL_SECS,
            ticks_ttl_secs: 2,
            backtest_ttl_secs: 30,
            cleanup_interval_secs: 300,
            local_max_entries: 10_000,
        }
    }
}

impl CacheConfig {
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Ok(value) = env::var("PINE_CACHE_EXCHANGE_INFO_TTL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.exchange_info_ttl_secs = parsed;
            }
        }
        if let Ok(value) = env::var("PINE_CACHE_SYMBOL_META_TTL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.symbol_meta_ttl_secs = parsed;
            }
        }
        if let Ok(value) = env::var("PINE_CACHE_OHLCV_TTL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.ohlcv_ttl_secs = parsed;
            }
        }
        if let Ok(value) = env::var("PINE_CACHE_HISTORICAL_OHLCV_TTL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.historical_ohlcv_ttl_secs = parsed;
            }
        }
        if let Ok(value) = env::var("PINE_CACHE_TICKS_TTL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.ticks_ttl_secs = parsed;
            }
        }
        if let Ok(value) = env::var("PINE_CACHE_BACKTEST_TTL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.backtest_ttl_secs = parsed;
            }
        }
        if let Ok(value) = env::var("PINE_CACHE_CLEANUP_INTERVAL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.cleanup_interval_secs = parsed;
            }
        }
        if let Ok(value) = env::var("PINE_CACHE_LOCAL_MAX_ENTRIES") {
            if let Ok(parsed) = value.parse::<usize>() {
                config.local_max_entries = parsed.max(1);
            }
        }
        config
    }

    pub fn ohlcv_cache_ttl_secs(&self, historical: bool) -> u64 {
        if historical {
            self.historical_ohlcv_ttl_secs
        } else {
            self.ohlcv_ttl_secs
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_ohlcv_ttls_keep_live_short_and_historical_long() {
        let config = CacheConfig::default();

        assert_eq!(config.ohlcv_ttl_secs, DEFAULT_LIVE_OHLCV_TTL_SECS);
        assert_eq!(
            config.historical_ohlcv_ttl_secs,
            DEFAULT_HISTORICAL_OHLCV_TTL_SECS
        );
        assert_eq!(
            config.ohlcv_cache_ttl_secs(false),
            DEFAULT_LIVE_OHLCV_TTL_SECS
        );
        assert_eq!(
            config.ohlcv_cache_ttl_secs(true),
            DEFAULT_HISTORICAL_OHLCV_TTL_SECS
        );
    }
}
