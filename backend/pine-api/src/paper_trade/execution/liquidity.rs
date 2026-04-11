use super::*;

pub(in crate::paper_trade) fn resolve_liquidity_role(
    order_type: PaperOrderType,
    side: PaperSide,
    price: Option<f64>,
    _stop_price: Option<f64>,
    last_price: Option<f64>,
    stop_triggered: bool,
) -> PaperLiquidityRole {
    match order_type {
        PaperOrderType::Market | PaperOrderType::Stop => PaperLiquidityRole::Taker,
        PaperOrderType::Limit => resolve_limit_liquidity(side, price, last_price),
        PaperOrderType::StopLimit => {
            if !stop_triggered {
                return PaperLiquidityRole::Taker;
            }
            resolve_limit_liquidity(side, price, last_price)
        }
    }
}

pub(in crate::paper_trade) fn resolve_limit_liquidity(
    side: PaperSide,
    price: Option<f64>,
    last_price: Option<f64>,
) -> PaperLiquidityRole {
    let (Some(price), Some(last_price)) = (price, last_price) else {
        return PaperLiquidityRole::Taker;
    };
    match side {
        PaperSide::Buy => {
            if price + 1e-12 >= last_price {
                PaperLiquidityRole::Taker
            } else {
                PaperLiquidityRole::Maker
            }
        }
        PaperSide::Sell => {
            if price - 1e-12 <= last_price {
                PaperLiquidityRole::Taker
            } else {
                PaperLiquidityRole::Maker
            }
        }
    }
}
