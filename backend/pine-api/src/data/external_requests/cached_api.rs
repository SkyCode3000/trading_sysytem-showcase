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

    pub async fn get_currency_rate_range(
        &self,
        from: &str,
        to: &str,
        start_time: i64,
        end_time: i64,
    ) -> Result<Vec<TimeSeriesData>, DataError> {
        let Some((start_date, end_date)) = currency_rate_range_dates(start_time, end_time) else {
            return self.get_currency_rate(from, to).await;
        };
        let key = format!(
            "{}:{}:{}:{}",
            from.to_uppercase(),
            to.to_uppercase(),
            start_date,
            end_date
        );
        {
            let cache = self.inner.currency_cache.read().await;
            if let Some(value) = cache.get(&key) {
                return Ok(value.clone());
            }
        }
        let series = self
            .fetch_currency_rates_between(from, to, start_date, end_date)
            .await?;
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
}

fn currency_rate_range_dates(start_time: i64, end_time: i64) -> Option<(NaiveDate, NaiveDate)> {
    let start = chrono::DateTime::<Utc>::from_timestamp_millis(start_time)?.date_naive();
    let end = chrono::DateTime::<Utc>::from_timestamp_millis(end_time)?.date_naive();
    if start <= end {
        Some((start, end))
    } else {
        Some((end, start))
    }
}
