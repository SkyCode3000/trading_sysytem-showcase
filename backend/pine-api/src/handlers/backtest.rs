//! Backtest endpoint

use axum::{
    extract::State,
    http::{header::CONTENT_TYPE, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use std::{io::Read, time::Instant};

use pine_runtime::interpreter::Bar;

use super::common::{debug_log, error_response, ErrorResponse};
use crate::auth::OptionalAuthUser;
use crate::compiler_cache::ENGINE_SEMANTICS_VERSION;
use crate::config::AppConfig;
use crate::data::SymbolMetadata;
use crate::error::ApiError;
use crate::performance::{
    compile_performance_response, runtime_performance_response, PerformanceResponse,
};
use crate::services::backtest::{
    cancel_backtest as cancel_backtest_service, check_engine_compat,
    run_backtest as run_backtest_service, BacktestRunOutcome,
};
use crate::state::{AppState, AppStateInitOptions};
use pine_ir::IrProgram;

mod execution;
mod support;
mod types;

pub(crate) use execution::{
    execute_backtest_response, BacktestExecutionOptions, BacktestRunIdentity,
    FrozenExternalBarsProvider,
};
pub(crate) use support::{backtest_cache_key, build_run_hash, cache_backtest_response};
pub use support::{build_syminfo, json_to_ir_value};
use support::{record_elapsed_stage, round_to_mintick, trade_percent_of_notional};
pub(crate) use types::BacktestOutputSelection;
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

    let outcome = run_backtest_service(&state, auth.id, req)
        .await
        .map_err(error_response)?;
    match outcome {
        BacktestRunOutcome::Cached(cached) => {
            Ok(([(CONTENT_TYPE, "application/json")], Json(cached)).into_response())
        }
        BacktestRunOutcome::Executed(response) => Ok(Json(response).into_response()),
    }
}

/// Cancel an active user backtest.
pub async fn cancel_backtest(
    auth: OptionalAuthUser,
    State(state): State<AppState>,
    Json(req): Json<BacktestCancelRequest>,
) -> Result<Json<BacktestCancelResponse>, (StatusCode, Json<ErrorResponse>)> {
    Ok(Json(cancel_backtest_service(&state, auth.id, req)))
}

/// Check whether a given IR can run on a selected engine
pub async fn engine_compat(
    State(state): State<AppState>,
    Json(req): Json<EngineCompatRequest>,
) -> Result<Json<EngineCompatResponse>, (StatusCode, Json<ErrorResponse>)> {
    check_engine_compat(&state, req)
        .await
        .map(Json)
        .map_err(error_response)
}
