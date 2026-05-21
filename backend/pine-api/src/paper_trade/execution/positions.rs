use super::*;

pub(in crate::paper_trade) fn apply_fill_to_position(
    position: &mut PaperPosition,
    side: PaperSide,
    qty: f64,
    price: f64,
) {
    let signed_qty = match side {
        PaperSide::Buy => qty,
        PaperSide::Sell => -qty,
    };

    if position.qty.abs() < 1e-12 {
        position.qty = signed_qty;
        position.avg_price = price;
        return;
    }

    if position.qty.signum() == signed_qty.signum() {
        let total_qty = position.qty + signed_qty;
        let prev_cost = position.avg_price * position.qty.abs();
        let add_cost = price * qty;
        position.avg_price = (prev_cost + add_cost) / total_qty.abs();
        position.qty = total_qty;
        return;
    }

    let closing_qty = qty.min(position.qty.abs());
    let pnl = if position.qty > 0.0 {
        (price - position.avg_price) * closing_qty
    } else {
        (position.avg_price - price) * closing_qty
    };
    position.realized_pnl += pnl;
    position.qty += signed_qty;
    if position.qty.abs() < 1e-12 {
        position.qty = 0.0;
        position.avg_price = 0.0;
    } else if position.qty.signum() == signed_qty.signum() && closing_qty < qty {
        position.avg_price = price;
    }
}

pub(in crate::paper_trade) fn update_unrealized(position: &mut PaperPosition, last_price: f64) {
    if position.qty > 0.0 {
        position.unrealized_pnl = (last_price - position.avg_price) * position.qty;
    } else if position.qty < 0.0 {
        position.unrealized_pnl = (position.avg_price - last_price) * position.qty.abs();
    } else {
        position.unrealized_pnl = 0.0;
    }
}

pub(in crate::paper_trade) fn recompute_equity(
    state: &mut PaperTradeState,
    account_id_filter: Option<&str>,
    now: i64,
    updated_accounts: &mut HashMap<String, PaperAccount>,
) {
    let mut equity_map: HashMap<String, f64> = HashMap::new();
    for account in state.accounts.values() {
        if let Some(account_id) = account_id_filter {
            if account.id != account_id {
                continue;
            }
        }
        equity_map.insert(account.id.clone(), account.balance);
    }
    for position in state.positions.values() {
        if let Some(account_id) = account_id_filter {
            if position.account_id != account_id {
                continue;
            }
        }
        let entry = equity_map.entry(position.account_id.clone()).or_insert(0.0);
        *entry += position.unrealized_pnl;
    }
    for (account_id, equity) in equity_map {
        if let Some(account) = state.accounts.get_mut(&account_id) {
            account.equity = equity;
            account.updated_at = now;
            updated_accounts.insert(account_id, account.clone());
        }
    }
}
