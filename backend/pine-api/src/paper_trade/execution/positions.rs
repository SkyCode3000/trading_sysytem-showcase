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

pub(in crate::paper_trade) fn sanitize_leverage(value: f64) -> f64 {
    if value.is_finite() && value > 0.0 {
        value.max(1.0)
    } else {
        1.0
    }
}

pub(in crate::paper_trade) fn sanitize_maintenance_margin_rate(value: f64) -> f64 {
    if value.is_finite() && value >= 0.0 {
        value.min(1.0)
    } else {
        0.005
    }
}

pub(in crate::paper_trade) fn account_allows_short(
    account: Option<&PaperAccount>,
    config_allow_short: bool,
) -> bool {
    match account
        .map(|account| account.mode)
        .unwrap_or(PaperAccountMode::Margin)
    {
        PaperAccountMode::Spot => false,
        PaperAccountMode::Margin | PaperAccountMode::Futures => config_allow_short,
    }
}

pub(in crate::paper_trade) fn account_required_margin(
    account: Option<&PaperAccount>,
    notional: f64,
) -> f64 {
    if !notional.is_finite() || notional <= 0.0 {
        return 0.0;
    }
    match account
        .map(|account| account.mode)
        .unwrap_or(PaperAccountMode::Margin)
    {
        PaperAccountMode::Futures => {
            let leverage =
                sanitize_leverage(account.map(|account| account.leverage).unwrap_or(1.0));
            notional / leverage
        }
        PaperAccountMode::Spot | PaperAccountMode::Margin => notional,
    }
}

pub(in crate::paper_trade) fn account_available_balance(account: &PaperAccount) -> f64 {
    match account.mode {
        PaperAccountMode::Futures => account.available_balance,
        PaperAccountMode::Spot | PaperAccountMode::Margin => account.balance,
    }
}

pub(in crate::paper_trade) fn max_affordable_qty_for_account(
    account: Option<&PaperAccount>,
    available_balance: f64,
    price: f64,
    fee_bps: f64,
) -> f64 {
    if available_balance <= 0.0 || price <= 0.0 {
        return 0.0;
    }
    let fee_rate = sanitize_bps(fee_bps) / 10000.0;
    match account
        .map(|account| account.mode)
        .unwrap_or(PaperAccountMode::Margin)
    {
        PaperAccountMode::Futures => {
            let leverage =
                sanitize_leverage(account.map(|account| account.leverage).unwrap_or(1.0));
            let cost_per_qty = price / leverage + price * fee_rate;
            if cost_per_qty <= 0.0 {
                0.0
            } else {
                available_balance / cost_per_qty
            }
        }
        PaperAccountMode::Spot | PaperAccountMode::Margin => {
            max_affordable_qty(available_balance, price, fee_bps)
        }
    }
}

pub(in crate::paper_trade) fn reduce_only_would_reduce(
    position_qty: f64,
    side: PaperSide,
    qty: f64,
) -> bool {
    if !qty.is_finite() || qty <= 0.0 || position_qty.abs() < 1e-12 {
        return false;
    }
    match side {
        PaperSide::Buy => position_qty < 0.0 && qty <= position_qty.abs() + 1e-12,
        PaperSide::Sell => position_qty > 0.0 && qty <= position_qty.abs() + 1e-12,
    }
}

pub(in crate::paper_trade) fn reduce_only_available_qty(position_qty: f64, side: PaperSide) -> f64 {
    match side {
        PaperSide::Buy if position_qty < 0.0 => position_qty.abs(),
        PaperSide::Sell if position_qty > 0.0 => position_qty,
        _ => 0.0,
    }
}

pub(in crate::paper_trade) fn update_position_risk(
    position: &mut PaperPosition,
    account: Option<&PaperAccount>,
    last_price: f64,
) {
    let Some(account) = account else {
        reset_position_risk(position);
        return;
    };
    position.mode = account.mode;
    position.margin_mode = account.margin_mode;
    position.leverage = sanitize_leverage(account.leverage);
    if position.qty.abs() < 1e-12 || account.mode != PaperAccountMode::Futures {
        reset_position_risk(position);
        return;
    }

    let maintenance_rate = sanitize_maintenance_margin_rate(account.maintenance_margin_rate);
    let notional = position.avg_price.abs() * position.qty.abs();
    position.initial_margin = notional / position.leverage;
    position.maintenance_margin = last_price.abs() * position.qty.abs() * maintenance_rate;
    position.liquidation_price = futures_liquidation_price(
        position.qty,
        position.avg_price,
        position.leverage,
        maintenance_rate,
    );
}

fn reset_position_risk(position: &mut PaperPosition) {
    position.initial_margin = 0.0;
    position.maintenance_margin = 0.0;
    position.liquidation_price = None;
}

fn futures_liquidation_price(
    qty: f64,
    avg_price: f64,
    leverage: f64,
    maintenance_rate: f64,
) -> Option<f64> {
    if qty.abs() < 1e-12 || avg_price <= 0.0 || leverage <= 0.0 {
        return None;
    }
    let initial_margin_rate = 1.0 / leverage;
    let price = if qty > 0.0 {
        avg_price * (1.0 - initial_margin_rate + maintenance_rate)
    } else {
        avg_price * (1.0 + initial_margin_rate - maintenance_rate)
    };
    (price.is_finite() && price > 0.0).then_some(price)
}

pub(in crate::paper_trade) fn recompute_equity(
    state: &mut PaperTradeState,
    account_id_filter: Option<&str>,
    now: i64,
    updated_accounts: &mut HashMap<String, PaperAccount>,
) {
    let mut equity_map: HashMap<String, f64> = HashMap::new();
    let mut used_margin_map: HashMap<String, f64> = HashMap::new();
    let mut maintenance_margin_map: HashMap<String, f64> = HashMap::new();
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
        *used_margin_map
            .entry(position.account_id.clone())
            .or_insert(0.0) += position.initial_margin;
        *maintenance_margin_map
            .entry(position.account_id.clone())
            .or_insert(0.0) += position.maintenance_margin;
    }
    for (account_id, equity) in equity_map {
        if let Some(account) = state.accounts.get_mut(&account_id) {
            account.equity = equity;
            account.used_margin = used_margin_map.remove(&account_id).unwrap_or(0.0);
            account.maintenance_margin = maintenance_margin_map.remove(&account_id).unwrap_or(0.0);
            account.available_balance = (account.equity - account.used_margin).max(0.0);
            account.updated_at = now;
            updated_accounts.insert(account_id, account.clone());
        }
    }
}
