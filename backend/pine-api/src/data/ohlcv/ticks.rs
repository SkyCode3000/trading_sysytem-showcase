use super::*;

impl DataProvider {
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
    pub(super) async fn get_tick_bars(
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
    pub(super) async fn fetch_binance_agg_trades(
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
}
