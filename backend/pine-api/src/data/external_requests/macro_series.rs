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
}
