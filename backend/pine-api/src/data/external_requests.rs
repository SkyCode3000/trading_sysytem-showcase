//! External request.* data sources for the real data provider.

use super::*;

impl DataProvider {
    pub async fn get_dividends(
        &self,
        symbol: &str,
        start_time: i64,
        end_time: i64,
    ) -> Result<Vec<DividendData>, DataError> {
        let key = format!("{}:{start_time}:{end_time}", symbol.to_uppercase());
        {
            let cache = self.inner.dividends_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let events = self
            .fetch_yahoo_events(symbol, start_time, end_time)
            .await?;
        let dividends = events.dividends;
        let mut cache = self.inner.dividends_cache.write().await;
        cache.insert(key, dividends.clone());
        Ok(dividends)
    }

    pub async fn get_splits(
        &self,
        symbol: &str,
        start_time: i64,
        end_time: i64,
    ) -> Result<Vec<SplitData>, DataError> {
        let key = format!("{}:{start_time}:{end_time}", symbol.to_uppercase());
        {
            let cache = self.inner.splits_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let events = self
            .fetch_yahoo_events(symbol, start_time, end_time)
            .await?;
        let splits = events.splits;
        let mut cache = self.inner.splits_cache.write().await;
        cache.insert(key, splits.clone());
        Ok(splits)
    }

    pub async fn get_earnings(
        &self,
        symbol: &str,
        start_time: i64,
        end_time: i64,
    ) -> Result<Vec<EarningsData>, DataError> {
        let key = format!("{}:{start_time}:{end_time}", symbol.to_uppercase());
        {
            let cache = self.inner.earnings_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let earnings = self
            .fetch_yahoo_earnings(symbol, start_time, end_time)
            .await?;
        let mut cache = self.inner.earnings_cache.write().await;
        cache.insert(key, earnings.clone());
        Ok(earnings)
    }

    pub async fn get_financial(
        &self,
        symbol: &str,
        financial_id: &str,
        period: &str,
    ) -> Result<Vec<FinancialData>, DataError> {
        let key = format!(
            "{}:{}:{}",
            symbol.to_uppercase(),
            financial_id.to_uppercase(),
            period.to_uppercase()
        );
        {
            let cache = self.inner.financial_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let financial = self
            .fetch_yahoo_financial(symbol, financial_id, period)
            .await?;
        let mut cache = self.inner.financial_cache.write().await;
        cache.insert(key, financial.clone());
        Ok(financial)
    }

    pub async fn get_economic(
        &self,
        country_code: &str,
        field: &str,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let key = format!("{}:{}", country_code.to_uppercase(), field.to_uppercase());
        {
            let cache = self.inner.economic_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let series = self.fetch_fred_series(country_code, field).await?;
        let mut cache = self.inner.economic_cache.write().await;
        cache.insert(key, series.clone());
        Ok(series)
    }

    pub async fn get_quandl(
        &self,
        ticker: &str,
        index: i64,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let key = format!("{}:{}", ticker.to_uppercase(), index);
        {
            let cache = self.inner.quandl_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let series = self.fetch_quandl_series(ticker, index).await?;
        let mut cache = self.inner.quandl_cache.write().await;
        cache.insert(key, series.clone());
        Ok(series)
    }

    pub async fn get_currency_rate(
        &self,
        from: &str,
        to: &str,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let key = format!("{}:{}", from.to_uppercase(), to.to_uppercase());
        {
            let cache = self.inner.currency_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let series = self.fetch_currency_rates(from, to).await?;
        let mut cache = self.inner.currency_cache.write().await;
        cache.insert(key, series.clone());
        Ok(series)
    }

    pub async fn get_seed_bars(&self, source: &str, symbol: &str) -> Result<Vec<Bar>, DataError> {
        let key = format!("{}:{}", source, symbol);
        {
            let cache = self.inner.seed_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let bars = self.load_seed_bars(source, symbol).await?;
        let mut cache = self.inner.seed_cache.write().await;
        cache.insert(key, bars.clone());
        Ok(bars)
    }

    #[tracing::instrument(skip(self), fields(symbol = %symbol))]
    pub(super) async fn fetch_binance_symbol_info(
        &self,
        symbol: &str,
    ) -> Result<(SymbolInfo, Option<String>), DataError> {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            return Err(DataError::InvalidRequest("Symbol is empty".to_string()));
        }
        let url = format!(
            "{}?symbol={}",
            self.binance_url("api/v3/exchangeInfo"),
            symbol
        );

        let start = Instant::now();
        let response = match self
            .request_with_retry(|| self.inner.client.get(&url))
            .await
        {
            Ok(response) => {
                record_external_latency(
                    "yahoo",
                    "quote_summary",
                    "ok",
                    start.elapsed().as_secs_f64(),
                );
                response
            }
            Err(err) => {
                record_external_latency(
                    "yahoo",
                    "quote_summary",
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

    #[tracing::instrument(
        skip(self),
        fields(symbol = %symbol, start_time = start_time, end_time = end_time)
    )]
    async fn fetch_yahoo_events(
        &self,
        symbol: &str,
        start_time: i64,
        end_time: i64,
    ) -> Result<YahooEvents, DataError> {
        let yahoo_symbol = yahoo_symbol(symbol);
        let (start_sec, end_sec) = normalize_time_range(start_time, end_time);
        let url = format!(
            "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval=1d&events=div%2Csplits&includeAdjustedClose=true&period1={}&period2={}",
            yahoo_symbol, start_sec, end_sec
        );
        let start = Instant::now();
        let response = self.inner.client.get(&url).send().await.map_err(|e| {
            record_external_latency("yahoo", "events", "error", start.elapsed().as_secs_f64());
            DataError::FetchError(e.to_string())
        })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("yahoo", "events", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("yahoo", "events", "ok", elapsed);
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        let mut dividends = Vec::new();
        let mut splits = Vec::new();
        if let Some(events) = payload
            .get("chart")
            .and_then(|v| v.get("result"))
            .and_then(|v| v.get(0))
            .and_then(|v| v.get("events"))
        {
            if let Some(divs) = events.get("dividends").and_then(|v| v.as_object()) {
                for entry in divs.values() {
                    let date = entry.get("date").and_then(|v| v.as_i64()).unwrap_or(0);
                    let amount = entry.get("amount").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    dividends.push(DividendData {
                        ex_date: date.saturating_mul(1000),
                        pay_date: None,
                        amount,
                        currency: String::new(),
                    });
                }
            }
            if let Some(splits_map) = events.get("splits").and_then(|v| v.as_object()) {
                for entry in splits_map.values() {
                    let date = entry.get("date").and_then(|v| v.as_i64()).unwrap_or(0);
                    let numerator = entry
                        .get("numerator")
                        .and_then(|v| v.as_f64())
                        .unwrap_or(1.0);
                    let denominator = entry
                        .get("denominator")
                        .and_then(|v| v.as_f64())
                        .unwrap_or(1.0);
                    splits.push(SplitData {
                        date: date.saturating_mul(1000),
                        numerator,
                        denominator,
                    });
                }
            }
        }
        Ok(YahooEvents { dividends, splits })
    }

    #[tracing::instrument(
        skip(self),
        fields(symbol = %symbol, start_time = start_time, end_time = end_time)
    )]
    async fn fetch_yahoo_earnings(
        &self,
        symbol: &str,
        start_time: i64,
        end_time: i64,
    ) -> Result<Vec<EarningsData>, DataError> {
        let yahoo_symbol = yahoo_symbol(symbol);
        let url = format!(
            "https://query1.finance.yahoo.com/v10/finance/quoteSummary/{}?modules=earningsHistory",
            yahoo_symbol
        );
        let start = Instant::now();
        let response = self.inner.client.get(&url).send().await.map_err(|e| {
            record_external_latency(
                "yahoo",
                "earnings_history",
                "error",
                start.elapsed().as_secs_f64(),
            );
            DataError::FetchError(e.to_string())
        })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("yahoo", "earnings_history", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("yahoo", "earnings_history", "ok", elapsed);
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        let mut results = Vec::new();
        if let Some(history) = payload
            .get("quoteSummary")
            .and_then(|v| v.get("result"))
            .and_then(|v| v.get(0))
            .and_then(|v| v.get("earningsHistory"))
            .and_then(|v| v.get("history"))
            .and_then(|v| v.as_array())
        {
            for entry in history {
                let quarter = entry
                    .get("quarter")
                    .and_then(|v| v.get("raw"))
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0)
                    .saturating_mul(1000);
                if !time_in_range(quarter, start_time, end_time) {
                    continue;
                }
                let actual = entry
                    .get("epsActual")
                    .and_then(|v| v.get("raw"))
                    .and_then(|v| v.as_f64());
                let estimate = entry
                    .get("epsEstimate")
                    .and_then(|v| v.get("raw"))
                    .and_then(|v| v.as_f64());
                let revenue = entry
                    .get("revenue")
                    .and_then(|v| v.get("raw"))
                    .and_then(|v| v.as_f64());
                results.push(EarningsData {
                    report_date: quarter,
                    actual,
                    estimate,
                    standardized: None,
                    revenue,
                    period_end_time: None,
                });
            }
        }
        Ok(results)
    }

    #[tracing::instrument(
        skip(self),
        fields(symbol = %symbol, financial_id = %financial_id, period = %period)
    )]
    async fn fetch_yahoo_financial(
        &self,
        symbol: &str,
        financial_id: &str,
        period: &str,
    ) -> Result<Vec<FinancialData>, DataError> {
        let yahoo_symbol = yahoo_symbol(symbol);
        let period_upper = period.trim().to_uppercase();
        let modules = if period_upper == "FQ" {
            "incomeStatementHistoryQuarterly,balanceSheetHistoryQuarterly,cashflowStatementHistoryQuarterly,price,financialData"
        } else {
            "incomeStatementHistory,balanceSheetHistory,cashflowStatementHistory,price,financialData"
        };
        let url = format!(
            "https://query1.finance.yahoo.com/v10/finance/quoteSummary/{}?modules={}",
            yahoo_symbol, modules
        );
        let start = Instant::now();
        let response = self.inner.client.get(&url).send().await.map_err(|e| {
            record_external_latency(
                "yahoo",
                "financials",
                "error",
                start.elapsed().as_secs_f64(),
            );
            DataError::FetchError(e.to_string())
        })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("yahoo", "financials", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("yahoo", "financials", "ok", elapsed);
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        let data = payload
            .get("quoteSummary")
            .and_then(|v| v.get("result"))
            .and_then(|v| v.get(0))
            .ok_or_else(|| DataError::ParseError("Missing quoteSummary data".to_string()))?;
        let currency = data
            .get("price")
            .and_then(|v| v.get("currency"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let mut series_map: HashMap<String, Vec<FinancialData>> = HashMap::new();
        collect_financial_section(
            data.get("incomeStatementHistory")
                .and_then(|v| v.get("incomeStatementHistory")),
            &currency,
            &mut series_map,
        );
        collect_financial_section(
            data.get("incomeStatementHistoryQuarterly")
                .and_then(|v| v.get("incomeStatementHistory")),
            &currency,
            &mut series_map,
        );
        collect_financial_section(
            data.get("balanceSheetHistory")
                .and_then(|v| v.get("balanceSheetStatements")),
            &currency,
            &mut series_map,
        );
        collect_financial_section(
            data.get("balanceSheetHistoryQuarterly")
                .and_then(|v| v.get("balanceSheetStatements")),
            &currency,
            &mut series_map,
        );
        collect_financial_section(
            data.get("cashflowStatementHistory")
                .and_then(|v| v.get("cashflowStatements")),
            &currency,
            &mut series_map,
        );
        collect_financial_section(
            data.get("cashflowStatementHistoryQuarterly")
                .and_then(|v| v.get("cashflowStatements")),
            &currency,
            &mut series_map,
        );
        if let Some(financial_data) = data.get("financialData") {
            collect_financial_point(financial_data, &currency, &mut series_map);
        }

        let key = normalize_financial_id(financial_id);
        let mut out = series_map.remove(&key).unwrap_or_default();
        out.sort_by_key(|item| item.period_end);
        Ok(out)
    }

    #[tracing::instrument(skip(self), fields(country_code = %country_code, field = %field))]
    async fn fetch_fred_series(
        &self,
        country_code: &str,
        field: &str,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let series_id = fred_series_id(country_code, field)?;
        let end_date = Utc::now().date_naive();
        let start_date = end_date.with_year(end_date.year() - 10).unwrap_or(end_date);
        let url = format!(
            "https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}&cosd={}&coed={}",
            start_date.format("%Y-%m-%d"),
            end_date.format("%Y-%m-%d")
        );
        let start = Instant::now();
        let response = self.inner.client.get(&url).send().await.map_err(|e| {
            record_external_latency("fred", "series", "error", start.elapsed().as_secs_f64());
            DataError::FetchError(e.to_string())
        })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("fred", "series", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("fred", "series", "ok", elapsed);
        let body = response
            .text()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        Ok(parse_fred_csv(&body))
    }

    #[tracing::instrument(skip(self), fields(ticker = %ticker, index = index))]
    async fn fetch_quandl_series(
        &self,
        ticker: &str,
        index: i64,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let api_key = std::env::var("NASDAQ_DATA_LINK_API_KEY")
            .or_else(|_| std::env::var("QUANDL_API_KEY"))
            .ok();
        let mut url =
            format!("https://data.nasdaq.com/api/v3/datasets/{ticker}.json?order=asc&limit=10000");
        if let Some(key) = api_key {
            url.push_str(&format!("&api_key={}", key));
        }
        let start = Instant::now();
        let response = self.inner.client.get(&url).send().await.map_err(|e| {
            record_external_latency("quandl", "dataset", "error", start.elapsed().as_secs_f64());
            DataError::FetchError(e.to_string())
        })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("quandl", "dataset", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("quandl", "dataset", "ok", elapsed);
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        Ok(parse_quandl_dataset(&payload, index))
    }

    #[tracing::instrument(skip(self), fields(from = %from, to = %to))]
    async fn fetch_currency_rates(
        &self,
        from: &str,
        to: &str,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let end_date = Utc::now().date_naive();
        let start_date = end_date
            .checked_sub_signed(Duration::days(365))
            .unwrap_or(end_date);
        let url = format!(
            "https://api.exchangerate.host/timeseries?start_date={}&end_date={}&base={}&symbols={}",
            start_date.format("%Y-%m-%d"),
            end_date.format("%Y-%m-%d"),
            from.to_uppercase(),
            to.to_uppercase()
        );
        let start = Instant::now();
        let response = self.inner.client.get(&url).send().await.map_err(|e| {
            record_external_latency(
                "exchangerate",
                "timeseries",
                "error",
                start.elapsed().as_secs_f64(),
            );
            DataError::FetchError(e.to_string())
        })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("exchangerate", "timeseries", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("exchangerate", "timeseries", "ok", elapsed);
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        Ok(parse_exchange_rates(&payload))
    }

    async fn load_seed_bars(&self, source: &str, symbol: &str) -> Result<Vec<Bar>, DataError> {
        let mut path = std::path::PathBuf::from("data");
        path.push("seed");
        if source.starts_with("file:") {
            let raw = source.trim_start_matches("file:");
            path = std::path::PathBuf::from(raw);
        } else if source.ends_with(".csv") {
            path = std::path::PathBuf::from(source);
        } else {
            path.push(source);
            path.push(format!("{symbol}.csv"));
        }
        let content =
            std::fs::read_to_string(&path).map_err(|e| DataError::InvalidRequest(e.to_string()))?;
        Ok(parse_seed_csv(&content))
    }
}
