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
                return self.symbols_fallback_or_error(cache_ttl, err).await;
            }
        };

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return self
                .symbols_fallback_or_error(
                    cache_ttl,
                    DataError::ApiError {
                        status: status.as_u16(),
                        message: body,
                    },
                )
                .await;
        }

        let info: ExchangeInfo = match response.json().await {
            Ok(info) => info,
            Err(err) => {
                return self
                    .symbols_fallback_or_error(cache_ttl, DataError::ParseError(err.to_string()))
                    .await;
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

    async fn symbols_fallback_or_error(
        &self,
        cache_ttl: u64,
        error: DataError,
    ) -> Result<Vec<String>, DataError> {
        if let Some(symbols) = self.load_symbol_fallback().await {
            if cache_ttl > 0 {
                self.inner
                    .cache_store
                    .set_json(EXCHANGE_SYMBOLS_CACHE_KEY, &symbols, cache_ttl)
                    .await;
            }
            return Ok(symbols);
        }
        Err(error)
    }

    async fn load_symbol_fallback(&self) -> Option<Vec<String>> {
        let db_symbols = self.load_cached_symbols_from_db().await;
        let file_symbols = load_cached_symbols();
        let symbols = merge_symbol_sources(db_symbols, file_symbols);
        record_cache_result("exchange_symbols", "db_file", !symbols.is_empty());
        (!symbols.is_empty()).then_some(symbols)
    }

    async fn load_cached_symbols_from_db(&self) -> Option<Vec<String>> {
        let Some(pool) = self.db_pool() else {
            return None;
        };
        match sqlx::query_scalar::<_, String>(
            "SELECT DISTINCT symbol FROM ohlcv WHERE symbol <> '' ORDER BY symbol",
        )
        .fetch_all(pool)
        .await
        {
            Ok(symbols) if !symbols.is_empty() => Some(symbols),
            Ok(_) => None,
            Err(_) => {
                record_cache_error("exchange_symbols", "db");
                None
            }
        }
    }
}

fn merge_symbol_sources(
    db_symbols: Option<Vec<String>>,
    file_symbols: Option<Vec<String>>,
) -> Vec<String> {
    let mut symbols = HashSet::new();
    for symbol in db_symbols
        .into_iter()
        .flatten()
        .chain(file_symbols.into_iter().flatten())
    {
        let normalized = normalize_binance_symbol(&symbol);
        if !normalized.is_empty() {
            symbols.insert(normalized);
        }
    }
    let mut list = symbols.into_iter().collect::<Vec<_>>();
    list.sort();
    list
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merge_symbol_sources_prefers_broad_db_coverage_over_narrow_file_cache() {
        let merged = merge_symbol_sources(
            Some(vec![
                "BTCUSDT".to_string(),
                "ETHUSDT".to_string(),
                "SOLUSDT".to_string(),
            ]),
            Some(vec!["BINANCE:SOLUSDT".to_string()]),
        );

        assert_eq!(
            merged,
            vec![
                "BTCUSDT".to_string(),
                "ETHUSDT".to_string(),
                "SOLUSDT".to_string()
            ]
        );
    }

    #[test]
    fn merge_symbol_sources_still_supports_file_only_fallback() {
        let merged = merge_symbol_sources(None, Some(vec!["BINANCE:SOLUSDT@PERP".to_string()]));

        assert_eq!(merged, vec!["SOLUSDT".to_string()]);
    }
}
