use super::*;

/// Exchange info response

#[derive(Debug, Deserialize)]
pub(super) struct ExchangeInfo {
    #[serde(default)]
    pub(super) timezone: Option<String>,
    pub(super) symbols: Vec<SymbolInfo>,
}

#[derive(Debug, Deserialize)]
pub(super) struct BinanceTicker24h {
    pub(super) symbol: String,
    #[serde(rename = "openPrice")]
    open_price: String,
    #[serde(rename = "highPrice")]
    high_price: String,
    #[serde(rename = "lowPrice")]
    low_price: String,
    #[serde(rename = "lastPrice")]
    last_price: String,
    #[serde(rename = "priceChangePercent")]
    price_change_percent: String,
    #[serde(rename = "quoteVolume")]
    quote_volume: String,
}

#[derive(Debug, Deserialize)]
pub(super) struct BinanceBookTicker {
    pub(super) symbol: String,
    #[serde(rename = "bidPrice")]
    bid_price: String,
    #[serde(rename = "askPrice")]
    ask_price: String,
}

/// Symbol info
#[derive(Debug, Deserialize)]
pub(super) struct SymbolInfo {
    pub(super) symbol: String,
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
    pub(super) fn is_spot_tradeable(&self) -> bool {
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

    pub(super) fn metadata(&self, exchange_timezone: Option<&str>) -> SymbolMetadata {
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

/// Symbol metadata (subset of syminfo.*)
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct SymbolMetadata {
    pub mintick: Option<f64>,
    pub minmove: Option<i64>,
    pub pricescale: Option<i64>,
    pub min_qty: Option<f64>,
    pub max_qty: Option<f64>,
    pub qty_step: Option<f64>,
    pub min_notional: Option<f64>,
    pub basecurrency: Option<String>,
    pub currency: Option<String>,
    pub timezone: Option<String>,
}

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
    pub(super) fn from_sources(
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

impl SymbolMetadata {
    const MAX_DECIMALS: usize = 8;

    fn decimals_from_value(value: f64) -> usize {
        if !value.is_finite() {
            return 0;
        }
        let fixed = format!("{value:.8}");
        let trimmed = fixed.trim_end_matches('0').trim_end_matches('.');
        if let Some(dot) = trimmed.find('.') {
            trimmed.len().saturating_sub(dot + 1)
        } else {
            0
        }
    }

    fn from_mintick_value(mintick: f64) -> Option<Self> {
        if !mintick.is_finite() || mintick <= 0.0 {
            return None;
        }
        let fixed = format!("{mintick:.8}");
        let trimmed = fixed.trim_end_matches('0').trim_end_matches('.');
        let (minmove, pricescale) = if let Some((_, frac)) = trimmed.split_once('.') {
            if frac.is_empty() {
                (mintick.round().max(1.0) as i64, 1)
            } else {
                let digits = frac.len().min(Self::MAX_DECIMALS);
                let pricescale = 10_i64.pow(digits as u32);
                let minmove = (mintick * pricescale as f64).round() as i64;
                (minmove.max(1), pricescale.max(1))
            }
        } else {
            (mintick.round().max(1.0) as i64, 1)
        };

        Some(SymbolMetadata {
            mintick: Some(mintick),
            minmove: Some(minmove),
            pricescale: Some(pricescale),
            min_qty: None,
            max_qty: None,
            qty_step: None,
            min_notional: None,
            basecurrency: None,
            currency: None,
            timezone: None,
        })
    }

    fn infer_mintick_from_values(values: &[f64]) -> Option<f64> {
        if values.is_empty() {
            return None;
        }
        let mut max_decimals = 0usize;
        let mut numeric = Vec::new();
        for value in values {
            if !value.is_finite() {
                continue;
            }
            numeric.push(*value);
            max_decimals = max_decimals.max(Self::decimals_from_value(*value));
        }
        if numeric.is_empty() {
            return None;
        }
        let decimals = max_decimals.min(Self::MAX_DECIMALS) as i32;
        let scale = 10_f64.powi(decimals);
        if !scale.is_finite() || scale <= 0.0 {
            return None;
        }
        let mut scaled: Vec<i64> = numeric
            .into_iter()
            .map(|value| (value * scale).round() as i64)
            .collect();
        scaled.sort_unstable();
        scaled.dedup();
        if scaled.len() < 2 {
            return Some(1.0 / scale);
        }
        let mut min_diff = i64::MAX;
        for window in scaled.windows(2) {
            let diff = window[1] - window[0];
            if diff > 0 && diff < min_diff {
                min_diff = diff;
            }
        }
        if min_diff == i64::MAX || min_diff <= 0 {
            return Some(1.0 / scale);
        }
        Some(min_diff as f64 / scale)
    }

    pub(super) fn from_tick_size(tick_size: &str) -> Option<Self> {
        let trimmed = tick_size.trim();
        let mintick = trimmed.parse::<f64>().ok()?;
        if mintick <= 0.0 {
            return None;
        }

        let (minmove, pricescale) = if let Some((_, frac)) = trimmed.split_once('.') {
            let trimmed_frac = frac.trim_end_matches('0');
            if trimmed_frac.is_empty() {
                (mintick.round().max(1.0) as i64, 1)
            } else {
                let digits = trimmed_frac.len();
                let pricescale = 10_i64.pow(digits as u32);
                let minmove = (mintick * pricescale as f64).round() as i64;
                (minmove.max(1), pricescale.max(1))
            }
        } else {
            (mintick.round().max(1.0) as i64, 1)
        };

        Some(SymbolMetadata {
            mintick: Some(mintick),
            minmove: Some(minmove),
            pricescale: Some(pricescale),
            min_qty: None,
            max_qty: None,
            qty_step: None,
            min_notional: None,
            basecurrency: None,
            currency: None,
            timezone: None,
        })
    }

    pub fn infer_from_bars(bars: &[Bar]) -> Option<Self> {
        if bars.is_empty() {
            return None;
        }
        let mut values = Vec::with_capacity(bars.len() * 4);
        for bar in bars {
            values.push(bar.open);
            values.push(bar.high);
            values.push(bar.low);
            values.push(bar.close);
        }
        let mintick = Self::infer_mintick_from_values(&values)?;
        Self::from_mintick_value(mintick)
    }

    pub fn infer_from_bar_data(bars: &[BarData]) -> Option<Self> {
        if bars.is_empty() {
            return None;
        }
        let mut values = Vec::with_capacity(bars.len() * 4);
        for bar in bars {
            values.push(bar.open);
            values.push(bar.high);
            values.push(bar.low);
            values.push(bar.close);
        }
        let mintick = Self::infer_mintick_from_values(&values)?;
        Self::from_mintick_value(mintick)
    }

    pub fn merge_missing(&mut self, mut other: SymbolMetadata) {
        macro_rules! merge_field {
            ($field:ident) => {
                if self.$field.is_none() {
                    self.$field = other.$field.take();
                }
            };
        }

        merge_field!(mintick);
        merge_field!(minmove);
        merge_field!(pricescale);
        merge_field!(min_qty);
        merge_field!(max_qty);
        merge_field!(qty_step);
        merge_field!(min_notional);
        merge_field!(basecurrency);
        merge_field!(currency);
        merge_field!(timezone);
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
