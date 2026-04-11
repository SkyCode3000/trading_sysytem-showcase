use super::*;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SymbolMarketStat {
    pub symbol: String,
    pub open_price: Option<f64>,
    pub high_price: Option<f64>,
    pub low_price: Option<f64>,
    pub last_price: Option<f64>,
    pub price_change_percent: Option<f64>,
    pub quote_volume: Option<f64>,
    pub volatility_percent: Option<f64>,
    pub bid_price: Option<f64>,
    pub ask_price: Option<f64>,
    pub spread_percent: Option<f64>,
    pub tick_size: Option<f64>,
    pub min_notional: Option<f64>,
}

impl SymbolMarketStat {
    pub(in crate::data) fn from_sources(
        value: BinanceTicker24h,
        book_ticker: Option<&BinanceBookTicker>,
        metadata: Option<&SymbolMetadata>,
    ) -> Self {
        let open_price = value.open_price.parse::<f64>().ok();
        let high_price = value.high_price.parse::<f64>().ok();
        let low_price = value.low_price.parse::<f64>().ok();
        let last_price = value.last_price.parse::<f64>().ok();
        let price_change_percent = value.price_change_percent.parse::<f64>().ok();
        let quote_volume = value.quote_volume.parse::<f64>().ok();
        let bid_price = book_ticker.and_then(|item| item.bid_price.parse::<f64>().ok());
        let ask_price = book_ticker.and_then(|item| item.ask_price.parse::<f64>().ok());
        let volatility_percent = match (open_price, high_price, low_price) {
            (Some(open), Some(high), Some(low)) if open > 0.0 => {
                Some(((high - low) / open) * 100.0)
            }
            _ => None,
        };
        let spread_percent = match (bid_price, ask_price) {
            (Some(bid), Some(ask)) if bid > 0.0 && ask > 0.0 => {
                let mid = (bid + ask) / 2.0;
                if mid > 0.0 {
                    Some(((ask - bid) / mid) * 100.0)
                } else {
                    None
                }
            }
            _ => None,
        };
        let tick_size = metadata.and_then(|item| item.mintick);
        let min_notional = metadata.and_then(|item| item.min_notional);

        Self {
            symbol: value.symbol,
            open_price,
            high_price,
            low_price,
            last_price,
            price_change_percent,
            quote_volume,
            volatility_percent,
            bid_price,
            ask_price,
            spread_percent,
            tick_size,
            min_notional,
        }
    }
}
