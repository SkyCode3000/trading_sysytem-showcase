use super::*;

fn clamp_reduce_only_pending_qty(
    position_qty: f64,
    side: PaperSide,
    requested_qty: f64,
) -> Option<f64> {
    if !requested_qty.is_finite() || requested_qty <= 0.0 || position_qty.abs() < 1e-12 {
        return None;
    }
    let reducible_qty = match side {
        PaperSide::Buy if position_qty < 0.0 => position_qty.abs(),
        PaperSide::Sell if position_qty > 0.0 => position_qty,
        _ => return None,
    };
    let qty = requested_qty.min(reducible_qty);
    (qty > 0.0).then_some(qty)
}

async fn exchange_position_qty(
    exchange: &PaperExchangeAdapter,
    account_id: &str,
    symbol: &str,
) -> f64 {
    exchange
        .list_positions(Some(account_id))
        .await
        .ok()
        .and_then(|positions| {
            positions
                .into_iter()
                .find(|position| position.symbol.eq_ignore_ascii_case(symbol))
        })
        .map(|position| position.qty)
        .unwrap_or(0.0)
}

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
    let reduce_only = !pending_order.from_entry.is_empty();
    let external_position_qty = if reduce_only {
        exchange_position_qty(exchange, &account_id, symbol).await
    } else {
        position_state.qty
    };
    let materialized = strategy_state.materialize_pending_order_for_external_execution(
        pending_order,
        PendingOrderExecutionContext {
            position_qty: external_position_qty,
            last_price,
            mintick: symbol_rules.as_ref().and_then(|rules| rules.mintick),
        },
    )?;
    let (side, order_type, _, _) = map_pending_order(pending_order);
    let mut qty = materialized.qty;
    if reduce_only {
        qty = clamp_reduce_only_pending_qty(external_position_qty, side, qty)?;
    } else {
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
            reduce_only,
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reduce_only_qty_waits_until_it_can_reduce_position() {
        assert_eq!(
            clamp_reduce_only_pending_qty(0.0, PaperSide::Sell, 100.0),
            None
        );
        assert_eq!(
            clamp_reduce_only_pending_qty(-25.0, PaperSide::Sell, 100.0),
            None
        );
        assert_eq!(
            clamp_reduce_only_pending_qty(25.0, PaperSide::Buy, 100.0),
            None
        );
    }

    #[test]
    fn reduce_only_qty_clamps_to_reducible_position_side() {
        assert_eq!(
            clamp_reduce_only_pending_qty(25.0, PaperSide::Sell, 100.0),
            Some(25.0)
        );
        assert_eq!(
            clamp_reduce_only_pending_qty(-25.0, PaperSide::Buy, 100.0),
            Some(25.0)
        );
        assert_eq!(
            clamp_reduce_only_pending_qty(25.0, PaperSide::Sell, 10.0),
            Some(10.0)
        );
    }
}
