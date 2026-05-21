use super::*;

pub(super) async fn submit_pending_paper_order(
    state: &AppState,
    paper_repo: &PaperRepository,
    user_id: Uuid,
    symbol: &str,
    pending_order: &PendingOrder,
    position_state: &BotPositionState,
    last_price: f64,
) -> Option<PaperOrder> {
    if pending_order.qty <= 0.0 {
        return None;
    }
    if !pending_order_ready_for_paper(pending_order) {
        return None;
    }
    let mut symbol_rules = None;
    if let Ok(meta) = state.data_provider().get_symbol_metadata(symbol).await {
        let rules = SymbolRules {
            mintick: meta.mintick,
            min_qty: meta.min_qty,
            max_qty: meta.max_qty,
            qty_step: meta.qty_step,
            min_notional: meta.min_notional,
        };
        let _ = state
            .paper_trade()
            .set_symbol_rules(symbol, rules.clone())
            .await;
        symbol_rules = Some(rules);
    };
    let account_id = user_id.to_string();
    let account_currency = state.resolve_account_currency(&account_id, symbol).await;
    let account = state
        .paper_trade()
        .ensure_account(&account_id, &account_currency)
        .await;
    state.paper_trade().set_last_price(symbol, last_price).await;
    let (side, order_type, price, stop_price) = map_pending_order(pending_order);
    let (price, stop_price) = snap_pending_order_prices(
        price,
        stop_price,
        symbol_rules.as_ref().and_then(|rules| rules.mintick),
    );
    let price_for_qty =
        pending_order_qty_reference_price(pending_order, price, stop_price, last_price);
    let mut qty = normalized_pending_order_qty(
        pending_order,
        position_state.qty,
        price_for_qty,
        account.equity,
    );
    if pending_order.from_entry.is_empty() {
        qty = state
            .paper_trade()
            .clamp_order_qty_at_price(&account_id, symbol, side, qty, price_for_qty)
            .await;
    };
    if qty <= 0.0 {
        return None;
    }
    let order = state
        .paper_trade()
        .submit_order(PaperOrderRequest {
            account_id: account_id.clone(),
            symbol: symbol.to_string(),
            side,
            order_type,
            time_in_force: PaperTimeInForce::Gtc,
            qty,
            price,
            stop_price,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
        })
        .await;
    let _ = paper_repo.upsert_orders(user_id, &[order.clone()]).await;
    Some(order)
}

pub(super) async fn cancel_pending_paper_order(
    state: &AppState,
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
    let Some(order) = state.paper_trade().cancel_order(order_id).await else {
        return;
    };
    let _ = paper_repo.upsert_orders(owner_id, &[order.clone()]).await;
    record_bot_updates(
        bot_repo,
        bot_id,
        &PaperMarketUpdate {
            fills: Vec::new(),
            orders: vec![order.clone()],
            positions: Vec::new(),
            accounts: Vec::new(),
        },
        run_id,
        bot_order_ids,
        bot_orders,
        position_state,
        stats,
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
