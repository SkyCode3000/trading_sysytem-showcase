use super::*;

/// Start realtime execution session (optional history warmup)
#[tracing::instrument(
    skip(state, req),
    fields(symbol = %req.symbol, timeframe = %req.timeframe, ir_id = %req.ir_id)
)]
pub async fn realtime_start(
    State(state): State<AppState>,
    Json(req): Json<RealtimeStartRequest>,
) -> Result<Response, (StatusCode, Json<ErrorResponse>)> {
    if runtime_safety::realtime_isolated() {
        let body = state
            .realtime_workers()
            .start(req)
            .await
            .map_err(realtime_worker_error)?;
        return Ok(Json(body).into_response());
    }
    ensure_inline_realtime_allowed()?;
    let response = start_realtime_session_inline(state, req).await?;
    Ok(Json(response).into_response())
}

pub(crate) async fn start_realtime_session_inline(
    state: AppState,
    req: RealtimeStartRequest,
) -> Result<RealtimeStartResponse, (StatusCode, Json<ErrorResponse>)> {
    debug_log("=== REALTIME START ===");
    debug_log(&format!(
        "IR ID: {}, Symbol: {}, Timeframe: {}",
        req.ir_id, req.symbol, req.timeframe
    ));

    let mut program = state.get_ir(&req.ir_id).await.ok_or_else(|| {
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("IR with id {} not found. Compile first.", req.ir_id),
            ErrorMetadata::default(),
        )
    })?;

    if let Some(patch) = &req.strategy_settings {
        if let Some(settings) = program.metadata.strategy.as_mut() {
            patch.apply_to(settings);
        }
    }

    let mut interpreter = pine_runtime::Interpreter::new(program.clone());
    let runtime_provider = Arc::new(RuntimeDataProvider::new(state.data_provider().clone()));
    interpreter.set_data_provider(runtime_provider.clone());
    let metadata = state
        .data_provider()
        .get_symbol_metadata(&req.symbol)
        .await
        .ok();

    let mut inputs_map: HashMap<String, pine_ir::IrValue> = HashMap::new();
    if let Some(inputs) = req.inputs.as_ref().and_then(|v| v.as_object()) {
        for input in &program.inputs {
            if let Some(val) = inputs.get(&input.id) {
                if let Some(ir_val) = json_to_ir_value(input.param_type, val) {
                    interpreter.set_input(&input.id, ir_val.clone());
                    inputs_map.insert(input.id.clone(), ir_val);
                }
            }
        }
    }

    let mut execution_model = ExecutionModelState::default();
    if let Some(exec) = &req.execution_model {
        if let Some(state) = interpreter.strategy_state_mut() {
            if let Some(slippage_bps) = exec.slippage_bps {
                state.slippage = slippage_bps / 10000.0;
                execution_model.slippage_bps = Some(slippage_bps);
            }
            if let Some(fee_bps) = exec.fee_bps {
                state.commission_type = pine_ir::program::CommissionType::Percent;
                state.commission = fee_bps / 100.0;
                execution_model.fee_bps = Some(fee_bps);
            }
        }
    }

    let mut history_bars: Vec<Bar> = Vec::new();
    if let Some(history) = req.history.as_ref() {
        history_bars = history.iter().map(bar_from_data).collect();
    } else if req.range.is_some() || req.history_limit.is_some() {
        let limit = req.history_limit.or(Some(1000));
        history_bars = state
            .data_provider()
            .get_ohlcv(
                &req.symbol,
                &req.timeframe,
                req.range.as_ref().map(|r| r.from),
                req.range.as_ref().map(|r| r.to),
                limit,
            )
            .await
            .map_err(|e| error_response(ApiError::from(e)))?;
    }

    let inferred = SymbolMetadata::infer_from_bars(&history_bars);
    let merged_metadata = match (metadata, inferred) {
        (Some(mut meta), Some(inferred)) => {
            meta.merge_missing(inferred);
            Some(meta)
        }
        (Some(meta), None) => Some(meta),
        (None, Some(inferred)) => Some(inferred),
        (None, None) => None,
    };
    let mut syminfo = build_syminfo(&req.symbol, &req.timeframe, merged_metadata.as_ref());
    if let Some(suffix) = chart_suffix_from_timeframe(&req.timeframe) {
        if let Some(tickerid) = syminfo.tickerid.clone() {
            syminfo.tickerid = Some(format!("{tickerid}@{suffix}"));
            syminfo.main_tickerid = None;
        }
    }
    interpreter.set_syminfo(syminfo.clone());

    let mut runtime_performance = None;
    let mut processed_bars_total = 0usize;
    if !history_bars.is_empty() {
        let execution = tokio::task::block_in_place(|| interpreter.run(&history_bars))
            .map_err(|e| error_response(ApiError::from(e)))?;
        processed_bars_total = execution.performance.bars_out;
        runtime_performance = Some(runtime_performance_response(
            &execution.performance,
            Some(processed_bars_total),
            Vec::new(),
        ));
    }

    let snapshot = interpreter.snapshot(true);
    let session_id = Uuid::new_v4().to_string();
    let (broadcaster, _rx) = broadcast::channel(256);
    let now = Instant::now();

    // Initialize tick aggregator with last historical bar so realtime continues from it
    let tick_aggregator = if let Some(last_bar) = history_bars.last().cloned() {
        match TickAggregator::new(&req.timeframe) {
            Ok(mut agg) => {
                agg.seed_with_bar(last_bar);
                Some(agg)
            }
            Err(_) => None,
        }
    } else {
        None
    };

    state
        .insert_realtime_session(
            session_id.clone(),
            RealtimeSession {
                interpreter,
                ir_id: req.ir_id.clone(),
                symbol: req.symbol.clone(),
                timeframe: req.timeframe.clone(),
                tick_aggregator,
                last_snapshot: Some(snapshot.clone()),
                broadcaster,
                last_activity: now,
                rate_limit: RateLimitState::new(now),
                history_bars: history_bars.clone(),
                history_limit: req.history_limit.map(|limit| limit as usize),
                inputs: inputs_map,
                execution_model,
                chart_left_visible_bar_time: None,
                chart_right_visible_bar_time: None,
                open_bar: false,
                runtime_data_provider: runtime_provider,
                syminfo,
                runtime_performance: runtime_performance.clone(),
                processed_bars_total,
            },
        )
        .await;

    let tick_rx = state.subscribe_market_ticks(&req.symbol).await;
    spawn_realtime_market_driver(
        state.clone(),
        session_id.clone(),
        req.symbol.clone(),
        tick_rx,
    );

    let compile_perf = state
        .get_compile_perf(&req.ir_id)
        .await
        .map(|perf| compile_performance_response(&perf, false));
    let performance = if compile_perf.is_some() || runtime_performance.is_some() {
        Some(PerformanceResponse {
            compile: compile_perf,
            runtime: runtime_performance,
        })
    } else {
        None
    };

    Ok(RealtimeStartResponse {
        session_id,
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        engine_semantics_version: ENGINE_SEMANTICS_VERSION.to_string(),
        pine_version: format!("{:?}", program.pine_version),
        ir_version: program.ir_version,
        builtins_version: program.builtins_version,
        history_bars: history_bars.len(),
        snapshot,
        performance,
    })
}
