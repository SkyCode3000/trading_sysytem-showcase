use crate::performance::PerformanceStageResponse;
use axum::http::StatusCode;
use pine_ir::ErrorCode;
use pine_runtime::data_provider::{DataProvider as RuntimeDataProviderTrait, NoOpDataProvider};
use pine_runtime::RuntimeResult;
use pine_runtime::{
    interpreter::{Bar, ExecutionOutputPolicy, ExecutionResult, Interpreter},
    RuntimeError, Syminfo,
};
use serde::{Deserialize, Serialize};
use std::{process::Stdio, time::Duration};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use super::projection::{project_metrics, project_open_trades, project_trades};
use super::*;
use crate::services::query::{optional_trimmed, optional_trimmed_ascii_lowercase};

const BACKTEST_WORKER_CHILD_ENV: &str = "PINE_BACKTEST_WORKER_CHILD";
const BACKTEST_ISOLATE_ENV: &str = "PINE_BACKTEST_ISOLATE";
const BACKTEST_WORKER_TIMEOUT_SECS_ENV: &str = "PINE_BACKTEST_WORKER_TIMEOUT_SECS";
const DEFAULT_BACKTEST_WORKER_TIMEOUT_SECS: u64 = 300;
const INTERACTIVE_CPU_STACK_SIZE: usize = 64 * 1024 * 1024;

#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct CpuBacktestWorkerInput {
    pub req: BacktestRequest,
    pub program: IrProgram,
    pub bars: Vec<Bar>,
    pub syminfo: Syminfo,
    pub mintick: Option<f64>,
    pub include_alerts: bool,
    pub include_logs: bool,
    pub include_visuals: bool,
    pub run_id: String,
    pub run_hash: String,
    pub engine_attempted: Option<String>,
    pub engine_fallback_reason: Option<String>,
    pub api_stages: Vec<PerformanceStageResponse>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub(crate) enum CpuBacktestWorkerOutput {
    Ok { response: BacktestResponse },
    Err { status_code: u16, message: String },
}

#[allow(clippy::too_many_arguments)]
pub(super) async fn run_cpu_backtest(
    state: &AppState,
    req: &BacktestRequest,
    program: IrProgram,
    bars: &[Bar],
    syminfo: Syminfo,
    mintick: Option<f64>,
    include_alerts: bool,
    include_logs: bool,
    include_visuals: bool,
    run_id: String,
    run_hash: String,
    engine_attempted: Option<String>,
    engine_fallback_reason: Option<String>,
    api_stages: Vec<PerformanceStageResponse>,
    progress: Option<BacktestProgressEmitter>,
    cancellation: Option<BacktestCancellationToken>,
) -> Result<BacktestResponse, ApiError> {
    // Interactive Studio runs need live bar progress over websocket. The isolated worker
    // only returns a final JSON envelope, so keep worker isolation for non-interactive
    // runs and execute progress-tracked runs inline.
    if should_run_in_worker() && progress.is_none() {
        return run_cpu_backtest_in_worker(
            req,
            program,
            bars,
            syminfo,
            mintick,
            include_alerts,
            include_logs,
            include_visuals,
            run_id,
            run_hash,
            engine_attempted,
            engine_fallback_reason,
            api_stages,
        )
        .await;
    }

    run_cpu_backtest_inline(
        state,
        req,
        program,
        bars,
        syminfo,
        mintick,
        include_alerts,
        include_logs,
        include_visuals,
        run_id,
        run_hash,
        engine_attempted,
        engine_fallback_reason,
        api_stages,
        progress,
        cancellation,
    )
    .await
}

fn should_run_in_worker() -> bool {
    if std::env::var_os(BACKTEST_WORKER_CHILD_ENV).is_some() {
        return false;
    }
    matches!(
        std::env::var(BACKTEST_ISOLATE_ENV)
            .ok()
            .and_then(|value| optional_trimmed_ascii_lowercase(Some(&value))),
        Some(value) if matches!(value.as_str(), "1" | "true" | "yes" | "on")
    )
}

pub(crate) async fn run_cpu_backtest_worker(
    state: &AppState,
    input: CpuBacktestWorkerInput,
) -> Result<BacktestResponse, ApiError> {
    run_cpu_backtest_inline(
        state,
        &input.req,
        input.program,
        &input.bars,
        input.syminfo,
        input.mintick,
        input.include_alerts,
        input.include_logs,
        input.include_visuals,
        input.run_id,
        input.run_hash,
        input.engine_attempted,
        input.engine_fallback_reason,
        input.api_stages,
        None,
        None,
    )
    .await
}

#[allow(clippy::too_many_arguments)]
async fn run_cpu_backtest_in_worker(
    req: &BacktestRequest,
    program: IrProgram,
    bars: &[Bar],
    syminfo: Syminfo,
    mintick: Option<f64>,
    include_alerts: bool,
    include_logs: bool,
    include_visuals: bool,
    run_id: String,
    run_hash: String,
    engine_attempted: Option<String>,
    engine_fallback_reason: Option<String>,
    api_stages: Vec<PerformanceStageResponse>,
) -> Result<BacktestResponse, ApiError> {
    let input = CpuBacktestWorkerInput {
        req: req.clone(),
        program,
        bars: bars.to_vec(),
        syminfo,
        mintick,
        include_alerts,
        include_logs,
        include_visuals,
        run_id,
        run_hash,
        engine_attempted,
        engine_fallback_reason,
        api_stages,
    };
    let payload = serde_json::to_vec(&input)
        .map_err(|error| ApiError::internal(format!("serialize backtest worker input: {error}")))?;
    let current_exe = std::env::current_exe().map_err(|error| {
        ApiError::internal(format!("resolve backtest worker executable: {error}"))
    })?;

    let mut child = Command::new(current_exe)
        .arg("--backtest-worker")
        .env(BACKTEST_WORKER_CHILD_ENV, "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|error| ApiError::internal(format!("spawn backtest worker: {error}")))?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| ApiError::internal("backtest worker stdin unavailable"))?;
    stdin
        .write_all(&payload)
        .await
        .map_err(|error| ApiError::internal(format!("write backtest worker input: {error}")))?;
    drop(stdin);

    let timeout_secs = std::env::var(BACKTEST_WORKER_TIMEOUT_SECS_ENV)
        .ok()
        .and_then(|value| {
            optional_trimmed(Some(&value)).and_then(|value| value.parse::<u64>().ok())
        })
        .filter(|value| *value > 0)
        .unwrap_or(DEFAULT_BACKTEST_WORKER_TIMEOUT_SECS);
    let output = tokio::time::timeout(Duration::from_secs(timeout_secs), child.wait_with_output())
        .await
        .map_err(|_| ApiError::execution_error("Backtest worker timed out"))?
        .map_err(|error| ApiError::internal(format!("wait for backtest worker: {error}")))?;

    if !output.status.success() {
        return Err(ApiError::execution_error(format!(
            "Backtest worker crashed or exited with status {}. {}",
            output.status,
            trim_process_text(&output.stderr)
        )));
    }

    let envelope: CpuBacktestWorkerOutput =
        serde_json::from_slice(&output.stdout).map_err(|error| {
            ApiError::internal(format!(
                "decode backtest worker response: {error}. stdout='{}' stderr='{}'",
                trim_process_text(&output.stdout),
                trim_process_text(&output.stderr)
            ))
        })?;
    match envelope {
        CpuBacktestWorkerOutput::Ok { response } => Ok(response),
        CpuBacktestWorkerOutput::Err {
            status_code,
            message,
        } => {
            let status =
                StatusCode::from_u16(status_code).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
            let code = if status == StatusCode::BAD_REQUEST {
                ErrorCode::ApiInvalidRequest
            } else {
                ErrorCode::ApiExecution
            };
            Err(ApiError::new(
                status,
                code,
                message,
                pine_ir::ErrorMetadata::default(),
            ))
        }
    }
}

fn trim_process_text(bytes: &[u8]) -> String {
    let text = String::from_utf8_lossy(bytes);
    let trimmed = text.trim();
    const LIMIT: usize = 1200;
    if trimmed.chars().count() <= LIMIT {
        trimmed.to_string()
    } else {
        format!("{}...", trimmed.chars().take(LIMIT).collect::<String>())
    }
}

async fn run_interpreter_on_large_stack(
    mut interpreter: Interpreter,
    bars: Vec<Bar>,
    is_realtime: bool,
    mut progress: Option<BacktestProgressEmitter>,
    cancellation: Option<BacktestCancellationToken>,
) -> Result<ExecutionResult, RuntimeError> {
    let handle = std::thread::Builder::new()
        .name("pine-interactive-cpu-backtest".to_string())
        .stack_size(INTERACTIVE_CPU_STACK_SIZE)
        .spawn(move || {
            if let Some(token) = cancellation.as_ref() {
                if token.is_cancelled() {
                    return Err(RuntimeError::runtime("Backtest canceled"));
                }
            }
            if is_realtime {
                interpreter.run_realtime(&bars)
            } else if let Some(progress) = progress.as_mut() {
                interpreter.run_with_fallible_progress(&bars, |sample| -> RuntimeResult<()> {
                    let stage_progress = if sample.total_bars == 0 {
                        1.0
                    } else {
                        sample.processed_bars as f64 / sample.total_bars as f64
                    };
                    if let Some(token) = cancellation.as_ref() {
                        if token.is_cancelled() {
                            progress.emit_stage(
                                "canceled",
                                "canceled",
                                Some(stage_progress),
                                Some(sample.processed_bars),
                                Some(sample.total_bars),
                                Some("Backtest canceled".to_string()),
                            );
                            return Err(RuntimeError::runtime("Backtest canceled"));
                        }
                    }
                    progress.emit_stage(
                        "running",
                        "engine_run",
                        Some(stage_progress),
                        Some(sample.processed_bars),
                        Some(sample.total_bars),
                        Some(format!(
                            "Processed {} / {} bars",
                            sample.processed_bars, sample.total_bars
                        )),
                    );
                    Ok(())
                })
            } else {
                interpreter.run(&bars)
            }
        })
        .map_err(|error| {
            RuntimeError::runtime(format!("spawn interactive CPU backtest thread: {error}"))
        })?;

    let join_result = tokio::task::spawn_blocking(move || handle.join())
        .await
        .map_err(|error| {
            RuntimeError::runtime(format!("join interactive CPU backtest thread: {error}"))
        })?;

    join_result.map_err(|_| RuntimeError::runtime("interactive CPU backtest thread panicked"))?
}

#[allow(clippy::too_many_arguments)]
async fn run_cpu_backtest_inline(
    state: &AppState,
    req: &BacktestRequest,
    program: IrProgram,
    bars: &[Bar],
    syminfo: Syminfo,
    mintick: Option<f64>,
    include_alerts: bool,
    include_logs: bool,
    include_visuals: bool,
    run_id: String,
    run_hash: String,
    engine_attempted: Option<String>,
    engine_fallback_reason: Option<String>,
    mut api_stages: Vec<PerformanceStageResponse>,
    progress: Option<BacktestProgressEmitter>,
    cancellation: Option<BacktestCancellationToken>,
) -> Result<BacktestResponse, ApiError> {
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
    ensure_backtest_not_cancelled(cancellation.as_ref())?;
    record_elapsed_stage(&mut api_stages, "interpreter_new", stage_started);

    let stage_started = Instant::now();
    let data_provider: Arc<dyn RuntimeDataProviderTrait> =
        if let Some(provider) = FrozenExternalBarsProvider::from_request(req) {
            Arc::new(provider)
        } else if req.use_external_data() {
            Arc::new(RuntimeDataProvider::new(state.data_provider().clone()))
        } else {
            Arc::new(NoOpDataProvider)
        };
    interpreter.set_data_provider(data_provider);
    ensure_backtest_not_cancelled(cancellation.as_ref())?;
    record_elapsed_stage(&mut api_stages, "interpreter_provider", stage_started);

    let stage_started = Instant::now();
    interpreter.set_syminfo(syminfo.clone());
    if let Some(offset) = req.bar_index_offset {
        interpreter.set_bar_index_offset(offset);
    }
    interpreter.set_logs_enabled(include_logs);
    if !include_visuals && !include_alerts {
        interpreter.set_output_policy(ExecutionOutputPolicy::MetricsOnly);
    }
    ensure_backtest_not_cancelled(cancellation.as_ref())?;
    record_elapsed_stage(&mut api_stages, "interpreter_syminfo", stage_started);

    let stage_started = Instant::now();
    apply_inputs_and_execution_model(&mut interpreter, req, input_values);
    ensure_backtest_not_cancelled(cancellation.as_ref())?;
    record_elapsed_stage(&mut api_stages, "input_and_exec_config", stage_started);

    let stage_started = Instant::now();
    let is_realtime = req.realtime;
    let progress_for_run = progress.clone();
    if let Some(progress) = progress_for_run.as_ref() {
        progress.emit_stage(
            "running",
            "engine_run",
            Some(0.0),
            Some(0),
            Some(bars.len()),
            Some(format!("Executing strategy across {} bars", bars.len())),
        );
    }
    let result = run_interpreter_on_large_stack(
        interpreter,
        bars.to_vec(),
        is_realtime,
        progress_for_run,
        cancellation.clone(),
    )
    .await
    .map_err(|error| {
        if cancellation
            .as_ref()
            .map(BacktestCancellationToken::is_cancelled)
            .unwrap_or(false)
        {
            backtest_cancelled_error()
        } else {
            ApiError::from(error)
        }
    })?;
    ensure_backtest_not_cancelled(cancellation.as_ref())?;
    record_elapsed_stage(&mut api_stages, "interpreter_run", stage_started);
    if let Some(progress) = progress.as_ref() {
        progress.emit_stage(
            "running",
            "finalize",
            Some(1.0),
            Some(bars.len()),
            Some(bars.len()),
            Some("Projecting metrics, trades and chart output".to_string()),
        );
    }

    let stage_started = Instant::now();
    let compile_perf = state.get_compile_perf(&req.ir_id).await;
    ensure_backtest_not_cancelled(cancellation.as_ref())?;
    record_elapsed_stage(&mut api_stages, "compile_perf_lookup", stage_started);

    let stage_started = Instant::now();
    let metrics = result.metrics.map(project_metrics);
    let trades = project_trades(result.trades, mintick);
    let open_trades = project_open_trades(result.open_trades, mintick);
    let result_hash = None;
    ensure_backtest_not_cancelled(cancellation.as_ref())?;
    record_elapsed_stage(&mut api_stages, "result_projection", stage_started);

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
    if let Some(progress) = progress.as_ref() {
        progress.emit_stage(
            "completed",
            "completed",
            Some(1.0),
            Some(bars.len()),
            Some(bars.len()),
            Some("Backtest completed on CPU".to_string()),
        );
    }

    Ok(BacktestResponse {
        run_id,
        run_hash,
        result_hash,
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        engine_semantics_version: ENGINE_SEMANTICS_VERSION.to_string(),
        pine_version,
        ir_version,
        builtins_version,
        engine_used: "cpu".to_string(),
        syminfo,
        engine_attempted,
        engine_fallback_reason,
        metrics,
        trades,
        open_trades,
        equity_curve: result.equity_curve,
        plots: if include_visuals {
            result.plots
        } else {
            std::collections::HashMap::new()
        },
        table_plots: if include_visuals {
            result.table_plots
        } else {
            std::collections::HashMap::new()
        },
        table_plot_order: if include_visuals {
            result.table_plot_order
        } else {
            Vec::new()
        },
        plot_colors: if include_visuals {
            result.plot_colors
        } else {
            std::collections::HashMap::new()
        },
        hlines: if include_visuals {
            result.hlines
        } else {
            Vec::new()
        },
        fills: if include_visuals {
            result.fills
        } else {
            Vec::new()
        },
        bgcolors: if include_visuals {
            result.bgcolors
        } else {
            Vec::new()
        },
        barcolors: if include_visuals {
            result.barcolors
        } else {
            Vec::new()
        },
        plot_candles: if include_visuals {
            result.plot_candles
        } else {
            Vec::new()
        },
        plot_bars: if include_visuals {
            result.plot_bars
        } else {
            Vec::new()
        },
        plot_definitions: if include_visuals {
            result.plot_definitions
        } else {
            Vec::new()
        },
        logs: if include_logs {
            result.logs
        } else {
            Vec::new()
        },
        log_entries: if include_logs {
            result.log_entries
        } else {
            Vec::new()
        },
        lines: if include_visuals {
            result.lines
        } else {
            Vec::new()
        },
        labels: if include_visuals {
            result.labels
        } else {
            Vec::new()
        },
        boxes: if include_visuals {
            result.boxes
        } else {
            Vec::new()
        },
        tables: if include_visuals {
            result.tables
        } else {
            Vec::new()
        },
        polylines: if include_visuals {
            result.polylines
        } else {
            Vec::new()
        },
        linefills: if include_visuals {
            result.linefills
        } else {
            Vec::new()
        },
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

fn apply_inputs_and_execution_model(
    interpreter: &mut Interpreter,
    req: &BacktestRequest,
    input_values: Option<Vec<(String, pine_ir::IrValue)>>,
) {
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
}
