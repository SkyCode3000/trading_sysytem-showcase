//! Symbol list, market stats, and syminfo lookup for the real data provider.

use super::*;

impl DataProvider {
    /// Get available symbols
    #[tracing::instrument(skip(self))]
    pub async fn get_symbols(&self) -> Result<Vec<String>, DataError> {
        let cache_ttl = self.inner.cache_config.exchange_info_ttl_secs;
        if cache_ttl > 0 {
            if let Some(symbols) = self
                .inner
                .cache_store
                .get_json(EXCHANGE_SYMBOLS_CACHE_KEY, cache_ttl)
                .await
            {
                record_cache_result("exchange_symbols", "cache_store", true);
                return Ok(symbols);
            }
            record_cache_result("exchange_symbols", "cache_store", false);
        }

        let url = self.binance_url("api/v3/exchangeInfo");

        let start = Instant::now();
        let response = match self
            .request_with_retry(|| self.inner.client.get(&url))
            .await
        {
            Ok(response) => {
                record_external_latency(
                    "binance",
                    "exchange_info",
                    "ok",
                    start.elapsed().as_secs_f64(),
                );
                response
            }
            Err(err) => {
                record_external_latency(
                    "binance",
                    "exchange_info",
                    "error",
                    start.elapsed().as_secs_f64(),
                );
                if let Some(symbols) = load_cached_symbols() {
                    record_cache_result("exchange_symbols", "file", true);
                    if cache_ttl > 0 {
                        self.inner
                            .cache_store
                            .set_json(EXCHANGE_SYMBOLS_CACHE_KEY, &symbols, cache_ttl)
                            .await;
                    }
                    return Ok(symbols);
                }
                record_cache_result("exchange_symbols", "file", false);
                return Err(err);
            }
        };

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            if let Some(symbols) = load_cached_symbols() {
                record_cache_result("exchange_symbols", "file", true);
                if cache_ttl > 0 {
                    self.inner
                        .cache_store
                        .set_json(EXCHANGE_SYMBOLS_CACHE_KEY, &symbols, cache_ttl)
                        .await;
                }
                return Ok(symbols);
            }
            record_cache_result("exchange_symbols", "file", false);
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }

        let info: ExchangeInfo = match response.json().await {
            Ok(info) => info,
            Err(err) => {
                if let Some(symbols) = load_cached_symbols() {
                    record_cache_result("exchange_symbols", "file", true);
                    if cache_ttl > 0 {
                        self.inner
                            .cache_store
                            .set_json(EXCHANGE_SYMBOLS_CACHE_KEY, &symbols, cache_ttl)
                            .await;
                    }
                    return Ok(symbols);
                }
                record_cache_result("exchange_symbols", "file", false);
                return Err(DataError::ParseError(err.to_string()));
            }
        };

        let symbols: Vec<String> = info
            .symbols
            .into_iter()
            .filter(|symbol| symbol.is_spot_tradeable())
            .map(|symbol| symbol.symbol)
            .collect();
        if cache_ttl > 0 {
            self.inner
                .cache_store
                .set_json(EXCHANGE_SYMBOLS_CACHE_KEY, &symbols, cache_ttl)
                .await;
        }
        Ok(symbols)
    }

    /// Get cached 24h market stats for available spot symbols.
    #[tracing::instrument(skip(self))]
    pub async fn get_symbol_market_stats(&self) -> Result<Vec<SymbolMarketStat>, DataError> {
        if let Some(stats) = self
            .inner
            .cache_store
            .get_json(SYMBOL_MARKET_STATS_CACHE_KEY, SYMBOL_MARKET_STATS_TTL_SECS)
            .await
        {
            record_cache_result("symbol_market_stats", "cache_store", true);
            return Ok(stats);
        }
        record_cache_result("symbol_market_stats", "cache_store", false);

        let exchange_info_url = self.binance_url("api/v3/exchangeInfo");
        let exchange_info_response = self
            .request_with_retry(|| self.inner.client.get(&exchange_info_url))
            .await?;

        if !exchange_info_response.status().is_success() {
            let status = exchange_info_response.status();
            let body = exchange_info_response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }

        let exchange_info: ExchangeInfo = exchange_info_response
            .json()
            .await
            .map_err(|err| DataError::ParseError(err.to_string()))?;

        let metadata_by_symbol: HashMap<String, SymbolMetadata> = exchange_info
            .symbols
            .into_iter()
            .filter(|symbol| symbol.is_spot_tradeable())
            .map(|symbol| {
                let name = symbol.symbol.clone();
                let meta = symbol.metadata(exchange_info.timezone.as_deref());
                (name, meta)
            })
            .collect();
        let allowed_symbols: HashSet<String> = metadata_by_symbol.keys().cloned().collect();

        let url = self.binance_url("api/v3/ticker/24hr");

        let start = Instant::now();
        let response = match self
            .request_with_retry(|| self.inner.client.get(&url))
            .await
        {
            Ok(response) => {
                record_external_latency(
                    "binance",
                    "ticker_24hr",
                    "ok",
                    start.elapsed().as_secs_f64(),
                );
                response
            }
            Err(err) => {
                record_external_latency(
                    "binance",
                    "ticker_24hr",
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

        let raw_stats: Vec<BinanceTicker24h> = response
            .json()
            .await
            .map_err(|err| DataError::ParseError(err.to_string()))?;

        let book_ticker_url = self.binance_url("api/v3/ticker/bookTicker");
        let book_ticker_response = self
            .request_with_retry(|| self.inner.client.get(&book_ticker_url))
            .await?;

        if !book_ticker_response.status().is_success() {
            let status = book_ticker_response.status();
            let body = book_ticker_response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }

        let book_tickers: Vec<BinanceBookTicker> = book_ticker_response
            .json()
            .await
            .map_err(|err| DataError::ParseError(err.to_string()))?;
        let book_by_symbol: HashMap<String, BinanceBookTicker> = book_tickers
            .into_iter()
            .map(|ticker| (ticker.symbol.clone(), ticker))
            .collect();

        let mut stats: Vec<SymbolMarketStat> = raw_stats
            .into_iter()
            .filter(|item| allowed_symbols.contains(&item.symbol))
            .map(|item| {
                let symbol = item.symbol.clone();
                SymbolMarketStat::from_sources(
                    item,
                    book_by_symbol.get(&symbol),
                    metadata_by_symbol.get(&symbol),
                )
            })
            .collect();

        stats.sort_by(|left, right| {
            right
                .quote_volume
                .partial_cmp(&left.quote_volume)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| left.symbol.cmp(&right.symbol))
        });

        self.inner
            .cache_store
            .set_json(
                SYMBOL_MARKET_STATS_CACHE_KEY,
                &stats,
                SYMBOL_MARKET_STATS_TTL_SECS,
            )
            .await;

        Ok(stats)
    }

    /// Get symbol mintick (tick size) if available
    pub async fn get_symbol_mintick(&self, symbol: &str) -> Result<Option<f64>, DataError> {
        Ok(self.get_symbol_metadata(symbol).await?.mintick)
    }

    /// Get symbol metadata if available
    #[tracing::instrument(skip(self), fields(symbol = %symbol))]
    pub async fn get_symbol_metadata(&self, symbol: &str) -> Result<SymbolMetadata, DataError> {
        let key = normalize_binance_symbol(symbol);
        if key.is_empty() {
            return Err(DataError::InvalidRequest("Symbol is empty".to_string()));
        }
        let cache_key = format!("binance:symbol_meta:{}", key);
        let cache_ttl = self.inner.cache_config.symbol_meta_ttl_secs;
        if cache_ttl > 0 {
            if let Some(value) = self.inner.cache_store.get_json(&cache_key, cache_ttl).await {
                record_cache_result("symbol_meta", "cache_store", true);
                return Ok(value);
            }
            record_cache_result("symbol_meta", "cache_store", false);
        }

        let (info, timezone) = self.fetch_binance_symbol_info(&key).await?;
        let meta = info.metadata(timezone.as_deref());

        if cache_ttl > 0 {
            self.inner
                .cache_store
                .set_json(&cache_key, &meta, cache_ttl)
                .await;
        }

        Ok(meta)
    }

    #[tracing::instrument(skip(self), fields(symbol = %symbol))]
    pub async fn get_syminfo(
        &self,
        symbol: &str,
    ) -> Result<pine_runtime::syminfo::Syminfo, DataError> {
        let yahoo = yahoo_symbol(symbol);
        let url = format!(
            "https://query1.finance.yahoo.com/v10/finance/quoteSummary/{}?modules=summaryProfile,price,financialData,defaultKeyStatistics",
            yahoo
        );
        let start = Instant::now();
        let response = match self
            .request_with_retry(|| self.inner.client.get(&url))
            .await
        {
            Ok(response) => {
                record_external_latency(
                    "binance",
                    "exchange_info",
                    "ok",
                    start.elapsed().as_secs_f64(),
                );
                response
            }
            Err(err) => {
                record_external_latency(
                    "binance",
                    "exchange_info",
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
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        let data = payload
            .get("quoteSummary")
            .and_then(|v| v.get("result"))
            .and_then(|v| v.get(0))
            .ok_or_else(|| DataError::ParseError("Missing quoteSummary data".to_string()))?;
        let mut info = pine_runtime::syminfo::Syminfo::default();
        info.ticker = Some(symbol.to_string());
        info.tickerid = Some(symbol.to_string());
        info.main_tickerid = Some(symbol.to_string());
        if let Some(price) = data.get("price") {
            info.currency = price
                .get("currency")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.prefix = price
                .get("exchangeName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.symbol_type = price
                .get("quoteType")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.description = price
                .get("longName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.timezone = price
                .get("exchangeTimezoneName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
        }
        if let Some(profile) = data.get("summaryProfile") {
            info.sector = profile
                .get("sector")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.industry = profile
                .get("industry")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.country = profile
                .get("country")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.employees = profile.get("fullTimeEmployees").and_then(|v| v.as_i64());
        }
        if let Some(stats) = data.get("defaultKeyStatistics") {
            info.shares_outstanding_total = stats
                .get("sharesOutstanding")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.shares_outstanding_float = stats
                .get("floatShares")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.earnings_per_share_ttm = stats
                .get("trailingEps")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
        }
        if let Some(financial) = data.get("financialData") {
            info.target_price_average = financial
                .get("targetMeanPrice")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.target_price_high = financial
                .get("targetHighPrice")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.target_price_low = financial
                .get("targetLowPrice")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.target_price_median = financial
                .get("targetMedianPrice")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
        }
        Ok(info)
    }
}
