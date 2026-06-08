//! Backtest endpoint

use axum::{
    extract::State,
    http::{header::CONTENT_TYPE, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use std::{io::Read, sync::Arc, time::Instant};
use uuid::Uuid;

use pine_runtime::interpreter::Bar;

use super::common::{debug_log, error_response, error_response_with_code, ErrorResponse};
use crate::auth::OptionalAuthUser;
use crate::compiler_cache::ENGINE_SEMANTICS_VERSION;
use crate::config::AppConfig;
use crate::data::SymbolMetadata;
use crate::error::ApiError;
use crate::performance::{
    compile_performance_response, runtime_performance_response, PerformanceResponse,
};
use crate::runtime_provider::RuntimeDataProvider;
use crate::state::{AppState, AppStateInitOptions};
use pine_ir::{ErrorCode, ErrorMetadata, IrProgram};

mod execution;
mod support;
mod types;

pub(crate) use execution::{execute_backtest_response, FrozenExternalBarsProvider};
pub(crate) use support::{backtest_cache_key, build_run_hash, cache_backtest_response};
pub use support::{build_syminfo, json_to_ir_value};
use support::{record_elapsed_stage, round_to_mintick, trade_percent_of_notional};
pub use types::{
    BacktestCancelRequest, BacktestCancelResponse, BacktestExternalBars, BacktestOutputOptions,
    BacktestRequest, BacktestResponse, EngineCompatRequest, EngineCompatResponse, ExecutionModel,
    MetricsResponse, StrategySettingsPatch, TimeRange, TradeResponse,
};

// ============ Handlers ============

pub async fn run_backtest_worker_stdio() -> anyhow::Result<()> {
    let mut input_bytes = Vec::new();
    std::io::stdin().read_to_end(&mut input_bytes)?;
    let input: execution::CpuBacktestWorkerInput = serde_json::from_slice(&input_bytes)?;
    let config = AppConfig::from_env();
    let state =
        AppState::new_with_options(&config, AppStateInitOptions::collector_service()).await?;
    let output = match execution::run_cpu_backtest_worker(&state, input).await {
        Ok(response) => execution::CpuBacktestWorkerOutput::Ok { response },
        Err(error) => execution::CpuBacktestWorkerOutput::Err {
            status_code: error.status.as_u16(),
            message: error.message,
        },
    };
    serde_json::to_writer(std::io::stdout(), &output)?;
    Ok(())
}

/// Run backtest
pub async fn backtest(
    auth: OptionalAuthUser,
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
    let include_visuals = req
        .output
        .as_ref()
        .map(|options| options.include_visuals)
        .unwrap_or(true);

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
    record_elapsed_stage(&mut api_stages, "ir_load", stage_started);

    debug_log(&format!(
        "Program loaded: {} instructions",
        program.instructions.len()
    ));

    if program.is_library() {
        return Err(error_response(ApiError::invalid_request(
            "Pine library scripts cannot be backtested.",
        )));
    }

    if let Some(patch) = &req.strategy_settings {
        if let Some(settings) = program.metadata.strategy.as_mut() {
            patch.apply_to(settings);
        }
    }

    let stage_started = Instant::now();
    let requested_engine = req.engine.as_deref().unwrap_or("cpu").to_lowercase();
    let run_id = Uuid::new_v4().to_string();
    let run_hash = build_run_hash(&req, &program, &requested_engine);
    let cancellation_guard =
        auth.id
            .zip(req.client_run_id.clone())
            .map(|(user_id, client_run_id)| {
                state
                    .backtest_cancellations()
                    .start_user_run(user_id, client_run_id)
            });
    let cancellation = cancellation_guard.as_ref().map(|guard| guard.token());
    record_elapsed_stage(&mut api_stages, "request_prep", stage_started);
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
            tracing::debug!(
                target: "pine_api::backtest",
                run_hash = %run_hash,
                symbol = %req.symbol,
                timeframe = %req.timeframe,
                "backtest cache hit"
            );
            return Ok(([(CONTENT_TYPE, "application/json")], Json(cached)).into_response());
        }
    }
    record_elapsed_stage(&mut api_stages, "cache_lookup", stage_started);
    let cache_status = if req.realtime {
        "skipped_realtime"
    } else if backtest_cache_ttl == 0 {
        "disabled"
    } else {
        "miss"
    };
    tracing::debug!(
        target: "pine_api::backtest",
        run_hash = %run_hash,
        symbol = %req.symbol,
        timeframe = %req.timeframe,
        cache_status,
        "backtest cache lookup"
    );

    let response = execute_backtest_response(
        &state,
        &req,
        program,
        include_alerts,
        include_logs,
        include_visuals,
        None,
        run_id,
        run_hash,
        auth.id,
        cancellation,
        api_stages,
    )
    .await
    .map_err(error_response)?;
    cache_backtest_response(state.clone(), response.run_hash.clone(), response.clone());
    Ok(Json(response).into_response())
}

/// Cancel an active user backtest.
pub async fn cancel_backtest(
    auth: OptionalAuthUser,
    State(state): State<AppState>,
    Json(req): Json<BacktestCancelRequest>,
) -> Result<Json<BacktestCancelResponse>, (StatusCode, Json<ErrorResponse>)> {
    let canceled = auth
        .id
        .map(|user_id| {
            state
                .backtest_cancellations()
                .cancel_user_runs(user_id, req.client_run_id.as_deref())
        })
        .unwrap_or(0);
    Ok(Json(BacktestCancelResponse { canceled }))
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
