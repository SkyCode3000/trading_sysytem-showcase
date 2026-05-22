use super::*;

pub(super) async fn handle_bot_command(
    command: BotCommand,
    state: &AppState,
    exchange: &PaperExchangeAdapter,
    calibration_repo: &ExchangeCalibrationRepository,
    calibration_context: &BotCalibrationContext,
    bot_repo: &BotRepository,
    paper_repo: &PaperRepository,
    bot: &crate::repositories::bot_repo::BotRecord,
    owner_id: Uuid,
    run_id: Option<Uuid>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    bot_order_ids: &mut HashSet<String>,
    pending_order_bindings: &mut HashMap<String, PendingOrderBinding>,
    position_state: &mut BotPositionState,
    stats: &mut BotRuntimeStats,
) {
    match command {
        BotCommand::CancelOrder { order_id, respond } => {
            let result = cancel_bot_order_runtime(
                state, exchange, bot_repo, paper_repo, bot, owner_id, &order_id,
            )
            .await;
            match &result {
                Ok(order) => {
                    log_bot_event(
                        bot_repo,
                        bot.id,
                        run_id,
                        "info",
                        "order_canceled",
                        json!({
                            "order_id": order.id,
                            "side": format!("{:?}", order.side).to_lowercase(),
                            "status": format!("{:?}", order.status).to_lowercase(),
                        }),
                    )
                    .await;
                }
                Err(message) => {
                    log_bot_event(
                        bot_repo,
                        bot.id,
                        run_id,
                        "error",
                        "order_cancel_failed",
                        json!({ "order_id": order_id, "error": message }),
                    )
                    .await;
                }
            }
            let _ = respond.send(result);
        }
        BotCommand::ModifyOrder {
            order_id,
            price,
            stop_price,
            respond,
        } => {
            let result = modify_bot_order_runtime(
                state,
                exchange,
                calibration_repo,
                calibration_context,
                bot_repo,
                paper_repo,
                bot,
                owner_id,
                run_id,
                bot_orders,
                bot_order_ids,
                pending_order_bindings,
                stats,
                &order_id,
                price,
                stop_price,
            )
            .await;
            match &result {
                Ok(order) => {
                    log_bot_event(
                        bot_repo,
                        bot.id,
                        run_id,
                        "info",
                        "order_modified",
                        json!({
                            "previous_order_id": order_id,
                            "order_id": order.id,
                            "side": format!("{:?}", order.side).to_lowercase(),
                            "order_type": format!("{:?}", order.order_type).to_lowercase(),
                            "price": order.price,
                            "stop_price": order.stop_price,
                        }),
                    )
                    .await;
                }
                Err(message) => {
                    log_bot_event(
                        bot_repo,
                        bot.id,
                        run_id,
                        "error",
                        "order_modify_failed",
                        json!({ "order_id": order_id, "error": message }),
                    )
                    .await;
                }
            }
            let _ = respond.send(result);
        }
        BotCommand::ClosePosition { respond } => {
            let result = close_bot_position_runtime(
                state,
                exchange,
                calibration_repo,
                calibration_context,
                bot_repo,
                paper_repo,
                bot,
                owner_id,
                run_id,
                bot_orders,
                bot_order_ids,
                position_state,
                stats,
            )
            .await;
            match &result {
                Ok(action) => {
                    log_bot_event(
                        bot_repo,
                        bot.id,
                        run_id,
                        "info",
                        "position_closed",
                        json!({
                            "order_id": action.order.id,
                            "fills": action.fills.len(),
                            "qty": action.order.qty,
                        }),
                    )
                    .await;
                }
                Err(message) => {
                    log_bot_event(
                        bot_repo,
                        bot.id,
                        run_id,
                        "error",
                        "position_close_failed",
                        json!({ "error": message }),
                    )
                    .await;
                }
            }
            let _ = respond.send(result);
        }
    }
}

pub(super) async fn cancel_bot_order_runtime(
    _state: &AppState,
    exchange: &PaperExchangeAdapter,
    bot_repo: &BotRepository,
    paper_repo: &PaperRepository,
    bot: &crate::repositories::bot_repo::BotRecord,
    owner_id: Uuid,
    order_id: &str,
) -> Result<PaperOrder, String> {
    let bot_order = bot_repo
        .get_bot_order_by_order_id(bot.id, order_id)
        .await
        .map_err(|e| format!("Failed to load bot order: {e}"))?
        .ok_or_else(|| "Order not found.".to_string())?;

    let status = bot_order.status.to_lowercase();
    if status != "new" && status != "partially_filled" {
        return Err("Order is not cancelable.".to_string());
    }

    let response = exchange
        .cancel_order(order_id)
        .await
        .map_err(|error| error.message)?;
    let order = response.order;
    if order.account_id != owner_id.to_string() {
        return Err("Forbidden.".to_string());
    }

    paper_repo
        .upsert_orders(owner_id, &[order.clone()])
        .await
        .map_err(|e| format!("Failed to persist order: {e}"))?;

    let status = format!("{:?}", order.status).to_lowercase();
    let side = format!("{:?}", order.side).to_lowercase();
    let order_type = format!("{:?}", order.order_type).to_lowercase();
    bot_repo
        .upsert_bot_order(
            bot.id,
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
        .await
        .map_err(|e| format!("Failed to persist bot order: {e}"))?;

    Ok(order)
}

pub(super) async fn close_bot_position_runtime(
    state: &AppState,
    exchange: &PaperExchangeAdapter,
    calibration_repo: &ExchangeCalibrationRepository,
    calibration_context: &BotCalibrationContext,
    bot_repo: &BotRepository,
    paper_repo: &PaperRepository,
    bot: &crate::repositories::bot_repo::BotRecord,
    owner_id: Uuid,
    run_id: Option<Uuid>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    bot_order_ids: &mut HashSet<String>,
    position_state: &mut BotPositionState,
    stats: &mut BotRuntimeStats,
) -> Result<BotManualAction, String> {
    if let Ok(meta) = state.data_provider().get_symbol_metadata(&bot.symbol).await {
        let rules = SymbolRules {
            mintick: meta.mintick,
            min_price: None,
            max_price: None,
            min_qty: meta.min_qty,
            max_qty: meta.max_qty,
            qty_step: meta.qty_step,
            min_notional: meta.min_notional,
        };
        let _ = exchange.set_symbol_rules(&bot.symbol, rules).await;
    }

    let account_id = owner_id.to_string();
    let account_currency = state
        .resolve_account_currency(&account_id, &bot.symbol)
        .await;
    let _ = exchange
        .ensure_account(&account_id, &account_currency)
        .await;

    let bars = state
        .data_provider()
        .get_ohlcv(&bot.symbol, &bot.timeframe, None, None, Some(1))
        .await
        .map_err(|e| format!("Failed to fetch latest price: {e}"))?;
    let last_bar = bars
        .last()
        .ok_or_else(|| "Unable to fetch latest price.".to_string())?;
    let last_price = last_bar.close;
    let last_time = last_bar.time;

    let positions = exchange
        .list_positions(Some(&account_id))
        .await
        .unwrap_or_default();
    let exchange_position = positions
        .iter()
        .find(|pos| pos.symbol == bot.symbol && pos.qty.abs() >= 1e-12)
        .cloned();

    if exchange_position.is_none() && position_state.qty.abs() >= 1e-12 {
        let action = close_bot_position_from_runtime_state(
            calibration_repo,
            calibration_context,
            bot_repo,
            paper_repo,
            bot,
            owner_id,
            run_id,
            bot_orders,
            bot_order_ids,
            position_state,
            stats,
            &account_id,
            last_price,
            last_time,
        )
        .await;
        if let Some(run_id) = run_id {
            let _ = bot_repo.update_run_stats(run_id, stats.to_json()).await;
            emit_bot_update(&state, owner_id, bot.id, "running", Some(&stats));
        }
        return action;
    }

    let position = exchange_position.ok_or_else(|| "Position size is zero.".to_string())?;

    let side = if position.qty > 0.0 {
        PaperSide::Sell
    } else {
        PaperSide::Buy
    };
    let _ = exchange
        .set_last_price_at(&bot.symbol, last_price, last_time)
        .await;
    let order = exchange
        .submit_order(PaperOrderRequest {
            account_id: account_id.clone(),
            symbol: bot.symbol.clone(),
            side,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: position.qty.abs(),
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: true,
        })
        .await
        .map_err(|error| error.message)?
        .order;
    if order.status == crate::paper_trade::PaperOrderStatus::Rejected {
        record_calibration_for_order(
            calibration_repo,
            bot_repo,
            bot.id,
            run_id,
            stats,
            calibration_context,
            BotLiquidityRegime::Unknown,
            &order,
            last_price,
            last_time,
        )
        .await;
        return Err(format!(
            "Close order rejected: {}.",
            order
                .rejection_reason
                .as_deref()
                .unwrap_or("unknown_reason")
        ));
    }

    let update = exchange
        .process_tick_for_account(
            &account_id,
            &bot.symbol,
            PaperMarketTick {
                time: last_time,
                price: last_price,
                volume: f64::INFINITY,
            },
        )
        .await
        .map_err(|error| error.message)?
        .update;

    paper_repo
        .upsert_orders(owner_id, &[order.clone()])
        .await
        .map_err(|e| format!("Failed to persist order: {e}"))?;
    paper_repo
        .upsert_positions(owner_id, &update.positions)
        .await
        .map_err(|e| format!("Failed to persist position: {e}"))?;
    paper_repo
        .insert_fills(owner_id, &update.fills)
        .await
        .map_err(|e| format!("Failed to persist fills: {e}"))?;
    paper_repo
        .upsert_orders(owner_id, &update.orders)
        .await
        .map_err(|e| format!("Failed to persist order updates: {e}"))?;

    let _ = record_bot_order(
        calibration_repo,
        calibration_context,
        bot_repo,
        bot.id,
        &order,
        run_id,
        bot_orders,
        bot_order_ids,
        stats,
        BotLiquidityRegime::Unknown,
        last_price,
        last_time,
    )
    .await;
    record_bot_updates(
        calibration_repo,
        calibration_context,
        bot_repo,
        bot.id,
        &update,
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
    if let Some(run_id) = run_id {
        let _ = bot_repo.update_run_stats(run_id, stats.to_json()).await;
        emit_bot_update(&state, owner_id, bot.id, "running", Some(&stats));
    }

    let updated_order = update
        .orders
        .iter()
        .find(|item| item.id == order.id)
        .cloned()
        .unwrap_or(order.clone());
    let fills = update
        .fills
        .iter()
        .filter(|fill| fill.order_id == updated_order.id)
        .cloned()
        .collect();

    Ok(BotManualAction {
        order: updated_order,
        fills,
    })
}

#[allow(clippy::too_many_arguments)]
async fn close_bot_position_from_runtime_state(
    calibration_repo: &ExchangeCalibrationRepository,
    calibration_context: &BotCalibrationContext,
    bot_repo: &BotRepository,
    paper_repo: &PaperRepository,
    bot: &crate::repositories::bot_repo::BotRecord,
    owner_id: Uuid,
    run_id: Option<Uuid>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    bot_order_ids: &mut HashSet<String>,
    position_state: &mut BotPositionState,
    stats: &mut BotRuntimeStats,
    account_id: &str,
    last_price: f64,
    last_time: i64,
) -> Result<BotManualAction, String> {
    let (order, fill) = build_runtime_state_close_execution(
        account_id,
        &bot.symbol,
        position_state.qty,
        last_price,
        Utc::now().timestamp_millis(),
        last_time,
    )?;

    paper_repo
        .upsert_orders(owner_id, &[order.clone()])
        .await
        .map_err(|e| format!("Failed to persist order: {e}"))?;
    paper_repo
        .insert_fills(owner_id, &[fill.clone()])
        .await
        .map_err(|e| format!("Failed to persist fills: {e}"))?;

    record_bot_order(
        calibration_repo,
        calibration_context,
        bot_repo,
        bot.id,
        &order,
        run_id,
        bot_orders,
        bot_order_ids,
        stats,
        BotLiquidityRegime::Unknown,
        last_price,
        last_time,
    )
    .await;
    record_bot_updates(
        calibration_repo,
        calibration_context,
        bot_repo,
        bot.id,
        &PaperMarketUpdate {
            fills: vec![fill.clone()],
            orders: vec![order.clone()],
            positions: Vec::new(),
            accounts: Vec::new(),
            events: Vec::new(),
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

    Ok(BotManualAction {
        order,
        fills: vec![fill],
    })
}

fn build_runtime_state_close_execution(
    account_id: &str,
    symbol: &str,
    position_qty: f64,
    last_price: f64,
    now: i64,
    market_time: i64,
) -> Result<(PaperOrder, PaperFill), String> {
    let qty = position_qty.abs();
    if qty < 1e-12 {
        return Err("Position size is zero.".to_string());
    }
    if !last_price.is_finite() || last_price <= 0.0 {
        return Err("Unable to fetch latest price.".to_string());
    }

    let side = if position_qty > 0.0 {
        PaperSide::Sell
    } else {
        PaperSide::Buy
    };
    let order_id = format!("manual-close-{}", Uuid::new_v4());
    let taker_fee_bps = 10.0;
    let commission = last_price * qty * taker_fee_bps / 10_000.0;
    let order = PaperOrder {
        id: order_id.clone(),
        account_id: account_id.to_string(),
        symbol: symbol.to_string(),
        side,
        order_type: PaperOrderType::Market,
        status: PaperOrderStatus::Filled,
        lifecycle: PaperOrderLifecycle::Filled,
        rejection_reason: None,
        time_in_force: PaperTimeInForce::Gtc,
        post_only: false,
        reduce_only: true,
        liquidity_role: PaperLiquidityRole::Taker,
        qty,
        price: None,
        stop_price: None,
        maker_fee_bps: taker_fee_bps,
        taker_fee_bps,
        slippage_bps: 0.0,
        fee_locked: false,
        stop_triggered: false,
        queue_price: None,
        queue_ahead_qty: None,
        filled_qty: qty,
        avg_fill_price: Some(last_price),
        created_at: now,
        activate_at: None,
        cancel_requested_at: None,
        cancel_effective_at: None,
        replace_requested_at: None,
        replace_effective_at: None,
        replace_price: None,
        replace_stop_price: None,
        updated_at: now,
    };
    let fill = PaperFill {
        order_id,
        account_id: account_id.to_string(),
        symbol: symbol.to_string(),
        qty,
        price: last_price,
        commission,
        timestamp: now.max(market_time),
    };
    Ok((order, fill))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn runtime_state_close_builds_buy_for_short_position() {
        let (order, fill) =
            build_runtime_state_close_execution("acct", "BTCUSDT", -0.25, 80_000.0, 1_000, 900)
                .expect("close execution");

        assert_eq!(order.side, PaperSide::Buy);
        assert_eq!(order.order_type, PaperOrderType::Market);
        assert_eq!(order.status, PaperOrderStatus::Filled);
        assert!(order.reduce_only);
        assert_eq!(order.qty, 0.25);
        assert_eq!(order.filled_qty, 0.25);
        assert_eq!(fill.qty, 0.25);
        assert_eq!(fill.price, 80_000.0);
        assert_eq!(fill.commission, 20.0);
    }

    #[test]
    fn runtime_state_close_builds_sell_for_long_position() {
        let (order, fill) =
            build_runtime_state_close_execution("acct", "ETHUSDT", 2.0, 3_000.0, 1_000, 1_100)
                .expect("close execution");

        assert_eq!(order.side, PaperSide::Sell);
        assert_eq!(order.qty, 2.0);
        assert_eq!(fill.commission, 6.0);
        assert_eq!(fill.timestamp, 1_100);
    }
}
