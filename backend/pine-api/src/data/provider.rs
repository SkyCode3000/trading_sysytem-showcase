use super::*;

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
        let binance_api_urls = normalize_binance_api_urls(config);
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
                invalid_binance_symbols: RwLock::new(HashSet::new()),
                cache_store,
                cache_config,
                max_retries: config.max_retries.max(1),
                circuit_breaker: Mutex::new(CircuitBreaker::new(
                    config.circuit_breaker_failures,
                    StdDuration::from_secs(config.circuit_breaker_cooldown_secs.max(1)),
                )),
                db_pool,
                client,
                binance_api_urls,
                binance_api_url_cursor: AtomicUsize::new(0),
                binance_data_vision_backfill_enabled: config.binance_data_vision_backfill_enabled,
                binance_data_vision_url: config.binance_data_vision_url.clone(),
                binance_data_vision_max_auto_months: config.binance_data_vision_max_auto_months,
                binance_data_vision_strict_gaps: config.binance_data_vision_strict_gaps,
                binance_data_vision_derive_intraday_from_1m: config
                    .binance_data_vision_derive_intraday_from_1m,
            }),
        }
    }

    pub(super) fn binance_urls(&self, path: &str) -> Vec<String> {
        self.binance_url_candidates(path)
            .into_iter()
            .map(|(_, url)| url)
            .collect()
    }

    pub(super) fn binance_url_candidates(&self, path: &str) -> Vec<(usize, String)> {
        let path = path.trim_start_matches('/');
        let urls = &self.inner.binance_api_urls;
        if urls.is_empty() {
            return Vec::new();
        }
        let start = self.inner.binance_api_url_cursor.load(Ordering::Relaxed) % urls.len();
        (0..urls.len())
            .map(|offset| {
                let index = (start + offset) % urls.len();
                (index, format!("{}/{}", urls[index], path))
            })
            .collect()
    }

    pub(super) fn remember_binance_url_success(&self, index: usize) {
        let len = self.inner.binance_api_urls.len();
        if len > 0 {
            self.inner
                .binance_api_url_cursor
                .store(index % len, Ordering::Relaxed);
        }
    }

    pub(super) fn db_pool(&self) -> Option<&PgPool> {
        self.inner.db_pool.as_ref()
    }

    pub fn ticks_cache_ttl_secs(&self) -> u64 {
        self.inner.cache_config.ticks_ttl_secs
    }
}

impl Default for DataProvider {
    fn default() -> Self {
        Self::new()
    }
}

fn normalize_binance_api_urls(config: &DataConfig) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut urls = Vec::new();
    for raw in std::iter::once(&config.binance_api_url).chain(&config.binance_api_fallback_urls) {
        let url = raw.trim().trim_end_matches('/');
        if url.is_empty() || !seen.insert(url.to_string()) {
            continue;
        }
        urls.push(url.to_string());
    }
    if urls.is_empty() {
        urls.push("https://api.binance.com".to_string());
    }
    urls
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_binance_api_urls_deduplicates_primary_and_fallbacks() {
        let mut config = DataConfig::default();
        config.binance_api_url = "https://api.binance.com/".to_string();
        config.binance_api_fallback_urls = vec![
            "https://api.binance.com".to_string(),
            "https://api1.binance.com/".to_string(),
        ];

        assert_eq!(
            normalize_binance_api_urls(&config),
            vec![
                "https://api.binance.com".to_string(),
                "https://api1.binance.com".to_string()
            ]
        );
    }

    #[test]
    fn binance_url_candidates_start_from_last_successful_endpoint() {
        let mut config = DataConfig::default();
        config.binance_api_url = "https://api.binance.com".to_string();
        config.binance_api_fallback_urls = vec![
            "https://api1.binance.com".to_string(),
            "https://api2.binance.com".to_string(),
        ];
        let provider = DataProvider::with_config(
            &config,
            Arc::new(CacheStore::new_in_memory(&CacheConfig::default(), "pine")),
            CacheConfig::default(),
            None,
        );

        provider.remember_binance_url_success(1);

        assert_eq!(
            provider.binance_urls("api/v3/time"),
            vec![
                "https://api1.binance.com/api/v3/time".to_string(),
                "https://api2.binance.com/api/v3/time".to_string(),
                "https://api.binance.com/api/v3/time".to_string(),
            ]
        );
    }
}
