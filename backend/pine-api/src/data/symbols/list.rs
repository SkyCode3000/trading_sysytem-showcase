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
}
