//! Backtest endpoint

use axum::{
    extract::State,
    http::{header::CONTENT_TYPE, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use std::{sync::Arc, time::Instant};
use uuid::Uuid;

use pine_runtime::interpreter::{Bar, Interpreter};

use super::common::{debug_log, error_response, error_response_with_code, ErrorResponse};
use crate::compiler_cache::ENGINE_SEMANTICS_VERSION;
use crate::data::SymbolMetadata;
use crate::error::ApiError;
use crate::performance::{
    compile_performance_response, runtime_performance_response, PerformanceResponse,
};
use crate::runtime_provider::RuntimeDataProvider;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata, IrProgram};

mod support;
mod types;

pub(crate) use support::build_run_hash;
use support::{
    backtest_cache_key, cache_backtest_response, elapsed_stage, round_to_mintick,
    trade_percent_of_notional,
};
pub use support::{build_syminfo, json_to_ir_value};
pub use types::{
    BacktestOutputOptions, BacktestRequest, BacktestResponse, EngineCompatRequest,
    EngineCompatResponse, ExecutionModel, MetricsResponse, StrategySettingsPatch, TimeRange,
    TradeResponse,
};

pub(crate) async fn execute_backtest_response(
    state: &AppState,
    req: &BacktestRequest,
    mut program: IrProgram,
    include_alerts: bool,
    include_logs: bool,
    run_id: String,
    run_hash: String,
) -> Result<BacktestResponse, ApiError> {
    if let Some(patch) = &req.strategy_settings {
        if let Some(settings) = program.metadata.strategy.as_mut() {
            patch.apply_to(settings);
        }
    }

    let mut api_stages = Vec::new();
    let requested_engine = req.engine.as_deref().unwrap_or("cpu").to_lowercase();

    let stage_started = Instant::now();
    let ohlcv_limit = if req.range.is_some() {
        None
    } else {
        Some(1000)
    };
    let mut bars = if let Some(custom) = req.bars.as_ref() {
        custom
            .iter()
            .map(|b| Bar {
                time: b.time,
                open: b.open,
                high: b.high,
                low: b.low,
                close: b.close,
                close_time: None,
                volume: b.volume,
            })
            .collect::<Vec<_>>()
    } else {
        state
            .data_provider()
            .get_ohlcv(
                &req.symbol,
                &req.timeframe,
                req.range.as_ref().map(|r| r.from),
                req.range.as_ref().map(|r| r.to),
                ohlcv_limit,
            )
            .await
            .map_err(ApiError::from)?
    };
    api_stages.push(elapsed_stage("bars_load", stage_started));

    let stage_started = Instant::now();
    if !bars.is_empty() {
        bars.sort_by_key(|bar| bar.time);
    }
    api_stages.push(elapsed_stage("bars_sort", stage_started));

    let engine_used = "cpu".to_string();
    let mut engine_attempted = None;
    let mut engine_fallback_reason = None;
    let stage_started = Instant::now();
    let metadata = state
        .data_provider()
        .get_symbol_metadata(&req.symbol)
        .await
        .ok();
    let inferred = SymbolMetadata::infer_from_bars(&bars);
    let merged_metadata = match (metadata, inferred) {
        (Some(mut meta), Some(inferred)) => {
            meta.merge_missing(inferred);
            Some(meta)
        }
        (Some(meta), None) => Some(meta),
        (None, Some(inferred)) => Some(inferred),
        (None, None) => None,
    };
    let syminfo = build_syminfo(&req.symbol, &req.timeframe, merged_metadata.as_ref());
    let mintick = syminfo.resolve_mintick();
    api_stages.push(elapsed_stage("metadata", stage_started));

    if requested_engine == "gpu" || requested_engine == "cuda" || requested_engine == "auto" {
        engine_attempted = Some("cuda".to_string());
        if !pine_gpu::is_gpu_available() {
            engine_fallback_reason = Some("CUDA device not available".to_string());
        } else if req.realtime {
            engine_fallback_reason =
                Some("CUDA runtime currently supports historical backtest mode only".to_string());
        } else {
            let runtime_provider =
                Arc::new(RuntimeDataProvider::new(state.data_provider().clone()));
            let cuda_context = pine_gpu::CudaRuntimeContext {
                syminfo: Some(syminfo.clone()),
                deterministic_numeric: true,
                is_realtime: false,
                is_confirmed: true,
                is_new_bar: true,
                timenow_ms: None,
                ask: None,
                bid: None,
                data_provider: Some(runtime_provider),
            };
            let gpu_program = program.clone();
            let gpu_bars = bars.clone();
            let gpu_inputs = req.inputs.clone();
            let gpu_result = tokio::task::spawn_blocking(move || {
                pine_gpu::run_backtest_with_context(
                    &gpu_program,
                    &gpu_bars,
                    gpu_inputs.as_ref(),
                    Some(&cuda_context),
                )
            })
            .await
            .map_err(|e| ApiError::internal(e.to_string()))?;
            match gpu_result {
                Ok(cuda_result) => {
                    let metrics = cuda_result.metrics.map(|m| MetricsResponse {
                        net_profit: m.net_profit,
                        net_profit_percent: m.net_profit_percent,
                        gross_profit: m.gross_profit,
                        gross_loss: m.gross_loss,
                        total_trades: m.total_trades,
                        winning_trades: m.winning_trades,
                        losing_trades: m.losing_trades,
                        win_rate: m.win_rate,
                        profit_factor: m.profit_factor,
                        max_drawdown: m.max_drawdown,
                        max_drawdown_percent: m.max_drawdown_percent,
                        sharpe_ratio: m.sharpe_ratio,
                    });
                    let trades = cuda_result
                        .trades
                        .into_iter()
                        .map(|t| TradeResponse {
                            entry_bar: t.entry_bar,
                            entry_time: t.entry_time,
                            entry_price: round_to_mintick(t.entry_price, mintick),
                            entry_equity: t.entry_equity,
                            exit_bar: t.exit_bar,
                            exit_time: t.exit_time,
                            exit_price: round_to_mintick(t.exit_price, mintick),
                            qty: t.qty,
                            direction: format!("{:?}", t.direction),
                            pnl: t.pnl,
                            commission: t.commission,
                            entry_id: t.entry_id.clone(),
                            exit_id: t.exit_id.clone(),
                            entry_comment: t.entry_comment.clone(),
                            exit_comment: t.exit_comment.clone(),
                            max_drawdown: t.max_drawdown,
                            max_drawdown_percent: trade_percent_of_notional(
                                t.max_drawdown,
                                t.entry_price,
                                t.qty,
                            ),
                            max_runup: t.max_runup,
                            max_runup_percent: trade_percent_of_notional(
                                t.max_runup,
                                t.entry_price,
                                t.qty,
                            ),
                            id: t.entry_id,
                        })
                        .collect::<Vec<_>>();
                    let result_hash = None;
                    let stage_started = Instant::now();
                    let compile_perf = state.get_compile_perf(&req.ir_id).await;
                    api_stages.push(elapsed_stage("compile_perf_lookup", stage_started));
                    let performance = Some(PerformanceResponse {
                        compile: compile_perf
                            .as_ref()
                            .map(|perf| compile_performance_response(perf, false)),
                        runtime: Some(runtime_performance_response(
                            &cuda_result.performance,
                            Some(cuda_result.performance.bars_out),
                            api_stages.clone(),
                        )),
                    });

                    return Ok(BacktestResponse {
                        run_id,
                        run_hash,
                        result_hash,
                        engine_version: env!("CARGO_PKG_VERSION").to_string(),
                        engine_semantics_version: ENGINE_SEMANTICS_VERSION.to_string(),
                        pine_version: format!("{:?}", program.pine_version),
                        ir_version: program.ir_version,
                        builtins_version: program.builtins_version,
                        engine_used: "cuda".to_string(),
                        syminfo,
                        engine_attempted,
                        engine_fallback_reason: None,
                        metrics,
                        trades,
                        equity_curve: cuda_result.equity_curve,
                        plots: cuda_result.plots,
                        plot_colors: cuda_result.plot_colors,
                        hlines: Vec::new(),
                        fills: Vec::new(),
                        bgcolors: Vec::new(),
                        barcolors: Vec::new(),
                        plot_candles: Vec::new(),
                        plot_bars: Vec::new(),
                        plot_definitions: cuda_result.plot_definitions,
                        logs: Vec::new(),
                        lines: Vec::new(),
                        labels: Vec::new(),
                        boxes: Vec::new(),
                        tables: Vec::new(),
                        polylines: Vec::new(),
                        linefills: Vec::new(),
                        alerts: Vec::new(),
                        alert_definitions: Vec::new(),
                        alert_conditions: Vec::new(),
                        performance,
                    });
                }
                Err(err) => {
                    engine_fallback_reason = Some(err.to_string());
                }
            }
        }
    }

    let pine_version = format!("{:?}", program.pine_version);
    let ir_version = program.ir_version.clone();
    let builtins_version = program.builtins_version.clone();
    let input_values = req
        .inputs
        .as_ref()
        .and_then(|v| v.as_object())
        .map(|inputs| {
            program
                .inputs
                .iter()
                .filter_map(|input| {
                    inputs.get(&input.id).and_then(|val| {
                        json_to_ir_value(input.param_type, val)
                            .map(|ir_val| (input.id.clone(), ir_val))
                    })
                })
                .collect::<Vec<_>>()
        });

    let stage_started = Instant::now();
    let mut interpreter = Interpreter::new(program);
    api_stages.push(elapsed_stage("interpreter_new", stage_started));

    let stage_started = Instant::now();
    interpreter.set_data_provider(Arc::new(RuntimeDataProvider::new(
        state.data_provider().clone(),
    )));
    api_stages.push(elapsed_stage("interpreter_provider", stage_started));

    let stage_started = Instant::now();
    interpreter.set_syminfo(syminfo.clone());
    if let Some(offset) = req.bar_index_offset {
        interpreter.set_bar_index_offset(offset);
    }
    interpreter.set_logs_enabled(include_logs);
    api_stages.push(elapsed_stage("interpreter_syminfo", stage_started));

    let stage_started = Instant::now();
    if let Some(input_values) = input_values {
        for (input_id, ir_val) in input_values {
            interpreter.set_input(&input_id, ir_val);
        }
    }

    if let Some(exec) = &req.execution_model {
        if let Some(state) = interpreter.strategy_state_mut() {
            if let Some(slippage_bps) = exec.slippage_bps {
                state.slippage = slippage_bps / 10000.0;
            }
            if let Some(fee_bps) = exec.fee_bps {
                state.commission_type = pine_ir::program::CommissionType::Percent;
                state.commission = fee_bps / 100.0;
            }
        }
    }
    api_stages.push(elapsed_stage("input_and_exec_config", stage_started));

    let stage_started = Instant::now();
    let is_realtime = req.realtime;
    let result = tokio::task::block_in_place(|| {
        if is_realtime {
            interpreter.run_realtime(&bars)
        } else {
            interpreter.run(&bars)
        }
    })
    .map_err(ApiError::from)?;
    api_stages.push(elapsed_stage("interpreter_run", stage_started));

    let stage_started = Instant::now();
    let compile_perf = state.get_compile_perf(&req.ir_id).await;
    api_stages.push(elapsed_stage("compile_perf_lookup", stage_started));
    let metrics = result.metrics.map(|m| MetricsResponse {
        net_profit: m.net_profit,
        net_profit_percent: m.net_profit_percent,
        gross_profit: m.gross_profit,
        gross_loss: m.gross_loss,
        total_trades: m.total_trades,
        winning_trades: m.winning_trades,
        losing_trades: m.losing_trades,
        win_rate: m.win_rate,
        profit_factor: m.profit_factor,
        max_drawdown: m.max_drawdown,
        max_drawdown_percent: m.max_drawdown_percent,
        sharpe_ratio: m.sharpe_ratio,
    });
    let trades = result
        .trades
        .into_iter()
        .map(|t| TradeResponse {
            entry_bar: t.entry_bar,
            entry_time: t.entry_time,
            entry_price: round_to_mintick(t.entry_price, mintick),
            entry_equity: t.entry_equity,
            exit_bar: t.exit_bar,
            exit_time: t.exit_time,
            exit_price: round_to_mintick(t.exit_price, mintick),
            qty: t.qty,
            direction: format!("{:?}", t.direction),
            pnl: t.pnl,
            commission: t.commission,
            entry_id: t.entry_id.clone(),
            exit_id: t.exit_id.clone(),
            entry_comment: t.entry_comment.clone(),
            exit_comment: t.exit_comment.clone(),
            max_drawdown: t.max_drawdown,
            max_drawdown_percent: trade_percent_of_notional(t.max_drawdown, t.entry_price, t.qty),
            max_runup: t.max_runup,
            max_runup_percent: trade_percent_of_notional(t.max_runup, t.entry_price, t.qty),
            id: t.entry_id.clone(),
        })
        .collect::<Vec<_>>();
    let result_hash = None;
    api_stages.push(elapsed_stage("result_projection", stage_started));

    let performance = Some(PerformanceResponse {
        compile: compile_perf
            .as_ref()
            .map(|perf| compile_performance_response(perf, false)),
        runtime: Some(runtime_performance_response(
            &result.performance,
            Some(result.performance.bars_out),
            api_stages,
        )),
    });

    Ok(BacktestResponse {
        run_id,
        run_hash,
        result_hash,
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        engine_semantics_version: ENGINE_SEMANTICS_VERSION.to_string(),
        pine_version,
        ir_version,
        builtins_version,
        engine_used,
        syminfo,
        engine_attempted,
        engine_fallback_reason,
        metrics,
        trades,
        equity_curve: result.equity_curve,
        plots: result.plots,
        plot_colors: result.plot_colors,
        hlines: result.hlines,
        fills: result.fills,
        bgcolors: result.bgcolors,
        barcolors: result.barcolors,
        plot_candles: result.plot_candles,
        plot_bars: result.plot_bars,
        plot_definitions: result.plot_definitions,
        logs: if include_logs {
            result.logs
        } else {
            Vec::new()
        },
        lines: result.lines,
        labels: result.labels,
        boxes: result.boxes,
        tables: result.tables,
        polylines: result.polylines,
        linefills: result.linefills,
        alerts: if include_alerts {
            result.alerts
        } else {
            Vec::new()
        },
        alert_definitions: if include_alerts {
            result.alert_definitions
        } else {
            Vec::new()
        },
        alert_conditions: if include_alerts {
            result.alert_conditions
        } else {
            Vec::new()
        },
        performance,
    })
}

// ============ Handlers ============

/// Run backtest
pub async fn backtest(
    State(state): State<AppState>,
    Json(req): Json<BacktestRequest>,
) -> Result<Response, (StatusCode, Json<ErrorResponse>)> {
    debug_log("=== BACKTEST REQUEST ===");
    debug_log(&format!("IR ID: {}", req.ir_id));
    debug_log(&format!(
        "Symbol: {}, Timeframe: {}",
        req.symbol, req.timeframe
    ));
    let include_alerts = req
        .output
        .as_ref()
        .map(|options| options.include_alerts)
        .unwrap_or(true);
    let include_logs = req
        .output
        .as_ref()
        .map(|options| options.include_logs)
        .unwrap_or(false);

    let mut api_stages = Vec::new();

    let stage_started = Instant::now();
    let mut program = state.get_ir(&req.ir_id).await.ok_or_else(|| {
        debug_log("ERROR: IR not found in cache!");
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("IR with id {} not found. Compile first.", req.ir_id),
            ErrorMetadata::default(),
        )
    })?;
    api_stages.push(elapsed_stage("ir_load", stage_started));

    debug_log(&format!(
        "Program loaded: {} instructions",
        program.instructions.len()
    ));

    if let Some(patch) = &req.strategy_settings {
        if let Some(settings) = program.metadata.strategy.as_mut() {
            patch.apply_to(settings);
        }
    }

    let stage_started = Instant::now();
    let requested_engine = req.engine.as_deref().unwrap_or("cpu").to_lowercase();
    let run_id = Uuid::new_v4().to_string();
    let run_hash = build_run_hash(&req, &program, &requested_engine);
    api_stages.push(elapsed_stage("request_prep", stage_started));
    let backtest_cache_ttl = state.cache_config().backtest_ttl_secs;
    let stage_started = Instant::now();
    if !req.realtime && backtest_cache_ttl > 0 {
        if let Some(mut cached) = state
            .cache()
            .get_json::<serde_json::Value>(&backtest_cache_key(&run_hash), backtest_cache_ttl)
            .await
        {
            if let Some(obj) = cached.as_object_mut() {
                obj.insert(
                    "run_id".to_string(),
                    serde_json::Value::String(run_id.clone()),
                );
            }
            debug_log("Backtest cache hit");
            return Ok(([(CONTENT_TYPE, "application/json")], Json(cached)).into_response());
        }
    }
    api_stages.push(elapsed_stage("cache_lookup", stage_started));

    let response = execute_backtest_response(
        &state,
        &req,
        program,
        include_alerts,
        include_logs,
        run_id,
        run_hash,
    )
    .await
    .map_err(error_response)?;
    cache_backtest_response(state.clone(), response.run_hash.clone(), response.clone());
    Ok(Json(response).into_response())
}

/// Check whether a given IR can run on a selected engine
pub async fn engine_compat(
    State(state): State<AppState>,
    Json(req): Json<EngineCompatRequest>,
) -> Result<Json<EngineCompatResponse>, (StatusCode, Json<ErrorResponse>)> {
    let program = state.get_ir(&req.ir_id).await.ok_or_else(|| {
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("IR with id {} not found. Compile first.", req.ir_id),
            ErrorMetadata::default(),
        )
    })?;

    let engine = req.engine.as_deref().unwrap_or("cuda").to_lowercase();
    if engine == "cpu" {
        return Ok(Json(EngineCompatResponse {
            supported: true,
            engine,
            reason: None,
        }));
    }

    if !pine_gpu::is_gpu_available() {
        return Ok(Json(EngineCompatResponse {
            supported: false,
            engine,
            reason: Some("GPU adapter not available".to_string()),
        }));
    }

    match pine_gpu::check_cuda_backtest_support(&program, None) {
        Ok(_) => Ok(Json(EngineCompatResponse {
            supported: true,
            engine,
            reason: None,
        })),
        Err(err) => Ok(Json(EngineCompatResponse {
            supported: false,
            engine,
            reason: Some(err.to_string()),
        })),
    }
}
