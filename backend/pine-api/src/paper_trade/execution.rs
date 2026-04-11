use super::*;

pub(super) fn unix_now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

pub(super) fn position_key(account_id: &str, symbol: &str) -> String {
    format!("{account_id}:{symbol}")
}

pub(super) fn resolve_liquidity_role(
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

pub(super) fn resolve_limit_liquidity(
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

pub(super) fn reserved_sell_qty(state: &PaperTradeState, account_id: &str, symbol: &str) -> f64 {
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

pub(super) fn reserved_buy_notional(state: &PaperTradeState, account_id: &str) -> f64 {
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
            price * remaining + commission
        })
        .sum()
}

pub(super) fn max_affordable_qty(balance: f64, price: f64, fee_bps: f64) -> f64 {
    if balance <= 0.0 || price <= 0.0 {
        return 0.0;
    }
    let fee_multiplier = 1.0 + fee_bps / 10000.0;
    balance / (price * fee_multiplier)
}

pub(super) fn apply_slippage_with_tick(
    price: f64,
    side: PaperSide,
    slippage_bps: f64,
    mintick: Option<f64>,
) -> f64 {
    let factor = (slippage_bps / 10000.0).max(0.0);
    let slipped = if factor <= 0.0 {
        price
    } else {
        match side {
            PaperSide::Buy => price * (1.0 + factor),
            PaperSide::Sell => price * (1.0 - factor),
        }
    };
    let rounding = match side {
        PaperSide::Buy => StepRounding::Ceil,
        PaperSide::Sell => StepRounding::Floor,
    };
    if let Some(step) = mintick {
        return round_to_step(slipped, step, rounding);
    }
    slipped
}

pub(super) enum StepRounding {
    Floor,
    Ceil,
}

pub(super) fn round_to_step(value: f64, step: f64, mode: StepRounding) -> f64 {
    if !step.is_finite() || step <= 0.0 || !value.is_finite() {
        return value;
    }
    let scaled = value / step;
    let rounded = match mode {
        StepRounding::Floor => scaled.floor(),
        StepRounding::Ceil => scaled.ceil(),
    };
    let result = rounded * step;
    if result.abs() < 1e-12 {
        0.0
    } else {
        result
    }
}

pub(super) fn is_multiple_of_step(value: f64, step: f64) -> bool {
    if !step.is_finite() || step <= 0.0 || !value.is_finite() {
        return false;
    }
    let scaled = value / step;
    let rounded = scaled.round();
    let diff = (scaled - rounded).abs();
    diff <= 1e-8
}

pub(super) fn compute_commission(price: f64, qty: f64, fee_bps: f64) -> f64 {
    if fee_bps <= 0.0 {
        return 0.0;
    }
    price * qty * (fee_bps / 10000.0)
}

pub(super) fn sanitize_bps(value: f64) -> f64 {
    if !value.is_finite() {
        return 0.0;
    }
    value.max(0.0)
}

/// Check fill price without mutating the order. Returns (fill_price, should_trigger_stop).
pub(super) fn check_fill_price(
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

pub(super) fn apply_fill_to_position(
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

pub(super) fn update_unrealized(position: &mut PaperPosition, last_price: f64) {
    if position.qty > 0.0 {
        position.unrealized_pnl = (last_price - position.avg_price) * position.qty;
    } else if position.qty < 0.0 {
        position.unrealized_pnl = (position.avg_price - last_price) * position.qty.abs();
    } else {
        position.unrealized_pnl = 0.0;
    }
}

pub(super) fn recompute_equity(
    state: &mut PaperTradeState,
    now: i64,
    updated_accounts: &mut HashMap<String, PaperAccount>,
) {
    let mut equity_map: HashMap<String, f64> = HashMap::new();
    for account in state.accounts.values() {
        equity_map.insert(account.id.clone(), account.balance);
    }
    for position in state.positions.values() {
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

pub(super) fn normalize_fee_config(mut config: PaperTradeConfig) -> PaperTradeConfig {
    if config.fee_tier_window_ms <= 0 {
        config.fee_tier_window_ms = 30 * 24 * 60 * 60 * 1000;
    }
    for tier in &mut config.fee_tiers {
        if tier.min_volume < 0.0 {
            tier.min_volume = 0.0;
        }
        if tier.maker_fee_bps < 0.0 {
            tier.maker_fee_bps = 0.0;
        }
        if tier.taker_fee_bps < 0.0 {
            tier.taker_fee_bps = 0.0;
        }
    }
    if config.fee_tiers.is_empty() {
        config.fee_tiers.push(PaperFeeTier {
            min_volume: 0.0,
            maker_fee_bps: config.maker_fee_bps.max(0.0),
            taker_fee_bps: config.taker_fee_bps.max(0.0),
        });
    }
    config.fee_tiers.sort_by(|a, b| {
        a.min_volume
            .partial_cmp(&b.min_volume)
            .unwrap_or(Ordering::Equal)
    });
    config
}

pub(super) fn select_fee_tier(config: &PaperTradeConfig, volume: f64) -> PaperFeeTierSnapshot {
    let volume = if volume.is_finite() {
        volume.max(0.0)
    } else {
        0.0
    };
    let mut selected = &config.fee_tiers[0];
    for tier in &config.fee_tiers {
        if volume + 1e-12 >= tier.min_volume {
            selected = tier;
        }
    }
    PaperFeeTierSnapshot {
        min_volume: selected.min_volume,
        maker_fee_bps: selected.maker_fee_bps,
        taker_fee_bps: selected.taker_fee_bps,
    }
}

pub(super) fn resolve_fee_tier(
    state: &mut PaperTradeState,
    config: &PaperTradeConfig,
    account_id: &str,
    now: i64,
) -> PaperFeeTierSnapshot {
    let metrics = state
        .account_metrics
        .entry(account_id.to_string())
        .or_default();
    metrics.prune(now, config.fee_tier_window_ms);
    select_fee_tier(config, metrics.volume_30d)
}

pub(super) fn record_metrics(
    state: &mut PaperTradeState,
    config: &PaperTradeConfig,
    account_id: &str,
    notional: f64,
    fee: f64,
    role: PaperLiquidityRole,
    timestamp: i64,
) {
    if !notional.is_finite() || notional <= 0.0 {
        return;
    }
    let fee = if fee.is_finite() { fee.max(0.0) } else { 0.0 };
    let metrics = state
        .account_metrics
        .entry(account_id.to_string())
        .or_default();
    metrics.record(
        RollingMetricEntry {
            timestamp,
            notional,
            fee,
            role,
        },
        config.fee_tier_window_ms,
    );
}
