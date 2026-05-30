//! OHLCV and tick retrieval for the real data provider.

use super::*;

mod aggregation;
mod binance;
mod cache_fallback;
mod data_vision;
mod db;
mod market_ticks;
mod ticks;

impl DataProvider {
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
        let cache_key = ohlcv_cache_key(
            symbol.as_str(),
            &binance_interval,
            start_time,
            end_time,
            effective_limit,
        );
        let use_cache = should_use_cache(start_time, end_time, effective_limit);
        let historical = start_time.is_some() || end_time.is_some();
        let cache_ttl = self.inner.cache_config.ohlcv_cache_ttl_secs(historical);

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
                if bars_cover_request(
                    &bars,
                    &binance_interval,
                    start_time,
                    end_time,
                    effective_limit,
                ) {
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
                    covers_request
                        && bars
                            .last()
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

        if let Some(bars) = self
            .try_load_ohlcv_from_canonical_one_minute(
                symbol.as_str(),
                &binance_interval,
                start_time,
                end_time,
                effective_limit,
            )
            .await
        {
            record_cache_result("ohlcv", "1m_derived", true);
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

        if self
            .maybe_backfill_ohlcv_from_data_vision(
                symbol.as_str(),
                &binance_interval,
                start_time,
                end_time,
                effective_limit,
            )
            .await
        {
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
                Ok(Some(bars))
                    if bars_cover_request(
                        &bars,
                        &binance_interval,
                        start_time,
                        end_time,
                        effective_limit,
                    ) =>
                {
                    record_cache_result("ohlcv", "data_vision", true);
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
                Ok(Some(_)) | Ok(None) => {
                    record_cache_result("ohlcv", "data_vision", false);
                }
                Err(err) => {
                    record_cache_error("ohlcv", "data_vision");
                    warn!(
                        "DB OHLCV cache read after Data Vision backfill failed: {}",
                        err
                    );
                }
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
}
