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

    pub(super) fn binance_url(&self, path: &str) -> String {
        let path = path.trim_start_matches('/');
        format!("{}/{}", self.inner.binance_api_url, path)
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
