use super::*;

impl DataProvider {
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
    pub(super) async fn fetch_binance_klines(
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
    pub(super) async fn fetch_binance_klines_page(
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
        if self.is_invalid_binance_symbol(&symbol).await {
            return Err(DataError::SymbolNotFound(symbol));
        }
        let mut path = format!("api/v3/klines?symbol={}&interval={}", symbol, timeframe);

        if let Some(start) = start_time {
            path.push_str(&format!("&startTime={}", start));
        }
        if let Some(end) = end_time {
            path.push_str(&format!("&endTime={}", end));
        }
        path.push_str(&format!("&limit={}", limit.unwrap_or(1000)));

        tracing::debug!("Fetching data from Binance: {}", path);

        let start = Instant::now();
        let response = match self.request_binance_with_retry(&path).await {
            Ok(response) => {
                record_external_latency("binance", "klines", "ok", start.elapsed().as_secs_f64());
                response
            }
            Err(err) => {
                if binance_invalid_symbol_error(&err) {
                    self.remember_invalid_binance_symbol(&symbol).await;
                }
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

        tracing::debug!("Fetched {} bars for {}/{}", bars.len(), symbol, timeframe);

        Ok(bars)
    }

    async fn is_invalid_binance_symbol(&self, symbol: &str) -> bool {
        self.inner
            .invalid_binance_symbols
            .read()
            .await
            .contains(symbol)
    }

    async fn remember_invalid_binance_symbol(&self, symbol: &str) {
        self.inner
            .invalid_binance_symbols
            .write()
            .await
            .insert(symbol.to_string());
    }
}

fn binance_invalid_symbol_error(error: &DataError) -> bool {
    match error {
        DataError::ApiError {
            status: 400,
            message,
        } => message.contains("\"code\":-1121") || message.contains("Invalid symbol"),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_binance_invalid_symbol_error() {
        let error = DataError::ApiError {
            status: 400,
            message: r#"{"code":-1121,"msg":"Invalid symbol."}"#.to_string(),
        };

        assert!(binance_invalid_symbol_error(&error));
    }
}
