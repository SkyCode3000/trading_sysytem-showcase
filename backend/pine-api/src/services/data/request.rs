use crate::data::normalize_binance_symbol;
use crate::error::ApiError;
use crate::services::query::optional_trimmed_owned;

use super::{DataQuery, MarketTicksQuery};

const MAX_OHLCV_LIMIT: u32 = 50_000;
const MAX_MARKET_TICKS_LIMIT: u32 = 1_000;

#[derive(Debug, Clone, Hash, PartialEq, Eq)]
pub(super) struct OhlcvRequestKey {
    pub(super) symbol: String,
    pub(super) timeframe: String,
    pub(super) start_time: Option<i64>,
    pub(super) end_time: Option<i64>,
    pub(super) limit: Option<u32>,
}

#[derive(Debug, Clone)]
pub(super) struct OhlcvDataRequest {
    pub(super) symbol: String,
    pub(super) timeframe: String,
    pub(super) start_time: Option<i64>,
    pub(super) end_time: Option<i64>,
    pub(super) limit: Option<u32>,
    key: OhlcvRequestKey,
}

impl OhlcvDataRequest {
    pub(super) fn from_parts(
        symbol: String,
        timeframe: String,
        query: DataQuery,
    ) -> Result<Self, ApiError> {
        validate_time_range(query.start_time, query.end_time)?;
        let symbol = normalize_required_path_param("symbol", symbol)?;
        let timeframe = normalize_required_path_param("timeframe", timeframe)?;
        let limit = validate_limit("limit", query.limit, MAX_OHLCV_LIMIT)?;
        let key = OhlcvRequestKey {
            symbol: normalize_binance_symbol(&symbol),
            timeframe: timeframe.clone(),
            start_time: query.start_time,
            end_time: query.end_time,
            limit,
        };

        Ok(Self {
            symbol,
            timeframe,
            start_time: query.start_time,
            end_time: query.end_time,
            limit,
            key,
        })
    }

    pub(super) fn key(&self) -> OhlcvRequestKey {
        self.key.clone()
    }
}

#[derive(Debug, Clone)]
pub(super) struct MarketTicksRequest {
    pub(super) symbol: String,
    pub(super) start_time: Option<i64>,
    pub(super) end_time: Option<i64>,
    pub(super) limit: Option<u32>,
}

impl MarketTicksRequest {
    pub(super) fn from_parts(symbol: String, query: MarketTicksQuery) -> Result<Self, ApiError> {
        validate_time_range(query.start_time, query.end_time)?;
        let symbol = normalize_required_path_param("symbol", symbol)?;
        let limit = validate_limit("limit", query.limit, MAX_MARKET_TICKS_LIMIT)?.or(Some(500));

        Ok(Self {
            symbol,
            start_time: query.start_time,
            end_time: query.end_time,
            limit,
        })
    }
}

fn normalize_required_path_param(field: &str, value: String) -> Result<String, ApiError> {
    let normalized = optional_trimmed_owned(Some(&value))
        .ok_or_else(|| ApiError::invalid_request(format!("{field} cannot be empty")))?;
    if normalized.chars().any(char::is_control) {
        return Err(ApiError::invalid_request(format!(
            "{field} cannot contain control characters"
        )));
    }
    Ok(normalized)
}

fn validate_time_range(start_time: Option<i64>, end_time: Option<i64>) -> Result<(), ApiError> {
    for (field, value) in [("startTime", start_time), ("endTime", end_time)] {
        if value.is_some_and(|value| value < 0) {
            return Err(ApiError::invalid_request(format!(
                "{field} must be a non-negative Unix timestamp in milliseconds"
            )));
        }
    }
    if let (Some(start), Some(end)) = (start_time, end_time) {
        if start > end {
            return Err(ApiError::invalid_request(
                "startTime must be less than or equal to endTime",
            ));
        }
    }
    Ok(())
}

fn validate_limit(field: &str, value: Option<u32>, max: u32) -> Result<Option<u32>, ApiError> {
    match value {
        Some(0) => Err(ApiError::invalid_request(format!(
            "{field} must be at least 1"
        ))),
        Some(value) if value > max => Err(ApiError::invalid_request(format!(
            "{field} must be less than or equal to {max}"
        ))),
        value => Ok(value),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ohlcv_request_trims_display_fields_and_normalizes_coalesce_key() {
        let request = OhlcvDataRequest::from_parts(
            " BINANCE:solusdt@kline ".to_string(),
            " 1h ".to_string(),
            DataQuery {
                start_time: Some(1_700_000_000_000),
                end_time: Some(1_700_003_600_000),
                limit: Some(100),
            },
        )
        .expect("valid request");

        assert_eq!(request.symbol, "BINANCE:solusdt@kline");
        assert_eq!(request.timeframe, "1h");
        assert_eq!(
            request.key(),
            OhlcvRequestKey {
                symbol: "SOLUSDT".to_string(),
                timeframe: "1h".to_string(),
                start_time: Some(1_700_000_000_000),
                end_time: Some(1_700_003_600_000),
                limit: Some(100),
            }
        );
    }

    #[test]
    fn request_validation_rejects_empty_path_params() {
        let err = OhlcvDataRequest::from_parts(
            " ".to_string(),
            "1h".to_string(),
            DataQuery {
                start_time: None,
                end_time: None,
                limit: None,
            },
        )
        .expect_err("empty symbol should be invalid");

        assert_eq!(err.message, "symbol cannot be empty");
    }

    #[test]
    fn request_validation_rejects_inverted_time_range() {
        let err = OhlcvDataRequest::from_parts(
            "SOLUSDT".to_string(),
            "1h".to_string(),
            DataQuery {
                start_time: Some(20),
                end_time: Some(10),
                limit: None,
            },
        )
        .expect_err("inverted range should be invalid");

        assert_eq!(
            err.message,
            "startTime must be less than or equal to endTime"
        );
    }

    #[test]
    fn request_validation_rejects_zero_or_oversized_limits() {
        let zero = MarketTicksRequest::from_parts(
            "SOLUSDT".to_string(),
            MarketTicksQuery {
                start_time: None,
                end_time: None,
                limit: Some(0),
            },
        )
        .expect_err("zero limit should be invalid");
        assert_eq!(zero.message, "limit must be at least 1");

        let oversized = MarketTicksRequest::from_parts(
            "SOLUSDT".to_string(),
            MarketTicksQuery {
                start_time: None,
                end_time: None,
                limit: Some(MAX_MARKET_TICKS_LIMIT + 1),
            },
        )
        .expect_err("oversized limit should be invalid");
        assert_eq!(
            oversized.message,
            "limit must be less than or equal to 1000"
        );
    }

    #[test]
    fn market_ticks_request_applies_default_limit_in_service_layer() {
        let request = MarketTicksRequest::from_parts(
            " SOLUSDT ".to_string(),
            MarketTicksQuery {
                start_time: None,
                end_time: None,
                limit: None,
            },
        )
        .expect("valid request");

        assert_eq!(request.symbol, "SOLUSDT");
        assert_eq!(request.limit, Some(500));
    }
}
