use super::*;

impl DataProvider {
    #[tracing::instrument(skip(self), fields(country_code = %country_code, field = %field))]
    pub(in crate::data) async fn fetch_fred_series(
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
    pub(in crate::data) async fn fetch_quandl_series(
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
    pub(in crate::data) async fn fetch_currency_rates(
        &self,
        from: &str,
        to: &str,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let end_date = Utc::now().date_naive();
        let start_date = end_date
            .checked_sub_signed(Duration::days(365))
            .unwrap_or(end_date);
        self.fetch_currency_rates_between(from, to, start_date, end_date)
            .await
    }

    pub(in crate::data) async fn fetch_currency_rates_between(
        &self,
        from: &str,
        to: &str,
        start_date: NaiveDate,
        end_date: NaiveDate,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        if let Some(symbol) = yahoo_currency_symbol(from, to) {
            if let Ok(series) = self
                .fetch_yahoo_currency_rates_between(&symbol, start_date, end_date)
                .await
            {
                if !series.is_empty() {
                    return Ok(series);
                }
            }
        }

        let url = format!(
            "https://api.frankfurter.app/{}..{}?from={}&to={}",
            start_date.format("%Y-%m-%d"),
            end_date.format("%Y-%m-%d"),
            from.to_uppercase(),
            to.to_uppercase()
        );
        let start = Instant::now();
        let response = self.inner.client.get(&url).send().await.map_err(|e| {
            record_external_latency(
                "frankfurter",
                "timeseries",
                "error",
                start.elapsed().as_secs_f64(),
            );
            DataError::FetchError(e.to_string())
        })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("frankfurter", "timeseries", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("frankfurter", "timeseries", "ok", elapsed);
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        Ok(parse_exchange_rates(&payload))
    }

    async fn fetch_yahoo_currency_rates_between(
        &self,
        symbol: &str,
        start_date: NaiveDate,
        end_date: NaiveDate,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let period1 = date_to_seconds(start_date);
        let period2 = date_to_seconds(
            end_date
                .checked_add_signed(Duration::days(1))
                .unwrap_or(end_date),
        );
        let url = format!(
            "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?period1={period1}&period2={period2}&interval=1d"
        );
        let start = Instant::now();
        let response = self
            .inner
            .client
            .get(&url)
            .header(
                reqwest::header::USER_AGENT,
                "Mozilla/5.0 pine-local-compare",
            )
            .send()
            .await
            .map_err(|e| {
                record_external_latency(
                    "yahoo_finance",
                    "currency_chart",
                    "error",
                    start.elapsed().as_secs_f64(),
                );
                DataError::FetchError(e.to_string())
            })?;
        let elapsed = start.elapsed().as_secs_f64();
        if !response.status().is_success() {
            record_external_latency("yahoo_finance", "currency_chart", "error", elapsed);
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(DataError::ApiError {
                status: status.as_u16(),
                message: body,
            });
        }
        record_external_latency("yahoo_finance", "currency_chart", "ok", elapsed);
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        Ok(parse_yahoo_currency_chart(&payload))
    }
}

fn yahoo_currency_symbol(from: &str, to: &str) -> Option<String> {
    let from = from.trim().to_ascii_uppercase();
    let to = to.trim().to_ascii_uppercase();
    if from.is_empty() || to.is_empty() || from == to {
        return None;
    }
    if from == "USD" {
        return Some(format!("{to}=X"));
    }
    if to == "USD" {
        return Some(format!("{from}USD=X"));
    }
    Some(format!("{from}{to}=X"))
}

fn date_to_seconds(date: NaiveDate) -> i64 {
    NaiveDateTime::new(date, chrono::NaiveTime::from_hms_opt(0, 0, 0).unwrap())
        .and_utc()
        .timestamp()
}
