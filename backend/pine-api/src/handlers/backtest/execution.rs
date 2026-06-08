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
    include_alerts: bool,
    include_logs: bool,
    include_visuals: bool,
    syminfo_override: Option<pine_runtime::Syminfo>,
    run_id: String,
    run_hash: String,
    progress_user_id: Option<Uuid>,
    cancellation: Option<BacktestCancellationToken>,
    mut api_stages: Vec<crate::performance::PerformanceStageResponse>,
) -> Result<BacktestResponse, ApiError> {
    apply_strategy_settings_patch(req, &mut program);

    let requested_engine = req.engine.as_deref().unwrap_or("cpu").to_lowercase();
    let progress = progress_user_id.map(|user_id| {
        BacktestProgressEmitter::new(state, user_id, req.client_run_id.clone(), run_id.clone())
    });

    ensure_backtest_not_cancelled(cancellation.as_ref())?;

    let stage_started = Instant::now();
    if let Some(progress) = progress.as_ref() {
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
    ensure_backtest_not_cancelled(cancellation.as_ref())?;
    record_elapsed_stage(&mut api_stages, "bars_load", stage_started);
    if let Some(progress) = progress.as_ref() {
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
    ensure_backtest_not_cancelled(cancellation.as_ref())?;
    record_elapsed_stage(&mut api_stages, "bars_sort", stage_started);

    let stage_started = Instant::now();
    let mut syminfo = load_backtest_syminfo(state, req, &bars).await;
    if let Some(mut override_syminfo) = syminfo_override {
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
    ensure_backtest_not_cancelled(cancellation.as_ref())?;
    record_elapsed_stage(&mut api_stages, "metadata", stage_started);
    if let Some(progress) = progress.as_ref() {
        progress.emit_stage(
            "running",
            "metadata",
            Some(1.0),
            Some(bars.len()),
            Some(bars.len()),
            Some("Resolved symbol metadata and execution settings".to_string()),
        );
    }

    let cuda_attempt = run_cuda_backtest_if_requested(
        state,
        req,
        &program,
        &bars,
        &syminfo,
        mintick,
        &requested_engine,
        &run_id,
        &run_hash,
        include_visuals,
        &mut api_stages,
        progress.clone(),
        cancellation.clone(),
    )
    .await?;
    ensure_backtest_not_cancelled(cancellation.as_ref())?;
    if let Some(response) = cuda_attempt.response {
        if let Some(progress) = progress.as_ref() {
            progress.emit_stage(
                "completed",
                "completed",
                Some(1.0),
                Some(bars.len()),
                Some(bars.len()),
                Some("Backtest completed on CUDA".to_string()),
            );
        }
        return Ok(response);
    }

    run_cpu_backtest(
        state,
        req,
        program,
        &bars,
        syminfo,
        mintick,
        include_alerts,
        include_logs,
        include_visuals,
        run_id,
        run_hash,
        cuda_attempt.engine_attempted,
        cuda_attempt.engine_fallback_reason,
        api_stages,
        progress,
        cancellation,
    )
    .await
}

fn apply_strategy_settings_patch(req: &BacktestRequest, program: &mut IrProgram) {
    if let Some(patch) = &req.strategy_settings {
        if let Some(settings) = program.metadata.strategy.as_mut() {
            patch.apply_to(settings);
        }
    }
}
