//! Symbol list, market stats, and syminfo lookup for the real data provider.

use super::*;

impl DataProvider {
    #[tracing::instrument(skip(self), fields(symbol = %symbol))]
    pub async fn get_syminfo(
        &self,
        symbol: &str,
    ) -> Result<pine_runtime::syminfo::Syminfo, DataError> {
        let yahoo = yahoo_symbol(symbol);
        let url = format!(
            "https://query1.finance.yahoo.com/v10/finance/quoteSummary/{}?modules=summaryProfile,price,financialData,defaultKeyStatistics",
            yahoo
        );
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
        let payload: serde_json::Value = response
            .json()
            .await
            .map_err(|e| DataError::ParseError(e.to_string()))?;
        let data = payload
            .get("quoteSummary")
            .and_then(|v| v.get("result"))
            .and_then(|v| v.get(0))
            .ok_or_else(|| DataError::ParseError("Missing quoteSummary data".to_string()))?;
        let mut info = pine_runtime::syminfo::Syminfo::default();
        info.ticker = Some(symbol.to_string());
        info.tickerid = Some(symbol.to_string());
        info.main_tickerid = Some(symbol.to_string());
        if let Some(price) = data.get("price") {
            info.currency = price
                .get("currency")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.prefix = price
                .get("exchangeName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.symbol_type = price
                .get("quoteType")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.description = price
                .get("longName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.timezone = price
                .get("exchangeTimezoneName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
        }
        if let Some(profile) = data.get("summaryProfile") {
            info.sector = profile
                .get("sector")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.industry = profile
                .get("industry")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.country = profile
                .get("country")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            info.employees = profile.get("fullTimeEmployees").and_then(|v| v.as_i64());
        }
        if let Some(stats) = data.get("defaultKeyStatistics") {
            info.shares_outstanding_total = stats
                .get("sharesOutstanding")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.shares_outstanding_float = stats
                .get("floatShares")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.earnings_per_share_ttm = stats
                .get("trailingEps")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
        }
        if let Some(financial) = data.get("financialData") {
            info.target_price_average = financial
                .get("targetMeanPrice")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.target_price_high = financial
                .get("targetHighPrice")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.target_price_low = financial
                .get("targetLowPrice")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
            info.target_price_median = financial
                .get("targetMedianPrice")
                .and_then(|v| v.get("raw"))
                .and_then(|v| v.as_f64());
        }
        Ok(info)
    }
}
