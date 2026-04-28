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
) -> Result<BacktestResponse, ApiError> {
    apply_strategy_settings_patch(req, &mut program);

    let mut api_stages = Vec::new();
    let requested_engine = req.engine.as_deref().unwrap_or("cpu").to_lowercase();

    let stage_started = Instant::now();
    let mut bars = load_request_bars(state, req).await?;
    api_stages.push(elapsed_stage("bars_load", stage_started));

    let stage_started = Instant::now();
    sort_bars_if_needed(&mut bars);
    api_stages.push(elapsed_stage("bars_sort", stage_started));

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
    api_stages.push(elapsed_stage("metadata", stage_started));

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
    )
    .await?;
    if let Some(response) = cuda_attempt.response {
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
