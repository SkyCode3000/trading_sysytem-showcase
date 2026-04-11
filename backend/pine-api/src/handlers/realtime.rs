//! Realtime execution endpoints

use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, State,
    },
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::{Deserialize, Serialize};
use tokio::sync::broadcast;
use uuid::Uuid;

use pine_runtime::interpreter::Bar;
use pine_runtime::plots::{BarPlot, CandlePlot, FillDef, HlineDef, PlotDef};
use pine_runtime::Interpreter;
use pine_runtime::RealtimeSnapshot;
use pine_runtime::{
    AlertConditionDef, AlertConditionState, AlertEvent, Box, Label, Line, LineFill, Polyline, Table,
};

use super::backtest::{
    build_syminfo, json_to_ir_value, ExecutionModel, StrategySettingsPatch, TimeRange,
};
use super::common::{
    debug_log, error_response, error_response_with_code, ErrorResponse, HandlerError,
};
use crate::compiler_cache::ENGINE_SEMANTICS_VERSION;
use crate::data::{BarData, MarketTick, SymbolMetadata};
use crate::error::ApiError;
use crate::handlers::ws::build_ws_envelope;
use crate::performance::{
    compile_performance_response, runtime_performance_response, PerformanceResponse,
};
use crate::realtime_support::{
    chart_suffix_from_timeframe, timeframe_close_time_ms, TickAggregation, TickAggregator,
};
use crate::runtime_provider::RuntimeDataProvider;
use crate::state::{AppState, ExecutionModelState, RateLimitInfo, RateLimitState, RealtimeSession};
use pine_ir::{ErrorCode, ErrorMetadata};

mod delta;
mod support;
mod types;

pub use types::{
    BarDelta, CandleDelta, IndexedValue, ObjectDelta, RealtimeDelta, RealtimeHistoryRequest,
    RealtimeHistoryResponse, RealtimeStartRequest, RealtimeStartResponse, RealtimeStopRequest,
    RealtimeStopResponse, RealtimeTickRequest, RealtimeUpdateRequest, RealtimeUpdateResponse,
};

use delta::compute_delta;
use support::*;

async fn apply_bar_update(
    state: &AppState,
    session_id: &str,
    input: RealtimeUpdateInput,
) -> Result<UpdateResult, Response> {
    state.cleanup_realtime_sessions().await;
    let mut sessions = state.realtime_sessions_mut().await;
    let session = sessions.get_mut(session_id).ok_or_else(|| {
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Realtime session {} not found.", session_id),
            ErrorMetadata::default(),
        )
        .into_response()
    })?;

    let now = Instant::now();
    let rate_limit =
        touch_and_check_rate_limit(session, now, state.realtime_config().rate_limit_per_sec)?;

    if apply_viewport_update(
        session,
        input.chart_left_visible_bar_time,
        input.chart_right_visible_bar_time,
    ) {
        tokio::task::block_in_place(|| rebuild_interpreter(session))
            .map_err(handler_error_to_response)?;
    }

    if input.bid.is_some() || input.ask.is_some() {
        session.interpreter.set_quote(input.bid, input.ask);
    }

    let mut bar = bar_from_data(&input.bar);
    if input.is_confirmed {
        let close_time = timeframe_close_time_ms(&session.timeframe, bar.time).or(Some(bar.time));
        bar.close_time = close_time;
        session.interpreter.set_realtime_bar_close_time(close_time);
    } else {
        session.interpreter.set_realtime_bar_close_time(None);
    }
    update_history_with_bar(session, &bar, input.is_new_bar, input.is_confirmed);
    session
        .interpreter
        .process_realtime_bar(bar, input.is_new_bar, input.is_confirmed)
        .map_err(|e| error_response(ApiError::from(e)).into_response())?;

    let bar_update = BarUpdate {
        bar: input.bar.clone(),
        is_new_bar: input.is_new_bar,
        is_confirmed: input.is_confirmed,
        confirmed_bar: None,
    };

    Ok(update_from_snapshot(
        session_id,
        session,
        input.include_snapshot,
        Some(bar_update),
        rate_limit,
    ))
}

async fn apply_tick_update(
    state: &AppState,
    session_id: &str,
    input: RealtimeTickInput,
) -> Result<UpdateResult, Response> {
    state.cleanup_realtime_sessions().await;
    let mut sessions = state.realtime_sessions_mut().await;
    let session = sessions.get_mut(session_id).ok_or_else(|| {
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Realtime session {} not found.", session_id),
            ErrorMetadata::default(),
        )
        .into_response()
    })?;

    let now = Instant::now();
    let rate_limit =
        touch_and_check_rate_limit(session, now, state.realtime_config().rate_limit_per_sec)?;

    if apply_viewport_update(
        session,
        input.chart_left_visible_bar_time,
        input.chart_right_visible_bar_time,
    ) {
        tokio::task::block_in_place(|| rebuild_interpreter(session))
            .map_err(handler_error_to_response)?;
    }

    if input.bid.is_some() || input.ask.is_some() {
        session.interpreter.set_quote(input.bid, input.ask);
    }

    let aggregator = match session.tick_aggregator.as_mut() {
        Some(agg) => agg,
        None => {
            let agg = TickAggregator::new(&session.timeframe).map_err(|e| {
                error_response_with_code(
                    StatusCode::BAD_REQUEST,
                    ErrorCode::ApiInvalidRequest,
                    e,
                    ErrorMetadata::default(),
                )
                .into_response()
            })?;
            session.tick_aggregator.insert(agg)
        }
    };

    let TickAggregation {
        bar,
        is_new_bar,
        confirmed_bar,
        is_confirmed,
        bar_close_time,
        confirmed_close_time,
    } = aggregator
        .update_tick(input.time, input.price, input.volume)
        .map_err(|e| {
            error_response_with_code(
                StatusCode::BAD_REQUEST,
                ErrorCode::ApiInvalidRequest,
                e,
                ErrorMetadata::default(),
            )
            .into_response()
        })?;

    tracing::debug!(
        session_id = %session_id,
        input_time = input.time,
        bar_time = bar.time,
        is_new_bar = is_new_bar,
        "TickAggregator result"
    );

    let confirmed_data = confirmed_bar.as_ref().map(bar_to_data);
    if let Some(mut confirmed) = confirmed_bar {
        confirmed.close_time = confirmed_close_time;
        session
            .interpreter
            .set_realtime_bar_close_time(confirmed_close_time);
        update_history_with_confirmed_bar(session, &confirmed);
        session
            .interpreter
            .process_realtime_bar(confirmed, false, true)
            .map_err(|e| error_response(ApiError::from(e)).into_response())?;
    }

    let effective_confirmed = input.is_confirmed || is_confirmed;
    let mut bar = bar;

    if effective_confirmed {
        let close_time = bar_close_time.or(Some(input.time));
        bar.close_time = close_time;
        session.interpreter.set_realtime_bar_close_time(close_time);
    } else {
        session.interpreter.set_realtime_bar_close_time(None);
    }
    update_history_with_bar(session, &bar, is_new_bar, effective_confirmed);
    session
        .interpreter
        .process_realtime_bar(bar.clone(), is_new_bar, effective_confirmed)
        .map_err(|e| error_response(ApiError::from(e)).into_response())?;

    let bar_update = BarUpdate {
        bar: bar_to_data(&bar),
        is_new_bar,
        is_confirmed: effective_confirmed,
        confirmed_bar: confirmed_data,
    };

    Ok(update_from_snapshot(
        session_id,
        session,
        input.include_snapshot,
        Some(bar_update),
        rate_limit,
    ))
}

/// Start realtime execution session (optional history warmup)
#[tracing::instrument(
    skip(state, req),
    fields(symbol = %req.symbol, timeframe = %req.timeframe, ir_id = %req.ir_id)
)]
pub async fn realtime_start(
    State(state): State<AppState>,
    Json(req): Json<RealtimeStartRequest>,
) -> Result<Json<RealtimeStartResponse>, (StatusCode, Json<ErrorResponse>)> {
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

    Ok(Json(RealtimeStartResponse {
        session_id,
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        engine_semantics_version: ENGINE_SEMANTICS_VERSION.to_string(),
        pine_version: format!("{:?}", program.pine_version),
        ir_version: program.ir_version,
        builtins_version: program.builtins_version,
        history_bars: history_bars.len(),
        snapshot,
        performance,
    }))
}

/// Update realtime bar (explicit bar data)
#[tracing::instrument(skip(state, req), fields(session_id = %req.session_id))]
pub async fn realtime_update(
    State(state): State<AppState>,
    Json(req): Json<RealtimeUpdateRequest>,
) -> Result<Response, Response> {
    let input = RealtimeUpdateInput {
        bar: req.bar,
        is_new_bar: req.is_new_bar,
        is_confirmed: req.is_confirmed,
        bid: req.bid,
        ask: req.ask,
        chart_left_visible_bar_time: req.chart_left_visible_bar_time,
        chart_right_visible_bar_time: req.chart_right_visible_bar_time,
        include_snapshot: req.include_snapshot,
    };
    let result = apply_bar_update(&state, &req.session_id, input).await?;
    for event in result.events {
        let _ = result.broadcaster.send(event);
    }

    let mut response = Json(RealtimeUpdateResponse {
        session_id: req.session_id,
        delta: result.delta,
        snapshot: result.snapshot,
    })
    .into_response();
    if let Some(rate_limit) = result.rate_limit {
        insert_rate_limit_headers(response.headers_mut(), rate_limit);
    }
    Ok(response)
}

/// Update realtime bar from tick stream
#[tracing::instrument(skip(state, req), fields(session_id = %req.session_id))]
pub async fn realtime_tick(
    State(state): State<AppState>,
    Json(req): Json<RealtimeTickRequest>,
) -> Result<Response, Response> {
    let input = RealtimeTickInput {
        time: req.time,
        price: req.price,
        volume: req.volume.unwrap_or(0.0),
        bid: req.bid,
        ask: req.ask,
        is_confirmed: req.is_confirmed.unwrap_or(false),
        chart_left_visible_bar_time: req.chart_left_visible_bar_time,
        chart_right_visible_bar_time: req.chart_right_visible_bar_time,
        include_snapshot: req.include_snapshot,
    };

    let result = apply_tick_update(&state, &req.session_id, input).await?;
    for event in result.events {
        let _ = result.broadcaster.send(event);
    }

    let mut response = Json(RealtimeUpdateResponse {
        session_id: req.session_id,
        delta: result.delta,
        snapshot: result.snapshot,
    })
    .into_response();
    if let Some(rate_limit) = result.rate_limit {
        insert_rate_limit_headers(response.headers_mut(), rate_limit);
    }
    Ok(response)
}

/// Stop realtime session
#[tracing::instrument(skip(state, req), fields(session_id = %req.session_id))]
pub async fn realtime_stop(
    State(state): State<AppState>,
    Json(req): Json<RealtimeStopRequest>,
) -> Result<Json<RealtimeStopResponse>, (StatusCode, Json<ErrorResponse>)> {
    let removed = state
        .remove_realtime_session(&req.session_id)
        .await
        .is_some();
    Ok(Json(RealtimeStopResponse { removed }))
}

/// Extend realtime history and rebuild interpreter
#[tracing::instrument(skip(state, req), fields(session_id = %req.session_id))]
pub async fn realtime_history(
    State(state): State<AppState>,
    Json(req): Json<RealtimeHistoryRequest>,
) -> Result<Json<RealtimeHistoryResponse>, (StatusCode, Json<ErrorResponse>)> {
    state.cleanup_realtime_sessions().await;
    let mut sessions = state.realtime_sessions_mut().await;
    let session = sessions.get_mut(&req.session_id).ok_or_else(|| {
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Realtime session {} not found.", req.session_id),
            ErrorMetadata::default(),
        )
    })?;

    let client_history = req.history.is_some();
    let mut incoming = if let Some(history) = req.history {
        history
            .into_iter()
            .map(|data| bar_from_data(&data))
            .collect()
    } else {
        let limit = req.limit.or(Some(1000));
        state
            .data_provider()
            .get_ohlcv(
                &session.symbol,
                &session.timeframe,
                req.start_time,
                req.end_time,
                limit,
            )
            .await
            .map_err(|e| error_response(ApiError::from(e)))?
    };

    if !incoming.is_empty() {
        incoming.sort_by_key(|bar| bar.time);
        incoming.dedup_by_key(|bar| bar.time);
    }
    let response_bars: Vec<BarData> = if client_history {
        Vec::new()
    } else {
        incoming.iter().map(bar_to_data).collect()
    };

    if client_history {
        session.history_bars = incoming;
    } else {
        merge_history_bars(&mut session.history_bars, incoming);
    }
    if let Some(limit) = session.history_limit.as_mut() {
        *limit = (*limit).max(session.history_bars.len());
    }

    // Run the heavy interpreter rebuild in a blocking thread so the tokio
    // event loop stays responsive to /health and other requests.
    let program = session.interpreter.program().clone();
    let data_provider = session.runtime_data_provider.clone();
    let syminfo = session.syminfo.clone();
    let chart_left = session.chart_left_visible_bar_time;
    let chart_right = session.chart_right_visible_bar_time;
    let inputs = session.inputs.clone();
    let execution_model = session.execution_model;
    let history_bars = session.history_bars.clone();
    let open_bar = session.open_bar;

    let (new_interpreter, perf) = tokio::task::block_in_place(|| {
        let mut interp = Interpreter::new(program);
        interp.set_data_provider(data_provider);
        interp.set_syminfo(syminfo);
        interp.set_chart_viewport_time(chart_left, chart_right);
        for (id, value) in inputs.iter() {
            interp.set_input(id, value.clone());
        }
        apply_execution_model(&mut interp, execution_model);
        if history_bars.is_empty() {
            return Ok::<_, pine_runtime::RuntimeError>((interp, None));
        }
        let result = if open_bar {
            interp.run_realtime(&history_bars)
        } else {
            interp.run(&history_bars)
        }?;
        Ok((interp, Some(result.performance)))
    })
    .map_err(|e| error_response(ApiError::from(e)))?;

    session.interpreter = new_interpreter;
    session.last_snapshot = None;
    if let Some(perf) = perf {
        update_runtime_performance(session, &perf);
    } else {
        session.runtime_performance = None;
    }

    let snapshot = session.interpreter.snapshot(true);
    session.last_snapshot = Some(snapshot.clone());

    let compile_perf = state
        .get_compile_perf(&session.ir_id)
        .await
        .map(|perf| compile_performance_response(&perf, false));
    let performance = if compile_perf.is_some() || session.runtime_performance.is_some() {
        Some(PerformanceResponse {
            compile: compile_perf,
            runtime: session.runtime_performance.clone(),
        })
    } else {
        None
    };

    Ok(Json(RealtimeHistoryResponse {
        session_id: req.session_id,
        history_bars: session.history_bars.len(),
        snapshot,
        bars: response_bars,
        performance,
    }))
}

fn spawn_realtime_market_driver(
    state: AppState,
    session_id: String,
    symbol: String,
    mut tick_rx: broadcast::Receiver<MarketTick>,
) {
    tokio::spawn(async move {
        let mut last_tick_time = state
            .realtime_session_info(&session_id)
            .await
            .and_then(|(_, _, last_bar_time)| last_bar_time);
        let mut last_signature: Option<String> = None;

        if let Some(start_time) = last_tick_time {
            let cached = state
                .cached_market_ticks_since(&symbol, Some(start_time))
                .await;
            if !cached.is_empty() {
                let cached_last = cached.last().map(|tick| tick.time);
                for tick in cached {
                    last_signature = Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                    let input = RealtimeTickInput {
                        time: tick.time,
                        price: tick.price,
                        volume: tick.volume,
                        bid: None,
                        ask: None,
                        is_confirmed: false,
                        chart_left_visible_bar_time: None,
                        chart_right_visible_bar_time: None,
                        include_snapshot: false,
                    };
                    if let Ok(result) = apply_tick_update(&state, &session_id, input).await {
                        for event in result.events {
                            let _ = result.broadcaster.send(event);
                        }
                    }
                }
                last_tick_time = cached_last;
            } else if let Ok(ticks) = state
                .data_provider()
                .get_market_ticks_live(&symbol, last_tick_time, None, Some(1000))
                .await
            {
                let mut sorted = ticks;
                sorted.sort_by_key(|tick| tick.time);
                for tick in sorted {
                    match last_tick_time {
                        None => {
                            last_signature =
                                Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                        }
                        Some(last_time) if tick.time > last_time => {
                            last_signature =
                                Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                        }
                        Some(last_time) if tick.time < last_time => continue,
                        Some(_) => {
                            let signature = format!("{}:{}:{}", tick.time, tick.price, tick.volume);
                            if Some(signature.clone()) == last_signature {
                                continue;
                            }
                            last_signature = Some(signature);
                        }
                    }
                    let input = RealtimeTickInput {
                        time: tick.time,
                        price: tick.price,
                        volume: tick.volume,
                        bid: None,
                        ask: None,
                        is_confirmed: false,
                        chart_left_visible_bar_time: None,
                        chart_right_visible_bar_time: None,
                        include_snapshot: false,
                    };
                    if let Ok(result) = apply_tick_update(&state, &session_id, input).await {
                        for event in result.events {
                            let _ = result.broadcaster.send(event);
                        }
                    }
                    last_tick_time = Some(tick.time);
                }
            }
        }

        let mut heartbeat = tokio::time::interval(Duration::from_secs(10));
        heartbeat.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

        loop {
            tokio::select! {
                _ = heartbeat.tick() => {
                    if !state.has_realtime_session(&session_id).await {
                        break;
                    }
                }
                recv = tick_rx.recv() => {
                    match recv {
                        Ok(tick) => {
                            tracing::debug!(session_id = %session_id, tick_time = tick.time, tick_price = tick.price, "Received tick in realtime driver");
                            match last_tick_time {
                                None => {
                                    last_signature = Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                                }
                                Some(last_time) if tick.time > last_time => {
                                    last_signature = Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                                }
                                Some(last_time) if tick.time < last_time => continue,
                                Some(_) => {
                                    let signature = format!("{}:{}:{}", tick.time, tick.price, tick.volume);
                                    if Some(signature.clone()) == last_signature {
                                        continue;
                                    }
                                    last_signature = Some(signature);
                                }
                            }
                            last_tick_time = Some(tick.time);
                            let input = RealtimeTickInput {
                                time: tick.time,
                                price: tick.price,
                                volume: tick.volume,
                                bid: None,
                                ask: None,
                                is_confirmed: false,
                                chart_left_visible_bar_time: None,
                                chart_right_visible_bar_time: None,
                                include_snapshot: false,
                            };
                            if let Ok(result) = apply_tick_update(&state, &session_id, input).await {
                                tracing::debug!(session_id = %session_id, events_count = result.events.len(), "Broadcasting bar events");
                                for event in result.events {
                                    let _ = result.broadcaster.send(event);
                                }
                            }
                        }
                        Err(broadcast::error::RecvError::Lagged(_)) => continue,
                        Err(broadcast::error::RecvError::Closed) => break,
                    }
                }
            }
        }
    });
}

/// WebSocket stream for realtime updates
pub async fn realtime_stream(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Path(session_id): Path<String>,
) -> impl IntoResponse {
    let sender = state.realtime_session_sender(&session_id).await;
    let Some(sender) = sender else {
        return error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Realtime session {} not found.", session_id),
            ErrorMetadata::default(),
        )
        .into_response();
    };

    ws.on_upgrade(move |socket| realtime_socket(socket, state, session_id, sender))
}

async fn realtime_socket(
    mut socket: WebSocket,
    state: AppState,
    session_id: String,
    sender: broadcast::Sender<serde_json::Value>,
) {
    let mut rx = sender.subscribe();
    let mut seq: u64 = 0;

    fn to_ws_text(value: serde_json::Value, seq: &mut u64) -> Option<String> {
        let value = build_ws_envelope(value, seq);
        serde_json::to_string(&value).ok()
    }

    if let Some(snapshot) = state.realtime_session_snapshot(&session_id).await {
        let event = RealtimeWsEvent::Snapshot {
            session_id: session_id.clone(),
            snapshot,
        };
        if let Ok(value) = serde_json::to_value(&event) {
            if let Some(text) = to_ws_text(value, &mut seq) {
                let _ = socket.send(Message::Text(text)).await;
            }
        }
    }

    loop {
        tokio::select! {
            msg = socket.recv() => {
                let Some(msg) = msg else { break; };
                match msg {
                    Ok(Message::Text(text)) => {
                        match serde_json::from_str::<RealtimeWsRequest>(&text) {
                            Ok(RealtimeWsRequest::Ping) => {
                                let event = RealtimeWsEvent::Pong;
                                if let Ok(value) = serde_json::to_value(&event) {
                                    if let Some(text) = to_ws_text(value, &mut seq) {
                                        let _ = socket.send(Message::Text(text)).await;
                                    }
                                }
                            }
                            Ok(RealtimeWsRequest::Snapshot) => {
                                if let Some(snapshot) = state.realtime_session_snapshot(&session_id).await {
                                    let event = RealtimeWsEvent::Snapshot {
                                        session_id: session_id.clone(),
                                        snapshot,
                                    };
                                    if let Ok(value) = serde_json::to_value(&event) {
                                        if let Some(text) = to_ws_text(value, &mut seq) {
                                            let _ = socket.send(Message::Text(text)).await;
                                        }
                                    }
                                }
                            }
                            Ok(RealtimeWsRequest::Update { bar, is_new_bar, is_confirmed, bid, ask, chart_left_visible_bar_time, chart_right_visible_bar_time, include_snapshot }) => {
                                let input = RealtimeUpdateInput {
                                    bar,
                                    is_new_bar,
                                    is_confirmed,
                                    bid,
                                    ask,
                                    chart_left_visible_bar_time,
                                    chart_right_visible_bar_time,
                                    include_snapshot,
                                };
                                if let Ok(result) = apply_bar_update(&state, &session_id, input).await {
                                    for event in result.events {
                                        let _ = result.broadcaster.send(event);
                                    }
                                    if let Some(snapshot) = result.snapshot {
                                        let event = RealtimeWsEvent::Snapshot {
                                            session_id: session_id.clone(),
                                            snapshot,
                                        };
                                        if let Ok(value) = serde_json::to_value(&event) {
                                            if let Some(text) = to_ws_text(value, &mut seq) {
                                                let _ = socket.send(Message::Text(text)).await;
                                            }
                                        }
                                    }
                                }
                            }
                            Ok(RealtimeWsRequest::Tick { time, price, volume, bid, ask, is_confirmed, chart_left_visible_bar_time, chart_right_visible_bar_time, include_snapshot }) => {
                                let input = RealtimeTickInput {
                                    time,
                                    price,
                                    volume: volume.unwrap_or(0.0),
                                    bid,
                                    ask,
                                    is_confirmed: is_confirmed.unwrap_or(false),
                                    chart_left_visible_bar_time,
                                    chart_right_visible_bar_time,
                                    include_snapshot,
                                };
                                if let Ok(result) = apply_tick_update(&state, &session_id, input).await {
                                    for event in result.events {
                                        let _ = result.broadcaster.send(event);
                                    }
                                    if let Some(snapshot) = result.snapshot {
                                        let event = RealtimeWsEvent::Snapshot {
                                            session_id: session_id.clone(),
                                            snapshot,
                                        };
                                        if let Ok(value) = serde_json::to_value(&event) {
                                            if let Some(text) = to_ws_text(value, &mut seq) {
                                                let _ = socket.send(Message::Text(text)).await;
                                            }
                                        }
                                    }
                                }
                            }
                            Err(err) => {
                                let event = RealtimeWsEvent::Error { message: format!("Invalid request: {err}") };
                                if let Ok(value) = serde_json::to_value(&event) {
                                    if let Some(text) = to_ws_text(value, &mut seq) {
                                        let _ = socket.send(Message::Text(text)).await;
                                    }
                                }
                            }
                        }
                    }
                    Ok(Message::Close(_)) => break,
                    Ok(_) => {}
                    Err(_) => break,
                }
            }
            recv = rx.recv() => {
                match recv {
                    Ok(value) => {
                        if let Some(text) = to_ws_text(value, &mut seq) {
                            let _ = socket.send(Message::Text(text)).await;
                        }
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) => {
                        continue;
                    }
                    Err(broadcast::error::RecvError::Closed) => break,
                }
            }
        }
    }
}
