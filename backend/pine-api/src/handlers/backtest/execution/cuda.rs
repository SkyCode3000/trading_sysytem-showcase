use super::projection::{project_optional_metrics, project_trades};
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
    prepared: &PreparedBacktestRun,
    requested_engine: &str,
    options: &mut BacktestRunOptions,
) -> Result<CudaBacktestAttempt, ApiError> {
    if !matches!(requested_engine, "gpu" | "cuda" | "auto") {
        return Ok(CudaBacktestAttempt::skipped());
    }
    options.ensure_not_cancelled()?;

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

    let runtime_provider = build_runtime_data_provider(state, req);
    let cuda_context = pine_gpu::CudaRuntimeContext {
        syminfo: Some(prepared.syminfo.clone()),
        deterministic_numeric: true,
        is_realtime: false,
        is_confirmed: true,
        is_new_bar: true,
        timenow_ms: options.timenow_override_ms,
        ask: None,
        bid: None,
        data_provider: Some(runtime_provider),
    };
    let gpu_program = prepared.program.clone();
    let gpu_bars = prepared.bars.clone();
    let gpu_inputs = req.inputs.clone();
    options.ensure_not_cancelled()?;
    options.emit_progress(
        "running",
        "engine_run",
        Some(0.0),
        Some(0),
        Some(prepared.bars_len()),
        Some("Launching CUDA backtest kernel".to_string()),
    );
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
    options.ensure_not_cancelled()?;

    match gpu_result {
        Ok(cuda_result) => {
            options.emit_progress(
                "running",
                "engine_run",
                Some(1.0),
                Some(prepared.bars_len()),
                Some(prepared.bars_len()),
                Some("CUDA backtest kernel completed".to_string()),
            );
            let response =
                build_cuda_backtest_response(state, req, prepared, cuda_result, options).await;
            Ok(CudaBacktestAttempt::success(response))
        }
        Err(err) => Ok(CudaBacktestAttempt::fallback(err.to_string())),
    }
}

async fn build_cuda_backtest_response(
    state: &AppState,
    req: &BacktestRequest,
    prepared: &PreparedBacktestRun,
    cuda_result: pine_gpu::CudaBacktestResult,
    options: &mut BacktestRunOptions,
) -> BacktestResponse {
    let program_metadata = BacktestProgramMetadata::from_program(&prepared.program);
    let metrics = project_optional_metrics(cuda_result.metrics);
    let trades = project_trades(cuda_result.trades, prepared.mintick);
    let result_hash = None;

    let stage_started = Instant::now();
    let compile_perf = state.get_compile_perf(&req.ir_id).await;
    options.record_stage("compile_perf_lookup", stage_started);
    let performance = Some(PerformanceResponse {
        compile: compile_perf
            .as_ref()
            .map(|perf| compile_performance_response(perf, false)),
        runtime: Some(runtime_performance_response(
            &cuda_result.performance,
            Some(cuda_result.performance.bars_out),
            options.api_stages.clone(),
        )),
    });

    BacktestResponse {
        run_id: options.identity.run_id.clone(),
        run_hash: options.identity.run_hash.clone(),
        result_hash,
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        engine_semantics_version: ENGINE_SEMANTICS_VERSION.to_string(),
        pine_version: program_metadata.pine_version,
        ir_version: program_metadata.ir_version,
        builtins_version: program_metadata.builtins_version,
        engine_used: "cuda".to_string(),
        syminfo: prepared.syminfo.clone(),
        engine_attempted: Some("cuda".to_string()),
        engine_fallback_reason: None,
        metrics,
        trades,
        open_trades: Vec::new(),
        equity_curve: cuda_result.equity_curve,
        plots: selected_or_default(options.output.include_visuals, cuda_result.plots),
        table_plots: std::collections::HashMap::new(),
        table_plot_order: Vec::new(),
        plot_colors: selected_or_default(options.output.include_visuals, cuda_result.plot_colors),
        hlines: Vec::new(),
        fills: Vec::new(),
        bgcolors: Vec::new(),
        barcolors: Vec::new(),
        plot_candles: Vec::new(),
        plot_bars: Vec::new(),
        plot_definitions: selected_or_default(
            options.output.include_visuals,
            cuda_result.plot_definitions,
        ),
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
