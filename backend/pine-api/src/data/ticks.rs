use super::*;

#[derive(Debug, Deserialize)]
pub(super) struct BinanceAggTrade {
    #[serde(rename = "a")]
    pub(super) agg_id: i64,
    #[serde(rename = "p")]
    pub(super) price: String,
    #[serde(rename = "q")]
    pub(super) qty: String,
    #[serde(rename = "T")]
    pub(super) time: i64,
}

#[derive(Debug, Clone)]
pub(super) struct AggTrade {
    pub(super) agg_id: i64,
    pub(super) time: i64,
    pub(super) price: f64,
    pub(super) qty: f64,
}

impl AggTrade {
    pub(super) fn to_tick(&self) -> MarketTick {
        MarketTick {
            time: self.time,
            price: self.price,
            volume: self.qty,
        }
    }
}

/// Data provider errors
#[derive(Debug, thiserror::Error)]

pub(super) fn parse_tick_count(raw: &str) -> Option<u64> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let upper = trimmed.to_uppercase();
    if !upper.ends_with('T') {
        return None;
    }
    let number = &upper[..upper.len().saturating_sub(1)];
    if number.is_empty() {
        return Some(1);
    }
    let ticks = number.parse::<u64>().ok()?;
    if ticks == 0 {
        return None;
    }
    Some(ticks)
}

pub(super) fn build_tick_bars(
    trades: &[AggTrade],
    ticks_per_bar: u64,
    limit: Option<u32>,
) -> Vec<Bar> {
    let mut bars = Vec::new();
    let mut open = 0.0;
    let mut high = 0.0;
    let mut low = 0.0;
    let mut close = 0.0;
    let mut volume = 0.0;
    let mut bar_time = 0;
    let mut bar_close_time = 0;
    let mut ticks_in_bar = 0u64;

    for trade in trades {
        let price = trade.price;
        let qty = trade.qty;
        if ticks_in_bar == 0 {
            bar_time = trade.time;
            bar_close_time = trade.time;
            open = price;
            high = price;
            low = price;
            close = price;
            volume = 0.0;
        } else {
            high = high.max(price);
            low = low.min(price);
            close = price;
            bar_close_time = trade.time;
        }
        volume += qty;
        ticks_in_bar += 1;

        if ticks_in_bar >= ticks_per_bar {
            bars.push(Bar {
                time: bar_time,
                open,
                high,
                low,
                close,
                close_time: Some(bar_close_time),
                volume,
            });
            ticks_in_bar = 0;
            if let Some(limit) = limit {
                if bars.len() >= limit as usize {
                    break;
                }
            }
        }
    }

    if ticks_in_bar > 0 && limit.map(|lim| bars.len() < lim as usize).unwrap_or(true) {
        bars.push(Bar {
            time: bar_time,
            open,
            high,
            low,
            close,
            close_time: Some(bar_close_time),
            volume,
        });
    }

    bars
}
