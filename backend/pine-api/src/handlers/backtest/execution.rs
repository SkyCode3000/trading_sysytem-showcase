use super::*;

mod bars;
mod cpu;
mod cuda;
mod external_provider;
mod metadata;
mod projection;
mod response;

use bars::{load_request_bars, sort_bars_if_needed};
use cpu::run_cpu_backtest;
pub(crate) use cpu::{run_cpu_backtest_worker, CpuBacktestWorkerInput, CpuBacktestWorkerOutput};
use cuda::run_cuda_backtest_if_requested;
pub(crate) use external_provider::{economic_external_series_symbol, FrozenExternalBarsProvider};
use metadata::load_backtest_syminfo;
use pine_runtime::data_provider::{DataProvider as RuntimeDataProviderTrait, NoOpDataProvider};
pub(crate) use response::{selected_or_default, BacktestProgramMetadata};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use uuid::Uuid;

use crate::backtest_cancellation::BacktestCancellationToken;
use crate::events::{AppEvent, AppEventPayload};
use crate::performance::PerformanceStageResponse;
use crate::runtime_provider::RuntimeDataProvider;

pub(crate) struct BacktestExecutionOptions {
    pub(crate) output: BacktestOutputSelection,
    pub(crate) syminfo_override: Option<pine_runtime::Syminfo>,
    pub(crate) timenow_override_ms: Option<i64>,
    pub(crate) identity: BacktestRunIdentity,
    pub(crate) progress_user_id: Option<Uuid>,
    pub(crate) cancellation: Option<BacktestCancellationToken>,
    pub(crate) api_stages: Vec<PerformanceStageResponse>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct BacktestRunIdentity {
    pub(crate) run_id: String,
    pub(crate) run_hash: String,
}

impl BacktestRunIdentity {
    pub(crate) fn new(run_id: String, run_hash: String) -> Self {
        Self { run_id, run_hash }
    }
}

impl BacktestExecutionOptions {
    pub(crate) fn new(output: BacktestOutputSelection, run_id: String, run_hash: String) -> Self {
        Self::from_identity(output, BacktestRunIdentity::new(run_id, run_hash))
    }

    pub(crate) fn from_identity(
        output: BacktestOutputSelection,
        identity: BacktestRunIdentity,
    ) -> Self {
        Self {
            output,
            syminfo_override: None,
            timenow_override_ms: None,
            identity,
            progress_user_id: None,
            cancellation: None,
            api_stages: Vec::new(),
        }
    }

    pub(crate) fn with_syminfo_override(mut self, syminfo: Option<pine_runtime::Syminfo>) -> Self {
        self.syminfo_override = syminfo;
        self
    }

    pub(crate) fn with_timenow_override_ms(mut self, value: Option<i64>) -> Self {
        self.timenow_override_ms = value;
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

impl PreparedBacktestRun {
    pub(super) fn bars_len(&self) -> usize {
        self.bars.len()
    }
}

pub(super) struct BacktestRunOptions {
    pub(super) output: BacktestOutputSelection,
    pub(super) identity: BacktestRunIdentity,
    pub(super) engine_attempted: Option<String>,
    pub(super) engine_fallback_reason: Option<String>,
    pub(super) timenow_override_ms: Option<i64>,
    pub(super) api_stages: Vec<PerformanceStageResponse>,
    pub(super) progress: Option<BacktestProgressEmitter>,
    pub(super) cancellation: Option<BacktestCancellationToken>,
}

impl BacktestRunOptions {
    fn new(
        output: BacktestOutputSelection,
        identity: BacktestRunIdentity,
        timenow_override_ms: Option<i64>,
        api_stages: Vec<PerformanceStageResponse>,
        progress: Option<BacktestProgressEmitter>,
        cancellation: Option<BacktestCancellationToken>,
    ) -> Self {
        Self {
            output,
            identity,
            engine_attempted: None,
            engine_fallback_reason: None,
            timenow_override_ms,
            api_stages,
            progress,
            cancellation,
        }
    }

    pub(super) fn worker(
        output: BacktestOutputSelection,
        identity: BacktestRunIdentity,
        engine_attempted: Option<String>,
        engine_fallback_reason: Option<String>,
        timenow_override_ms: Option<i64>,
        api_stages: Vec<PerformanceStageResponse>,
    ) -> Self {
        Self {
            output,
            identity,
            engine_attempted,
            engine_fallback_reason,
            timenow_override_ms,
            api_stages,
            progress: None,
            cancellation: None,
        }
    }

    pub(super) fn ensure_not_cancelled(&self) -> Result<(), ApiError> {
        ensure_backtest_not_cancelled(self.cancellation.as_ref())
    }

    pub(super) fn record_stage(&mut self, name: &str, started_at: Instant) {
        record_elapsed_stage(&mut self.api_stages, name, started_at);
    }

    pub(super) fn emit_progress(
        &self,
        status: &str,
        stage: &str,
        stage_progress: Option<f64>,
        processed_bars: Option<usize>,
        total_bars: Option<usize>,
        message: Option<String>,
    ) {
        if let Some(progress) = self.progress.as_ref() {
            progress.emit_stage(
                status,
                stage,
                stage_progress,
                processed_bars,
                total_bars,
                message,
            );
        }
    }
}

#[derive(Clone)]
pub(super) struct BacktestProgressEmitter {
    state: AppState,
    user_id: Uuid,
    client_run_id: Option<String>,
    identity: BacktestRunIdentity,
}

impl BacktestProgressEmitter {
    fn new(
        state: &AppState,
        user_id: Uuid,
        client_run_id: Option<String>,
        identity: BacktestRunIdentity,
    ) -> Self {
        Self {
            state: state.clone(),
            user_id,
            client_run_id,
            identity,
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
                run_id: self.identity.run_id.clone(),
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

pub(super) fn build_runtime_data_provider(
    state: &AppState,
    req: &BacktestRequest,
) -> Arc<dyn RuntimeDataProviderTrait> {
    if let Some(provider) = FrozenExternalBarsProvider::from_request(req) {
        Arc::new(provider)
    } else if req.use_external_data() {
        Arc::new(RuntimeDataProvider::new(state.data_provider().clone()))
    } else {
        Arc::new(NoOpDataProvider)
    }
}

fn merge_syminfo_override(
    syminfo: &mut pine_runtime::Syminfo,
    mut override_syminfo: pine_runtime::Syminfo,
) {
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

pub(crate) async fn execute_backtest_response(
    state: &AppState,
    req: &BacktestRequest,
    program: IrProgram,
    options: BacktestExecutionOptions,
) -> Result<BacktestResponse, ApiError> {
    let output = options.output;
    let requested_engine = req.requested_engine_or("cpu");
    let progress = options.progress_user_id.map(|user_id| {
        BacktestProgressEmitter::new(
            state,
            user_id,
            req.client_run_id.clone(),
            options.identity.clone(),
        )
    });
    let mut run_options = BacktestRunOptions::new(
        output,
        options.identity,
        options.timenow_override_ms,
        options.api_stages,
        progress,
        options.cancellation,
    );

    run_options.ensure_not_cancelled()?;

    let stage_started = Instant::now();
    run_options.emit_progress(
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
    let mut bars = load_request_bars(state, req).await?;
    run_options.ensure_not_cancelled()?;
    run_options.record_stage("bars_load", stage_started);
    run_options.emit_progress(
        "running",
        "market_data",
        Some(1.0),
        Some(bars.len()),
        Some(bars.len()),
        Some(format!("Loaded {} bars", bars.len())),
    );

    let stage_started = Instant::now();
    sort_bars_if_needed(&mut bars);
    run_options.ensure_not_cancelled()?;
    run_options.record_stage("bars_sort", stage_started);

    let stage_started = Instant::now();
    let mut syminfo = load_backtest_syminfo(state, req, &bars).await;
    if let Some(override_syminfo) = options.syminfo_override {
        merge_syminfo_override(&mut syminfo, override_syminfo);
    }
    let mintick = syminfo.resolve_mintick();
    run_options.ensure_not_cancelled()?;
    run_options.record_stage("metadata", stage_started);
    run_options.emit_progress(
        "running",
        "metadata",
        Some(1.0),
        Some(bars.len()),
        Some(bars.len()),
        Some("Resolved symbol metadata and execution settings".to_string()),
    );

    let prepared = PreparedBacktestRun {
        program,
        bars,
        syminfo,
        mintick,
    };
    let cuda_attempt =
        run_cuda_backtest_if_requested(state, req, &prepared, &requested_engine, &mut run_options)
            .await?;
    run_options.ensure_not_cancelled()?;
    if let Some(response) = cuda_attempt.response {
        run_options.emit_progress(
            "completed",
            "completed",
            Some(1.0),
            Some(prepared.bars_len()),
            Some(prepared.bars_len()),
            Some("Backtest completed on CUDA".to_string()),
        );
        return Ok(response);
    }
    run_options.engine_attempted = cuda_attempt.engine_attempted;
    run_options.engine_fallback_reason = cuda_attempt.engine_fallback_reason;

    run_cpu_backtest(state, req, prepared, run_options).await
}
