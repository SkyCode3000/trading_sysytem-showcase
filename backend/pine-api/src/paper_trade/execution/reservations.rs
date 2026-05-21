use super::*;

pub(in crate::paper_trade) fn reserved_sell_qty(
    state: &PaperTradeState,
    account_id: &str,
    symbol: &str,
) -> f64 {
    state
        .orders
        .values()
        .filter(|order| {
            order.account_id == account_id
                && order.symbol == symbol
                && order.side == PaperSide::Sell
                && matches!(
                    order.status,
                    PaperOrderStatus::New | PaperOrderStatus::PartiallyFilled
                )
        })
        .map(|order| (order.qty - order.filled_qty).max(0.0))
        .sum()
}

pub(in crate::paper_trade) fn reserved_buy_notional(
    state: &PaperTradeState,
    account_id: &str,
) -> f64 {
    state
        .orders
        .values()
        .filter(|order| {
            order.account_id == account_id
                && order.side == PaperSide::Buy
                && matches!(
                    order.status,
                    PaperOrderStatus::New | PaperOrderStatus::PartiallyFilled
                )
        })
        .map(|order| {
            let remaining = (order.qty - order.filled_qty).max(0.0);
            if remaining <= 0.0 {
                return 0.0;
            }
            let price = order
                .price
                .or(order.stop_price)
                .or_else(|| state.last_prices.get(&order.symbol).copied());
            let Some(price) = price else {
                return 0.0;
            };
            let fee_rate = match order.liquidity_role {
                PaperLiquidityRole::Maker => order.maker_fee_bps,
                PaperLiquidityRole::Taker => order.taker_fee_bps,
            };
            let commission = compute_commission(price, remaining, fee_rate);
            let notional = price * remaining;
            let account = state.accounts.get(&order.account_id);
            account_required_margin(account, notional) + commission
        })
        .sum()
}
