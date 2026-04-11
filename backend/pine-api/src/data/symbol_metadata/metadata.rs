use super::*;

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

    pub(in crate::data) fn from_tick_size(tick_size: &str) -> Option<Self> {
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
