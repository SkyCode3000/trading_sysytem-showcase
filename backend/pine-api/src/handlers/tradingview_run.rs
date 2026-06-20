use std::process::Stdio;
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
};

use axum::{
    body::Body,
    extract::{Path as AxumPath, Query, State},
    http::{header, HeaderValue, Response, StatusCode},
    Json,
};
use chrono::Utc;
use pine_compiler::CompilerConfig;
use pine_gpu::{CudaFastGridExecution, CudaFastOptimizeConfig, CudaOptimizerSortMetric};
use pine_ir::program::PineVersion;
use pine_runtime::interpreter::Bar as RuntimeBar;
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use uuid::Uuid;

use super::backtest::{
    build_run_hash, execute_backtest_response, BacktestExecutionOptions, BacktestExternalBars,
    BacktestOutputOptions, BacktestRequest, BacktestResponse, MetricsResponse,
    StrategySettingsPatch,
};
use super::common::{error_response, ErrorResponse};
use super::compile::build_script_metadata;
use super::render::{render_chart_to_file, RenderChartRequest};
use crate::auth::AuthUser;
use crate::compiler_cache::compile_cached;
use crate::data::BarData;
use crate::error::ApiError;
use crate::events::{AppEvent, AppEventPayload};
use crate::paths::{server_data_dir, tradingview_direct_runner_dir};
use crate::repositories::script_engine_status_repo::{
    ScriptEngineStatusUpsertRequest, StrategyEngineDebugArtifactsUpsertRequest,
    StrategyEngineDebugDimensionsUpsertRequest, StrategyEngineTableParityUpsertRequest,
};
use crate::services::query::{optional_trimmed_ascii_lowercase, optional_trimmed_owned};
use crate::state::AppState;
use crate::tradingview_runner::{
    append_run_log, TradingViewRunArtifact, TradingViewRunSnapshot, TradingViewRunStartConfig,
};

const DEFAULT_RUN_SYMBOL: &str = "BINANCE:SOLUSDT";
const DEFAULT_INDICATOR_RUN_SYMBOL: &str = "BINANCE:BTCUSDT";
const DEFAULT_RUN_TIMEFRAME: &str = "1w";
const RUN_NAME: &str = "capture";

fn env_flag_disabled(name: &str) -> bool {
    matches!(
        std::env::var(name)
            .ok()
            .and_then(|value| optional_trimmed_ascii_lowercase(Some(&value))),
        Some(value) if matches!(value.as_str(), "0" | "false" | "no" | "off")
    )
}

mod artifacts;
mod capture;
mod compare;
mod local_compare;
mod snapshots;
mod types;
use artifacts::*;
use capture::{
    load_latest_golden_capture_fixture, run_tradingview_golden_fixture_replay,
    run_tradingview_strategy_capture, shutdown_tradingview_capture_runner,
};
use compare::*;
use local_compare::*;
use snapshots::*;
use types::{
    DebugDimensionCheck, ExactCompareSummary, FastCompareSummary, LocalCompareArtifacts,
    NormalizedComparePayload, NormalizedLogEntry, NormalizedMetrics, NormalizedTrade,
    StrategyDebugDimensions, TradingViewBarsCapture, TradingViewExternalBarsCapture,
    TradingViewGoldenRunReport, TradingViewGoldenTrade, TradingViewRunReportCapture,
    TradingViewScreenshotMeta,
};
pub use types::{
    TradingViewRunArtifactQuery, TradingViewRunStartRequest, TradingViewRunStatusResponse,
};

#[derive(Debug, Clone)]
pub struct TradingViewRunJobRequest {
    pub script_id: Uuid,
    pub symbol: Option<String>,
    pub timeframe: Option<String>,
    pub allow_login: bool,
    pub require_auth: bool,
    pub force_capture: bool,
    pub replay_only: bool,
    pub capture_only: bool,
    pub max_symbol_attempts: Option<usize>,
}

#[derive(Debug, Clone)]
pub enum TradingViewRunJobStartError {
    Api(ApiError),
    AlreadyActive(TradingViewRunSnapshot),
}

impl From<ApiError> for TradingViewRunJobStartError {
    fn from(error: ApiError) -> Self {
        Self::Api(error)
    }
}

pub async fn tradingview_run_status(
    auth: AuthUser,
    State(state): State<AppState>,
) -> Result<Json<TradingViewRunStatusResponse>, (StatusCode, Json<ErrorResponse>)> {
    let snapshot = state.tradingview_run().snapshot(auth.id).await;
    Ok(Json(TradingViewRunStatusResponse { snapshot }))
}

pub async fn tradingview_run_start(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<TradingViewRunStartRequest>,
) -> Result<Json<TradingViewRunStatusResponse>, (StatusCode, Json<ErrorResponse>)> {
    let script_id = Uuid::parse_str(req.script_id.trim())
        .map_err(|_| error_response(ApiError::invalid_request("Invalid script_id.")))?;
    let job_req = TradingViewRunJobRequest {
        script_id,
        symbol: req.symbol,
        timeframe: req.timeframe,
        allow_login: req.allow_login.unwrap_or(false),
        require_auth: req.require_auth.unwrap_or(true),
        force_capture: req.force_capture.unwrap_or(false),
        replay_only: false,
        capture_only: req.capture_only.unwrap_or(false),
        max_symbol_attempts: req.max_symbol_attempts,
    };

    match start_tradingview_run_job(state, auth.id, job_req).await {
        Ok(snapshot) => Ok(Json(TradingViewRunStatusResponse { snapshot })),
        Err(TradingViewRunJobStartError::Api(error)) => Err(error_response(error)),
        Err(TradingViewRunJobStartError::AlreadyActive(snapshot)) => Err((
            StatusCode::CONFLICT,
            Json(ErrorResponse {
                error: "run_already_active".to_string(),
                message: format!(
                    "TradingView run is already active for script {}.",
                    snapshot
                        .script_name
                        .unwrap_or_else(|| "unknown".to_string())
                ),
                span: None,
                trace: Vec::new(),
            }),
        )),
    }
}

pub async fn start_tradingview_run_job(
    state: AppState,
    owner_id: Uuid,
    req: TradingViewRunJobRequest,
) -> Result<TradingViewRunSnapshot, TradingViewRunJobStartError> {
    let script = state
        .script_repo()
        .get(req.script_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::invalid_request("Script not found."))?;

    if script.script.owner_id != owner_id {
        return Err(ApiError::invalid_request(
            "Only owned scripts can be executed on original TradingView.",
        )
        .into());
    }

    let requested_symbol = optional_trimmed_owned(req.symbol.as_deref());
    let default_symbol = if script.script.kind.eq_ignore_ascii_case("indicator") {
        DEFAULT_INDICATOR_RUN_SYMBOL
    } else {
        DEFAULT_RUN_SYMBOL
    };
    let symbol =
        optional_trimmed_owned(req.symbol.as_deref()).unwrap_or_else(|| default_symbol.to_string());
    let timeframe = optional_trimmed_owned(req.timeframe.as_deref())
        .unwrap_or_else(|| DEFAULT_RUN_TIMEFRAME.to_string());
    let allow_login = req.allow_login;
    let require_auth = req.require_auth;
    let force_capture = req.force_capture;
    let replay_only = req.replay_only;
    let headless = !allow_login;

    let start_config = TradingViewRunStartConfig {
        script_id: script.script.id.to_string(),
        script_name: script.script.name.clone(),
        script_kind: script.script.kind.clone(),
        symbol: symbol.clone(),
        timeframe: timeframe.clone(),
        require_auth,
        allow_login,
        headless,
    };

    let golden_fixture = if force_capture {
        None
    } else {
        load_latest_golden_capture_fixture(
            &state,
            script.script.id,
            script.version,
            requested_symbol.as_deref(),
            &timeframe,
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    };

    if replay_only && golden_fixture.is_none() {
        return Err(ApiError::invalid_request(
            "No usable stored TradingView golden fixture found for replay-only run.",
        )
        .into());
    }

    if let Some(fixture) = golden_fixture {
        let snapshot = state
            .tradingview_run()
            .start_nonexclusive(
                owner_id,
                start_config,
                "Stored TradingView golden fixture replay queued; no TradingView request will be made.",
            )
            .await;
        emit_run_snapshot_if_visible(&state, owner_id, snapshot.clone()).await;

        tokio::spawn(run_tradingview_golden_fixture_replay(
            state.clone(),
            owner_id,
            snapshot.session_id.clone(),
            script.script.id,
            script.script.name.clone(),
            script.code,
            fixture,
        ));
        Ok(snapshot)
    } else {
        let (snapshot, stop_rx) = state
            .tradingview_run()
            .try_start(owner_id, start_config)
            .await
            .map_err(TradingViewRunJobStartError::AlreadyActive)?;

        emit_run_snapshot(&state, owner_id, snapshot.clone());
        let session_id = snapshot.session_id.clone();
        tokio::spawn(run_tradingview_strategy_capture(
            state.clone(),
            owner_id,
            session_id,
            script.script.id,
            script.version,
            script.script.name.clone(),
            script.script.kind.clone(),
            script.code,
            symbol,
            timeframe,
            require_auth,
            allow_login,
            headless,
            stop_rx,
            req.max_symbol_attempts,
            req.capture_only,
        ));
        Ok(snapshot)
    }
}

pub async fn shutdown_tradingview_direct_runner() {
    shutdown_tradingview_capture_runner().await;
}

pub async fn tradingview_run_stop(
    auth: AuthUser,
    State(state): State<AppState>,
) -> Result<Json<TradingViewRunStatusResponse>, (StatusCode, Json<ErrorResponse>)> {
    let snapshot = state.tradingview_run().request_stop(auth.id).await;
    emit_run_snapshot(&state, auth.id, snapshot.clone());
    Ok(Json(TradingViewRunStatusResponse { snapshot }))
}

pub async fn download_tradingview_run_artifact(
    auth: AuthUser,
    State(state): State<AppState>,
    AxumPath(kind): AxumPath<String>,
    Query(query): Query<TradingViewRunArtifactQuery>,
) -> Result<Response<Body>, (StatusCode, Json<ErrorResponse>)> {
    let snapshot = state.tradingview_run().snapshot(auth.id).await;
    if let Some(requested_session_id) = query.session_id.as_deref() {
        if snapshot.session_id != requested_session_id {
            return Err(error_response(ApiError::invalid_request(
                "TradingView run artifact belongs to a different session.",
            )));
        }
    }

    let artifact = snapshot
        .artifacts
        .iter()
        .find(|artifact| artifact.kind == kind)
        .cloned()
        .ok_or_else(|| {
            error_response(ApiError::invalid_request(
                "TradingView run artifact not found.",
            ))
        })?;

    let bytes = tokio::fs::read(&artifact.path)
        .await
        .map_err(|error| error_response(ApiError::internal(error.to_string())))?;

    let content_type = HeaderValue::from_str(&artifact.content_type)
        .map_err(|error| error_response(ApiError::internal(error.to_string())))?;
    let disposition =
        HeaderValue::from_str(&format!("attachment; filename=\"{}\"", artifact.file_name))
            .map_err(|error| error_response(ApiError::internal(error.to_string())))?;

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, content_type)
        .header(header::CONTENT_DISPOSITION, disposition)
        .body(Body::from(bytes))
        .map_err(|error| error_response(ApiError::internal(error.to_string())))
}

#[cfg(test)]
mod tests;
