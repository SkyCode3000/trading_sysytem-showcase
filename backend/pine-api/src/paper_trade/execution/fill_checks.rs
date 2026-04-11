use super::*;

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
                PaperSide::Buy => (low <= limit).then_some(limit),
                PaperSide::Sell => (high >= limit).then_some(limit),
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
                (Some(last_price), true)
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
                PaperSide::Buy => (low <= limit).then_some(limit),
                PaperSide::Sell => (high >= limit).then_some(limit),
            };
            (fill, newly_triggered)
        }
    }
}
