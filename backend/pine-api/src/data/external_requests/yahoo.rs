use super::*;

impl DataProvider {
    #[tracing::instrument(
        skip(self),
        fields(symbol = %symbol, start_time = start_time, end_time = end_time)
    )]
    pub(in crate::data) async fn fetch_yahoo_events(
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
    pub(in crate::data) async fn fetch_yahoo_earnings(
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
    pub(in crate::data) async fn fetch_yahoo_financial(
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
}
