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
    available_qty: Option<f64>,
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
                available_qty: None,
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
                available_qty: None,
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
                    available_qty: None,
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
                        available_qty: None,
                    }
                });
            (plan, newly_triggered)
        }
    }
}

fn passive_queue_candidate(
    config: &PaperTradeConfig,
    order: &PaperOrder,
    liquidity_role: PaperLiquidityRole,
    triggered: bool,
) -> bool {
    if !config.passive_queue_model || liquidity_role != PaperLiquidityRole::Maker {
        return false;
    }
    match order.order_type {
        PaperOrderType::Limit => true,
        PaperOrderType::StopLimit => triggered,
        PaperOrderType::Market | PaperOrderType::Stop => false,
    }
}

fn trade_reaches_passive_price(
    side: PaperSide,
    price: f64,
    high: f64,
    low: f64,
    last_price: f64,
) -> bool {
    match side {
        PaperSide::Buy => low <= price + 1e-12 || last_price <= price + 1e-12,
        PaperSide::Sell => high + 1e-12 >= price || last_price + 1e-12 >= price,
    }
}

fn passive_queue_advance_qty(
    order: &PaperOrder,
    queue_price: f64,
    high: f64,
    low: f64,
    last_price: f64,
    available_volume: f64,
    previous_book: Option<&PaperMarketBook>,
    current_book: Option<&PaperMarketBook>,
) -> f64 {
    let trade_qty = if trade_reaches_passive_price(order.side, queue_price, high, low, last_price) {
        available_volume.max(0.0)
    } else {
        0.0
    };
    let book_delta_qty = match (previous_book, current_book) {
        (Some(previous), Some(current)) => {
            let previous_qty = previous.resting_qty_at_price(order.side, queue_price);
            let current_qty = current.resting_qty_at_price(order.side, queue_price);
            (previous_qty - current_qty).max(0.0)
        }
        _ => 0.0,
    };
    trade_qty.max(book_delta_qty)
}

fn advance_passive_queue(
    state: &mut PaperTradeState,
    order_snapshot: &PaperOrder,
    queue_price: f64,
    high: f64,
    low: f64,
    last_price: f64,
    available_volume: f64,
    previous_book: Option<&PaperMarketBook>,
    current_book: Option<&PaperMarketBook>,
    now: i64,
    updated_orders: &mut HashMap<String, PaperOrder>,
) -> Option<f64> {
    if !queue_price.is_finite() || queue_price <= 0.0 {
        return None;
    }
    let current_level_qty = current_book
        .map(|book| book.resting_qty_at_price(order_snapshot.side, queue_price))
        .or_else(|| {
            previous_book.map(|book| book.resting_qty_at_price(order_snapshot.side, queue_price))
        })
        .unwrap_or(0.0)
        .max(0.0);
    let has_existing_queue =
        order_snapshot.queue_price == Some(queue_price) && order_snapshot.queue_ahead_qty.is_some();
    let queue_ahead = if has_existing_queue {
        order_snapshot.queue_ahead_qty.unwrap_or(current_level_qty)
    } else {
        current_level_qty
    }
    .max(0.0);
    let advance_qty = if has_existing_queue {
        passive_queue_advance_qty(
            order_snapshot,
            queue_price,
            high,
            low,
            last_price,
            available_volume,
            previous_book,
            current_book,
        )
    } else {
        0.0
    };
    let remaining_qty = (order_snapshot.qty - order_snapshot.filled_qty).max(0.0);
    let fillable_qty = (advance_qty - queue_ahead).max(0.0).min(remaining_qty);
    let next_queue_ahead = if fillable_qty > 0.0 {
        0.0
    } else {
        (queue_ahead - advance_qty).max(0.0)
    };

    if let Some(order) = state.orders.get_mut(&order_snapshot.id) {
        let changed = order.queue_price != Some(queue_price)
            || order
                .queue_ahead_qty
                .map_or(true, |qty| (qty - next_queue_ahead).abs() > 1e-12);
        order.queue_price = Some(queue_price);
        order.queue_ahead_qty = Some(next_queue_ahead);
        if changed {
            order.updated_at = now;
            updated_orders.insert(order.id.clone(), order.clone());
        }
    }

    Some(fillable_qty)
}

fn process_due_cancel_requests(
    state: &mut PaperTradeState,
    account_id_filter: Option<&str>,
    symbol: &str,
    now: i64,
    timestamp: i64,
    updated_orders: &mut HashMap<String, PaperOrder>,
    events: &mut Vec<PaperOrderEvent>,
) {
    let order_ids: Vec<String> = state
        .orders
        .values()
        .filter(|order| {
            matches!(
                order.status,
                PaperOrderStatus::New | PaperOrderStatus::PartiallyFilled
            ) && order.symbol == symbol
                && account_id_filter.map_or(true, |account_id| order.account_id == account_id)
                && order
                    .cancel_effective_at
                    .map_or(false, |effective_at| effective_at <= timestamp)
        })
        .map(|order| order.id.clone())
        .collect();

    for order_id in order_ids {
        set_order_canceled(
            state,
            &order_id,
            now,
            timestamp,
            Some("cancel_ack".to_string()),
            updated_orders,
            events,
        );
    }
}

fn reset_passive_queue_after_replace(
    order: &mut PaperOrder,
    config: &PaperTradeConfig,
    current_book: Option<&PaperMarketBook>,
) {
    if !config.passive_queue_model
        || order.order_type != PaperOrderType::Limit
        || order.liquidity_role != PaperLiquidityRole::Maker
    {
        order.queue_price = None;
        order.queue_ahead_qty = None;
        return;
    }
    let Some(price) = order.price else {
        order.queue_price = None;
        order.queue_ahead_qty = None;
        return;
    };
    let queue_ahead = current_book
        .map(|book| book.resting_qty_at_price(order.side, price))
        .unwrap_or(0.0)
        .max(0.0);
    order.queue_price = Some(price);
    order.queue_ahead_qty = Some(queue_ahead);
}

fn clear_pending_replace(order: &mut PaperOrder) {
    order.replace_requested_at = None;
    order.replace_effective_at = None;
    order.replace_price = None;
    order.replace_stop_price = None;
}

fn process_due_replace_requests(
    state: &mut PaperTradeState,
    config: &PaperTradeConfig,
    account_id_filter: Option<&str>,
    symbol: &str,
    last_price: f64,
    current_book: Option<&PaperMarketBook>,
    now: i64,
    timestamp: i64,
    updated_orders: &mut HashMap<String, PaperOrder>,
    events: &mut Vec<PaperOrderEvent>,
) {
    let order_ids: Vec<String> = state
        .orders
        .values()
        .filter(|order| {
            matches!(
                order.status,
                PaperOrderStatus::New | PaperOrderStatus::PartiallyFilled
            ) && order.symbol == symbol
                && account_id_filter.map_or(true, |account_id| order.account_id == account_id)
                && order
                    .replace_effective_at
                    .map_or(false, |effective_at| effective_at <= timestamp)
        })
        .map(|order| order.id.clone())
        .collect();

    for order_id in order_ids {
        let Some(order_snapshot) = state.orders.get(&order_id).cloned() else {
            continue;
        };
        let next_price = order_snapshot.replace_price.or(order_snapshot.price);
        let next_stop_price = order_snapshot
            .replace_stop_price
            .or(order_snapshot.stop_price);
        let reference_price = current_book
            .and_then(|book| book.execution_reference_price(order_snapshot.side))
            .or(Some(last_price));
        let next_liquidity_role = resolve_liquidity_role(
            order_snapshot.order_type,
            order_snapshot.side,
            next_price,
            next_stop_price,
            reference_price,
            order_snapshot.stop_triggered,
        );
        let reject_reason =
            if order_snapshot.post_only && next_liquidity_role == PaperLiquidityRole::Taker {
                Some("post_only_would_cross".to_string())
            } else {
                None
            };

        let Some(order) = state.orders.get_mut(&order_id) else {
            continue;
        };
        if let Some(reason) = reject_reason {
            clear_pending_replace(order);
            order.updated_at = now;
            let rejected = order.clone();
            updated_orders.insert(rejected.id.clone(), rejected.clone());
            events.push(push_order_event(
                state,
                &rejected,
                PaperOrderEventKind::ReplaceRejected,
                Some(reason),
                Some(order_snapshot.id.clone()),
                Some(order_snapshot.id.clone()),
                timestamp,
            ));
            continue;
        }

        order.price = next_price;
        order.stop_price = next_stop_price;
        order.liquidity_role = next_liquidity_role;
        clear_pending_replace(order);
        reset_passive_queue_after_replace(order, config, current_book);
        order.updated_at = now;
        let replaced = order.clone();
        updated_orders.insert(replaced.id.clone(), replaced.clone());
        events.push(push_order_event(
            state,
            &replaced,
            PaperOrderEventKind::Replaced,
            None,
            Some(order_snapshot.id.clone()),
            Some(order_snapshot.id.clone()),
            timestamp,
        ));
    }
}

impl PaperTradeService {
    pub(in crate::paper_trade) async fn process_market(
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
        let previous_book = state.last_books.get(symbol).cloned();
        let mut book_liquidity = book
            .as_ref()
            .and_then(|book| BookLiquidity::new(book, self.config.volume_participation_rate));
        let current_book = book_liquidity.as_ref().map(BookLiquidity::snapshot);

        let mut updated_orders: HashMap<String, PaperOrder> = HashMap::new();
        let mut updated_positions: HashMap<String, PaperPosition> = HashMap::new();
        let mut updated_accounts: HashMap<String, PaperAccount> = HashMap::new();
        let mut fills: Vec<PaperFill> = Vec::new();
        let mut events: Vec<PaperOrderEvent> = Vec::new();

        process_due_replace_requests(
            &mut state,
            &self.config,
            account_id_filter,
            symbol,
            last_price,
            current_book.as_ref(),
            now,
            timestamp,
            &mut updated_orders,
            &mut events,
        );

        process_due_cancel_requests(
            &mut state,
            account_id_filter,
            symbol,
            now,
            timestamp,
            &mut updated_orders,
            &mut events,
        );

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

            let (mut fill_plan, should_trigger_stop) = if let Some(book) = book_liquidity.as_ref() {
                book_fill_plan(&order_snapshot, book, high, low)
            } else {
                let (price, triggered) = check_fill_price(&order_snapshot, high, low, last_price);
                (
                    price.map(|price| FillPlan {
                        price,
                        book_limit: None,
                        uses_book: false,
                        available_qty: None,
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
            if passive_queue_candidate(&self.config, &order_snapshot, liquidity_role, triggered) {
                if let Some(queue_price) = order_snapshot.price {
                    let fillable_qty = advance_passive_queue(
                        &mut state,
                        &order_snapshot,
                        queue_price,
                        high,
                        low,
                        last_price,
                        remaining_liquidity,
                        previous_book.as_ref(),
                        current_book.as_ref(),
                        now,
                        &mut updated_orders,
                    )
                    .unwrap_or(0.0);
                    fill_plan = (fillable_qty > 0.0).then_some(FillPlan {
                        price: queue_price,
                        book_limit: None,
                        uses_book: false,
                        available_qty: Some(fillable_qty),
                    });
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
                let available_qty = if let Some(available_qty) = plan.available_qty {
                    available_qty
                } else if plan.uses_book {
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

                let account_snapshot = state.accounts.get(&account_id).cloned();
                if !account_allows_short(account_snapshot.as_ref(), self.config.allow_short)
                    && side == PaperSide::Sell
                {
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
                if order_snapshot.reduce_only {
                    let pos_key = position_key(&account_id, &order_symbol);
                    let position_qty = state
                        .positions
                        .get(&pos_key)
                        .map(|pos| pos.qty)
                        .unwrap_or(0.0);
                    let reducible_qty = reduce_only_available_qty(position_qty, side);
                    if reducible_qty + 1e-12 <= 0.0 {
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
                    if fill_qty > reducible_qty {
                        fill_qty = reducible_qty;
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
                        let available = account_available_balance(account);
                        let max_affordable = max_affordable_qty_for_account(
                            Some(account),
                            available,
                            adjusted_price,
                            fee_rate,
                        );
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
                let mut cancel_rejected_after_fill = None;
                let mut replace_rejected_after_fill = None;
                if let Some(order) = state.orders.get_mut(&order_id) {
                    let had_pending_cancel = order.cancel_requested_at.is_some();
                    let had_pending_replace = order.replace_requested_at.is_some();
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
                        order.cancel_requested_at = None;
                        order.cancel_effective_at = None;
                        clear_pending_replace(order);
                        PaperOrderEventKind::Filled
                    } else if order.time_in_force == PaperTimeInForce::Ioc {
                        order.status = PaperOrderStatus::Canceled;
                        order.lifecycle = PaperOrderLifecycle::Canceled;
                        order.cancel_requested_at = None;
                        order.cancel_effective_at = None;
                        clear_pending_replace(order);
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
                        updated_order.clone(),
                        event_kind,
                        (event_kind == PaperOrderEventKind::Canceled)
                            .then_some("ioc_remainder_canceled".to_string()),
                    ));
                    if had_pending_cancel && event_kind == PaperOrderEventKind::Filled {
                        cancel_rejected_after_fill = Some(updated_order.clone());
                    }
                    if had_pending_replace && event_kind == PaperOrderEventKind::Filled {
                        replace_rejected_after_fill = Some(updated_order.clone());
                    }
                }
                if let Some((order, event_kind, reason)) = fill_event {
                    events.push(push_order_event(
                        &mut state, &order, event_kind, reason, None, None, timestamp,
                    ));
                }
                if let Some(order) = cancel_rejected_after_fill {
                    events.push(push_order_event(
                        &mut state,
                        &order,
                        PaperOrderEventKind::CancelRejected,
                        Some("already_filled".to_string()),
                        None,
                        None,
                        timestamp,
                    ));
                }
                if let Some(order) = replace_rejected_after_fill {
                    events.push(push_order_event(
                        &mut state,
                        &order,
                        PaperOrderEventKind::ReplaceRejected,
                        Some("already_filled".to_string()),
                        Some(order.id.clone()),
                        Some(order.id.clone()),
                        timestamp,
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

                let pos_key = position_key(&account_id, &order_symbol);
                let account_snapshot = state.accounts.get(&account_id).cloned();
                let (realized_delta, position_snapshot) = {
                    let position =
                        state
                            .positions
                            .entry(pos_key.clone())
                            .or_insert(PaperPosition {
                                account_id: account_id.clone(),
                                symbol: order_symbol.clone(),
                                mode: account_snapshot
                                    .as_ref()
                                    .map(|account| account.mode)
                                    .unwrap_or(PaperAccountMode::Margin),
                                margin_mode: account_snapshot
                                    .as_ref()
                                    .map(|account| account.margin_mode)
                                    .unwrap_or(PaperMarginMode::Cross),
                                leverage: account_snapshot
                                    .as_ref()
                                    .map(|account| account.leverage)
                                    .unwrap_or(1.0),
                                qty: 0.0,
                                avg_price: 0.0,
                                realized_pnl: 0.0,
                                unrealized_pnl: 0.0,
                                initial_margin: 0.0,
                                maintenance_margin: 0.0,
                                liquidation_price: None,
                                funding_paid: 0.0,
                                updated_at: now,
                            });
                    let realized_before = position.realized_pnl;
                    apply_fill_to_position(position, side, fill_qty, adjusted_price);
                    update_unrealized(position, last_price);
                    update_position_risk(position, account_snapshot.as_ref(), last_price);
                    position.updated_at = now;
                    (position.realized_pnl - realized_before, position.clone())
                };
                updated_positions.insert(pos_key, position_snapshot);

                if let Some(account) = state.accounts.get_mut(&account_id) {
                    match account.mode {
                        PaperAccountMode::Futures => {
                            account.balance += realized_delta;
                            account.balance -= commission;
                        }
                        PaperAccountMode::Spot | PaperAccountMode::Margin => match side {
                            PaperSide::Buy => {
                                account.balance -= adjusted_price * fill_qty + commission;
                            }
                            PaperSide::Sell => {
                                account.balance += adjusted_price * fill_qty - commission;
                            }
                        },
                    }
                    account.updated_at = now;
                    updated_accounts.insert(account.id.clone(), account.clone());
                }

                if !plan.uses_book {
                    remaining_liquidity -= fill_qty;
                }
            }
        }

        let account_snapshots = state.accounts.clone();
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
            let account_snapshot = account_snapshots.get(&position.account_id).cloned();
            update_position_risk(position, account_snapshot.as_ref(), last_price);
            position.updated_at = now;
            updated_positions.insert(key.clone(), position.clone());
        }

        liquidate_crossed_futures_positions(
            &mut state,
            &self.config,
            symbol,
            account_id_filter,
            last_price,
            timestamp,
            &mut fills,
            &mut updated_orders,
            &mut updated_positions,
            &mut updated_accounts,
            &mut events,
        );

        if !fills.is_empty() {
            state.fills.extend(fills.iter().cloned());
        }

        if let Some(book) = current_book {
            state.last_books.insert(symbol.to_string(), book);
        } else {
            state.last_books.remove(symbol);
        }

        recompute_equity(&mut state, account_id_filter, now, &mut updated_accounts);

        PaperMarketUpdate {
            fills,
            orders: updated_orders.into_values().collect(),
            positions: updated_positions.into_values().collect(),
            accounts: updated_accounts.into_values().collect(),
            events,
            market_gaps: Vec::new(),
        }
    }
}

fn liquidate_crossed_futures_positions(
    state: &mut PaperTradeState,
    config: &PaperTradeConfig,
    symbol: &str,
    account_id_filter: Option<&str>,
    last_price: f64,
    event_time: i64,
    fills: &mut Vec<PaperFill>,
    updated_orders: &mut HashMap<String, PaperOrder>,
    updated_positions: &mut HashMap<String, PaperPosition>,
    updated_accounts: &mut HashMap<String, PaperAccount>,
    events: &mut Vec<PaperOrderEvent>,
) {
    let targets: Vec<(String, String, f64, PaperSide, f64)> = state
        .positions
        .iter()
        .filter_map(|(key, position)| {
            if position.symbol != symbol {
                return None;
            }
            if account_id_filter.map_or(false, |id| position.account_id != id) {
                return None;
            }
            if position.mode != PaperAccountMode::Futures || position.qty.abs() < 1e-12 {
                return None;
            }
            let liquidation_price = position.liquidation_price?;
            let crossed = if position.qty > 0.0 {
                last_price <= liquidation_price
            } else {
                last_price >= liquidation_price
            };
            if !crossed {
                return None;
            }
            let side = if position.qty > 0.0 {
                PaperSide::Sell
            } else {
                PaperSide::Buy
            };
            Some((
                key.clone(),
                position.account_id.clone(),
                position.qty.abs(),
                side,
                liquidation_price,
            ))
        })
        .collect();

    for (_, account_id, _, _, _) in &targets {
        let order_ids: Vec<String> = state
            .orders
            .values()
            .filter(|order| {
                order.account_id == *account_id
                    && order.symbol == symbol
                    && matches!(
                        order.status,
                        PaperOrderStatus::New | PaperOrderStatus::PartiallyFilled
                    )
            })
            .map(|order| order.id.clone())
            .collect();
        for order_id in order_ids {
            set_order_canceled(
                state,
                &order_id,
                event_time,
                event_time,
                Some("liquidated".to_string()),
                updated_orders,
                events,
            );
        }
    }

    for (position_key, account_id, qty, side, liquidation_price) in targets {
        let commission = compute_commission(liquidation_price, qty, config.taker_fee_bps);
        let account_snapshot = state.accounts.get(&account_id).cloned();
        let Some((realized_delta, position_snapshot)) =
            state.positions.get_mut(&position_key).map(|position| {
                let realized_before = position.realized_pnl;
                apply_fill_to_position(position, side, qty, liquidation_price);
                update_unrealized(position, last_price);
                update_position_risk(position, account_snapshot.as_ref(), last_price);
                position.updated_at = event_time;
                (position.realized_pnl - realized_before, position.clone())
            })
        else {
            continue;
        };

        if let Some(account) = state.accounts.get_mut(&account_id) {
            account.balance += realized_delta;
            account.balance -= commission;
            account.updated_at = event_time;
            updated_accounts.insert(account.id.clone(), account.clone());
        }
        updated_positions.insert(position_key, position_snapshot);
        fills.push(PaperFill {
            order_id: format!("liquidation-{account_id}-{symbol}-{event_time}"),
            account_id,
            symbol: symbol.to_string(),
            qty,
            price: liquidation_price,
            commission,
            timestamp: event_time,
        });
    }
}
