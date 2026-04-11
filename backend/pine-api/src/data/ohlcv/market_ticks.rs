use super::*;

impl DataProvider {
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
}
