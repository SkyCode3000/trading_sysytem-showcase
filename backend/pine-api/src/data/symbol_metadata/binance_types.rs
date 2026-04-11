use super::*;

/// Exchange info response

#[derive(Debug, Deserialize)]
pub(in crate::data) struct ExchangeInfo {
    #[serde(default)]
    pub(in crate::data) timezone: Option<String>,
    pub(in crate::data) symbols: Vec<SymbolInfo>,
}

#[derive(Debug, Deserialize)]
pub(in crate::data) struct BinanceTicker24h {
    pub(in crate::data) symbol: String,
    #[serde(rename = "openPrice")]
    pub(in crate::data) open_price: String,
    #[serde(rename = "highPrice")]
    pub(in crate::data) high_price: String,
    #[serde(rename = "lowPrice")]
    pub(in crate::data) low_price: String,
    #[serde(rename = "lastPrice")]
    pub(in crate::data) last_price: String,
    #[serde(rename = "priceChangePercent")]
    pub(in crate::data) price_change_percent: String,
    #[serde(rename = "quoteVolume")]
    pub(in crate::data) quote_volume: String,
}

#[derive(Debug, Deserialize)]
pub(in crate::data) struct BinanceBookTicker {
    pub(in crate::data) symbol: String,
    #[serde(rename = "bidPrice")]
    pub(in crate::data) bid_price: String,
    #[serde(rename = "askPrice")]
    pub(in crate::data) ask_price: String,
}

/// Symbol info
#[derive(Debug, Deserialize)]
pub(in crate::data) struct SymbolInfo {
    pub(in crate::data) symbol: String,
    #[serde(default)]
    status: Option<String>,
    #[serde(default, rename = "isSpotTradingAllowed")]
    is_spot_trading_allowed: Option<bool>,
    #[serde(default)]
    permissions: Vec<String>,
    #[serde(default, rename = "baseAsset")]
    base_asset: Option<String>,
    #[serde(default, rename = "quoteAsset")]
    quote_asset: Option<String>,
    #[serde(default)]
    filters: Vec<SymbolFilter>,
}

impl SymbolInfo {
    pub(in crate::data) fn is_spot_tradeable(&self) -> bool {
        let status_ok = self
            .status
            .as_deref()
            .map(|status| status.eq_ignore_ascii_case("TRADING"))
            .unwrap_or(true);
        if !status_ok {
            return false;
        }

        let mut spot_allowed = self.is_spot_trading_allowed.unwrap_or(true);
        if !self.permissions.is_empty() {
            let has_spot = self
                .permissions
                .iter()
                .any(|permission| permission.eq_ignore_ascii_case("SPOT"));
            spot_allowed = spot_allowed && has_spot;
        }
        spot_allowed
    }

    pub(in crate::data) fn metadata(&self, exchange_timezone: Option<&str>) -> SymbolMetadata {
        let mut meta = SymbolMetadata::default();
        meta.basecurrency = self.base_asset.clone();
        meta.currency = self.quote_asset.clone();
        meta.timezone = exchange_timezone.map(str::to_string);

        if let Some(tick_size) = self.tick_size() {
            if let Some(info) = SymbolMetadata::from_tick_size(tick_size) {
                meta.mintick = info.mintick;
                meta.minmove = info.minmove;
                meta.pricescale = info.pricescale;
            }
        }
        if let Some((min_qty, max_qty, step)) = self.lot_size() {
            meta.min_qty = min_qty;
            meta.max_qty = max_qty;
            meta.qty_step = step;
        }
        if let Some(min_notional) = self.min_notional() {
            meta.min_notional = Some(min_notional);
        }

        meta
    }

    fn tick_size(&self) -> Option<&str> {
        self.filters.iter().find_map(|filter| match filter {
            SymbolFilter::PriceFilter { tick_size } => Some(tick_size.as_str()),
            SymbolFilter::LotSize { .. }
            | SymbolFilter::MinNotional { .. }
            | SymbolFilter::Notional { .. }
            | SymbolFilter::Unknown => None,
        })
    }

    fn lot_size(&self) -> Option<(Option<f64>, Option<f64>, Option<f64>)> {
        self.filters.iter().find_map(|filter| match filter {
            SymbolFilter::LotSize {
                min_qty,
                max_qty,
                step_size,
            } => {
                let min = min_qty.parse::<f64>().ok();
                let max = max_qty.parse::<f64>().ok();
                let step = step_size.parse::<f64>().ok();
                Some((min, max, step))
            }
            SymbolFilter::PriceFilter { .. }
            | SymbolFilter::MinNotional { .. }
            | SymbolFilter::Notional { .. }
            | SymbolFilter::Unknown => None,
        })
    }

    fn min_notional(&self) -> Option<f64> {
        self.filters.iter().find_map(|filter| match filter {
            SymbolFilter::MinNotional { min_notional } => min_notional.parse::<f64>().ok(),
            SymbolFilter::Notional { min_notional } => min_notional.parse::<f64>().ok(),
            SymbolFilter::PriceFilter { .. }
            | SymbolFilter::LotSize { .. }
            | SymbolFilter::Unknown => None,
        })
    }
}

/// Symbol filter (subset)
#[derive(Debug, Deserialize)]
#[serde(tag = "filterType")]
enum SymbolFilter {
    #[serde(rename = "PRICE_FILTER")]
    PriceFilter {
        #[serde(rename = "tickSize")]
        tick_size: String,
    },
    #[serde(rename = "LOT_SIZE")]
    LotSize {
        #[serde(rename = "minQty")]
        min_qty: String,
        #[serde(rename = "maxQty")]
        max_qty: String,
        #[serde(rename = "stepSize")]
        step_size: String,
    },
    #[serde(rename = "MIN_NOTIONAL")]
    MinNotional {
        #[serde(rename = "minNotional")]
        min_notional: String,
    },
    #[serde(rename = "NOTIONAL")]
    Notional {
        #[serde(rename = "minNotional")]
        min_notional: String,
    },
    #[serde(other)]
    Unknown,
}
