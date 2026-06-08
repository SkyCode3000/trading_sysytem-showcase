use std::{io::Read, time::Instant};

use serde_json::Value;
use uuid::Uuid;

use crate::backtest_cancellation::{BacktestCancellationToken, BacktestRunGuard};
use crate::config::AppConfig;
use crate::error::ApiError;
use crate::handlers::{
    backtest_cache_key, build_run_hash, cache_backtest_response, execute_backtest_response,
    run_cpu_backtest_worker, BacktestCancelRequest, BacktestCancelResponse,
    BacktestExecutionOptions, BacktestOutputSelection, BacktestRequest, BacktestResponse,
    BacktestRunIdentity, CpuBacktestWorkerInput, CpuBacktestWorkerOutput, EngineCompatRequest,
    EngineCompatResponse,
};
use crate::performance::{record_elapsed_stage, PerformanceStageResponse};
use crate::state::{AppState, AppStateInitOptions};

pub(crate) enum BacktestRunOutcome {
    Cached(Value),
    Executed(BacktestResponse),
}

pub(crate) async fn run_backtest_worker_stdio() -> anyhow::Result<()> {
    let input = read_worker_input()?;
    let config = AppConfig::from_env();
    let state =
        AppState::new_with_options(&config, AppStateInitOptions::collector_service()).await?;
    let output = run_cpu_worker_with_envelope(&state, input).await;
    serde_json::to_writer(std::io::stdout(), &output)?;
    Ok(())
}

struct PreparedBacktestRequest {
    program: pine_ir::IrProgram,
    output: BacktestOutputSelection,
    identity: BacktestRunIdentity,
    cancellation: Option<BacktestCancellationToken>,
    api_stages: Vec<PerformanceStageResponse>,
    cancellation_guard: Option<BacktestRunGuard>,
}

pub(crate) async fn run_backtest(
    state: &AppState,
    auth_user_id: Option<Uuid>,
    req: BacktestRequest,
) -> Result<BacktestRunOutcome, ApiError> {
    let prepared = prepare_backtest_request(state, auth_user_id, &req).await?;
    let PreparedBacktestRequest {
        program,
        output,
        identity,
        cancellation,
        api_stages,
        cancellation_guard,
    } = prepared;

    if let Some(cached) = load_cached_backtest_response(state, &req, &identity).await {
        drop(cancellation_guard);
        return Ok(BacktestRunOutcome::Cached(cached));
    }

    let execution_options = BacktestExecutionOptions::from_identity(output, identity)
        .with_progress_user_id(auth_user_id)
        .with_cancellation(cancellation)
        .with_api_stages(api_stages);
    let response = execute_backtest_response(state, &req, program, execution_options).await?;
    drop(cancellation_guard);
    cache_backtest_response(state.clone(), response.run_hash.clone(), response.clone());
    Ok(BacktestRunOutcome::Executed(response))
}

fn read_worker_input() -> anyhow::Result<CpuBacktestWorkerInput> {
    let mut input_bytes = Vec::new();
    std::io::stdin().read_to_end(&mut input_bytes)?;
    Ok(serde_json::from_slice(&input_bytes)?)
}

async fn run_cpu_worker_with_envelope(
    state: &AppState,
    input: CpuBacktestWorkerInput,
) -> CpuBacktestWorkerOutput {
    match run_cpu_backtest_worker(state, input).await {
        Ok(response) => CpuBacktestWorkerOutput::Ok { response },
        Err(error) => CpuBacktestWorkerOutput::Err {
            status_code: error.status.as_u16(),
            message: error.message,
        },
    }
}

pub(crate) async fn check_engine_compat(
    state: &AppState,
    req: EngineCompatRequest,
) -> Result<EngineCompatResponse, ApiError> {
    let program = state.get_ir(&req.ir_id).await.ok_or_else(|| {
        ApiError::not_found(format!(
            "IR with id {} not found. Compile first.",
            req.ir_id
        ))
    })?;

    let engine = req.requested_engine_or("cuda");
    if engine == "cpu" {
        return Ok(EngineCompatResponse {
            supported: true,
            engine,
            reason: None,
        });
    }

    if !pine_gpu::is_gpu_available() {
        return Ok(EngineCompatResponse {
            supported: false,
            engine,
            reason: Some("GPU adapter not available".to_string()),
        });
    }

    Ok(
        match pine_gpu::check_cuda_backtest_support(&program, None) {
            Ok(_) => EngineCompatResponse {
                supported: true,
                engine,
                reason: None,
            },
            Err(err) => EngineCompatResponse {
                supported: false,
                engine,
                reason: Some(err.to_string()),
            },
        },
    )
}

pub(crate) fn cancel_backtest(
    state: &AppState,
    auth_user_id: Option<Uuid>,
    req: BacktestCancelRequest,
) -> BacktestCancelResponse {
    let canceled = auth_user_id
        .map(|user_id| {
            state
                .backtest_cancellations()
                .cancel_user_runs(user_id, req.client_run_id.as_deref())
        })
        .unwrap_or(0);
    BacktestCancelResponse { canceled }
}

async fn prepare_backtest_request(
    state: &AppState,
    auth_user_id: Option<Uuid>,
    req: &BacktestRequest,
) -> Result<PreparedBacktestRequest, ApiError> {
    let output = req.output_selection();
    let mut api_stages = Vec::new();

    let stage_started = Instant::now();
    let mut program = state.get_ir(&req.ir_id).await.ok_or_else(|| {
        ApiError::not_found(format!(
            "IR with id {} not found. Compile first.",
            req.ir_id
        ))
    })?;
    record_elapsed_stage(&mut api_stages, "ir_load", stage_started);
    tracing::debug!(
        target: "pine_api::backtest",
        ir_id = %req.ir_id,
        instruction_count = program.instructions.len(),
        "backtest IR loaded"
    );

    if program.is_library() {
        return Err(ApiError::invalid_request(
            "Pine library scripts cannot be backtested.",
        ));
    }

    req.apply_strategy_settings_patch(&mut program);

    let stage_started = Instant::now();
    let requested_engine = req.requested_engine_or("cpu");
    let identity = BacktestRunIdentity::new(
        Uuid::new_v4().to_string(),
        build_run_hash(req, &program, &requested_engine),
    );
    let cancellation_guard = start_cancellable_user_run(state, auth_user_id, req);
    let cancellation = cancellation_guard.as_ref().map(BacktestRunGuard::token);
    record_elapsed_stage(&mut api_stages, "request_prep", stage_started);

    Ok(PreparedBacktestRequest {
        program,
        output,
        identity,
        cancellation,
        api_stages,
        cancellation_guard,
    })
}

fn start_cancellable_user_run(
    state: &AppState,
    auth_user_id: Option<Uuid>,
    req: &BacktestRequest,
) -> Option<BacktestRunGuard> {
    auth_user_id
        .zip(req.client_run_id.clone())
        .map(|(user_id, client_run_id)| {
            state
                .backtest_cancellations()
                .start_user_run(user_id, client_run_id)
        })
}

async fn load_cached_backtest_response(
    state: &AppState,
    req: &BacktestRequest,
    identity: &BacktestRunIdentity,
) -> Option<Value> {
    let ttl_secs = state.cache_config().backtest_ttl_secs;
    let stage_started = Instant::now();
    let cached = if !req.realtime && ttl_secs > 0 {
        state
            .cache()
            .get_json::<Value>(&backtest_cache_key(&identity.run_hash), ttl_secs)
            .await
    } else {
        None
    };

    if let Some(mut cached) = cached {
        replace_cached_run_id(&mut cached, &identity.run_id);
        trace_cache_hit(req, &identity.run_hash);
        return Some(cached);
    }

    trace_cache_lookup(req, &identity.run_hash, cache_lookup_status(req, ttl_secs));
    tracing::debug!(
        target: "pine_api::backtest",
        run_hash = %identity.run_hash,
        elapsed_ms = stage_started.elapsed().as_millis(),
        "backtest cache lookup completed"
    );
    None
}

fn replace_cached_run_id(cached: &mut Value, run_id: &str) {
    if let Some(obj) = cached.as_object_mut() {
        obj.insert("run_id".to_string(), Value::String(run_id.to_string()));
    }
}

fn cache_lookup_status(req: &BacktestRequest, ttl_secs: u64) -> &'static str {
    if req.realtime {
        "skipped_realtime"
    } else if ttl_secs == 0 {
        "disabled"
    } else {
        "miss"
    }
}

fn trace_cache_hit(req: &BacktestRequest, run_hash: &str) {
    tracing::debug!(
        target: "pine_api::backtest",
        run_hash,
        symbol = %req.symbol,
        timeframe = %req.timeframe,
        "backtest cache hit"
    );
}

fn trace_cache_lookup(req: &BacktestRequest, run_hash: &str, cache_status: &str) {
    tracing::debug!(
        target: "pine_api::backtest",
        run_hash,
        symbol = %req.symbol,
        timeframe = %req.timeframe,
        cache_status,
        "backtest cache lookup"
    );
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::handlers::BacktestRequest;

    fn sample_request() -> BacktestRequest {
        BacktestRequest {
            client_run_id: None,
            ir_id: "ir".to_string(),
            symbol: "BTCUSDT".to_string(),
            timeframe: "1".to_string(),
            range: None,
            bars: None,
            bar_index_offset: None,
            engine: None,
            inputs: None,
            strategy_settings: None,
            execution_model: None,
            realtime: false,
            external_data: None,
            external_bars: None,
            output: None,
        }
    }

    #[test]
    fn cache_lookup_status_tracks_realtime_disabled_and_miss() {
        let mut req = sample_request();

        assert_eq!(cache_lookup_status(&req, 30), "miss");
        assert_eq!(cache_lookup_status(&req, 0), "disabled");

        req.realtime = true;
        assert_eq!(cache_lookup_status(&req, 30), "skipped_realtime");
    }

    #[test]
    fn replace_cached_run_id_preserves_cached_payload() {
        let mut cached = serde_json::json!({
            "run_id": "old",
            "run_hash": "hash",
            "metrics": { "net_profit": 1.0 }
        });

        replace_cached_run_id(&mut cached, "new");

        assert_eq!(cached["run_id"], "new");
        assert_eq!(cached["run_hash"], "hash");
        assert_eq!(cached["metrics"]["net_profit"], 1.0);
    }
}
