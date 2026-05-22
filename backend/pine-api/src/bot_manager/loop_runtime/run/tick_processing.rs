use super::*;

#[allow(clippy::too_many_arguments)]
pub(super) async fn process_market_tick(
    state: &AppState,
    exchange: &PaperExchangeAdapter,
    calibration_repo: &ExchangeCalibrationRepository,
    calibration_context: &BotCalibrationContext,
    bot_repo: &BotRepository,
    paper_repo: &PaperRepository,
    bot_id: Uuid,
    symbol: &str,
    owner_id: Uuid,
    run_id: Option<Uuid>,
    execution_mode: BotExecutionMode,
    interpreter: &mut Interpreter,
    tick_aggregator: &mut Option<TickAggregator>,
    last_strategy_tick_signature: &mut Option<String>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    bot_order_ids: &mut HashSet<String>,
    pending_order_bindings: &mut HashMap<String, PendingOrderBinding>,
    position_state: &mut BotPositionState,
    stats: &mut BotRuntimeStats,
    last_bar_time: &mut i64,
    tick: crate::data::MarketTick,
    tick_signature: String,
) {
    let strategy_tick_signature =
        strategy_tick_signature(execution_mode, tick.time, tick.price, &tick_signature);

    let Some(aggregator) = tick_aggregator.as_mut() else {
        return;
    };
    let aggregation = match aggregator.update_tick(tick.time, tick.price, tick.volume) {
        Ok(value) => value,
        Err(_) => return,
    };

    stats.last_bar = Some(aggregation.bar.clone());
    stats.last_confirmed_bar = aggregation.confirmed_bar.clone().map(|mut bar| {
        bar.close_time = aggregation.confirmed_close_time;
        bar
    });

    if let Some(mut confirmed) = aggregation.confirmed_bar {
        confirmed.close_time = aggregation.confirmed_close_time;
        let confirmed_time = confirmed
            .close_time
            .or(aggregation.confirmed_close_time)
            .unwrap_or(confirmed.time);
        let confirmed_price = confirmed.close;
        interpreter.set_realtime_bar_close_time(aggregation.confirmed_close_time);
        let _ = interpreter.process_realtime_bar(confirmed, false, true);
        sync_interpreter_pending_orders(
            state,
            exchange,
            calibration_repo,
            calibration_context,
            bot_repo,
            paper_repo,
            interpreter,
            bot_id,
            symbol,
            owner_id,
            run_id,
            bot_orders,
            bot_order_ids,
            pending_order_bindings,
            position_state,
            stats,
            confirmed_price,
            confirmed_time,
        )
        .await;
        *last_bar_time = (*last_bar_time).max(confirmed_time);
    }

    if should_process_current_bar(
        execution_mode,
        aggregation.is_confirmed,
        strategy_tick_signature,
        last_strategy_tick_signature,
    ) {
        let mut bar = aggregation.bar;
        if aggregation.is_confirmed {
            let close_time = aggregation.bar_close_time.or(Some(tick.time));
            bar.close_time = close_time;
            interpreter.set_realtime_bar_close_time(close_time);
        } else {
            interpreter.set_realtime_bar_close_time(None);
        }
        let _ = interpreter.process_realtime_bar(
            bar.clone(),
            aggregation.is_new_bar,
            aggregation.is_confirmed,
        );
        sync_interpreter_pending_orders(
            state,
            exchange,
            calibration_repo,
            calibration_context,
            bot_repo,
            paper_repo,
            interpreter,
            bot_id,
            symbol,
            owner_id,
            run_id,
            bot_orders,
            bot_order_ids,
            pending_order_bindings,
            position_state,
            stats,
            bar.close,
            bar.close_time.unwrap_or(tick.time),
        )
        .await;
        *last_bar_time = (*last_bar_time).max(bar.time);
    }

    let account_id = owner_id.to_string();
    let liquidity_regime = BotLiquidityRegime::from_trade(tick.price, tick.volume);
    let Ok(exchange_update) = exchange
        .process_tick_for_account(
            &account_id,
            symbol,
            PaperMarketTick {
                time: tick.time,
                price: tick.price,
                volume: tick.volume,
            },
        )
        .await
    else {
        return;
    };
    let update = exchange_update.update;
    let _ = paper_repo
        .upsert_positions(owner_id, &update.positions)
        .await;
    let _ = paper_repo.insert_fills(owner_id, &update.fills).await;
    let _ = paper_repo.upsert_orders(owner_id, &update.orders).await;
    record_bot_updates(
        calibration_repo,
        calibration_context,
        bot_repo,
        bot_id,
        &update,
        run_id,
        bot_order_ids,
        bot_orders,
        position_state,
        stats,
        liquidity_regime,
        tick.price,
        tick.time,
    )
    .await;
    if let Some(run_id) = run_id {
        let _ = bot_repo.update_run_stats(run_id, stats.to_json()).await;
    }
    emit_bot_update(state, owner_id, bot_id, "running", Some(&*stats));
}

fn should_process_current_bar(
    execution_mode: BotExecutionMode,
    is_confirmed: bool,
    strategy_tick_signature: Option<String>,
    last_strategy_tick_signature: &mut Option<String>,
) -> bool {
    match execution_mode {
        BotExecutionMode::BarClose => is_confirmed,
        BotExecutionMode::Intrabar | BotExecutionMode::TickDriven => {
            if let Some(signature) = strategy_tick_signature {
                if Some(signature.clone()) == *last_strategy_tick_signature {
                    false
                } else {
                    *last_strategy_tick_signature = Some(signature);
                    true
                }
            } else {
                false
            }
        }
    }
}

#[allow(clippy::too_many_arguments)]
async fn sync_interpreter_pending_orders(
    state: &AppState,
    exchange: &PaperExchangeAdapter,
    calibration_repo: &ExchangeCalibrationRepository,
    calibration_context: &BotCalibrationContext,
    bot_repo: &BotRepository,
    paper_repo: &PaperRepository,
    interpreter: &Interpreter,
    bot_id: Uuid,
    symbol: &str,
    owner_id: Uuid,
    run_id: Option<Uuid>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    bot_order_ids: &mut HashSet<String>,
    pending_order_bindings: &mut HashMap<String, PendingOrderBinding>,
    position_state: &mut BotPositionState,
    stats: &mut BotRuntimeStats,
    price: f64,
    time: i64,
) {
    if let Some(strategy_state) = interpreter.strategy_state().cloned() {
        sync_strategy_state(
            state,
            exchange,
            calibration_repo,
            calibration_context,
            bot_repo,
            paper_repo,
            &strategy_state,
            bot_id,
            symbol,
            owner_id,
            run_id,
            bot_orders,
            bot_order_ids,
            pending_order_bindings,
            position_state,
            stats,
            price,
            time,
        )
        .await;
    }
}
