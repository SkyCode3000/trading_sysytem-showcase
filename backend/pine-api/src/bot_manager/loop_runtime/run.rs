use super::*;

mod startup_sync;
mod tick_processing;
mod ticks;

use startup_sync::sync_initial_strategy_state;
use tick_processing::process_market_tick;
use ticks::{accept_market_tick, seed_tick_aggregator, strategy_tick_signature, tick_signature};

pub(in crate::bot_manager) async fn run_bot_loop(
    state: AppState,
    bot_id: Uuid,
    owner_id: Uuid,
    mut stop_rx: oneshot::Receiver<()>,
    mut command_rx: mpsc::Receiver<BotCommand>,
) {
    let bot_repo = BotRepository::new(state.db().pool().clone());
    let script_repo = ScriptRepository::new(state.db().pool().clone());
    let paper_repo = PaperRepository::new(state.db().pool().clone());
    let calibration_repo = ExchangeCalibrationRepository::new(state.db().pool().clone());

    let bot = match bot_repo.get(bot_id).await.ok().flatten() {
        Some(bot) if bot.owner_id == owner_id => bot,
        _ => return,
    };

    let Some(script_id) = bot.script_id else {
        let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
        emit_bot_update(&state, owner_id, bot_id, "error", None);
        return;
    };
    let saved_script = match script_repo.get(script_id).await.ok().flatten() {
        Some(saved_script) => saved_script,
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
    let exchange_venue = ExchangeVenue::from_config(&bot.config);
    let calibration_context =
        BotCalibrationContext::new(exchange_venue, bot.symbol.clone(), bot.timeframe.clone());
    let exchange =
        match PaperExchangeAdapter::for_venue(state.paper_trade().clone(), exchange_venue) {
            Ok(exchange) => exchange,
            Err(err) => {
                log_bot_event(
                    &bot_repo,
                    bot_id,
                    None,
                    "error",
                    "exchange_adapter_unavailable",
                    json!({
                        "venue": err.venue.as_str(),
                        "code": err.code,
                        "error": err.message,
                    }),
                )
                .await;
                let _ = bot_repo.update_status(bot_id, owner_id, "error").await;
                emit_bot_update(&state, owner_id, bot_id, "error", None);
                return;
            }
        };
    let exchange_capabilities = exchange.capabilities();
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
        library_sources: Default::default(),
        source_path: None,
        specialize_default_inputs: false,
    };

    let run_id = bot_repo
        .create_run(bot_id, "running")
        .await
        .ok()
        .map(|run| run.id);
    let canceled_stale_orders = bot_repo
        .mark_active_bot_orders_canceled(bot_id)
        .await
        .unwrap_or(0);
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
            "script_id": script_id,
            "exchange_venue": exchange.venue().as_str(),
            "exchange_capabilities": exchange_capabilities,
            "canceled_stale_orders": canceled_stale_orders,
        }),
    )
    .await;

    let compiled = match compile_cached(&state, &saved_script.code, &compiler_config).await {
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
            emit_bot_update(&state, owner_id, bot_id, "error", None);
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
            emit_bot_update(&state, owner_id, bot_id, "error", None);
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
    stats.last_bar = bars.last().cloned();
    stats.last_price = startup_price;
    stats.last_update = startup_time;
    if let Some(strategy_state) = interpreter.strategy_state().cloned() {
        sync_initial_strategy_state(
            &state,
            &exchange,
            &calibration_repo,
            &calibration_context,
            &bot_repo,
            &paper_repo,
            &strategy_state,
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
    seed_tick_aggregator(tick_aggregator.as_mut(), bars.last());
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
                        &exchange,
                        &calibration_repo,
                        &calibration_context,
                        &bot_repo,
                        &paper_repo,
                        &bot,
                        owner_id,
                        run_id,
                        &mut bot_orders,
                        &mut bot_order_ids,
                        &mut pending_order_bindings,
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
                if !accept_market_tick(
                    tick.time,
                    tick.price,
                    tick.volume,
                    &mut last_tick_time,
                    &mut last_tick_signature,
                ) {
                    continue;
                }
                let tick_signature = tick_signature(tick.time, tick.price, tick.volume);
                process_market_tick(
                    &state,
                    &exchange,
                    &calibration_repo,
                    &calibration_context,
                    &bot_repo,
                    &paper_repo,
                    bot_id,
                    &bot.symbol,
                    owner_id,
                    run_id,
                    execution_mode,
                    &mut interpreter,
                    &mut tick_aggregator,
                    &mut last_strategy_tick_signature,
                    &mut bot_orders,
                    &mut bot_order_ids,
                    &mut pending_order_bindings,
                    &mut position_state,
                    &mut stats,
                    &mut last_bar_time,
                    tick,
                    tick_signature,
                )
                .await;
                continue;
            }
            _ = interval.tick() => continue
        }
    }
    state.unsubscribe_market_ticks(&bot.symbol).await;
}
