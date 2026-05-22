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
const REJECT_INVALID_POST_ONLY: &str = "invalid_post_only";
const REJECT_POST_ONLY_WOULD_CROSS: &str = "post_only_would_cross";
const REJECT_UNSUPPORTED_ORDER_TYPE: &str = "unsupported_order_type";
const REJECT_POST_ONLY_UNSUPPORTED: &str = "post_only_unsupported";
const REJECT_REDUCE_ONLY_UNSUPPORTED: &str = "reduce_only_unsupported";
const REJECT_REDUCE_ONLY_WOULD_INCREASE: &str = "reduce_only_would_increase";
const REJECT_INSUFFICIENT_POSITION: &str = "insufficient_position";
const REJECT_MISSING_REFERENCE_PRICE: &str = "missing_reference_price";
const REJECT_BELOW_MIN_NOTIONAL: &str = "below_min_notional";
const REJECT_INSUFFICIENT_BALANCE: &str = "insufficient_balance";
const REPLACE_NOT_FOUND: &str = "order_not_found";
const REPLACE_NOT_ACTIVE: &str = "order_not_active";
const REPLACE_MARKET_ORDER: &str = "market_order_not_replaceable";
const REPLACE_INVALID_LEVEL: &str = "invalid_replacement_level";
const REPLACE_NO_REMAINING_QTY: &str = "no_remaining_quantity";

fn reject_order(
    status: &mut PaperOrderStatus,
    reason: &mut Option<&'static str>,
    value: &'static str,
) {
    *status = PaperOrderStatus::Rejected;
    reason.get_or_insert(value);
}

impl PaperTradeService {
    pub async fn get_order(&self, order_id: &str) -> Option<PaperOrder> {
        let state = self.inner.read().await;
        state.orders.get(order_id).cloned()
    }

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
        let execution_rules = state
            .symbol_execution_rules
            .get(&request.symbol)
            .cloned()
            .unwrap_or_default();
        let account = state.accounts.get(&request.account_id).cloned();
        let leverage = account
            .as_ref()
            .map(|account| account.leverage)
            .unwrap_or(1.0);
        if let Some(max_leverage) = execution_rules.max_leverage() {
            if leverage - 1e-12 > max_leverage {
                reject_order(&mut status, &mut rejection_reason, REJECT_INVALID_ORDER);
            }
        }
        if !execution_rules.supports_order_type(request.order_type) {
            reject_order(
                &mut status,
                &mut rejection_reason,
                REJECT_UNSUPPORTED_ORDER_TYPE,
            );
        }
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
        if let Some(precision) = execution_rules.qty_precision {
            if !has_decimal_precision(qty, precision) {
                reject_order(&mut status, &mut rejection_reason, REJECT_INVALID_QUANTITY);
            }
        }
        if let Some(precision) = execution_rules.price_precision {
            if price.map_or(false, |value| !has_decimal_precision(value, precision)) {
                reject_order(&mut status, &mut rejection_reason, REJECT_INVALID_PRICE);
            }
            if stop_price.map_or(false, |value| !has_decimal_precision(value, precision)) {
                reject_order(
                    &mut status,
                    &mut rejection_reason,
                    REJECT_INVALID_STOP_PRICE,
                );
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
        if request.post_only {
            if !execution_rules.supports_post_only() {
                reject_order(
                    &mut status,
                    &mut rejection_reason,
                    REJECT_POST_ONLY_UNSUPPORTED,
                );
            }
            match request.order_type {
                PaperOrderType::Limit => {
                    if liquidity_role == PaperLiquidityRole::Taker {
                        reject_order(
                            &mut status,
                            &mut rejection_reason,
                            REJECT_POST_ONLY_WOULD_CROSS,
                        );
                    }
                }
                PaperOrderType::Market | PaperOrderType::Stop | PaperOrderType::StopLimit => {
                    reject_order(&mut status, &mut rejection_reason, REJECT_INVALID_POST_ONLY);
                }
            }
        }
        if request.reduce_only {
            if !execution_rules.supports_reduce_only() {
                reject_order(
                    &mut status,
                    &mut rejection_reason,
                    REJECT_REDUCE_ONLY_UNSUPPORTED,
                );
            }
            let position_qty = state
                .positions
                .get(&position_key(&request.account_id, &request.symbol))
                .map(|position| position.qty)
                .unwrap_or(0.0);
            if !reduce_only_would_reduce(position_qty, request.side, qty) {
                reject_order(
                    &mut status,
                    &mut rejection_reason,
                    REJECT_REDUCE_ONLY_WOULD_INCREASE,
                );
            }
        }
        if status == PaperOrderStatus::New {
            if let Some(account) = state.accounts.get(&request.account_id) {
                if !account_allows_short(Some(account), self.config.allow_short)
                    && request.side == PaperSide::Sell
                {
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
                    if request.side == PaperSide::Buy && !request.reduce_only {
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
                        let notional = price_check * qty;
                        let est_total =
                            account_required_margin(Some(account), notional) + est_commission;
                        if account_available_balance(account) - reserved + 1e-12 < est_total {
                            reject_order(
                                &mut status,
                                &mut rejection_reason,
                                REJECT_INSUFFICIENT_BALANCE,
                            );
                        }
                    } else if account.mode == PaperAccountMode::Futures && !request.reduce_only {
                        let fee_rate = match request.order_type {
                            PaperOrderType::Limit => match liquidity_role {
                                PaperLiquidityRole::Maker => maker_fee_bps,
                                PaperLiquidityRole::Taker => taker_fee_bps,
                            },
                            PaperOrderType::StopLimit
                            | PaperOrderType::Stop
                            | PaperOrderType::Market => taker_fee_bps,
                        };
                        let notional = price_check * qty;
                        let est_commission = compute_commission(price_check, qty, fee_rate);
                        let est_total =
                            account_required_margin(Some(account), notional) + est_commission;
                        if account.available_balance + 1e-12 < est_total {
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
        let (queue_price, queue_ahead_qty) = initial_passive_queue(
            &state,
            &self.config,
            &request.symbol,
            request.order_type,
            request.side,
            price,
            liquidity_role,
            status,
        );
        let activate_at = if status == PaperOrderStatus::New && self.config.latency_ms > 0 {
            state
                .last_market_times
                .get(&request.symbol)
                .copied()
                .map(|time| time.saturating_add(self.config.latency_ms))
        } else {
            None
        };
        let lifecycle = match status {
            PaperOrderStatus::Rejected => PaperOrderLifecycle::Rejected,
            PaperOrderStatus::New if activate_at.is_some() => PaperOrderLifecycle::Submitted,
            PaperOrderStatus::New => PaperOrderLifecycle::Open,
            PaperOrderStatus::PartiallyFilled => PaperOrderLifecycle::PartiallyFilled,
            PaperOrderStatus::Filled => PaperOrderLifecycle::Filled,
            PaperOrderStatus::Canceled => PaperOrderLifecycle::Canceled,
        };
        let order = PaperOrder {
            id: order_id.clone(),
            account_id: request.account_id,
            symbol: request.symbol,
            side: request.side,
            order_type: request.order_type,
            status,
            lifecycle,
            rejection_reason: rejection_reason.map(str::to_string),
            time_in_force: request.time_in_force,
            post_only: request.post_only,
            reduce_only: request.reduce_only,
            liquidity_role,
            qty,
            price,
            stop_price,
            maker_fee_bps,
            taker_fee_bps,
            slippage_bps,
            fee_locked,
            stop_triggered: false,
            queue_price,
            queue_ahead_qty,
            filled_qty: 0.0,
            avg_fill_price: None,
            created_at: now,
            activate_at,
            cancel_requested_at: None,
            cancel_effective_at: None,
            replace_requested_at: None,
            replace_effective_at: None,
            replace_price: None,
            replace_stop_price: None,
            updated_at: now,
        };
        state.orders.insert(order_id, order.clone());
        push_order_event(
            &mut state,
            &order,
            PaperOrderEventKind::Submitted,
            None,
            None,
            None,
            now,
        );
        match order.lifecycle {
            PaperOrderLifecycle::Rejected => {
                push_order_event(
                    &mut state,
                    &order,
                    PaperOrderEventKind::Rejected,
                    order.rejection_reason.clone(),
                    None,
                    None,
                    now,
                );
            }
            PaperOrderLifecycle::Open => {
                let mut accepted = order.clone();
                accepted.lifecycle = PaperOrderLifecycle::Accepted;
                push_order_event(
                    &mut state,
                    &accepted,
                    PaperOrderEventKind::Accepted,
                    None,
                    None,
                    None,
                    now,
                );
                push_order_event(
                    &mut state,
                    &order,
                    PaperOrderEventKind::Opened,
                    None,
                    None,
                    None,
                    now,
                );
            }
            _ => {}
        }
        order
    }

    pub async fn cancel_order(&self, order_id: &str) -> Option<PaperOrder> {
        let mut state = self.inner.write().await;
        let now = unix_now_ms();
        if self.config.command_latency_ms > 0 {
            let order = state.orders.get(order_id)?.clone();
            if !matches!(
                order.status,
                PaperOrderStatus::New | PaperOrderStatus::PartiallyFilled
            ) {
                return Some(order);
            }
            let request_time = state
                .last_market_times
                .get(&order.symbol)
                .copied()
                .unwrap_or(now);
            let effective_at = request_time.saturating_add(self.config.command_latency_ms);
            let updated_order = {
                let order = state.orders.get_mut(order_id)?;
                order.cancel_requested_at = Some(request_time);
                order.cancel_effective_at = Some(effective_at);
                order.updated_at = now;
                order.clone()
            };
            push_order_event(
                &mut state,
                &updated_order,
                PaperOrderEventKind::CancelRequested,
                None,
                None,
                None,
                request_time,
            );
            return Some(updated_order);
        }
        let mut updated_orders = HashMap::new();
        let mut events = Vec::new();
        set_order_canceled(
            &mut state,
            order_id,
            now,
            now,
            None,
            &mut updated_orders,
            &mut events,
        );
        state.orders.get(order_id).cloned()
    }

    pub async fn replace_order(
        &self,
        order_id: &str,
        request: PaperOrderReplaceRequest,
    ) -> Result<PaperOrderReplaceResult, String> {
        validate_replace_level(request.price)?;
        validate_replace_level(request.stop_price)?;

        let current_order = {
            let state = self.inner.read().await;
            state
                .orders
                .get(order_id)
                .cloned()
                .ok_or_else(|| REPLACE_NOT_FOUND.to_string())?
        };
        if !matches!(
            current_order.status,
            PaperOrderStatus::New | PaperOrderStatus::PartiallyFilled
        ) {
            return Err(REPLACE_NOT_ACTIVE.to_string());
        }
        if current_order.order_type == PaperOrderType::Market {
            return Err(REPLACE_MARKET_ORDER.to_string());
        }
        let remaining_qty = (current_order.qty - current_order.filled_qty).max(0.0);
        if remaining_qty <= 0.0 {
            return Err(REPLACE_NO_REMAINING_QTY.to_string());
        }
        let (price, stop_price) = resolve_replacement_levels(&current_order, &request)?;

        let event_start = {
            let mut state = self.inner.write().await;
            let event_start = state.order_events.len();
            if self.config.command_latency_ms > 0 {
                let request_time = state
                    .last_market_times
                    .get(&current_order.symbol)
                    .copied()
                    .unwrap_or_else(unix_now_ms);
                let effective_at = request_time.saturating_add(self.config.command_latency_ms);
                let pending_order = {
                    let order = state
                        .orders
                        .get_mut(order_id)
                        .ok_or_else(|| REPLACE_NOT_FOUND.to_string())?;
                    order.replace_requested_at = Some(request_time);
                    order.replace_effective_at = Some(effective_at);
                    order.replace_price = price;
                    order.replace_stop_price = stop_price;
                    order.updated_at = unix_now_ms();
                    order.clone()
                };
                let requested = push_order_event(
                    &mut state,
                    &pending_order,
                    PaperOrderEventKind::ReplaceRequested,
                    None,
                    Some(current_order.id.clone()),
                    None,
                    request_time,
                );
                return Ok(PaperOrderReplaceResult {
                    canceled_order: pending_order.clone(),
                    replacement_order: pending_order.clone(),
                    pending_order: Some(pending_order),
                    events: vec![requested],
                });
            }
            push_order_event(
                &mut state,
                &current_order,
                PaperOrderEventKind::ReplaceRequested,
                None,
                Some(current_order.id.clone()),
                None,
                unix_now_ms(),
            );
            event_start
        };
        let canceled_order = {
            let mut state = self.inner.write().await;
            let now = unix_now_ms();
            let mut updated_orders = HashMap::new();
            let mut cancel_events = Vec::new();
            set_order_canceled(
                &mut state,
                order_id,
                now,
                now,
                Some("replaced".to_string()),
                &mut updated_orders,
                &mut cancel_events,
            );
            updated_orders
                .remove(order_id)
                .ok_or_else(|| REPLACE_NOT_ACTIVE.to_string())?
        };
        let replacement_order = self
            .submit_order(PaperOrderRequest {
                account_id: current_order.account_id.clone(),
                symbol: current_order.symbol.clone(),
                side: current_order.side,
                order_type: current_order.order_type,
                time_in_force: current_order.time_in_force,
                qty: remaining_qty,
                price,
                stop_price,
                fee_bps: None,
                maker_fee_bps: Some(current_order.maker_fee_bps),
                taker_fee_bps: Some(current_order.taker_fee_bps),
                slippage_bps: Some(current_order.slippage_bps),
                post_only: current_order.post_only,
                reduce_only: current_order.reduce_only,
            })
            .await;

        let events = {
            let mut state = self.inner.write().await;
            let kind = if replacement_order.status == PaperOrderStatus::Rejected {
                PaperOrderEventKind::ReplaceRejected
            } else {
                PaperOrderEventKind::Replaced
            };
            push_order_event(
                &mut state,
                &replacement_order,
                kind,
                replacement_order.rejection_reason.clone(),
                Some(current_order.id.clone()),
                Some(replacement_order.id.clone()),
                unix_now_ms(),
            );
            state.order_events[event_start..].to_vec()
        };

        Ok(PaperOrderReplaceResult {
            canceled_order,
            replacement_order,
            pending_order: None,
            events,
        })
    }
}

fn validate_replace_level(value: Option<f64>) -> Result<(), String> {
    if let Some(value) = value {
        if !value.is_finite() || value <= 0.0 {
            return Err(REPLACE_INVALID_LEVEL.to_string());
        }
    }
    Ok(())
}

fn resolve_replacement_levels(
    order: &PaperOrder,
    request: &PaperOrderReplaceRequest,
) -> Result<(Option<f64>, Option<f64>), String> {
    if request.price.is_none() && request.stop_price.is_none() {
        return Err(REPLACE_INVALID_LEVEL.to_string());
    }
    match order.order_type {
        PaperOrderType::Market => Err(REPLACE_MARKET_ORDER.to_string()),
        PaperOrderType::Limit => Ok((request.price.or(order.price), None)),
        PaperOrderType::Stop => Ok((
            None,
            request.stop_price.or(request.price).or(order.stop_price),
        )),
        PaperOrderType::StopLimit => Ok((
            request.price.or(order.price),
            request.stop_price.or(order.stop_price),
        )),
    }
}

fn has_decimal_precision(value: f64, precision: u32) -> bool {
    if !value.is_finite() {
        return false;
    }
    if precision > 12 {
        return true;
    }
    let scale = 10_f64.powi(precision as i32);
    ((value * scale).round() - value * scale).abs() <= 1e-9
}

fn initial_passive_queue(
    state: &PaperTradeState,
    config: &PaperTradeConfig,
    symbol: &str,
    order_type: PaperOrderType,
    side: PaperSide,
    price: Option<f64>,
    liquidity_role: PaperLiquidityRole,
    status: PaperOrderStatus,
) -> (Option<f64>, Option<f64>) {
    if !config.passive_queue_model
        || status != PaperOrderStatus::New
        || liquidity_role != PaperLiquidityRole::Maker
        || order_type != PaperOrderType::Limit
    {
        return (None, None);
    }
    let Some(price) = price else {
        return (None, None);
    };
    let ahead = state
        .last_books
        .get(symbol)
        .map(|book| book.resting_qty_at_price(side, price))
        .unwrap_or(0.0)
        .max(0.0);
    (Some(price), Some(ahead))
}
