use super::*;

pub(super) async fn submit_pending_paper_order(
    state: &AppState,
    exchange: &PaperExchangeAdapter,
    paper_repo: &PaperRepository,
    user_id: Uuid,
    symbol: &str,
    pending_order: &PendingOrder,
    position_state: &BotPositionState,
    strategy_state: &StrategyState,
    last_price: f64,
    last_time: i64,
) -> Option<PaperOrder> {
    let mut symbol_rules = None;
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
        let _ = exchange.set_symbol_rules(symbol, rules.clone()).await;
        symbol_rules = Some(rules);
    };
    let account_id = user_id.to_string();
    let account_currency = state.resolve_account_currency(&account_id, symbol).await;
    let _ = exchange
        .ensure_account(&account_id, &account_currency)
        .await;
    let _ = exchange
        .set_last_price_at(symbol, last_price, last_time)
        .await;
    let materialized = strategy_state.materialize_pending_order_for_external_execution(
        pending_order,
        PendingOrderExecutionContext {
            position_qty: position_state.qty,
            last_price,
            mintick: symbol_rules.as_ref().and_then(|rules| rules.mintick),
        },
    )?;
    let (side, order_type, _, _) = map_pending_order(pending_order);
    let mut qty = materialized.qty;
    if pending_order.from_entry.is_empty() {
        qty = exchange
            .clamp_order_qty_at_price(&account_id, symbol, side, qty, materialized.price_for_qty)
            .await
            .ok()?;
    };
    if qty <= 0.0 {
        return None;
    }
    let order = exchange
        .submit_order(PaperOrderRequest {
            account_id: account_id.clone(),
            symbol: symbol.to_string(),
            side,
            order_type,
            time_in_force: PaperTimeInForce::Gtc,
            qty,
            price: materialized.price,
            stop_price: materialized.stop_price,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: !pending_order.from_entry.is_empty(),
        })
        .await
        .ok()?
        .order;
    let _ = paper_repo.upsert_orders(user_id, &[order.clone()]).await;
    Some(order)
}

pub(super) async fn cancel_pending_paper_order(
    _state: &AppState,
    exchange: &PaperExchangeAdapter,
    calibration_repo: &ExchangeCalibrationRepository,
    calibration_context: &BotCalibrationContext,
    bot_repo: &BotRepository,
    paper_repo: &PaperRepository,
    bot_id: Uuid,
    owner_id: Uuid,
    run_id: Option<Uuid>,
    order_id: &str,
    bot_order_ids: &HashSet<String>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    position_state: &mut BotPositionState,
    stats: &mut BotRuntimeStats,
    last_price: f64,
    last_time: i64,
) {
    let Ok(response) = exchange.cancel_order(order_id).await else {
        return;
    };
    let events = response
        .events
        .iter()
        .filter_map(|event| match event {
            crate::exchange_adapter::ExchangeAdapterEvent::Order(event) => Some(event.clone()),
            _ => None,
        })
        .collect();
    let order = response.order;
    let _ = paper_repo.upsert_orders(owner_id, &[order.clone()]).await;
    record_bot_updates(
        calibration_repo,
        calibration_context,
        bot_repo,
        bot_id,
        &PaperMarketUpdate {
            fills: Vec::new(),
            orders: vec![order.clone()],
            positions: Vec::new(),
            accounts: Vec::new(),
            events,
            market_gaps: Vec::new(),
        },
        run_id,
        bot_order_ids,
        bot_orders,
        position_state,
        stats,
        BotLiquidityRegime::Unknown,
        last_price,
        last_time,
    )
    .await;
    log_bot_event(
        bot_repo,
        bot_id,
        run_id,
        "info",
        "order_canceled",
        json!({
            "order_id": order.id,
            "side": format!("{:?}", order.side).to_lowercase(),
            "status": format!("{:?}", order.status).to_lowercase(),
            "reason": "strategy_sync",
        }),
    )
    .await;
}
