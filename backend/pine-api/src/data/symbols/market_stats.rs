//! Symbol list, market stats, and syminfo lookup for the real data provider.

use super::*;

impl DataProvider {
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
}
