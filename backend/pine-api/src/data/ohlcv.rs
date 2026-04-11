//! OHLCV and tick retrieval for the real data provider.

use super::*;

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
        let cache_key = Self::ohlcv_cache_key(
            symbol.as_str(),
            &binance_interval,
            start_time,
            end_time,
            effective_limit,
        );
        let use_cache = should_use_cache(start_time, end_time, effective_limit);
        let historical = start_time.is_some() || end_time.is_some();
        let cache_ttl = self.inner.cache_config.ohlcv_ttl_secs;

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
                if !prefer_authoritative_fetch
                    || bars_cover_request(
                        &bars,
                        &binance_interval,
                        start_time,
                        end_time,
                        effective_limit,
                    )
                {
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
                    bars.last()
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

    async fn try_load_cached_bars(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Option<Vec<Bar>> {
        let cache_root = cache_root()?;
        let path = pick_cached_file(&cache_root, symbol, timeframe)?;
        let raw = tokio::fs::read_to_string(&path).await.ok()?;
        let payload: CachedBarsFile = serde_json::from_str(&raw).ok()?;
        let mut bars: Vec<Bar> = payload
            .bars
            .into_iter()
            .filter_map(|bar| bar.to_bar())
            .collect();
        if bars.is_empty() {
            return None;
        }
        bars.sort_by_key(|bar| bar.time);
        let start = start_time.unwrap_or(0);
        let end = end_time.unwrap_or(0);
        bars.retain(|bar| time_in_range(bar.time, start, end));
        if let Some(limit) = limit {
            let limit = limit as usize;
            if bars.len() > limit {
                if end_time.is_some() || start_time.is_none() {
                    bars = bars[bars.len().saturating_sub(limit)..].to_vec();
                } else {
                    bars.truncate(limit);
                }
            }
        }
        Some(bars)
    }

    /// Fetch klines from Binance API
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
    async fn fetch_binance_klines(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Result<Vec<Bar>, DataError> {
        const BINANCE_LIMIT: u32 = 1000;
        let fetch_full_bounded_range =
            limit.is_none() && start_time.is_some() && end_time.is_some();
        let requested = limit.unwrap_or(BINANCE_LIMIT);
        if !fetch_full_bounded_range && requested <= BINANCE_LIMIT {
            return self
                .fetch_binance_klines_page(symbol, timeframe, start_time, end_time, Some(requested))
                .await;
        }

        let mut remaining = requested;
        let mut collected: Vec<Bar> = Vec::new();
        if start_time.is_some() {
            let mut cursor = start_time;
            while fetch_full_bounded_range || remaining > 0 {
                let batch_limit = if fetch_full_bounded_range {
                    BINANCE_LIMIT
                } else {
                    remaining.min(BINANCE_LIMIT)
                };
                let batch = self
                    .fetch_binance_klines_page(
                        symbol,
                        timeframe,
                        cursor,
                        end_time,
                        Some(batch_limit),
                    )
                    .await?;
                if batch.is_empty() {
                    break;
                }
                if !fetch_full_bounded_range {
                    remaining = remaining.saturating_sub(batch.len() as u32);
                }
                if let Some(last) = batch.last() {
                    cursor = Some(last.time + 1);
                }
                let batch_len = batch.len();
                collected.extend(batch);
                if batch_len < batch_limit as usize {
                    break;
                }
                if let Some(end) = end_time {
                    if cursor.unwrap_or(end + 1) > end {
                        break;
                    }
                }
            }
        } else {
            let mut cursor = end_time;
            while remaining > 0 {
                let batch_limit = remaining.min(BINANCE_LIMIT);
                let batch = self
                    .fetch_binance_klines_page(symbol, timeframe, None, cursor, Some(batch_limit))
                    .await?;
                if batch.is_empty() {
                    break;
                }
                remaining = remaining.saturating_sub(batch.len() as u32);
                if let Some(first) = batch.first() {
                    cursor = first.time.checked_sub(1);
                }
                let batch_len = batch.len();
                collected.extend(batch);
                if batch_len < batch_limit as usize {
                    break;
                }
                if cursor.is_none() {
                    break;
                }
            }
        }

        if collected.is_empty() {
            return Ok(collected);
        }
        collected.sort_by_key(|bar| bar.time);
        collected.dedup_by_key(|bar| bar.time);
        Ok(collected)
    }

    /// Fetch a single page of klines from Binance API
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
    async fn fetch_binance_klines_page(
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
        let mut url = format!(
            "{}?symbol={}&interval={}",
            self.binance_url("api/v3/klines"),
            symbol,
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

        let start = Instant::now();
        let response = match self
            .request_with_retry(|| self.inner.client.get(&url))
            .await
        {
            Ok(response) => {
                record_external_latency("binance", "klines", "ok", start.elapsed().as_secs_f64());
                response
            }
            Err(err) => {
                record_external_latency(
                    "binance",
                    "klines",
                    "error",
                    start.elapsed().as_secs_f64(),
                );
                return Err(err);
            }
        };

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
                close_time: Some(k.close_time),
                volume,
            });
        }

        tracing::info!("Fetched {} bars for {}/{}", bars.len(), symbol, timeframe);

        Ok(bars)
    }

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
    async fn get_tick_bars(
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
    async fn fetch_binance_agg_trades(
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

    async fn load_ohlcv_from_db(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Result<Option<Vec<Bar>>, sqlx::Error> {
        let pool = match self.db_pool() {
            Some(pool) => pool,
            None => return Ok(None),
        };
        let use_desc = limit.is_some() && (end_time.is_some() || start_time.is_none());
        let mut builder = QueryBuilder::new(
            "SELECT time, open, high, low, close, volume FROM ohlcv WHERE symbol = ",
        );
        builder.push_bind(symbol);
        builder.push(" AND timeframe = ");
        builder.push_bind(timeframe);
        if let Some(start) = start_time {
            builder.push(" AND time >= ");
            builder.push_bind(start);
        }
        if let Some(end) = end_time {
            builder.push(" AND time <= ");
            builder.push_bind(end);
        }
        if use_desc {
            builder.push(" ORDER BY time DESC");
        } else {
            builder.push(" ORDER BY time ASC");
        }
        if let Some(limit) = limit {
            builder.push(" LIMIT ");
            builder.push_bind(limit as i64);
        }

        let rows: Vec<OhlcvRow> = builder.build_query_as().fetch_all(pool).await?;
        if rows.is_empty() {
            return Ok(None);
        }
        let close_delta = timeframe_millis(timeframe);
        let mut bars: Vec<Bar> = rows
            .into_iter()
            .map(|row| Bar {
                time: row.time,
                open: row.open,
                high: row.high,
                low: row.low,
                close: row.close,
                close_time: close_delta.map(|delta| row.time.saturating_add(delta)),
                volume: row.volume,
            })
            .collect();
        if use_desc {
            bars.reverse();
        }
        Ok(Some(bars))
    }

    async fn store_ohlcv_to_db(
        &self,
        symbol: &str,
        timeframe: &str,
        bars: &[Bar],
    ) -> Result<(), sqlx::Error> {
        let pool = match self.db_pool() {
            Some(pool) => pool,
            None => return Ok(()),
        };
        if bars.is_empty() {
            return Ok(());
        }
        let mut builder = QueryBuilder::new(
            "INSERT INTO ohlcv (symbol, timeframe, time, open, high, low, close, volume) ",
        );
        builder.push_values(bars, |mut row, bar| {
            row.push_bind(symbol)
                .push_bind(timeframe)
                .push_bind(bar.time)
                .push_bind(bar.open)
                .push_bind(bar.high)
                .push_bind(bar.low)
                .push_bind(bar.close)
                .push_bind(bar.volume);
        });
        builder.push(
            " ON CONFLICT (symbol, timeframe, time) DO UPDATE SET \
open = EXCLUDED.open, \
high = EXCLUDED.high, \
low = EXCLUDED.low, \
close = EXCLUDED.close, \
volume = EXCLUDED.volume",
        );
        builder.build().execute(pool).await?;
        Ok(())
    }

    async fn load_ticks_from_db(
        &self,
        symbol: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<usize>,
    ) -> Result<Option<Vec<AggTrade>>, sqlx::Error> {
        let pool = match self.db_pool() {
            Some(pool) => pool,
            None => return Ok(None),
        };
        let use_desc = limit.is_some() && (end_time.is_some() || start_time.is_none());
        let mut builder =
            QueryBuilder::new("SELECT agg_id, time, price, volume FROM ticks WHERE symbol = ");
        builder.push_bind(symbol);
        if let Some(start) = start_time {
            builder.push(" AND time >= ");
            builder.push_bind(start);
        }
        if let Some(end) = end_time {
            builder.push(" AND time <= ");
            builder.push_bind(end);
        }
        if use_desc {
            builder.push(" ORDER BY time DESC, agg_id DESC");
        } else {
            builder.push(" ORDER BY time ASC, agg_id ASC");
        }
        if let Some(limit) = limit {
            builder.push(" LIMIT ");
            builder.push_bind(limit as i64);
        }

        let rows: Vec<TickRow> = builder.build_query_as().fetch_all(pool).await?;
        if rows.is_empty() {
            return Ok(None);
        }
        let mut trades: Vec<AggTrade> = rows
            .into_iter()
            .map(|row| AggTrade {
                agg_id: row.agg_id,
                time: row.time,
                price: row.price,
                qty: row.volume,
            })
            .collect();
        if use_desc {
            trades.reverse();
        }
        if let Some(limit) = limit {
            if trades.len() < limit {
                return Ok(None);
            }
        }
        Ok(Some(trades))
    }

    async fn store_ticks_to_db(
        &self,
        symbol: &str,
        trades: &[AggTrade],
    ) -> Result<(), sqlx::Error> {
        let pool = match self.db_pool() {
            Some(pool) => pool,
            None => return Ok(()),
        };
        if trades.is_empty() {
            return Ok(());
        }
        let mut builder =
            QueryBuilder::new("INSERT INTO ticks (symbol, time, price, volume, agg_id) ");
        builder.push_values(trades, |mut row, trade| {
            row.push_bind(symbol)
                .push_bind(trade.time)
                .push_bind(trade.price)
                .push_bind(trade.qty)
                .push_bind(trade.agg_id);
        });
        builder.push(" ON CONFLICT DO NOTHING");
        builder.build().execute(pool).await?;
        Ok(())
    }

    /// Get available symbols
    #[tracing::instrument(skip(self))]
}
