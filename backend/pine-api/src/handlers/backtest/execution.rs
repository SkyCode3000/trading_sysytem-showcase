use super::*;

mod bars;
mod cpu;
mod cuda;
mod external_provider;
mod metadata;
mod projection;

use bars::{load_request_bars, sort_bars_if_needed};
use cpu::run_cpu_backtest;
pub(crate) use cpu::{run_cpu_backtest_worker, CpuBacktestWorkerInput, CpuBacktestWorkerOutput};
use cuda::run_cuda_backtest_if_requested;
pub(crate) use external_provider::FrozenExternalBarsProvider;
use metadata::load_backtest_syminfo;
use uuid::Uuid;

use crate::backtest_cancellation::BacktestCancellationToken;
use crate::events::{AppEvent, AppEventPayload};
use crate::performance::PerformanceStageResponse;

pub(crate) struct BacktestExecutionOptions {
    pub(crate) output: BacktestOutputSelection,
    pub(crate) syminfo_override: Option<pine_runtime::Syminfo>,
    pub(crate) run_id: String,
    pub(crate) run_hash: String,
    pub(crate) progress_user_id: Option<Uuid>,
    pub(crate) cancellation: Option<BacktestCancellationToken>,
    pub(crate) api_stages: Vec<PerformanceStageResponse>,
}

impl BacktestExecutionOptions {
    pub(crate) fn new(output: BacktestOutputSelection, run_id: String, run_hash: String) -> Self {
        Self {
            output,
            syminfo_override: None,
            run_id,
            run_hash,
            progress_user_id: None,
            cancellation: None,
            api_stages: Vec::new(),
        }
    }

    pub(crate) fn with_syminfo_override(mut self, syminfo: Option<pine_runtime::Syminfo>) -> Self {
        self.syminfo_override = syminfo;
        self
    }

    pub(crate) fn with_progress_user_id(mut self, user_id: Option<Uuid>) -> Self {
        self.progress_user_id = user_id;
        self
    }

    pub(crate) fn with_cancellation(
        mut self,
        cancellation: Option<BacktestCancellationToken>,
    ) -> Self {
        self.cancellation = cancellation;
        self
    }

    pub(crate) fn with_api_stages(mut self, api_stages: Vec<PerformanceStageResponse>) -> Self {
        self.api_stages = api_stages;
        self
    }
}

pub(super) struct PreparedBacktestRun {
    pub(super) program: IrProgram,
    pub(super) bars: Vec<Bar>,
    pub(super) syminfo: pine_runtime::Syminfo,
    pub(super) mintick: Option<f64>,
}

pub(super) struct BacktestRunOptions {
    pub(super) output: BacktestOutputSelection,
    pub(super) run_id: String,
    pub(super) run_hash: String,
    pub(super) engine_attempted: Option<String>,
    pub(super) engine_fallback_reason: Option<String>,
    pub(super) api_stages: Vec<PerformanceStageResponse>,
    pub(super) progress: Option<BacktestProgressEmitter>,
    pub(super) cancellation: Option<BacktestCancellationToken>,
}

impl BacktestRunOptions {
    fn new(
        output: BacktestOutputSelection,
        run_id: String,
        run_hash: String,
        api_stages: Vec<PerformanceStageResponse>,
        progress: Option<BacktestProgressEmitter>,
        cancellation: Option<BacktestCancellationToken>,
    ) -> Self {
        Self {
            output,
            run_id,
            run_hash,
            engine_attempted: None,
            engine_fallback_reason: None,
            api_stages,
            progress,
            cancellation,
        }
    }

    pub(super) fn worker(
        output: BacktestOutputSelection,
        run_id: String,
        run_hash: String,
        engine_attempted: Option<String>,
        engine_fallback_reason: Option<String>,
        api_stages: Vec<PerformanceStageResponse>,
    ) -> Self {
        Self {
            output,
            run_id,
            run_hash,
            engine_attempted,
            engine_fallback_reason,
            api_stages,
            progress: None,
            cancellation: None,
        }
    }
}

#[derive(Clone)]
pub(super) struct BacktestProgressEmitter {
    state: AppState,
    user_id: Uuid,
    client_run_id: Option<String>,
    run_id: String,
}

impl BacktestProgressEmitter {
    fn new(state: &AppState, user_id: Uuid, client_run_id: Option<String>, run_id: String) -> Self {
        Self {
            state: state.clone(),
            user_id,
            client_run_id,
            run_id,
        }
    }

    pub(super) fn emit_stage(
        &self,
        status: &str,
        stage: &str,
        stage_progress: Option<f64>,
        processed_bars: Option<usize>,
        total_bars: Option<usize>,
        message: Option<String>,
    ) {
        let progress = stage_progress.map(|value| value.clamp(0.0, 1.0));
        self.state.emit_event(AppEvent::new(
            self.user_id,
            AppEventPayload::BacktestProgress {
                client_run_id: self.client_run_id.clone(),
                run_id: self.run_id.clone(),
                status: status.to_string(),
                stage: stage.to_string(),
                stage_progress: progress,
                processed_bars: processed_bars.map(|value| value as i64),
                total_bars: total_bars.map(|value| value as i64),
                progress,
                message,
                updated_at: chrono::Utc::now().timestamp_millis(),
            },
        ));
    }
}

pub(super) fn backtest_cancelled_error() -> ApiError {
    ApiError::canceled("Backtest canceled")
}

pub(super) fn ensure_backtest_not_cancelled(
    cancellation: Option<&BacktestCancellationToken>,
) -> Result<(), ApiError> {
    if cancellation
        .map(BacktestCancellationToken::is_cancelled)
        .unwrap_or(false)
    {
        return Err(backtest_cancelled_error());
    }
    Ok(())
}

pub(crate) async fn execute_backtest_response(
    state: &AppState,
    req: &BacktestRequest,
    mut program: IrProgram,
    options: BacktestExecutionOptions,
) -> Result<BacktestResponse, ApiError> {
    apply_strategy_settings_patch(req, &mut program);

    let output = options.output;
    let requested_engine = req.engine.as_deref().unwrap_or("cpu").to_lowercase();
    let progress = options.progress_user_id.map(|user_id| {
        BacktestProgressEmitter::new(
            state,
            user_id,
            req.client_run_id.clone(),
            options.run_id.clone(),
        )
    });
    let mut run_options = BacktestRunOptions::new(
        output,
        options.run_id,
        options.run_hash,
        options.api_stages,
        progress,
        options.cancellation,
    );

    ensure_backtest_not_cancelled(run_options.cancellation.as_ref())?;

    let stage_started = Instant::now();
    if let Some(progress) = run_options.progress.as_ref() {
        progress.emit_stage(
            "running",
            "market_data",
            Some(0.0),
            None,
            None,
            Some(format!(
                "Loading {} {} history window",
                req.symbol, req.timeframe
            )),
        );
    }
    let mut bars = load_request_bars(state, req).await?;
    ensure_backtest_not_cancelled(run_options.cancellation.as_ref())?;
    record_elapsed_stage(&mut run_options.api_stages, "bars_load", stage_started);
    if let Some(progress) = run_options.progress.as_ref() {
        progress.emit_stage(
            "running",
            "market_data",
            Some(1.0),
            Some(bars.len()),
            Some(bars.len()),
            Some(format!("Loaded {} bars", bars.len())),
        );
    }

    let stage_started = Instant::now();
    sort_bars_if_needed(&mut bars);
    ensure_backtest_not_cancelled(run_options.cancellation.as_ref())?;
    record_elapsed_stage(&mut run_options.api_stages, "bars_sort", stage_started);

    let stage_started = Instant::now();
    let mut syminfo = load_backtest_syminfo(state, req, &bars).await;
    if let Some(mut override_syminfo) = options.syminfo_override {
        if override_syminfo.mintick.is_some() {
            syminfo.mintick = override_syminfo.mintick.take();
        }
        if override_syminfo.pricescale.is_some() {
            syminfo.pricescale = override_syminfo.pricescale.take();
        }
        if override_syminfo.minmove.is_some() {
            syminfo.minmove = override_syminfo.minmove.take();
        }
        if override_syminfo.mincontract.is_some() {
            syminfo.mincontract = override_syminfo.mincontract.take();
        }
        syminfo.merge_missing(override_syminfo);
    }
    let mintick = syminfo.resolve_mintick();
    ensure_backtest_not_cancelled(run_options.cancellation.as_ref())?;
    record_elapsed_stage(&mut run_options.api_stages, "metadata", stage_started);
    if let Some(progress) = run_options.progress.as_ref() {
        progress.emit_stage(
            "running",
            "metadata",
            Some(1.0),
            Some(bars.len()),
            Some(bars.len()),
            Some("Resolved symbol metadata and execution settings".to_string()),
        );
    }

    let prepared = PreparedBacktestRun {
        program,
        bars,
        syminfo,
        mintick,
    };
    let cuda_attempt =
        run_cuda_backtest_if_requested(state, req, &prepared, &requested_engine, &mut run_options)
            .await?;
    ensure_backtest_not_cancelled(run_options.cancellation.as_ref())?;
    if let Some(response) = cuda_attempt.response {
        if let Some(progress) = run_options.progress.as_ref() {
            progress.emit_stage(
                "completed",
                "completed",
                Some(1.0),
                Some(prepared.bars.len()),
                Some(prepared.bars.len()),
                Some("Backtest completed on CUDA".to_string()),
            );
        }
        return Ok(response);
    }
    run_options.engine_attempted = cuda_attempt.engine_attempted;
    run_options.engine_fallback_reason = cuda_attempt.engine_fallback_reason;

    run_cpu_backtest(state, req, prepared, run_options).await
}

fn apply_strategy_settings_patch(req: &BacktestRequest, program: &mut IrProgram) {
    if let Some(patch) = &req.strategy_settings {
        if let Some(settings) = program.metadata.strategy.as_mut() {
            patch.apply_to(settings);
        }
    }
}
