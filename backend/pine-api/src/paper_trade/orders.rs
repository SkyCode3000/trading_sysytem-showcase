use super::*;

impl PaperTradeService {
    pub async fn submit_order(&self, request: PaperOrderRequest) -> PaperOrder {
        let mut state = self.inner.write().await;
        let now = unix_now_ms();
        state.next_order_id = state.next_order_id.saturating_add(1);
        let order_id = format!("pt-{}", state.next_order_id);
        let mut status = PaperOrderStatus::New;
        if !request.qty.is_finite() || request.qty <= 0.0 || request.symbol.trim().is_empty() {
            status = PaperOrderStatus::Rejected;
        }
        if !state.accounts.contains_key(&request.account_id) {
            status = PaperOrderStatus::Rejected;
        }
        match request.order_type {
            PaperOrderType::Market => {
                if request.price.is_some() || request.stop_price.is_some() {
                    status = PaperOrderStatus::Rejected;
                }
            }
            PaperOrderType::Limit => {
                if request.price.is_none() || request.stop_price.is_some() {
                    status = PaperOrderStatus::Rejected;
                }
            }
            PaperOrderType::Stop => {
                if request.stop_price.is_none() || request.price.is_some() {
                    status = PaperOrderStatus::Rejected;
                }
            }
            PaperOrderType::StopLimit => {
                if request.stop_price.is_none() || request.price.is_none() {
                    status = PaperOrderStatus::Rejected;
                }
            }
        }
        if matches!(
            request.order_type,
            PaperOrderType::Market | PaperOrderType::Stop
        ) && request.time_in_force != PaperTimeInForce::Gtc
        {
            status = PaperOrderStatus::Rejected;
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
                status = PaperOrderStatus::Rejected;
            }
        }
        if let Some(value) = stop_price {
            if !value.is_finite() || value <= 0.0 {
                status = PaperOrderStatus::Rejected;
            }
        }
        if let Some(rules) = &rules {
            if !rules.validate_qty(qty) {
                status = PaperOrderStatus::Rejected;
            }
            if let Some(value) = price {
                if !rules.validate_price(value) {
                    status = PaperOrderStatus::Rejected;
                }
            }
            if let Some(value) = stop_price {
                if !rules.validate_price(value) {
                    status = PaperOrderStatus::Rejected;
                }
            }
        }
        let liquidity_role = resolve_liquidity_role(
            request.order_type,
            request.side,
            price,
            stop_price,
            state.last_prices.get(&request.symbol).copied(),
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
                        status = PaperOrderStatus::Rejected;
                    }
                }
                let price_check = match request.order_type {
                    PaperOrderType::Market => state.last_prices.get(&request.symbol).copied(),
                    PaperOrderType::Limit => price,
                    PaperOrderType::Stop => {
                        stop_price.or_else(|| state.last_prices.get(&request.symbol).copied())
                    }
                    PaperOrderType::StopLimit => price,
                };
                if let Some(price_check) = price_check {
                    if let Some(rules) = &rules {
                        if !rules.meets_min_notional(price_check * qty) {
                            status = PaperOrderStatus::Rejected;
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
                            status = PaperOrderStatus::Rejected;
                        }
                    }
                } else {
                    status = PaperOrderStatus::Rejected;
                }
            }
        }
        let order = PaperOrder {
            id: order_id.clone(),
            account_id: request.account_id,
            symbol: request.symbol,
            side: request.side,
            order_type: request.order_type,
            status,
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
