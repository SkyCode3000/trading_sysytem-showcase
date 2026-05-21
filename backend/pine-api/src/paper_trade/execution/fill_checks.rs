use super::*;

fn price_improved_limit_fill(side: PaperSide, limit: f64, last_price: f64) -> f64 {
    match side {
        PaperSide::Buy => {
            if last_price <= limit {
                last_price
            } else {
                limit
            }
        }
        PaperSide::Sell => {
            if last_price >= limit {
                last_price
            } else {
                limit
            }
        }
    }
}

fn stop_market_fill(side: PaperSide, stop: f64, last_price: f64) -> f64 {
    match side {
        PaperSide::Buy => stop.max(last_price),
        PaperSide::Sell => stop.min(last_price),
    }
}

/// Check fill price without mutating the order. Returns (fill_price, should_trigger_stop).
pub(in crate::paper_trade) fn check_fill_price(
    order: &PaperOrder,
    high: f64,
    low: f64,
    last_price: f64,
) -> (Option<f64>, bool) {
    match order.order_type {
        PaperOrderType::Market => (Some(last_price), false),
        PaperOrderType::Limit => {
            let limit = match order.price {
                Some(p) => p,
                None => return (None, false),
            };
            let fill = match order.side {
                PaperSide::Buy => (low <= limit)
                    .then_some(price_improved_limit_fill(order.side, limit, last_price)),
                PaperSide::Sell => (high >= limit)
                    .then_some(price_improved_limit_fill(order.side, limit, last_price)),
            };
            (fill, false)
        }
        PaperOrderType::Stop => {
            let stop = match order.stop_price {
                Some(p) => p,
                None => return (None, false),
            };
            let triggered = match order.side {
                PaperSide::Buy => high >= stop,
                PaperSide::Sell => low <= stop,
            };
            if triggered {
                (Some(stop_market_fill(order.side, stop, last_price)), true)
            } else {
                (None, false)
            }
        }
        PaperOrderType::StopLimit => {
            let stop = match order.stop_price {
                Some(p) => p,
                None => return (None, false),
            };
            let limit = match order.price {
                Some(p) => p,
                None => return (None, false),
            };
            let was_triggered = order.stop_triggered;
            let newly_triggered = if !was_triggered {
                match order.side {
                    PaperSide::Buy => high >= stop,
                    PaperSide::Sell => low <= stop,
                }
            } else {
                false
            };
            let is_triggered = was_triggered || newly_triggered;
            if !is_triggered {
                return (None, false);
            }
            let fill = match order.side {
                PaperSide::Buy => (low <= limit)
                    .then_some(price_improved_limit_fill(order.side, limit, last_price)),
                PaperSide::Sell => (high >= limit)
                    .then_some(price_improved_limit_fill(order.side, limit, last_price)),
            };
            (fill, newly_triggered)
        }
    }
}
