use crate::performance::PerformanceStageResponse;
use pine_runtime::data_provider::{DataProvider as RuntimeDataProviderTrait, NoOpDataProvider};
use pine_runtime::{interpreter::Bar, Syminfo};

use super::projection::{project_metrics, project_trades};
use super::*;

pub(super) struct CudaBacktestAttempt {
    pub(super) response: Option<BacktestResponse>,
    pub(super) engine_attempted: Option<String>,
    pub(super) engine_fallback_reason: Option<String>,
}

impl CudaBacktestAttempt {
    fn skipped() -> Self {
        Self {
            response: None,
            engine_attempted: None,
            engine_fallback_reason: None,
        }
    }

    fn fallback(reason: String) -> Self {
        Self {
            response: None,
            engine_attempted: Some("cuda".to_string()),
            engine_fallback_reason: Some(reason),
        }
    }

    fn success(response: BacktestResponse) -> Self {
        Self {
            response: Some(response),
            engine_attempted: Some("cuda".to_string()),
            engine_fallback_reason: None,
        }
    }
}

pub(super) async fn run_cuda_backtest_if_requested(
    state: &AppState,
    req: &BacktestRequest,
    program: &IrProgram,
    bars: &[Bar],
    syminfo: &Syminfo,
    mintick: Option<f64>,
    requested_engine: &str,
    run_id: &str,
    run_hash: &str,
    include_visuals: bool,
    api_stages: &mut Vec<PerformanceStageResponse>,
    progress: Option<BacktestProgressEmitter>,
    cancellation: Option<BacktestCancellationToken>,
) -> Result<CudaBacktestAttempt, ApiError> {
    if !matches!(requested_engine, "gpu" | "cuda" | "auto") {
        return Ok(CudaBacktestAttempt::skipped());
    }
    ensure_backtest_not_cancelled(cancellation.as_ref())?;

    if !pine_gpu::is_gpu_available() {
        return Ok(CudaBacktestAttempt::fallback(
            "CUDA device not available".to_string(),
        ));
    }

    if req.realtime {
        return Ok(CudaBacktestAttempt::fallback(
            "CUDA runtime currently supports historical backtest mode only".to_string(),
        ));
    }

    let runtime_provider: Arc<dyn RuntimeDataProviderTrait> =
        if let Some(provider) = FrozenExternalBarsProvider::from_request(req) {
            Arc::new(provider)
        } else if req.use_external_data() {
            Arc::new(RuntimeDataProvider::new(state.data_provider().clone()))
        } else {
            Arc::new(NoOpDataProvider)
        };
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
    let gpu_bars = bars.to_vec();
    let gpu_inputs = req.inputs.clone();
    ensure_backtest_not_cancelled(cancellation.as_ref())?;
    if let Some(progress) = progress.as_ref() {
        progress.emit_stage(
            "running",
            "engine_run",
            Some(0.0),
            Some(0),
            Some(bars.len()),
            Some("Launching CUDA backtest kernel".to_string()),
        );
    }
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
    ensure_backtest_not_cancelled(cancellation.as_ref())?;

    match gpu_result {
        Ok(cuda_result) => {
            if let Some(progress) = progress.as_ref() {
                progress.emit_stage(
                    "running",
                    "engine_run",
                    Some(1.0),
                    Some(bars.len()),
                    Some(bars.len()),
                    Some("CUDA backtest kernel completed".to_string()),
                );
            }
            let response = build_cuda_backtest_response(
                state,
                req,
                program,
                cuda_result,
                syminfo.clone(),
                mintick,
                run_id,
                run_hash,
                include_visuals,
                api_stages,
            )
            .await;
            Ok(CudaBacktestAttempt::success(response))
        }
        Err(err) => Ok(CudaBacktestAttempt::fallback(err.to_string())),
    }
}

async fn build_cuda_backtest_response(
    state: &AppState,
    req: &BacktestRequest,
    program: &IrProgram,
    cuda_result: pine_gpu::CudaBacktestResult,
    syminfo: Syminfo,
    mintick: Option<f64>,
    run_id: &str,
    run_hash: &str,
    include_visuals: bool,
    api_stages: &mut Vec<PerformanceStageResponse>,
) -> BacktestResponse {
    let metrics = cuda_result.metrics.map(project_metrics);
    let trades = project_trades(cuda_result.trades, mintick);
    let result_hash = None;

    let stage_started = Instant::now();
    let compile_perf = state.get_compile_perf(&req.ir_id).await;
    record_elapsed_stage(api_stages, "compile_perf_lookup", stage_started);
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

    BacktestResponse {
        run_id: run_id.to_string(),
        run_hash: run_hash.to_string(),
        result_hash,
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        engine_semantics_version: ENGINE_SEMANTICS_VERSION.to_string(),
        pine_version: format!("{:?}", program.pine_version),
        ir_version: program.ir_version.clone(),
        builtins_version: program.builtins_version.clone(),
        engine_used: "cuda".to_string(),
        syminfo,
        engine_attempted: Some("cuda".to_string()),
        engine_fallback_reason: None,
        metrics,
        trades,
        open_trades: Vec::new(),
        equity_curve: cuda_result.equity_curve,
        plots: if include_visuals {
            cuda_result.plots
        } else {
            std::collections::HashMap::new()
        },
        table_plots: std::collections::HashMap::new(),
        table_plot_order: Vec::new(),
        plot_colors: if include_visuals {
            cuda_result.plot_colors
        } else {
            std::collections::HashMap::new()
        },
        hlines: Vec::new(),
        fills: Vec::new(),
        bgcolors: Vec::new(),
        barcolors: Vec::new(),
        plot_candles: Vec::new(),
        plot_bars: Vec::new(),
        plot_definitions: if include_visuals {
            cuda_result.plot_definitions
        } else {
            Vec::new()
        },
        logs: Vec::new(),
        log_entries: Vec::new(),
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
    }
}
