use super::*;

impl DataProvider {
    #[tracing::instrument(skip(self), fields(symbol = %symbol))]
    pub(in crate::data) async fn fetch_binance_symbol_info(
        &self,
        symbol: &str,
    ) -> Result<(SymbolInfo, Option<String>), DataError> {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            return Err(DataError::InvalidRequest("Symbol is empty".to_string()));
        }
        let path = format!("api/v3/exchangeInfo?symbol={}", symbol);

        let start = Instant::now();
        let response = match self.request_binance_with_retry(&path).await {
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

        let info: ExchangeInfo = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;

        let timezone = info.timezone.clone();
        let symbol_info = info
            .symbols
            .into_iter()
            .find(|s| s.symbol == symbol)
            .ok_or_else(|| DataError::SymbolNotFound(symbol.to_string()))?;

        Ok((symbol_info, timezone))
    }
}
