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
    event_time: i64,
    updated_orders: &mut HashMap<String, PaperOrder>,
    events: &mut Vec<PaperOrderEvent>,
) {
    set_order_canceled(
        state,
        order_id,
        now,
        event_time,
        None,
        updated_orders,
        events,
    );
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
    include_synthetic_spread: bool,
) -> f64 {
    if liquidity_role != PaperLiquidityRole::Taker {
        return 0.0;
    }
    let participation = if remaining_liquidity.is_finite() && remaining_liquidity > 0.0 {
        (fill_qty / remaining_liquidity).clamp(0.0, 1.0)
    } else {
        0.0
    };
    order_slippage_bps
        + if include_synthetic_spread {
            config.spread_bps * 0.5
        } else {
            0.0
        }
        + config.market_impact_bps * participation
}

#[derive(Debug, Clone, Copy)]
struct FillPlan {
    price: f64,
    book_limit: Option<f64>,
    uses_book: bool,
}

#[derive(Debug, Clone, Copy)]
struct BookQuote {
    qty: f64,
    price: f64,
    available_before: f64,
}

#[derive(Debug, Clone)]
struct BookLiquidity {
    bids: Vec<PaperMarketDepthLevel>,
    asks: Vec<PaperMarketDepthLevel>,
}

impl BookLiquidity {
    fn new(book: &PaperMarketBook, participation_rate: f64) -> Option<Self> {
        let mut bids = sanitize_levels(&book.bids, participation_rate);
        let mut asks = sanitize_levels(&book.asks, participation_rate);
        bids.sort_by(|left, right| {
            right
                .price
                .partial_cmp(&left.price)
                .unwrap_or(Ordering::Equal)
        });
        asks.sort_by(|left, right| {
            left.price
                .partial_cmp(&right.price)
                .unwrap_or(Ordering::Equal)
        });
        if bids.is_empty() && asks.is_empty() {
            None
        } else {
            Some(Self { bids, asks })
        }
    }

    fn snapshot(&self) -> PaperMarketBook {
        PaperMarketBook {
            bids: self.bids.clone(),
            asks: self.asks.clone(),
        }
    }

    fn best_price(&self, side: PaperSide) -> Option<f64> {
        match side {
            PaperSide::Buy => self.asks.first().map(|level| level.price),
            PaperSide::Sell => self.bids.first().map(|level| level.price),
        }
    }

    fn available_qty(&self, side: PaperSide, limit: Option<f64>) -> f64 {
        self.levels(side)
            .iter()
            .filter(|level| level_executable(side, level.price, limit))
            .map(|level| level.qty)
            .sum()
    }

    fn quote(&self, side: PaperSide, qty: f64, limit: Option<f64>) -> Option<BookQuote> {
        quote_levels(self.levels(side), side, qty, limit)
    }

    fn consume(&mut self, side: PaperSide, qty: f64, limit: Option<f64>) -> Option<BookQuote> {
        let levels = self.levels_mut(side);
        let quote = quote_levels(levels, side, qty, limit)?;
        let mut remaining = quote.qty;
        for level in levels {
            if remaining <= 1e-12 || !level_executable(side, level.price, limit) {
                continue;
            }
            let take = remaining.min(level.qty);
            level.qty -= take;
            remaining -= take;
        }
        Some(quote)
    }

    fn levels(&self, side: PaperSide) -> &[PaperMarketDepthLevel] {
        match side {
            PaperSide::Buy => &self.asks,
            PaperSide::Sell => &self.bids,
        }
    }

    fn levels_mut(&mut self, side: PaperSide) -> &mut [PaperMarketDepthLevel] {
        match side {
            PaperSide::Buy => &mut self.asks,
            PaperSide::Sell => &mut self.bids,
        }
    }
}

fn sanitize_levels(
    levels: &[PaperMarketDepthLevel],
    participation_rate: f64,
) -> Vec<PaperMarketDepthLevel> {
    levels
        .iter()
        .filter(|level| {
            level.price.is_finite() && level.price > 0.0 && level.qty.is_finite() && level.qty > 0.0
        })
        .map(|level| PaperMarketDepthLevel {
            price: level.price,
            qty: level.qty * participation_rate,
        })
        .filter(|level| level.qty > 0.0)
        .collect()
}

fn level_executable(side: PaperSide, price: f64, limit: Option<f64>) -> bool {
    limit.map_or(true, |limit| match side {
        PaperSide::Buy => price <= limit + 1e-12,
        PaperSide::Sell => price + 1e-12 >= limit,
    })
}

fn quote_levels(
    levels: &[PaperMarketDepthLevel],
    side: PaperSide,
    qty: f64,
    limit: Option<f64>,
) -> Option<BookQuote> {
    if !qty.is_finite() || qty <= 0.0 {
        return None;
    }
    let available_before: f64 = levels
        .iter()
        .filter(|level| level_executable(side, level.price, limit))
        .map(|level| level.qty)
        .sum();
    if available_before + 1e-12 < qty {
        return None;
    }

    let mut remaining = qty;
    let mut filled = 0.0;
    let mut notional = 0.0;
    for level in levels {
        if remaining <= 1e-12 || !level_executable(side, level.price, limit) {
            continue;
        }
        let take = remaining.min(level.qty);
        filled += take;
        notional += take * level.price;
        remaining -= take;
    }
    if filled <= 0.0 {
        return None;
    }
    Some(BookQuote {
        qty: filled,
        price: notional / filled,
        available_before,
    })
}

fn book_triggered(order: &PaperOrder, book: &BookLiquidity, high: f64, low: f64) -> bool {
    let Some(stop) = order.stop_price else {
        return false;
    };
    match order.side {
        PaperSide::Buy => book
            .best_price(PaperSide::Buy)
            .map_or(high >= stop, |ask| ask >= stop),
        PaperSide::Sell => book
            .best_price(PaperSide::Sell)
            .map_or(low <= stop, |bid| bid <= stop),
    }
}

fn book_fill_plan(
    order: &PaperOrder,
    book: &BookLiquidity,
    high: f64,
    low: f64,
) -> (Option<FillPlan>, bool) {
    match order.order_type {
        PaperOrderType::Market => (
            book.best_price(order.side).map(|price| FillPlan {
                price,
                book_limit: None,
                uses_book: true,
            }),
            false,
        ),
        PaperOrderType::Limit => {
            let Some(limit) = order.price else {
                return (None, false);
            };
            let plan = (book.available_qty(order.side, Some(limit)) > 0.0).then(|| FillPlan {
                price: book.best_price(order.side).unwrap_or(limit),
                book_limit: Some(limit),
                uses_book: true,
            });
            (plan, false)
        }
        PaperOrderType::Stop => {
            let triggered = book_triggered(order, book, high, low);
            let plan = triggered.then(|| {
                book.best_price(order.side).map(|price| FillPlan {
                    price,
                    book_limit: None,
                    uses_book: true,
                })
            });
            (plan.flatten(), triggered)
        }
        PaperOrderType::StopLimit => {
            let triggered = order.stop_triggered || book_triggered(order, book, high, low);
            let newly_triggered = triggered && !order.stop_triggered;
            let Some(limit) = order.price else {
                return (None, newly_triggered);
            };
            let plan =
                (triggered && book.available_qty(order.side, Some(limit)) > 0.0).then(|| {
                    FillPlan {
                        price: book.best_price(order.side).unwrap_or(limit),
                        book_limit: Some(limit),
                        uses_book: true,
                    }
                });
            (plan, newly_triggered)
        }
    }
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
        book: Option<PaperMarketBook>,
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
        let mut book_liquidity = book
            .as_ref()
            .and_then(|book| BookLiquidity::new(book, self.config.volume_participation_rate));
        if let Some(book) = &book_liquidity {
            state.last_books.insert(symbol.to_string(), book.snapshot());
        } else {
            state.last_books.remove(symbol);
        }

        let mut updated_orders: HashMap<String, PaperOrder> = HashMap::new();
        let mut updated_positions: HashMap<String, PaperPosition> = HashMap::new();
        let mut updated_accounts: HashMap<String, PaperAccount> = HashMap::new();
        let mut fills: Vec<PaperFill> = Vec::new();
        let mut events: Vec<PaperOrderEvent> = Vec::new();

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
            if order_snapshot.lifecycle == PaperOrderLifecycle::Submitted
                && order_snapshot
                    .activate_at
                    .map_or(false, |activate_at| timestamp < activate_at)
            {
                continue;
            }
            if order_snapshot.lifecycle == PaperOrderLifecycle::Submitted {
                activate_order(
                    &mut state,
                    &order_id,
                    now,
                    timestamp,
                    &mut updated_orders,
                    &mut events,
                );
            }
            let remaining_qty = order_snapshot.qty - order_snapshot.filled_qty;
            if remaining_qty <= 0.0 {
                continue;
            }

            let (fill_plan, should_trigger_stop) = if let Some(book) = book_liquidity.as_ref() {
                book_fill_plan(&order_snapshot, book, high, low)
            } else {
                let (price, triggered) = check_fill_price(&order_snapshot, high, low, last_price);
                (
                    price.map(|price| FillPlan {
                        price,
                        book_limit: None,
                        uses_book: false,
                    }),
                    triggered,
                )
            };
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

            if fill_plan.is_none()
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
                    set_order_canceled(
                        &mut state,
                        &order_id,
                        now,
                        timestamp,
                        None,
                        &mut updated_orders,
                        &mut events,
                    );
                }
            }

            if let Some(plan) = fill_plan {
                let available_qty = if plan.uses_book {
                    book_liquidity
                        .as_ref()
                        .map(|book| book.available_qty(order_snapshot.side, plan.book_limit))
                        .unwrap_or(0.0)
                } else {
                    remaining_liquidity
                };
                if available_qty <= 0.0 {
                    if matches!(
                        order_snapshot.time_in_force,
                        PaperTimeInForce::Ioc | PaperTimeInForce::Fok
                    ) || order_snapshot.order_type == PaperOrderType::Market
                    {
                        cancel_order(
                            &mut state,
                            &order_id,
                            now,
                            timestamp,
                            &mut updated_orders,
                            &mut events,
                        );
                    }
                    continue;
                }
                let mut fill_qty = remaining_qty.min(available_qty);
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
                        cancel_order(
                            &mut state,
                            &order_id,
                            now,
                            timestamp,
                            &mut updated_orders,
                            &mut events,
                        );
                    }
                    continue;
                }
                if order_snapshot.time_in_force == PaperTimeInForce::Fok
                    && fill_qty + 1e-12 < remaining_qty
                {
                    cancel_order(
                        &mut state,
                        &order_id,
                        now,
                        timestamp,
                        &mut updated_orders,
                        &mut events,
                    );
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
                let base_price = if plan.uses_book {
                    book_liquidity
                        .as_ref()
                        .and_then(|book| book.quote(side, fill_qty, plan.book_limit))
                        .map(|quote| quote.price)
                        .unwrap_or(plan.price)
                } else {
                    plan.price
                };
                let mut adjusted_price = apply_execution_costs_with_tick(
                    base_price,
                    side,
                    taker_adverse_bps(
                        &self.config,
                        order_snapshot.slippage_bps,
                        liquidity_role,
                        fill_qty,
                        available_qty,
                        !plan.uses_book,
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
                        cancel_order(
                            &mut state,
                            &order_id,
                            now,
                            timestamp,
                            &mut updated_orders,
                            &mut events,
                        );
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
                        cancel_order(
                            &mut state,
                            &order_id,
                            now,
                            timestamp,
                            &mut updated_orders,
                            &mut events,
                        );
                    }
                    continue;
                }

                if let Some(account) = state.accounts.get(&account_id) {
                    if side == PaperSide::Buy {
                        let max_affordable =
                            max_affordable_qty(account.balance, adjusted_price, fee_rate);
                        if max_affordable + 1e-12 <= 0.0 {
                            cancel_order(
                                &mut state,
                                &order_id,
                                now,
                                timestamp,
                                &mut updated_orders,
                                &mut events,
                            );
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
                        cancel_order(
                            &mut state,
                            &order_id,
                            now,
                            timestamp,
                            &mut updated_orders,
                            &mut events,
                        );
                    }
                    continue;
                }

                if order_snapshot.time_in_force == PaperTimeInForce::Fok
                    && fill_qty + 1e-12 < remaining_qty
                {
                    cancel_order(
                        &mut state,
                        &order_id,
                        now,
                        timestamp,
                        &mut updated_orders,
                        &mut events,
                    );
                    continue;
                }

                let consumed = if plan.uses_book {
                    let Some(book) = book_liquidity.as_mut() else {
                        cancel_order(
                            &mut state,
                            &order_id,
                            now,
                            timestamp,
                            &mut updated_orders,
                            &mut events,
                        );
                        continue;
                    };
                    let Some(quote) = book.consume(side, fill_qty, plan.book_limit) else {
                        cancel_order(
                            &mut state,
                            &order_id,
                            now,
                            timestamp,
                            &mut updated_orders,
                            &mut events,
                        );
                        continue;
                    };
                    quote
                } else {
                    BookQuote {
                        qty: fill_qty,
                        price: plan.price,
                        available_before: remaining_liquidity,
                    }
                };
                fill_qty = consumed.qty;

                adjusted_price = apply_execution_costs_with_tick(
                    consumed.price,
                    side,
                    taker_adverse_bps(
                        &self.config,
                        order_snapshot.slippage_bps,
                        liquidity_role,
                        fill_qty,
                        consumed.available_before,
                        !plan.uses_book,
                    ),
                    rules.as_ref().and_then(|rule| rule.mintick),
                );
                let commission = compute_commission(adjusted_price, fill_qty, fee_rate);

                let mut fill_event = None;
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
                    let event_kind = if new_filled + 1e-12 >= order.qty {
                        order.status = PaperOrderStatus::Filled;
                        order.lifecycle = PaperOrderLifecycle::Filled;
                        PaperOrderEventKind::Filled
                    } else if order.time_in_force == PaperTimeInForce::Ioc {
                        order.status = PaperOrderStatus::Canceled;
                        order.lifecycle = PaperOrderLifecycle::Canceled;
                        PaperOrderEventKind::Canceled
                    } else {
                        order.status = PaperOrderStatus::PartiallyFilled;
                        order.lifecycle = PaperOrderLifecycle::PartiallyFilled;
                        PaperOrderEventKind::PartiallyFilled
                    };
                    order.updated_at = now;

                    let updated_order = order.clone();
                    let fill = PaperFill {
                        order_id: updated_order.id.clone(),
                        account_id: updated_order.account_id.clone(),
                        symbol: updated_order.symbol.clone(),
                        qty: fill_qty,
                        price: adjusted_price,
                        commission,
                        timestamp,
                    };
                    updated_orders.insert(updated_order.id.clone(), updated_order.clone());
                    fills.push(fill);
                    fill_event = Some((
                        updated_order,
                        event_kind,
                        (event_kind == PaperOrderEventKind::Canceled)
                            .then_some("ioc_remainder_canceled".to_string()),
                    ));
                }
                if let Some((order, event_kind, reason)) = fill_event {
                    events.push(push_order_event(
                        &mut state, &order, event_kind, reason, None, None, timestamp,
                    ));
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

                if !plan.uses_book {
                    remaining_liquidity -= fill_qty;
                }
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
            events,
        }
    }
}
