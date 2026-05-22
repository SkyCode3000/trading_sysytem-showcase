use super::*;

pub(super) fn merge_metadata(
    metadata: Option<SymbolMetadata>,
    inferred: Option<SymbolMetadata>,
) -> Option<SymbolMetadata> {
    match (metadata, inferred) {
        (Some(mut meta), Some(inferred)) => {
            meta.merge_missing(inferred);
            Some(meta)
        }
        (Some(meta), None) => Some(meta),
        (None, Some(inferred)) => Some(inferred),
        (None, None) => None,
    }
}

pub(super) fn build_syminfo(
    symbol: &str,
    timeframe: &str,
    metadata: Option<&SymbolMetadata>,
) -> Syminfo {
    crate::handlers::build_syminfo(symbol, timeframe, metadata)
}

pub(super) async fn execute_paper_trade(
    state: &AppState,
    exchange: &PaperExchangeAdapter,
    paper_repo: &PaperRepository,
    user_id: Uuid,
    symbol: &str,
    side: PaperSide,
    qty: f64,
    price: f64,
    time: i64,
) -> Option<(PaperOrder, crate::paper_trade::PaperMarketUpdate)> {
    if qty <= 0.0 {
        return None;
    }
    if let Ok(meta) = state.data_provider().get_symbol_metadata(symbol).await {
        let rules = SymbolRules {
            mintick: meta.mintick,
            min_price: None,
            max_price: None,
            min_qty: meta.min_qty,
            max_qty: meta.max_qty,
            qty_step: meta.qty_step,
            min_notional: meta.min_notional,
        };
        let _ = exchange.set_symbol_rules(symbol, rules).await;
    };
    let account_id = user_id.to_string();
    let account_currency = state.resolve_account_currency(&account_id, symbol).await;
    let _ = exchange
        .ensure_account(&account_id, &account_currency)
        .await;
    let _ = exchange.set_last_price_at(symbol, price, time).await;
    let qty = exchange
        .clamp_market_order_qty(&account_id, symbol, side, qty)
        .await
        .ok()?;
    if qty <= 0.0 {
        return None;
    }
    let order = exchange
        .submit_order(PaperOrderRequest {
            account_id: account_id.clone(),
            symbol: symbol.to_string(),
            side,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty,
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await
        .ok()?
        .order;
    let update = exchange
        .process_tick_for_account(
            &account_id,
            symbol,
            PaperMarketTick {
                time,
                price,
                volume: f64::INFINITY,
            },
        )
        .await
        .ok()?
        .update;
    let _ = paper_repo.upsert_orders(user_id, &[order.clone()]).await;
    let _ = paper_repo
        .upsert_positions(user_id, &update.positions)
        .await;
    let _ = paper_repo.insert_fills(user_id, &update.fills).await;
    let _ = paper_repo.upsert_orders(user_id, &update.orders).await;
    Some((order, update))
}

pub(super) async fn record_bot_order(
    calibration_repo: &ExchangeCalibrationRepository,
    calibration_context: &BotCalibrationContext,
    bot_repo: &BotRepository,
    bot_id: Uuid,
    order: &PaperOrder,
    run_id: Option<Uuid>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    bot_order_ids: &mut HashSet<String>,
    stats: &mut BotRuntimeStats,
    liquidity_regime: BotLiquidityRegime,
    reference_price: f64,
    reference_time: i64,
) {
    bot_order_ids.insert(order.id.clone());
    bot_orders.insert(
        order.id.clone(),
        BotOrderMeta {
            side: order.side,
            order_type: order.order_type,
            qty: order.qty,
            price: order.price,
            stop_price: order.stop_price,
            created_at: order.created_at,
        },
    );
    stats.orders = stats.orders.saturating_add(1);
    let status = format!("{:?}", order.status).to_lowercase();
    let side = format!("{:?}", order.side).to_lowercase();
    let order_type = format!("{:?}", order.order_type).to_lowercase();
    let _ = bot_repo
        .upsert_bot_order(
            bot_id,
            Some(order.id.as_str()),
            &side,
            &order_type,
            order.qty,
            order.price,
            order.stop_price,
            &status,
            order.rejection_reason.as_deref(),
            order.filled_qty,
            order.avg_fill_price,
        )
        .await;
    let (level, message) = if order.status == PaperOrderStatus::Rejected {
        ("warning", "order_rejected")
    } else {
        ("info", "order_submitted")
    };
    log_bot_event(
        bot_repo,
        bot_id,
        run_id,
        level,
        message,
        json!({
            "order_id": order.id,
            "side": side,
            "order_type": order_type,
            "qty": order.qty,
            "price": order.price,
            "stop_price": order.stop_price,
            "status": status,
            "rejection_reason": order.rejection_reason.as_deref(),
        }),
    )
    .await;
    record_calibration_for_order(
        calibration_repo,
        bot_repo,
        bot_id,
        run_id,
        stats,
        calibration_context,
        liquidity_regime,
        order,
        reference_price,
        reference_time,
    )
    .await;
}

pub(super) async fn mark_missing_bot_order_canceled(
    bot_repo: &BotRepository,
    bot_id: Uuid,
    order_id: &str,
) -> Result<(), sqlx::Error> {
    let Some(order) = bot_repo.get_bot_order_by_order_id(bot_id, order_id).await? else {
        return Ok(());
    };
    let normalized_status = order
        .status
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric())
        .collect::<String>()
        .to_ascii_lowercase();
    if normalized_status != "new" && normalized_status != "partiallyfilled" {
        return Ok(());
    }
    bot_repo
        .upsert_bot_order(
            bot_id,
            Some(order_id),
            &order.side,
            &order.order_type,
            order.qty,
            order.price,
            order.stop_price,
            "canceled",
            None,
            order.filled_qty,
            order.avg_fill_price,
        )
        .await
}

pub(super) async fn record_bot_updates(
    calibration_repo: &ExchangeCalibrationRepository,
    calibration_context: &BotCalibrationContext,
    bot_repo: &BotRepository,
    bot_id: Uuid,
    update: &crate::paper_trade::PaperMarketUpdate,
    run_id: Option<Uuid>,
    bot_order_ids: &HashSet<String>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    position: &mut BotPositionState,
    stats: &mut BotRuntimeStats,
    liquidity_regime: BotLiquidityRegime,
    last_price: f64,
    last_time: i64,
) {
    for order in &update.orders {
        if !bot_order_ids.contains(&order.id) {
            continue;
        }
        bot_orders.insert(
            order.id.clone(),
            BotOrderMeta {
                side: order.side,
                order_type: order.order_type,
                qty: order.qty,
                price: order.price,
                stop_price: order.stop_price,
                created_at: order.created_at,
            },
        );
        let status = format!("{:?}", order.status).to_lowercase();
        let side = format!("{:?}", order.side).to_lowercase();
        let order_type = format!("{:?}", order.order_type).to_lowercase();
        let _ = bot_repo
            .upsert_bot_order(
                bot_id,
                Some(order.id.as_str()),
                &side,
                &order_type,
                order.qty,
                order.price,
                order.stop_price,
                &status,
                order.rejection_reason.as_deref(),
                order.filled_qty,
                order.avg_fill_price,
            )
            .await;
    }

    let mut bot_fills: Vec<crate::paper_trade::PaperFill> = Vec::new();
    for fill in &update.fills {
        if !bot_order_ids.contains(&fill.order_id) {
            continue;
        }
        bot_fills.push(fill.clone());
        if let Some(meta) = bot_orders.get(&fill.order_id) {
            apply_fill_to_position(position, meta.side, fill.qty, fill.price, fill.commission);
        }
    }

    if !bot_fills.is_empty() {
        let _ = bot_repo.insert_bot_fills(bot_id, &bot_fills).await;
        stats.trades = stats.trades.saturating_add(bot_fills.len() as u64);
        for fill in &bot_fills {
            let side = bot_orders
                .get(&fill.order_id)
                .map(|meta| format!("{:?}", meta.side).to_lowercase());
            log_bot_event(
                bot_repo,
                bot_id,
                run_id,
                "info",
                "order_fill",
                json!({
                    "order_id": fill.order_id,
                    "side": side,
                    "qty": fill.qty,
                    "price": fill.price,
                    "fee": fill.commission,
                    "time": fill.timestamp,
                }),
            )
            .await;
        }
    }

    stats.position_qty = position.qty;
    stats.position_avg_price = position.avg_price;
    stats.realized_pnl = position.realized_pnl;
    stats.fees_paid = position.fees_paid;
    stats.unrealized_pnl = compute_unrealized(position, last_price);
    stats.last_price = last_price;
    stats.last_update = last_time;
    record_calibration_for_update(
        calibration_repo,
        bot_repo,
        bot_id,
        run_id,
        stats,
        calibration_context,
        liquidity_regime,
        update,
        bot_order_ids,
        bot_orders,
        last_price,
        last_time,
    )
    .await;
}

pub(super) fn apply_fill_to_position(
    position: &mut BotPositionState,
    side: PaperSide,
    qty: f64,
    price: f64,
    fee: f64,
) {
    if qty <= 0.0 {
        return;
    }
    position.fees_paid += fee;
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

pub(super) fn compute_unrealized(position: &BotPositionState, last_price: f64) -> f64 {
    if position.qty > 0.0 {
        (last_price - position.avg_price) * position.qty
    } else if position.qty < 0.0 {
        (position.avg_price - last_price) * position.qty.abs()
    } else {
        0.0
    }
}
