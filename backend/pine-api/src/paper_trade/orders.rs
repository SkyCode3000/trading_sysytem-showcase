use super::*;

const REJECT_INVALID_ORDER: &str = "invalid_order";
const REJECT_ACCOUNT_NOT_FOUND: &str = "account_not_found";
const REJECT_INVALID_MARKET_LEVELS: &str = "invalid_market_levels";
const REJECT_INVALID_LIMIT_LEVELS: &str = "invalid_limit_levels";
const REJECT_INVALID_STOP_LEVELS: &str = "invalid_stop_levels";
const REJECT_INVALID_STOP_LIMIT_LEVELS: &str = "invalid_stop_limit_levels";
const REJECT_INVALID_TIME_IN_FORCE: &str = "invalid_time_in_force";
const REJECT_INVALID_PRICE: &str = "invalid_price";
const REJECT_INVALID_STOP_PRICE: &str = "invalid_stop_price";
const REJECT_INVALID_QUANTITY: &str = "invalid_quantity";
const REJECT_INVALID_PRICE_TICK: &str = "invalid_price_tick";
const REJECT_INVALID_STOP_PRICE_TICK: &str = "invalid_stop_price_tick";
const REJECT_INSUFFICIENT_POSITION: &str = "insufficient_position";
const REJECT_MISSING_REFERENCE_PRICE: &str = "missing_reference_price";
const REJECT_BELOW_MIN_NOTIONAL: &str = "below_min_notional";
const REJECT_INSUFFICIENT_BALANCE: &str = "insufficient_balance";

fn reject_order(
    status: &mut PaperOrderStatus,
    reason: &mut Option<&'static str>,
    value: &'static str,
) {
    *status = PaperOrderStatus::Rejected;
    reason.get_or_insert(value);
}

impl PaperTradeService {
    pub async fn submit_order(&self, request: PaperOrderRequest) -> PaperOrder {
        let mut state = self.inner.write().await;
        let now = unix_now_ms();
        state.next_order_id = state.next_order_id.saturating_add(1);
        let order_id = format!("pt-{}", state.next_order_id);
        let mut status = PaperOrderStatus::New;
        let mut rejection_reason = None;
        if !request.qty.is_finite() || request.qty <= 0.0 || request.symbol.trim().is_empty() {
            reject_order(&mut status, &mut rejection_reason, REJECT_INVALID_ORDER);
        }
        if !state.accounts.contains_key(&request.account_id) {
            reject_order(&mut status, &mut rejection_reason, REJECT_ACCOUNT_NOT_FOUND);
        }
        match request.order_type {
            PaperOrderType::Market => {
                if request.price.is_some() || request.stop_price.is_some() {
                    reject_order(
                        &mut status,
                        &mut rejection_reason,
                        REJECT_INVALID_MARKET_LEVELS,
                    );
                }
            }
            PaperOrderType::Limit => {
                if request.price.is_none() || request.stop_price.is_some() {
                    reject_order(
                        &mut status,
                        &mut rejection_reason,
                        REJECT_INVALID_LIMIT_LEVELS,
                    );
                }
            }
            PaperOrderType::Stop => {
                if request.stop_price.is_none() || request.price.is_some() {
                    reject_order(
                        &mut status,
                        &mut rejection_reason,
                        REJECT_INVALID_STOP_LEVELS,
                    );
                }
            }
            PaperOrderType::StopLimit => {
                if request.stop_price.is_none() || request.price.is_none() {
                    reject_order(
                        &mut status,
                        &mut rejection_reason,
                        REJECT_INVALID_STOP_LIMIT_LEVELS,
                    );
                }
            }
        }
        if request.order_type == PaperOrderType::Stop
            && request.time_in_force != PaperTimeInForce::Gtc
        {
            reject_order(
                &mut status,
                &mut rejection_reason,
                REJECT_INVALID_TIME_IN_FORCE,
            );
        }
        let fee_locked = request.maker_fee_bps.is_some()
            || request.taker_fee_bps.is_some()
            || request.fee_bps.is_some();
        let (maker_fee_bps, taker_fee_bps) = if fee_locked {
            (
                sanitize_bps(
                    request
                        .maker_fee_bps
                        .or(request.fee_bps)
                        .unwrap_or(self.config.maker_fee_bps),
                ),
                sanitize_bps(
                    request
                        .taker_fee_bps
                        .or(request.fee_bps)
                        .unwrap_or(self.config.taker_fee_bps),
                ),
            )
        } else {
            let tier = resolve_fee_tier(&mut state, &self.config, &request.account_id, now);
            (tier.maker_fee_bps, tier.taker_fee_bps)
        };
        let slippage_bps = sanitize_bps(request.slippage_bps.unwrap_or(self.config.slippage_bps));
        let rules = state.symbol_rules.get(&request.symbol).cloned();
        let qty = request.qty;
        let price = request.price;
        let stop_price = request.stop_price;
        if let Some(value) = price {
            if !value.is_finite() || value <= 0.0 {
                reject_order(&mut status, &mut rejection_reason, REJECT_INVALID_PRICE);
            }
        }
        if let Some(value) = stop_price {
            if !value.is_finite() || value <= 0.0 {
                reject_order(
                    &mut status,
                    &mut rejection_reason,
                    REJECT_INVALID_STOP_PRICE,
                );
            }
        }
        if let Some(rules) = &rules {
            if !rules.validate_qty(qty) {
                reject_order(&mut status, &mut rejection_reason, REJECT_INVALID_QUANTITY);
            }
            if let Some(value) = price {
                if !rules.validate_price(value) {
                    reject_order(
                        &mut status,
                        &mut rejection_reason,
                        REJECT_INVALID_PRICE_TICK,
                    );
                }
            }
            if let Some(value) = stop_price {
                if !rules.validate_price(value) {
                    reject_order(
                        &mut status,
                        &mut rejection_reason,
                        REJECT_INVALID_STOP_PRICE_TICK,
                    );
                }
            }
        }
        let liquidity_role = resolve_liquidity_role(
            request.order_type,
            request.side,
            price,
            stop_price,
            state
                .last_books
                .get(&request.symbol)
                .and_then(|book| book.execution_reference_price(request.side))
                .or_else(|| state.last_prices.get(&request.symbol).copied()),
            false,
        );
        if status == PaperOrderStatus::New {
            if let Some(account) = state.accounts.get(&request.account_id) {
                if !self.config.allow_short && request.side == PaperSide::Sell {
                    let pos_key = position_key(&request.account_id, &request.symbol);
                    let position_qty = state
                        .positions
                        .get(&pos_key)
                        .map(|pos| pos.qty)
                        .unwrap_or(0.0);
                    let reserved = reserved_sell_qty(&state, &request.account_id, &request.symbol);
                    if position_qty - reserved + 1e-12 < qty {
                        reject_order(
                            &mut status,
                            &mut rejection_reason,
                            REJECT_INSUFFICIENT_POSITION,
                        );
                    }
                }
                let price_check = match request.order_type {
                    PaperOrderType::Market => state
                        .last_books
                        .get(&request.symbol)
                        .and_then(|book| book.execution_reference_price(request.side))
                        .or_else(|| state.last_prices.get(&request.symbol).copied()),
                    PaperOrderType::Limit => price,
                    PaperOrderType::Stop => {
                        stop_price.or_else(|| state.last_prices.get(&request.symbol).copied())
                    }
                    PaperOrderType::StopLimit => price,
                };
                if let Some(price_check) = price_check {
                    if let Some(rules) = &rules {
                        if !rules.meets_min_notional(price_check * qty) {
                            reject_order(
                                &mut status,
                                &mut rejection_reason,
                                REJECT_BELOW_MIN_NOTIONAL,
                            );
                        }
                    }
                    if request.side == PaperSide::Buy {
                        let fee_rate = match request.order_type {
                            PaperOrderType::Limit => match liquidity_role {
                                PaperLiquidityRole::Maker => maker_fee_bps,
                                PaperLiquidityRole::Taker => taker_fee_bps,
                            },
                            PaperOrderType::StopLimit
                            | PaperOrderType::Stop
                            | PaperOrderType::Market => taker_fee_bps,
                        };
                        let est_commission = compute_commission(price_check, qty, fee_rate);
                        let reserved = reserved_buy_notional(&state, &request.account_id);
                        let est_total = price_check * qty + est_commission;
                        if account.balance - reserved + 1e-12 < est_total {
                            reject_order(
                                &mut status,
                                &mut rejection_reason,
                                REJECT_INSUFFICIENT_BALANCE,
                            );
                        }
                    }
                } else {
                    reject_order(
                        &mut status,
                        &mut rejection_reason,
                        REJECT_MISSING_REFERENCE_PRICE,
                    );
                }
            }
        }
        let activate_at = if status == PaperOrderStatus::New && self.config.latency_ms > 0 {
            state
                .last_market_times
                .get(&request.symbol)
                .copied()
                .map(|time| time.saturating_add(self.config.latency_ms))
        } else {
            None
        };
        let order = PaperOrder {
            id: order_id.clone(),
            account_id: request.account_id,
            symbol: request.symbol,
            side: request.side,
            order_type: request.order_type,
            status,
            rejection_reason: rejection_reason.map(str::to_string),
            time_in_force: request.time_in_force,
            liquidity_role,
            qty,
            price,
            stop_price,
            maker_fee_bps,
            taker_fee_bps,
            slippage_bps,
            fee_locked,
            stop_triggered: false,
            filled_qty: 0.0,
            avg_fill_price: None,
            created_at: now,
            activate_at,
            updated_at: now,
        };
        state.orders.insert(order_id, order.clone());
        order
    }

    pub async fn cancel_order(&self, order_id: &str) -> Option<PaperOrder> {
        let mut state = self.inner.write().await;
        let order = state.orders.get_mut(order_id)?;
        order.status = PaperOrderStatus::Canceled;
        order.updated_at = unix_now_ms();
        Some(order.clone())
    }
}
