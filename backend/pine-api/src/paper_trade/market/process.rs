use super::*;

fn order_sequence(order_id: &str) -> u64 {
    order_id
        .strip_prefix("pt-")
        .and_then(|value| value.parse::<u64>().ok())
        .unwrap_or(u64::MAX)
}

fn cancel_order(
    state: &mut PaperTradeState,
    order_id: &str,
    now: i64,
    updated_orders: &mut HashMap<String, PaperOrder>,
) {
    if let Some(order) = state.orders.get_mut(order_id) {
        order.status = PaperOrderStatus::Canceled;
        order.updated_at = now;
        updated_orders.insert(order.id.clone(), order.clone());
    }
}

fn available_liquidity(volume: Option<f64>, participation_rate: f64) -> f64 {
    let liquidity = volume.unwrap_or(f64::INFINITY);
    if !liquidity.is_finite() {
        return if liquidity.is_sign_negative() {
            0.0
        } else {
            f64::INFINITY
        };
    }
    (liquidity.max(0.0) * participation_rate).max(0.0)
}

fn taker_adverse_bps(
    config: &PaperTradeConfig,
    order_slippage_bps: f64,
    liquidity_role: PaperLiquidityRole,
    fill_qty: f64,
    remaining_liquidity: f64,
) -> f64 {
    if liquidity_role != PaperLiquidityRole::Taker {
        return 0.0;
    }
    let participation = if remaining_liquidity.is_finite() && remaining_liquidity > 0.0 {
        (fill_qty / remaining_liquidity).clamp(0.0, 1.0)
    } else {
        0.0
    };
    order_slippage_bps + config.spread_bps * 0.5 + config.market_impact_bps * participation
}

impl PaperTradeService {
    pub(super) async fn process_market(
        &self,
        account_id_filter: Option<&str>,
        symbol: &str,
        high: f64,
        low: f64,
        last_price: f64,
        timestamp: i64,
        volume: Option<f64>,
    ) -> PaperMarketUpdate {
        let mut state = self.inner.write().await;
        let now = unix_now_ms();
        state.last_prices.insert(symbol.to_string(), last_price);
        state
            .last_market_times
            .insert(symbol.to_string(), timestamp);
        let rules = state.symbol_rules.get(symbol).cloned();
        let mut remaining_liquidity =
            available_liquidity(volume, self.config.volume_participation_rate);

        let mut updated_orders: HashMap<String, PaperOrder> = HashMap::new();
        let mut updated_positions: HashMap<String, PaperPosition> = HashMap::new();
        let mut updated_accounts: HashMap<String, PaperAccount> = HashMap::new();
        let mut fills: Vec<PaperFill> = Vec::new();

        let mut order_snapshots: Vec<PaperOrder> = state
            .orders
            .values()
            .filter(|order| {
                matches!(
                    order.status,
                    PaperOrderStatus::New | PaperOrderStatus::PartiallyFilled
                ) && order.symbol == symbol
                    && account_id_filter.map_or(true, |account_id| order.account_id == account_id)
            })
            .cloned()
            .collect();
        order_snapshots.sort_by(|left, right| {
            left.created_at
                .cmp(&right.created_at)
                .then_with(|| order_sequence(&left.id).cmp(&order_sequence(&right.id)))
        });

        for order_snapshot in order_snapshots {
            let order_id = order_snapshot.id.clone();
            if order_snapshot
                .activate_at
                .map_or(false, |activate_at| timestamp < activate_at)
            {
                continue;
            }
            let remaining_qty = order_snapshot.qty - order_snapshot.filled_qty;
            if remaining_qty <= 0.0 {
                continue;
            }

            let (fill_price, should_trigger_stop) =
                check_fill_price(&order_snapshot, high, low, last_price);
            let triggered = order_snapshot.stop_triggered || should_trigger_stop;

            if should_trigger_stop {
                if let Some(order) = state.orders.get_mut(&order_id) {
                    order.stop_triggered = true;
                    if order.order_type == PaperOrderType::StopLimit {
                        order.liquidity_role = resolve_liquidity_role(
                            order.order_type,
                            order.side,
                            order.price,
                            order.stop_price,
                            Some(last_price),
                            true,
                        );
                    }
                    order.updated_at = now;
                    updated_orders.insert(order.id.clone(), order.clone());
                }
            }

            if fill_price.is_none()
                && matches!(
                    order_snapshot.time_in_force,
                    PaperTimeInForce::Ioc | PaperTimeInForce::Fok
                )
            {
                let cancel = match order_snapshot.order_type {
                    PaperOrderType::Market | PaperOrderType::Limit => true,
                    PaperOrderType::Stop | PaperOrderType::StopLimit => triggered,
                };
                if cancel {
                    if let Some(order) = state.orders.get_mut(&order_id) {
                        order.status = PaperOrderStatus::Canceled;
                        order.updated_at = now;
                        updated_orders.insert(order.id.clone(), order.clone());
                    }
                }
            }

            if let Some(price) = fill_price {
                if remaining_liquidity <= 0.0 {
                    if matches!(
                        order_snapshot.time_in_force,
                        PaperTimeInForce::Ioc | PaperTimeInForce::Fok
                    ) || order_snapshot.order_type == PaperOrderType::Market
                    {
                        cancel_order(&mut state, &order_id, now, &mut updated_orders);
                    }
                    continue;
                }
                let mut fill_qty = remaining_qty.min(remaining_liquidity);
                if let Some(rules) = &rules {
                    fill_qty = rules.quantize_fill_qty(fill_qty);
                }
                if fill_qty <= 0.0 {
                    if order_snapshot.order_type == PaperOrderType::Market
                        || matches!(
                            order_snapshot.time_in_force,
                            PaperTimeInForce::Ioc | PaperTimeInForce::Fok
                        )
                    {
                        cancel_order(&mut state, &order_id, now, &mut updated_orders);
                    }
                    continue;
                }
                if order_snapshot.time_in_force == PaperTimeInForce::Fok
                    && fill_qty + 1e-12 < remaining_qty
                {
                    cancel_order(&mut state, &order_id, now, &mut updated_orders);
                    continue;
                }

                let mut liquidity_role = order_snapshot.liquidity_role;
                if should_trigger_stop && order_snapshot.order_type == PaperOrderType::StopLimit {
                    liquidity_role = resolve_liquidity_role(
                        order_snapshot.order_type,
                        order_snapshot.side,
                        order_snapshot.price,
                        order_snapshot.stop_price,
                        Some(last_price),
                        true,
                    );
                }
                let (maker_fee_bps, taker_fee_bps) = if order_snapshot.fee_locked {
                    (order_snapshot.maker_fee_bps, order_snapshot.taker_fee_bps)
                } else {
                    let tier = resolve_fee_tier(
                        &mut state,
                        &self.config,
                        &order_snapshot.account_id,
                        timestamp,
                    );
                    (tier.maker_fee_bps, tier.taker_fee_bps)
                };
                let fee_rate = match liquidity_role {
                    PaperLiquidityRole::Maker => maker_fee_bps,
                    PaperLiquidityRole::Taker => taker_fee_bps,
                };

                let account_id = order_snapshot.account_id.clone();
                let order_symbol = order_snapshot.symbol.clone();
                let side = order_snapshot.side;
                let mut adjusted_price = apply_execution_costs_with_tick(
                    price,
                    side,
                    taker_adverse_bps(
                        &self.config,
                        order_snapshot.slippage_bps,
                        liquidity_role,
                        fill_qty,
                        remaining_liquidity,
                    ),
                    rules.as_ref().and_then(|rule| rule.mintick),
                );

                if !self.config.allow_short && side == PaperSide::Sell {
                    let pos_key = position_key(&account_id, &order_symbol);
                    let position_qty = state
                        .positions
                        .get(&pos_key)
                        .map(|pos| pos.qty)
                        .unwrap_or(0.0);
                    if position_qty + 1e-12 <= 0.0 {
                        cancel_order(&mut state, &order_id, now, &mut updated_orders);
                        continue;
                    }
                    if fill_qty > position_qty {
                        fill_qty = position_qty;
                        if let Some(rules) = &rules {
                            fill_qty = rules.quantize_fill_qty(fill_qty);
                        }
                    }
                }

                if fill_qty <= 0.0 {
                    if order_snapshot.order_type == PaperOrderType::Market
                        || matches!(
                            order_snapshot.time_in_force,
                            PaperTimeInForce::Ioc | PaperTimeInForce::Fok
                        )
                    {
                        cancel_order(&mut state, &order_id, now, &mut updated_orders);
                    }
                    continue;
                }

                if let Some(account) = state.accounts.get(&account_id) {
                    if side == PaperSide::Buy {
                        let max_affordable =
                            max_affordable_qty(account.balance, adjusted_price, fee_rate);
                        if max_affordable + 1e-12 <= 0.0 {
                            cancel_order(&mut state, &order_id, now, &mut updated_orders);
                            continue;
                        }
                        if fill_qty > max_affordable {
                            fill_qty = max_affordable;
                            if let Some(rules) = &rules {
                                fill_qty = rules.quantize_fill_qty(fill_qty);
                            }
                        }
                    }
                }

                if fill_qty <= 0.0 {
                    if order_snapshot.order_type == PaperOrderType::Market
                        || matches!(
                            order_snapshot.time_in_force,
                            PaperTimeInForce::Ioc | PaperTimeInForce::Fok
                        )
                    {
                        cancel_order(&mut state, &order_id, now, &mut updated_orders);
                    }
                    continue;
                }

                adjusted_price = apply_execution_costs_with_tick(
                    price,
                    side,
                    taker_adverse_bps(
                        &self.config,
                        order_snapshot.slippage_bps,
                        liquidity_role,
                        fill_qty,
                        remaining_liquidity,
                    ),
                    rules.as_ref().and_then(|rule| rule.mintick),
                );
                let commission = compute_commission(adjusted_price, fill_qty, fee_rate);

                if order_snapshot.time_in_force == PaperTimeInForce::Fok
                    && fill_qty + 1e-12 < remaining_qty
                {
                    cancel_order(&mut state, &order_id, now, &mut updated_orders);
                    continue;
                }

                if let Some(order) = state.orders.get_mut(&order_id) {
                    if triggered {
                        order.stop_triggered = true;
                    }
                    if !order.fee_locked {
                        order.maker_fee_bps = maker_fee_bps;
                        order.taker_fee_bps = taker_fee_bps;
                    }
                    order.liquidity_role = liquidity_role;
                    let prev_filled = order.filled_qty;
                    let prev_avg = order.avg_fill_price.unwrap_or(0.0);
                    let new_filled = prev_filled + fill_qty;
                    let new_avg = if prev_filled > 0.0 {
                        (prev_avg * prev_filled + adjusted_price * fill_qty) / new_filled
                    } else {
                        adjusted_price
                    };
                    order.filled_qty = new_filled;
                    order.avg_fill_price = Some(new_avg);
                    if new_filled + 1e-12 >= order.qty {
                        order.status = PaperOrderStatus::Filled;
                    } else if order.time_in_force == PaperTimeInForce::Ioc {
                        order.status = PaperOrderStatus::Canceled;
                    } else {
                        order.status = PaperOrderStatus::PartiallyFilled;
                    }
                    order.updated_at = now;

                    let fill = PaperFill {
                        order_id: order.id.clone(),
                        account_id: order.account_id.clone(),
                        symbol: order.symbol.clone(),
                        qty: fill_qty,
                        price: adjusted_price,
                        commission,
                        timestamp,
                    };
                    fills.push(fill);
                    updated_orders.insert(order.id.clone(), order.clone());
                }

                let notional = adjusted_price * fill_qty;
                record_metrics(
                    &mut state,
                    &self.config,
                    &account_id,
                    notional,
                    commission,
                    liquidity_role,
                    timestamp,
                );

                if let Some(account) = state.accounts.get_mut(&account_id) {
                    match side {
                        PaperSide::Buy => {
                            account.balance -= adjusted_price * fill_qty + commission;
                        }
                        PaperSide::Sell => {
                            account.balance += adjusted_price * fill_qty - commission;
                        }
                    }
                    account.updated_at = now;
                    updated_accounts.insert(account.id.clone(), account.clone());
                }

                let pos_key = position_key(&account_id, &order_symbol);
                let position = state
                    .positions
                    .entry(pos_key.clone())
                    .or_insert(PaperPosition {
                        account_id: account_id.clone(),
                        symbol: order_symbol.clone(),
                        qty: 0.0,
                        avg_price: 0.0,
                        realized_pnl: 0.0,
                        unrealized_pnl: 0.0,
                        updated_at: now,
                    });
                apply_fill_to_position(position, side, fill_qty, adjusted_price);
                update_unrealized(position, last_price);
                position.updated_at = now;
                updated_positions.insert(pos_key, position.clone());

                remaining_liquidity -= fill_qty;
            }
        }

        for (key, position) in state.positions.iter_mut() {
            if position.symbol != symbol {
                continue;
            }
            if let Some(account_id) = account_id_filter {
                if position.account_id != account_id {
                    continue;
                }
            }
            update_unrealized(position, last_price);
            position.updated_at = now;
            updated_positions.insert(key.clone(), position.clone());
        }

        if !fills.is_empty() {
            state.fills.extend(fills.iter().cloned());
        }

        recompute_equity(&mut state, account_id_filter, now, &mut updated_accounts);

        PaperMarketUpdate {
            fills,
            orders: updated_orders.into_values().collect(),
            positions: updated_positions.into_values().collect(),
            accounts: updated_accounts.into_values().collect(),
        }
    }
}
