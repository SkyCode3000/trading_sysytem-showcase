use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::paper_trade::{PaperOrderType, SymbolExecutionRules, SymbolRules};

use super::{ExchangeAdapterError, ExchangeVenue};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BinanceRuleMarket {
    Spot,
    UsdmFutures,
}

impl Default for BinanceRuleMarket {
    fn default() -> Self {
        Self::Spot
    }
}

impl BinanceRuleMarket {
    pub fn default_exchange_info_url(self, testnet: bool) -> &'static str {
        match (self, testnet) {
            (Self::Spot, false) => "https://api.binance.com/api/v3/exchangeInfo",
            (Self::Spot, true) => "https://testnet.binance.vision/api/v3/exchangeInfo",
            (Self::UsdmFutures, false) => "https://fapi.binance.com/fapi/v1/exchangeInfo",
            (Self::UsdmFutures, true) => "https://testnet.binancefuture.com/fapi/v1/exchangeInfo",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BinanceSymbolRuleSet {
    pub symbol: String,
    pub market: BinanceRuleMarket,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_asset: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quote_asset: Option<String>,
    pub symbol_rules: SymbolRules,
    pub execution_rules: SymbolExecutionRules,
}

pub async fn fetch_binance_symbol_rules(
    symbol: &str,
    market: BinanceRuleMarket,
    testnet: bool,
    endpoint: Option<&str>,
    max_leverage: Option<f64>,
) -> Result<BinanceSymbolRuleSet, ExchangeAdapterError> {
    let endpoint = endpoint.unwrap_or_else(|| market.default_exchange_info_url(testnet));
    let response = reqwest::Client::new()
        .get(endpoint)
        .query(&[("symbol", symbol.trim().to_ascii_uppercase())])
        .send()
        .await
        .map_err(|error| {
            ExchangeAdapterError::new(
                ExchangeVenue::Testnet,
                "binance_exchange_info_request_failed",
                error.to_string(),
            )
        })?;
    let status = response.status();
    if !status.is_success() {
        return Err(ExchangeAdapterError::new(
            ExchangeVenue::Testnet,
            "binance_exchange_info_rejected",
            format!("Binance exchangeInfo returned HTTP {status}."),
        ));
    }
    let value = response.json::<Value>().await.map_err(|error| {
        ExchangeAdapterError::new(
            ExchangeVenue::Testnet,
            "binance_exchange_info_decode_failed",
            error.to_string(),
        )
    })?;
    parse_binance_exchange_info(&value, symbol, market, max_leverage)
}

pub fn parse_binance_exchange_info(
    value: &Value,
    symbol: &str,
    market: BinanceRuleMarket,
    max_leverage: Option<f64>,
) -> Result<BinanceSymbolRuleSet, ExchangeAdapterError> {
    let symbol_upper = symbol.trim().to_ascii_uppercase();
    let symbol_value = value
        .get("symbols")
        .and_then(Value::as_array)
        .and_then(|symbols| {
            symbols.iter().find(|candidate| {
                candidate
                    .get("symbol")
                    .and_then(Value::as_str)
                    .map(|value| value.eq_ignore_ascii_case(&symbol_upper))
                    .unwrap_or(false)
            })
        })
        .or_else(|| {
            value
                .get("symbol")
                .and_then(Value::as_str)
                .filter(|value| value.eq_ignore_ascii_case(&symbol_upper))
                .map(|_| value)
        })
        .ok_or_else(|| {
            ExchangeAdapterError::new(
                ExchangeVenue::Testnet,
                "binance_symbol_not_found",
                format!("Symbol {symbol_upper} was not present in exchangeInfo."),
            )
        })?;

    let filters = symbol_value
        .get("filters")
        .and_then(Value::as_array)
        .ok_or_else(|| {
            ExchangeAdapterError::new(
                ExchangeVenue::Testnet,
                "binance_filters_missing",
                format!("Symbol {symbol_upper} does not contain filters."),
            )
        })?;

    let price_filter = find_filter(filters, "PRICE_FILTER");
    let lot_size = find_filter(filters, "LOT_SIZE");
    let min_notional = find_filter(filters, "MIN_NOTIONAL")
        .and_then(|filter| {
            number_field(filter, "minNotional").or_else(|| number_field(filter, "notional"))
        })
        .or_else(|| {
            find_filter(filters, "NOTIONAL").and_then(|filter| number_field(filter, "minNotional"))
        });

    let mintick = price_filter.and_then(|filter| enabled_number_field(filter, "tickSize"));
    let min_price = price_filter.and_then(|filter| enabled_number_field(filter, "minPrice"));
    let max_price = price_filter.and_then(|filter| enabled_number_field(filter, "maxPrice"));
    let min_qty = lot_size.and_then(|filter| enabled_number_field(filter, "minQty"));
    let max_qty = lot_size.and_then(|filter| enabled_number_field(filter, "maxQty"));
    let qty_step = lot_size.and_then(|filter| enabled_number_field(filter, "stepSize"));

    let order_types = symbol_value
        .get("orderTypes")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .map(|value| value.to_ascii_uppercase())
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let supported_order_types = supported_paper_order_types(&order_types);
    let post_only = order_types.iter().any(|value| value == "LIMIT_MAKER")
        || market == BinanceRuleMarket::UsdmFutures;
    let reduce_only = true;

    Ok(BinanceSymbolRuleSet {
        symbol: symbol_value
            .get("symbol")
            .and_then(Value::as_str)
            .unwrap_or(&symbol_upper)
            .to_string(),
        market,
        status: symbol_value
            .get("status")
            .and_then(Value::as_str)
            .map(str::to_string),
        base_asset: symbol_value
            .get("baseAsset")
            .or_else(|| symbol_value.get("baseAssetName"))
            .and_then(Value::as_str)
            .map(str::to_string),
        quote_asset: symbol_value
            .get("quoteAsset")
            .or_else(|| symbol_value.get("quoteAssetName"))
            .and_then(Value::as_str)
            .map(str::to_string),
        symbol_rules: SymbolRules {
            mintick,
            min_price,
            max_price,
            min_qty,
            max_qty,
            qty_step,
            min_notional,
        },
        execution_rules: SymbolExecutionRules {
            price_precision: price_filter
                .and_then(|filter| string_field(filter, "tickSize"))
                .and_then(decimal_places),
            qty_precision: lot_size
                .and_then(|filter| string_field(filter, "stepSize"))
                .and_then(decimal_places),
            supported_order_types: (!supported_order_types.is_empty())
                .then_some(supported_order_types),
            post_only: Some(post_only),
            reduce_only: Some(reduce_only),
            max_leverage,
        },
    })
}

fn find_filter<'a>(filters: &'a [Value], filter_type: &str) -> Option<&'a Value> {
    filters.iter().find(|filter| {
        filter
            .get("filterType")
            .and_then(Value::as_str)
            .map(|value| value == filter_type)
            .unwrap_or(false)
    })
}

fn number_field(value: &Value, field: &str) -> Option<f64> {
    value.get(field).and_then(|value| {
        value
            .as_f64()
            .or_else(|| value.as_str().and_then(|text| text.parse::<f64>().ok()))
    })
}

fn enabled_number_field(value: &Value, field: &str) -> Option<f64> {
    number_field(value, field).filter(|value| value.is_finite() && *value > 0.0)
}

fn string_field<'a>(value: &'a Value, field: &str) -> Option<&'a str> {
    value.get(field).and_then(Value::as_str)
}

fn decimal_places(value: &str) -> Option<u32> {
    let normalized = value.trim();
    if normalized.is_empty() {
        return None;
    }
    if normalized.parse::<f64>().ok()? <= 0.0 {
        return None;
    }
    let mantissa = normalized.split(['e', 'E']).next().unwrap_or(normalized);
    let decimals = mantissa
        .split_once('.')
        .map(|(_, decimals)| decimals.trim_end_matches('0').len())
        .unwrap_or(0);
    Some(decimals as u32)
}

fn supported_paper_order_types(order_types: &[String]) -> Vec<PaperOrderType> {
    let mut supported = Vec::new();
    if contains_any(order_types, &["LIMIT", "LIMIT_MAKER"]) {
        supported.push(PaperOrderType::Limit);
    }
    if contains_any(order_types, &["MARKET"]) {
        supported.push(PaperOrderType::Market);
    }
    if contains_any(
        order_types,
        &[
            "STOP_LOSS",
            "TAKE_PROFIT",
            "STOP_MARKET",
            "TAKE_PROFIT_MARKET",
        ],
    ) {
        supported.push(PaperOrderType::Stop);
    }
    if contains_any(
        order_types,
        &[
            "STOP_LOSS_LIMIT",
            "TAKE_PROFIT_LIMIT",
            "STOP",
            "TAKE_PROFIT",
        ],
    ) {
        supported.push(PaperOrderType::StopLimit);
    }
    supported
}

fn contains_any(values: &[String], needles: &[&str]) -> bool {
    needles
        .iter()
        .any(|needle| values.iter().any(|value| value == needle))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_spot_exchange_info_filters_into_paper_rules() {
        let value = serde_json::json!({
            "symbols": [{
                "symbol": "BTCUSDT",
                "status": "TRADING",
                "baseAsset": "BTC",
                "quoteAsset": "USDT",
                "orderTypes": ["LIMIT", "MARKET", "STOP_LOSS_LIMIT", "LIMIT_MAKER"],
                "filters": [
                    {"filterType": "PRICE_FILTER", "minPrice": "0.01000000", "maxPrice": "1000000.00000000", "tickSize": "0.01000000"},
                    {"filterType": "LOT_SIZE", "minQty": "0.00001000", "maxQty": "9000.00000000", "stepSize": "0.00001000"},
                    {"filterType": "MIN_NOTIONAL", "minNotional": "5.00000000"}
                ]
            }]
        });

        let parsed = parse_binance_exchange_info(&value, "btcusdt", BinanceRuleMarket::Spot, None)
            .expect("spot filters should parse");
        assert_eq!(parsed.symbol, "BTCUSDT");
        assert_eq!(parsed.symbol_rules.mintick, Some(0.01));
        assert_eq!(parsed.symbol_rules.min_price, Some(0.01));
        assert_eq!(parsed.symbol_rules.max_price, Some(1_000_000.0));
        assert_eq!(parsed.symbol_rules.min_qty, Some(0.00001));
        assert_eq!(parsed.symbol_rules.qty_step, Some(0.00001));
        assert_eq!(parsed.symbol_rules.min_notional, Some(5.0));
        assert_eq!(parsed.execution_rules.price_precision, Some(2));
        assert_eq!(parsed.execution_rules.qty_precision, Some(5));
        assert_eq!(parsed.execution_rules.post_only, Some(true));
        assert!(parsed
            .execution_rules
            .supported_order_types
            .as_ref()
            .unwrap()
            .contains(&PaperOrderType::StopLimit));
    }

    #[test]
    fn parses_usdm_notional_and_futures_post_only() {
        let value = serde_json::json!({
            "symbols": [{
                "symbol": "ETHUSDT",
                "status": "TRADING",
                "baseAsset": "ETH",
                "quoteAsset": "USDT",
                "orderTypes": ["LIMIT", "MARKET", "STOP", "STOP_MARKET", "TAKE_PROFIT_MARKET"],
                "filters": [
                    {"filterType": "PRICE_FILTER", "minPrice": "0.10", "maxPrice": "100000", "tickSize": "0.10"},
                    {"filterType": "LOT_SIZE", "minQty": "0.001", "maxQty": "10000", "stepSize": "0.001"},
                    {"filterType": "MIN_NOTIONAL", "notional": "100"}
                ]
            }]
        });

        let parsed = parse_binance_exchange_info(
            &value,
            "ETHUSDT",
            BinanceRuleMarket::UsdmFutures,
            Some(20.0),
        )
        .expect("futures filters should parse");
        assert_eq!(parsed.symbol_rules.min_notional, Some(100.0));
        assert_eq!(parsed.execution_rules.max_leverage, Some(20.0));
        assert_eq!(parsed.execution_rules.post_only, Some(true));
        let supported = parsed.execution_rules.supported_order_types.unwrap();
        assert!(supported.contains(&PaperOrderType::Stop));
        assert!(supported.contains(&PaperOrderType::StopLimit));
    }
}
