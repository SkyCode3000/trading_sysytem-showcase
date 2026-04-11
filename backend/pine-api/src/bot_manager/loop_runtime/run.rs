use super::*;

pub(in crate::bot_manager) async fn run_bot_loop(
    state: AppState,
    bot_id: Uuid,
    owner_id: Uuid,
    mut stop_rx: oneshot::Receiver<()>,
    mut command_rx: mpsc::Receiver<BotCommand>,
) {
    let bot_repo = BotRepository::new(state.db().pool().clone());
    let strategy_repo = StrategyRepository::new(state.db().pool().clone());
    let paper_repo = PaperRepository::new(state.db().pool().clone());

    let bot = match bot_repo.get(bot_id).await.ok().flatten() {
        Some(bot) if bot.owner_id == owner_id => bot,
        _ => return,
    };

    let Some(strategy_id) = bot.strategy_id else {
        let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
        emit_bot_update(&state, owner_id, bot_id, "error", None);
        return;
    };
    let strategy = match strategy_repo.get(strategy_id).await.ok().flatten() {
        Some(strategy) => strategy,
        None => {
            let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
            emit_bot_update(&state, owner_id, bot_id, "error", None);
            return;
        }
    };

    let poll_interval_ms = bot
        .config
        .get("poll_interval_ms")
        .and_then(|v| v.as_u64())
        .unwrap_or(5000) as u64;
    let history_limit = bot
        .config
        .get("history_limit")
        .and_then(|v| v.as_u64())
        .unwrap_or(500) as u32;
    let execution_mode = parse_execution_mode(&bot.config);
    let inputs = bot
        .config
        .get("inputs")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();

    let compiler_config = CompilerConfig {
        pine_version: PineVersion::V5,
        strict_mode: state.compiler_config().strict_mode,
        dynamic_requests: false,
        max_lookback: state.compiler_config().max_lookback as u32,
        library_paths: state.compiler_config().library_paths.clone(),
        source_path: None,
    };

    let run_id = bot_repo
        .create_run(bot_id, "running")
        .await
        .ok()
        .map(|run| run.id);
    log_bot_event(
        &bot_repo,
        bot_id,
        run_id,
        "info",
        "run_started",
        json!({
            "symbol": bot.symbol,
            "timeframe": bot.timeframe,
            "mode": bot.mode,
            "strategy_id": strategy_id,
        }),
    )
    .await;

    let compiled = match compile_cached(&state, &strategy.code, &compiler_config).await {
        Ok(output) => {
            log_bot_event(
                &bot_repo,
                bot_id,
                run_id,
                "info",
                "compile_ok",
                json!({ "inputs": output.program.inputs.len() }),
            )
            .await;
            output
        }
        Err(err) => {
            log_bot_event(
                &bot_repo,
                bot_id,
                run_id,
                "error",
                "compile_error",
                json!({ "error": err.to_string() }),
            )
            .await;
            let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
            if let Some(run_id) = run_id {
                let _ = bot_repo
                    .update_run_status(run_id, "error", Some("compile_error"))
                    .await;
            }
            return;
        }
    };

    let bars = match state
        .data_provider()
        .get_ohlcv(&bot.symbol, &bot.timeframe, None, None, Some(history_limit))
        .await
    {
        Ok(mut bars) => {
            bars.sort_by_key(|b| b.time);
            bars
        }
        Err(err) => {
            log_bot_event(
                &bot_repo,
                bot_id,
                run_id,
                "error",
                "data_load_error",
                json!({ "error": err.to_string() }),
            )
            .await;
            let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
            if let Some(run_id) = run_id {
                let _ = bot_repo
                    .update_run_status(run_id, "error", Some("data_error"))
                    .await;
            }
            return;
        }
    };

    let mut interpreter = Interpreter::new(compiled.program.clone());
    interpreter.set_data_provider(Arc::new(crate::runtime_provider::RuntimeDataProvider::new(
        state.data_provider().clone(),
    )));
    let metadata = state
        .data_provider()
        .get_symbol_metadata(&bot.symbol)
        .await
        .ok();
    let inferred = SymbolMetadata::infer_from_bars(&bars);
    let merged_metadata = merge_metadata(metadata, inferred);
    let syminfo = build_syminfo(&bot.symbol, &bot.timeframe, merged_metadata.as_ref());
    interpreter.set_syminfo(syminfo);
    for input in &compiled.program.inputs {
        if let Some(value) = inputs.get(&input.id) {
            if let Some(ir_val) = crate::handlers::json_to_ir_value(input.param_type, value) {
                interpreter.set_input(&input.id, ir_val);
            }
        }
    }
    let _ = interpreter.run_realtime(&bars);

    let startup_price = bars.last().map(|b| b.close).unwrap_or(0.0);
    let startup_time = bars.last().map(|b| b.time).unwrap_or(0);
    let mut bot_orders: HashMap<String, BotOrderMeta> = HashMap::new();
    let mut bot_order_ids: HashSet<String> = HashSet::new();
    let mut pending_order_bindings: HashMap<String, PendingOrderBinding> = HashMap::new();
    let mut position_state = BotPositionState::default();
    let mut stats = BotRuntimeStats::default();
    if let Some(strategy_state) = interpreter.strategy_state().cloned() {
        for trade in &strategy_state.open_trades {
            let side = match trade.direction {
                TradeDirection::Long => PaperSide::Buy,
                TradeDirection::Short => PaperSide::Sell,
            };
            if let Some((order, update)) = execute_paper_trade(
                &state,
                &paper_repo,
                owner_id,
                &bot.symbol,
                side,
                trade.qty.abs(),
                trade.entry_price,
                trade.entry_time,
            )
            .await
            {
                record_bot_order(
                    &bot_repo,
                    bot_id,
                    &order,
                    run_id,
                    &mut bot_orders,
                    &mut bot_order_ids,
                    &mut stats,
                )
                .await;
                record_bot_updates(
                    &bot_repo,
                    bot_id,
                    &update,
                    run_id,
                    &bot_order_ids,
                    &mut bot_orders,
                    &mut position_state,
                    &mut stats,
                    startup_price,
                    startup_time,
                )
                .await;
            }
        }
        sync_strategy_state(
            &state,
            &bot_repo,
            &paper_repo,
            &strategy_state.pending_orders,
            bot_id,
            &bot.symbol,
            owner_id,
            run_id,
            &mut bot_orders,
            &mut bot_order_ids,
            &mut pending_order_bindings,
            &mut position_state,
            &mut stats,
            startup_price,
            startup_time,
        )
        .await;
    }
    let mut last_bar_time = bars.last().map(|b| b.time).unwrap_or(0);
    let _ = bot_repo.update_status(bot_id, owner_id, "running").await;
    emit_bot_update(&state, owner_id, bot_id, "running", Some(&stats));
    log_bot_event(
        &bot_repo,
        bot_id,
        run_id,
        "info",
        "run_running",
        json!({ "last_bar_time": last_bar_time }),
    )
    .await;

    let mut interval = tokio::time::interval(Duration::from_millis(poll_interval_ms));
    interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    let mut tick_rx = state.subscribe_market_ticks(&bot.symbol).await;
    let mut tick_aggregator = TickAggregator::new(&bot.timeframe).ok();
    if let (Some(aggregator), Some(last_bar)) = (tick_aggregator.as_mut(), bars.last()) {
        aggregator.seed_with_bar(Bar {
            time: last_bar.time,
            open: last_bar.open,
            high: last_bar.high,
            low: last_bar.low,
            close: last_bar.close,
            close_time: last_bar.close_time,
            volume: last_bar.volume,
        });
    }
    let mut last_tick_time: Option<i64> = None;
    let mut last_tick_signature: Option<String> = None;
    let mut last_strategy_tick_signature: Option<String> = None;

    loop {
        tokio::select! {
            _ = &mut stop_rx => {
                let _ = bot_repo.update_status(bot_id, owner_id, "stopped").await;
                if let Some(run_id) = run_id {
                    let _ = bot_repo.update_run_stats(run_id, stats.to_json()).await;
                    let _ = bot_repo.update_run_status(run_id, "stopped", None).await;
                }
                emit_bot_update(&state, owner_id, bot_id, "stopped", Some(&stats));
                log_bot_event(
                    &bot_repo,
                    bot_id,
                    run_id,
                    "info",
                    "run_stopped",
                    json!({ "reason": "stop_signal" }),
                )
                .await;
                break;
            }
            command = command_rx.recv() => {
                if let Some(command) = command {
                    handle_bot_command(
                        command,
                        &state,
                        &bot_repo,
                        &paper_repo,
                        &bot,
                        owner_id,
                        run_id,
                        &mut bot_orders,
                        &mut bot_order_ids,
                        &mut position_state,
                        &mut stats,
                    ).await;
                }
                continue;
            }
            recv = tick_rx.recv() => {
                let Ok(tick) = recv else {
                    continue;
                };
                match last_tick_time {
                    None => {
                        last_tick_signature = Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                    }
                    Some(last_time) if tick.time > last_time => {
                        last_tick_signature = Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                    }
                    Some(last_time) if tick.time < last_time => continue,
                    Some(_) => {
                        let signature = format!("{}:{}:{}", tick.time, tick.price, tick.volume);
                        if Some(signature.clone()) == last_tick_signature {
                            continue;
                        }
                        last_tick_signature = Some(signature);
                    }
                }
                last_tick_time = Some(tick.time);
                let tick_signature = format!("{}:{}:{}", tick.time, tick.price, tick.volume);
                let strategy_tick_signature = match execution_mode {
                    BotExecutionMode::BarClose => None,
                    BotExecutionMode::Intrabar => Some(format!("{}:{}", tick.time, tick.price)),
                    BotExecutionMode::TickDriven => Some(tick_signature.clone()),
                };

                let Some(aggregator) = tick_aggregator.as_mut() else {
                    continue;
                };
                let aggregation = match aggregator.update_tick(tick.time, tick.price, tick.volume) {
                    Ok(value) => value,
                    Err(_) => continue,
                };

                if let Some(mut confirmed) = aggregation.confirmed_bar {
                    confirmed.close_time = aggregation.confirmed_close_time;
                    let confirmed_time = confirmed
                        .close_time
                        .or(aggregation.confirmed_close_time)
                        .unwrap_or(confirmed.time);
                    let confirmed_price = confirmed.close;
                    interpreter.set_realtime_bar_close_time(aggregation.confirmed_close_time);
                    let _ = interpreter.process_realtime_bar(confirmed, false, true);
                    if let Some(strategy_state) = interpreter.strategy_state().cloned() {
                        sync_strategy_state(
                            &state,
                            &bot_repo,
                            &paper_repo,
                            &strategy_state.pending_orders,
                            bot_id,
                            &bot.symbol,
                            owner_id,
                            run_id,
                            &mut bot_orders,
                        &mut bot_order_ids,
                        &mut pending_order_bindings,
                        &mut position_state,
                        &mut stats,
                        confirmed_price,
                            confirmed_time,
                        )
                        .await;
                    }
                    last_bar_time = last_bar_time.max(confirmed_time);
                }

                let should_process_current_bar = match execution_mode {
                    BotExecutionMode::BarClose => aggregation.is_confirmed,
                    BotExecutionMode::Intrabar | BotExecutionMode::TickDriven => {
                        if let Some(signature) = strategy_tick_signature {
                            if Some(signature.clone()) == last_strategy_tick_signature {
                                false
                            } else {
                                last_strategy_tick_signature = Some(signature);
                                true
                            }
                        } else {
                            false
                        }
                    }
                };
                if should_process_current_bar {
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
                    if let Some(strategy_state) = interpreter.strategy_state().cloned() {
                        sync_strategy_state(
                            &state,
                            &bot_repo,
                            &paper_repo,
                            &strategy_state.pending_orders,
                            bot_id,
                            &bot.symbol,
                            owner_id,
                            run_id,
                            &mut bot_orders,
                            &mut bot_order_ids,
                            &mut pending_order_bindings,
                            &mut position_state,
                            &mut stats,
                            bar.close,
                            bar.close_time.unwrap_or(tick.time),
                        )
                        .await;
                    }
                    last_bar_time = last_bar_time.max(bar.time);
                }

                let update = state
                    .paper_trade()
                    .process_tick(
                        &bot.symbol,
                        PaperMarketTick {
                            time: tick.time,
                            price: tick.price,
                            volume: tick.volume,
                        },
                    )
                    .await;
                let _ = paper_repo.upsert_positions(owner_id, &update.positions).await;
                let _ = paper_repo.insert_fills(owner_id, &update.fills).await;
                let _ = paper_repo.upsert_orders(owner_id, &update.orders).await;
                record_bot_updates(
                    &bot_repo,
                    bot_id,
                    &update,
                    run_id,
                    &bot_order_ids,
                    &mut bot_orders,
                    &mut position_state,
                    &mut stats,
                    tick.price,
                    tick.time,
                )
                .await;
                if let Some(run_id) = run_id {
                    let _ = bot_repo.update_run_stats(run_id, stats.to_json()).await;
                }
                emit_bot_update(&state, owner_id, bot_id, "running", Some(&stats));
                continue;
            }
            _ = interval.tick() => continue
        }
    }
    state.unsubscribe_market_ticks(&bot.symbol).await;
}
