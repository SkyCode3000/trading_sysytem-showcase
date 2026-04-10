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
    build_run_hash, execute_backtest_response, BacktestOutputOptions, BacktestRequest,
    BacktestResponse, MetricsResponse,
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
use crate::repositories::strategy_engine_status_repo::{
    StrategyEngineDebugArtifactsUpsertRequest, StrategyEngineDebugDimensionsUpsertRequest,
};
use crate::state::AppState;
use crate::tradingview_runner::{
    append_run_log, TradingViewRunArtifact, TradingViewRunSnapshot, TradingViewRunStartConfig,
};

const DEFAULT_RUN_SYMBOL: &str = "BINANCE:SOLUSDT";
const DEFAULT_RUN_TIMEFRAME: &str = "1m";
const RUN_NAME: &str = "capture";

fn env_flag_enabled(name: &str) -> bool {
    matches!(
        std::env::var(name)
            .ok()
            .as_deref()
            .map(|value| value.trim().to_ascii_lowercase()),
        Some(value) if matches!(value.as_str(), "1" | "true" | "yes" | "on")
    )
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TradingViewBarsCapture {
    bars: Vec<TradingViewCaptureBar>,
}

#[derive(Debug, Deserialize)]
struct TradingViewCaptureBar {
    time: i64,
    o: f64,
    h: f64,
    l: f64,
    c: f64,
    v: Option<f64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TradingViewRunReportCapture {
    screenshot_meta: Option<TradingViewScreenshotMeta>,
}

#[derive(Debug, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TradingViewScreenshotMeta {
    width: Option<u32>,
    height: Option<u32>,
    left_axis_width: Option<u32>,
    right_axis_width: Option<u32>,
    time_axis_height: Option<u32>,
    main_pane_height: Option<u32>,
    indicator_pane_height: Option<u32>,
    mask_rects: Option<Vec<TradingViewMaskRect>>,
    visible_bar_range: Option<TradingViewVisibleBarRange>,
    bar_spacing: Option<f64>,
    right_offset: Option<f64>,
    first_loaded_bar_index: Option<i64>,
    last_loaded_bar_index: Option<i64>,
}

#[derive(Debug, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TradingViewVisibleBarRange {
    first_bar: f64,
    last_bar: f64,
}

#[derive(Debug, Deserialize, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct TradingViewMaskRect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

struct LocalCompareArtifacts {
    report_path: PathBuf,
    screenshot_path: PathBuf,
    debug_dimensions: StrategyDebugDimensions,
}

#[derive(Debug, Clone, Default)]
struct StrategyDebugDimensions {
    tv_parity: DebugDimensionCheck,
    cpu_gpu_exact_parity: DebugDimensionCheck,
    cpu_gpu_fast_parity: DebugDimensionCheck,
    performance: DebugDimensionCheck,
    cpu_runtime_ms: Option<f64>,
    gpu_exact_runtime_ms: Option<f64>,
    gpu_fast_runtime_ms: Option<f64>,
}

#[derive(Debug, Clone)]
struct FastCompareSummary {
    payload: NormalizedComparePayload,
    runtime_ms: Option<f64>,
    effective_engine: String,
    engine_used: String,
    engine_attempted: Option<String>,
    fallback_reason: Option<String>,
    metadata: Value,
}

#[derive(Debug, Clone, Default)]
struct DebugDimensionCheck {
    status: Option<String>,
    summary: Option<String>,
    message: Option<String>,
    target: Option<String>,
    checked_at: Option<chrono::DateTime<Utc>>,
    metrics: Option<Value>,
}

#[derive(Debug, Deserialize)]
struct TradingViewGoldenRunReport {
    store: Option<TradingViewGoldenStore>,
}

#[derive(Debug, Deserialize)]
struct TradingViewGoldenStore {
    strategy: Option<TradingViewGoldenStrategy>,
}

#[derive(Debug, Deserialize)]
struct TradingViewGoldenStrategy {
    performance: Option<TradingViewGoldenPerformance>,
    trades: Option<Vec<TradingViewGoldenTrade>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TradingViewGoldenPerformance {
    all: Option<TradingViewGoldenPerformanceAll>,
    sharpe_ratio: Option<f64>,
    max_strategy_draw_down: Option<f64>,
    max_strategy_draw_down_percent: Option<f64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TradingViewGoldenPerformanceAll {
    net_profit: Option<f64>,
    net_profit_percent: Option<f64>,
    gross_profit: Option<f64>,
    gross_loss: Option<f64>,
    total_trades: Option<usize>,
    number_of_wining_trades: Option<usize>,
    number_of_losing_trades: Option<usize>,
    percent_profitable: Option<f64>,
    profit_factor: Option<f64>,
}

#[derive(Debug, Deserialize)]
struct TradingViewGoldenTrade {
    #[serde(rename = "e")]
    entry: Option<TradingViewGoldenOrderPoint>,
    #[serde(rename = "x")]
    exit: Option<TradingViewGoldenOrderPoint>,
    #[serde(rename = "q")]
    qty: Option<f64>,
    #[serde(rename = "tp")]
    pnl: Option<TradingViewGoldenNumeric>,
    #[serde(rename = "dd")]
    max_drawdown: Option<TradingViewGoldenNumeric>,
    #[serde(rename = "rn")]
    max_runup: Option<TradingViewGoldenNumeric>,
}

#[derive(Debug, Deserialize)]
struct TradingViewGoldenOrderPoint {
    c: Option<String>,
    p: Option<f64>,
    tm: Option<i64>,
    tp: Option<String>,
}

#[derive(Debug, Deserialize)]
struct TradingViewGoldenNumeric {
    v: Option<f64>,
}

#[derive(Debug, Clone, serde::Serialize)]
struct NormalizedMetrics {
    net_profit: Option<f64>,
    net_profit_percent: Option<f64>,
    gross_profit: Option<f64>,
    gross_loss: Option<f64>,
    total_trades: Option<usize>,
    winning_trades: Option<usize>,
    losing_trades: Option<usize>,
    win_rate: Option<f64>,
    profit_factor: Option<f64>,
    max_drawdown: Option<f64>,
    max_drawdown_percent: Option<f64>,
    sharpe_ratio: Option<f64>,
}

#[derive(Debug, Clone, serde::Serialize)]
struct NormalizedTrade {
    direction: Option<String>,
    entry_time: Option<i64>,
    entry_price: Option<f64>,
    exit_time: Option<i64>,
    exit_price: Option<f64>,
    qty: Option<f64>,
    pnl: Option<f64>,
    max_drawdown: Option<f64>,
    max_runup: Option<f64>,
}

#[derive(Debug, Clone)]
struct NormalizedComparePayload {
    metrics: Option<NormalizedMetrics>,
    trades: Vec<NormalizedTrade>,
    equity_curve: Option<Vec<f64>>,
}

#[derive(Debug, serde::Deserialize)]
pub struct TradingViewRunStartRequest {
    pub strategy_id: String,
    pub symbol: Option<String>,
    pub timeframe: Option<String>,
    pub allow_login: Option<bool>,
    pub require_auth: Option<bool>,
}

#[derive(Debug, serde::Deserialize)]
pub struct TradingViewRunArtifactQuery {
    pub session_id: Option<String>,
}

#[derive(Debug, serde::Serialize)]
pub struct TradingViewRunStatusResponse {
    pub snapshot: TradingViewRunSnapshot,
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
    let strategy_id = Uuid::parse_str(req.strategy_id.trim())
        .map_err(|_| error_response(ApiError::invalid_request("Invalid strategy_id.")))?;
    let strategy = state
        .strategy_repo()
        .get(strategy_id)
        .await
        .map_err(|error| error_response(ApiError::internal(error.to_string())))?
        .ok_or_else(|| error_response(ApiError::invalid_request("Strategy not found.")))?;

    if strategy.strategy.owner_id != auth.id {
        return Err(error_response(ApiError::invalid_request(
            "Only owned strategies can be executed on original TradingView.",
        )));
    }

    let symbol = req
        .symbol
        .unwrap_or_else(|| DEFAULT_RUN_SYMBOL.to_string())
        .trim()
        .to_string();
    let timeframe = req
        .timeframe
        .unwrap_or_else(|| DEFAULT_RUN_TIMEFRAME.to_string())
        .trim()
        .to_string();
    let allow_login = req.allow_login.unwrap_or(false);
    let require_auth = req.require_auth.unwrap_or(true);
    let headless = !allow_login;

    let (snapshot, stop_rx) = state
        .tradingview_run()
        .try_start(
            auth.id,
            TradingViewRunStartConfig {
                strategy_id: strategy.strategy.id.to_string(),
                strategy_name: strategy.strategy.name.clone(),
                strategy_kind: strategy.strategy.kind.clone(),
                symbol: symbol.clone(),
                timeframe: timeframe.clone(),
                require_auth,
                allow_login,
                headless,
            },
        )
        .await
        .map_err(|snapshot| {
            (
                StatusCode::CONFLICT,
                Json(ErrorResponse {
                    error: "run_already_active".to_string(),
                    message: format!(
                        "TradingView run is already active for strategy {}.",
                        snapshot
                            .strategy_name
                            .unwrap_or_else(|| "unknown".to_string())
                    ),
                    span: None,
                    trace: Vec::new(),
                }),
            )
        })?;

    emit_run_snapshot(&state, auth.id, snapshot.clone());

    let session_id = snapshot.session_id.clone();
    let owner_id = auth.id;
    tokio::spawn(run_tradingview_strategy_capture(
        state.clone(),
        owner_id,
        session_id,
        strategy.strategy.id,
        strategy.strategy.name.clone(),
        strategy.code,
        symbol,
        timeframe,
        require_auth,
        allow_login,
        headless,
        stop_rx,
    ));

    Ok(Json(TradingViewRunStatusResponse { snapshot }))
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

async fn run_tradingview_strategy_capture(
    state: AppState,
    owner_id: Uuid,
    session_id: String,
    strategy_id: Uuid,
    strategy_name: String,
    strategy_code: String,
    symbol: String,
    timeframe: String,
    require_auth: bool,
    allow_login: bool,
    headless: bool,
    mut stop_rx: tokio::sync::watch::Receiver<bool>,
) {
    let runner_dir = match tradingview_direct_runner_dir() {
        Some(path) if path.is_dir() => path,
        _ => {
            finish_run(
                &state,
                owner_id,
                &session_id,
                "failed",
                Some("TradingView runner directory is missing."),
                Some("TradingView runner directory is missing.".to_string()),
            )
            .await;
            return;
        }
    };

    let run_dir = server_data_dir()
        .join("tradingview-runs")
        .join(owner_id.to_string())
        .join(&session_id);
    let output_dir = run_dir.join("output");
    let script_path = run_dir.join(format!("{}_source.pine", strategy_id));

    update_run_snapshot(&state, owner_id, &session_id, |snapshot| {
        snapshot.stage = "preparing_source".to_string();
        snapshot.output_dir = Some(output_dir.display().to_string());
        append_run_log(
            snapshot,
            "info",
            format!("Preparing TradingView capture for {strategy_name}."),
        );
    })
    .await;

    if let Err(error) = tokio::fs::create_dir_all(&output_dir).await {
        finish_run(
            &state,
            owner_id,
            &session_id,
            "failed",
            Some("Failed to prepare TradingView run workspace."),
            Some(error.to_string()),
        )
        .await;
        return;
    }

    if let Err(error) = tokio::fs::write(&script_path, &strategy_code).await {
        finish_run(
            &state,
            owner_id,
            &session_id,
            "failed",
            Some("Failed to write Pine source for TradingView run."),
            Some(error.to_string()),
        )
        .await;
        return;
    }

    update_run_snapshot(&state, owner_id, &session_id, |snapshot| {
        snapshot.stage = "launching_runner".to_string();
        append_run_log(
            snapshot,
            "info",
            format!("Launching tv-direct-runner for {symbol} {timeframe}."),
        );
    })
    .await;

    let runner_script = runner_dir.join("src").join("direct-run.mjs");
    let node_cmd = std::env::var("PINE_TV_RUNNER_NODE").unwrap_or_else(|_| "node".to_string());
    let export_logs = env_flag_enabled("PINE_TV_RUNNER_EXPORT_LOGS");

    let mut command = Command::new(node_cmd);
    command
        .current_dir(&runner_dir)
        .arg(&runner_script)
        .arg("--script")
        .arg(&script_path)
        .arg("--symbol")
        .arg(&symbol)
        .arg("--timeframe")
        .arg(&timeframe)
        .arg("--transport")
        .arg("ui")
        .arg("--capture-network")
        .arg("false")
        .arg("--xlsx")
        .arg("true")
        .arg("--logs")
        .arg(if export_logs { "true" } else { "false" })
        .arg("--exports-only")
        .arg("true")
        .arg("--screenshot")
        .arg("true")
        .arg("--require-auth")
        .arg(if require_auth { "true" } else { "false" })
        .arg("--login")
        .arg(if allow_login { "true" } else { "false" })
        .arg("--headless")
        .arg(if headless { "true" } else { "false" })
        .arg("--out")
        .arg(&output_dir)
        .arg("--name")
        .arg(RUN_NAME)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) => {
            finish_run(
                &state,
                owner_id,
                &session_id,
                "failed",
                Some("Failed to start tv-direct-runner."),
                Some(error.to_string()),
            )
            .await;
            return;
        }
    };

    update_run_snapshot(&state, owner_id, &session_id, |snapshot| {
        snapshot.stage = "running_runner".to_string();
        append_run_log(snapshot, "info", "tv-direct-runner started.");
    })
    .await;

    let stdout_task = child.stdout.take().map(|stdout| {
        tokio::spawn(read_process_stream(
            state.clone(),
            owner_id,
            session_id.clone(),
            "info",
            stdout,
        ))
    });
    let stderr_task = child.stderr.take().map(|stderr| {
        tokio::spawn(read_process_stream(
            state.clone(),
            owner_id,
            session_id.clone(),
            "error",
            stderr,
        ))
    });

    enum RunOutcome {
        Exited(std::process::ExitStatus),
        Stopped(Option<std::process::ExitStatus>),
        Failed(String),
    }

    let outcome = tokio::select! {
        status = child.wait() => match status {
            Ok(status) => RunOutcome::Exited(status),
            Err(error) => RunOutcome::Failed(error.to_string()),
        },
        changed = stop_rx.changed() => {
            if changed.is_ok() && *stop_rx.borrow() {
                let _ = child.kill().await;
                let status = child.wait().await.ok();
                RunOutcome::Stopped(status)
            } else {
                RunOutcome::Failed("TradingView stop channel closed unexpectedly.".to_string())
            }
        }
    };

    if let Some(task) = stdout_task {
        let _ = task.await;
    }
    if let Some(task) = stderr_task {
        let _ = task.await;
    }

    let predicted_report = output_dir.join(format!("{RUN_NAME}.json"));
    let predicted_bars = output_dir.join(format!("{RUN_NAME}_bars.json"));
    let predicted_logs = output_dir.join(format!("{RUN_NAME}_logs.csv"));
    let predicted_trades = output_dir.join(format!("{RUN_NAME}_trades.xlsx"));
    let predicted_screenshot = output_dir.join(format!("{RUN_NAME}.png"));
    let predicted_local_report = output_dir.join(format!("{RUN_NAME}_local.json"));
    let predicted_local_screenshot = output_dir.join(format!("{RUN_NAME}_local.png"));

    match outcome {
        RunOutcome::Stopped(status) => {
            update_run_snapshot(&state, owner_id, &session_id, |snapshot| {
                snapshot.exit_code = status.and_then(|value| value.code());
                assign_artifacts(
                    snapshot,
                    &session_id,
                    &predicted_report,
                    &predicted_bars,
                    &predicted_logs,
                    &predicted_trades,
                    &predicted_screenshot,
                    &predicted_local_report,
                    &predicted_local_screenshot,
                );
            })
            .await;
            finish_run(
                &state,
                owner_id,
                &session_id,
                "stopped",
                Some("TradingView run stopped."),
                None,
            )
            .await;
        }
        RunOutcome::Failed(error) => {
            finish_run(
                &state,
                owner_id,
                &session_id,
                "failed",
                Some("TradingView run failed."),
                Some(error),
            )
            .await;
        }
        RunOutcome::Exited(status) => {
            update_run_snapshot(&state, owner_id, &session_id, |snapshot| {
                snapshot.stage = "collecting_artifacts".to_string();
                snapshot.exit_code = status.code();
                assign_artifacts(
                    snapshot,
                    &session_id,
                    &predicted_report,
                    &predicted_bars,
                    &predicted_logs,
                    &predicted_trades,
                    &predicted_screenshot,
                    &predicted_local_report,
                    &predicted_local_screenshot,
                );
            })
            .await;

            if status.success() {
                update_run_snapshot(&state, owner_id, &session_id, |snapshot| {
                    snapshot.stage = "rendering_local_compare".to_string();
                    append_run_log(
                        snapshot,
                        "info",
                        "Replaying captured TradingView bars through the local engine.",
                    );
                })
                .await;

                match capture_local_compare_artifacts(
                    &state,
                    &strategy_code,
                    &script_path,
                    &predicted_report,
                    &symbol,
                    &timeframe,
                    &predicted_bars,
                    &predicted_screenshot,
                    &output_dir,
                )
                .await
                {
                    Ok(local) => {
                        if let Err(error) = persist_strategy_debug_dimensions(
                            &state,
                            strategy_id,
                            &session_id,
                            &local.debug_dimensions,
                            &predicted_report,
                            &local.report_path,
                            &predicted_bars,
                            &predicted_logs,
                            &predicted_trades,
                            &predicted_screenshot,
                            &local.screenshot_path,
                        )
                        .await
                        {
                            update_run_snapshot(&state, owner_id, &session_id, |snapshot| {
                                append_run_log(
                                    snapshot,
                                    "warning",
                                    format!(
                                        "Failed to persist debug dimensions after TradingView compare: {error}"
                                    ),
                                );
                            })
                            .await;
                        }
                        update_run_snapshot(&state, owner_id, &session_id, |snapshot| {
                            snapshot.stage = "finalizing_compare_artifacts".to_string();
                            assign_artifacts(
                                snapshot,
                                &session_id,
                                &predicted_report,
                                &predicted_bars,
                                &predicted_logs,
                                &predicted_trades,
                                &predicted_screenshot,
                                &local.report_path,
                                &local.screenshot_path,
                            );
                            append_run_log(
                                snapshot,
                                "info",
                                "Local compare screenshot captured successfully.",
                            );
                            if let Some(summary) =
                                local.debug_dimensions.tv_parity.summary.as_deref()
                            {
                                append_run_log(
                                    snapshot,
                                    "info",
                                    format!("Golden/CPU parity: {summary}"),
                                );
                            }
                            if let Some(summary) = local
                                .debug_dimensions
                                .cpu_gpu_exact_parity
                                .summary
                                .as_deref()
                            {
                                append_run_log(
                                    snapshot,
                                    "info",
                                    format!("CPU/GPU exact parity: {summary}"),
                                );
                            }
                            if let Some(summary) = local
                                .debug_dimensions
                                .cpu_gpu_fast_parity
                                .summary
                                .as_deref()
                            {
                                append_run_log(
                                    snapshot,
                                    "info",
                                    format!("CPU/Fast GPU parity: {summary}"),
                                );
                            }
                            if let Some(summary) =
                                local.debug_dimensions.performance.summary.as_deref()
                            {
                                append_run_log(snapshot, "info", format!("Performance: {summary}"));
                            }
                        })
                        .await;
                        finish_run(
                            &state,
                            owner_id,
                            &session_id,
                            "completed",
                            Some("TradingView capture completed."),
                            None,
                        )
                        .await;
                    }
                    Err(error) => {
                        update_run_snapshot(&state, owner_id, &session_id, |snapshot| {
                            assign_artifacts(
                                snapshot,
                                &session_id,
                                &predicted_report,
                                &predicted_bars,
                                &predicted_logs,
                                &predicted_trades,
                                &predicted_screenshot,
                                &predicted_local_report,
                                &predicted_local_screenshot,
                            );
                        })
                        .await;
                        finish_run(
                            &state,
                            owner_id,
                            &session_id,
                            "failed",
                            Some(
                                "TradingView capture finished, but local compare rendering failed.",
                            ),
                            Some(error),
                        )
                        .await;
                    }
                }
            } else {
                finish_run(
                    &state,
                    owner_id,
                    &session_id,
                    "failed",
                    Some("tv-direct-runner exited with a non-zero status."),
                    Some(format!("tv-direct-runner exited with status {status}")),
                )
                .await;
            }
        }
    }
}

async fn read_process_stream<T>(
    state: AppState,
    owner_id: Uuid,
    session_id: String,
    level: &'static str,
    stream: T,
) where
    T: tokio::io::AsyncRead + Unpin,
{
    let mut lines = BufReader::new(stream).lines();
    loop {
        match lines.next_line().await {
            Ok(Some(line)) => {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                update_run_snapshot(&state, owner_id, &session_id, |snapshot| {
                    append_run_log(snapshot, level, trimmed.to_string());
                })
                .await;
            }
            Ok(None) => break,
            Err(error) => {
                update_run_snapshot(&state, owner_id, &session_id, |snapshot| {
                    append_run_log(
                        snapshot,
                        "error",
                        format!("Failed to read runner output: {error}"),
                    );
                })
                .await;
                break;
            }
        }
    }
}

fn assign_artifacts(
    snapshot: &mut TradingViewRunSnapshot,
    session_id: &str,
    report_path: &Path,
    bars_path: &Path,
    logs_path: &Path,
    trades_path: &Path,
    screenshot_path: &Path,
    local_report_path: &Path,
    local_screenshot_path: &Path,
) {
    snapshot.report_path = path_if_exists(report_path);
    snapshot.local_report_path = path_if_exists(local_report_path);
    snapshot.bars_json_path = path_if_exists(bars_path);
    snapshot.logs_csv_path = path_if_exists(logs_path);
    snapshot.trades_xlsx_path = path_if_exists(trades_path);
    snapshot.screenshot_path = path_if_exists(screenshot_path);
    snapshot.golden_screenshot_path = snapshot.screenshot_path.clone();
    snapshot.local_screenshot_path = path_if_exists(local_screenshot_path);

    let mut artifacts = Vec::new();
    if let Some(artifact) = build_artifact("report", "application/json", report_path, session_id) {
        artifacts.push(artifact);
    }
    if let Some(artifact) = build_artifact(
        "local_report",
        "application/json",
        local_report_path,
        session_id,
    ) {
        artifacts.push(artifact);
    }
    if let Some(artifact) = build_artifact("bars", "application/json", bars_path, session_id) {
        artifacts.push(artifact);
    }
    if let Some(artifact) = build_artifact("logs", "text/csv", logs_path, session_id) {
        artifacts.push(artifact);
    }
    if let Some(artifact) = build_artifact(
        "trades",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        trades_path,
        session_id,
    ) {
        artifacts.push(artifact);
    }
    if let Some(artifact) = build_artifact("screenshot", "image/png", screenshot_path, session_id) {
        artifacts.push(artifact);
    }
    if let Some(artifact) = build_artifact(
        "local_screenshot",
        "image/png",
        local_screenshot_path,
        session_id,
    ) {
        artifacts.push(artifact);
    }
    snapshot.artifacts = artifacts;
}

fn build_artifact(
    kind: &str,
    content_type: &str,
    path: &Path,
    session_id: &str,
) -> Option<TradingViewRunArtifact> {
    let metadata = std::fs::metadata(path).ok()?;
    Some(TradingViewRunArtifact {
        kind: kind.to_string(),
        file_name: path.file_name()?.to_string_lossy().to_string(),
        path: path.display().to_string(),
        download_url: format!("/v1/tradingview/run/artifacts/{kind}?session_id={session_id}"),
        content_type: content_type.to_string(),
        size_bytes: metadata.len(),
    })
}

fn path_if_exists(path: &Path) -> Option<String> {
    path.exists().then(|| path.display().to_string())
}

fn detect_pine_version(code: &str) -> PineVersion {
    for raw_line in code.lines().take(8) {
        let trimmed = raw_line
            .trim_start_matches('\u{feff}')
            .trim()
            .to_ascii_lowercase();
        let Some(rest) = trimmed.strip_prefix("//@version=") else {
            continue;
        };
        let digits: String = rest.chars().take_while(|ch| ch.is_ascii_digit()).collect();
        return match digits.as_str() {
            "2" => PineVersion::V2,
            "3" => PineVersion::V3,
            "4" => PineVersion::V4,
            "5" => PineVersion::V5,
            "6" => PineVersion::V6,
            _ => PineVersion::V1,
        };
    }
    PineVersion::V1
}

fn normalize_tv_timestamp_ms(value: i64) -> i64 {
    if value.abs() < 1_000_000_000_000 {
        value.saturating_mul(1000)
    } else {
        value
    }
}

async fn load_captured_bars(path: &Path) -> Result<Vec<BarData>, String> {
    let raw = tokio::fs::read_to_string(path)
        .await
        .map_err(|error| format!("Failed to read captured TradingView bars: {error}"))?;
    let capture: TradingViewBarsCapture = serde_json::from_str(&raw)
        .map_err(|error| format!("Failed to parse captured TradingView bars: {error}"))?;
    let bars = capture
        .bars
        .into_iter()
        .map(|bar| BarData {
            time: normalize_tv_timestamp_ms(bar.time),
            open: bar.o,
            high: bar.h,
            low: bar.l,
            close: bar.c,
            volume: bar.v.unwrap_or(0.0),
        })
        .collect::<Vec<_>>();
    if bars.is_empty() {
        return Err("Captured TradingView bars file is empty.".to_string());
    }
    Ok(bars)
}

fn read_png_dimensions(path: &Path) -> Result<(u32, u32), String> {
    let bytes = std::fs::read(path).map_err(|error| {
        format!(
            "Failed to read screenshot dimensions from {}: {error}",
            path.display()
        )
    })?;
    if bytes.len() < 24 {
        return Err(format!(
            "Screenshot {} is too small to be a valid PNG.",
            path.display()
        ));
    }
    const PNG_SIGNATURE: &[u8; 8] = b"\x89PNG\r\n\x1a\n";
    if &bytes[0..8] != PNG_SIGNATURE {
        return Err(format!("Screenshot {} is not a PNG file.", path.display()));
    }
    let width = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
    let height = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
    if width == 0 || height == 0 {
        return Err(format!(
            "Screenshot {} has invalid dimensions.",
            path.display()
        ));
    }
    Ok((width, height))
}

async fn load_tv_screenshot_meta(path: &Path) -> Result<Option<TradingViewScreenshotMeta>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let raw = tokio::fs::read_to_string(path)
        .await
        .map_err(|error| format!("Failed to read TradingView run report: {error}"))?;
    let report: TradingViewRunReportCapture = serde_json::from_str(&raw)
        .map_err(|error| format!("Failed to parse TradingView run report: {error}"))?;
    Ok(report.screenshot_meta)
}

fn build_debug_check(
    status: &str,
    summary: impl Into<String>,
    message: Option<String>,
    target: Option<&str>,
    checked_at: chrono::DateTime<Utc>,
    metrics: Option<Value>,
) -> DebugDimensionCheck {
    DebugDimensionCheck {
        status: Some(status.to_string()),
        summary: Some(summary.into()),
        message,
        target: target.map(str::to_string),
        checked_at: Some(checked_at),
        metrics,
    }
}

fn runtime_total_ms(response: &BacktestResponse) -> Option<f64> {
    response
        .performance
        .as_ref()?
        .runtime
        .as_ref()
        .map(|runtime| runtime.total_ms)
}

fn fast_execution_total_ms(metadata: &pine_gpu::CudaFastExecutionMetadata) -> f64 {
    metadata.prepare_program.as_secs_f64() * 1000.0
        + metadata.flatten_params.as_secs_f64() * 1000.0
        + metadata.kernel_total.as_secs_f64() * 1000.0
        + metadata.shortlist_host.as_secs_f64() * 1000.0
}

fn normalize_metrics(metrics: Option<&MetricsResponse>) -> Option<NormalizedMetrics> {
    metrics.map(|metrics| NormalizedMetrics {
        net_profit: Some(metrics.net_profit),
        net_profit_percent: Some(metrics.net_profit_percent),
        gross_profit: Some(metrics.gross_profit),
        gross_loss: Some(metrics.gross_loss),
        total_trades: Some(metrics.total_trades),
        winning_trades: Some(metrics.winning_trades),
        losing_trades: Some(metrics.losing_trades),
        win_rate: Some(metrics.win_rate),
        profit_factor: Some(metrics.profit_factor),
        max_drawdown: Some(metrics.max_drawdown),
        max_drawdown_percent: Some(metrics.max_drawdown_percent),
        sharpe_ratio: Some(metrics.sharpe_ratio),
    })
}

fn metrics_have_comparable_values(metrics: Option<&NormalizedMetrics>) -> bool {
    let Some(metrics) = metrics else {
        return false;
    };
    [
        metrics.net_profit.is_some(),
        metrics.net_profit_percent.is_some(),
        metrics.gross_profit.is_some(),
        metrics.gross_loss.is_some(),
        metrics.total_trades.is_some(),
        metrics.winning_trades.is_some(),
        metrics.losing_trades.is_some(),
        metrics.win_rate.is_some(),
        metrics.profit_factor.is_some(),
        metrics.max_drawdown.is_some(),
        metrics.max_drawdown_percent.is_some(),
        metrics.sharpe_ratio.is_some(),
    ]
    .into_iter()
    .any(|value| value)
}

fn normalize_trade_direction(value: Option<&str>) -> Option<String> {
    let raw = value?.trim().to_ascii_lowercase();
    if raw.is_empty() {
        return None;
    }
    if raw.contains("short") || raw == "se" || raw == "sx" {
        return Some("short".to_string());
    }
    if raw.contains("long") || raw == "le" || raw == "lx" {
        return Some("long".to_string());
    }
    Some(raw)
}

fn normalize_backtest_payload(response: &BacktestResponse) -> NormalizedComparePayload {
    NormalizedComparePayload {
        metrics: normalize_metrics(response.metrics.as_ref()),
        trades: response
            .trades
            .iter()
            .map(|trade| NormalizedTrade {
                direction: normalize_trade_direction(Some(&trade.direction)),
                entry_time: Some(trade.entry_time),
                entry_price: Some(trade.entry_price),
                exit_time: Some(trade.exit_time),
                exit_price: Some(trade.exit_price),
                qty: Some(trade.qty),
                pnl: Some(trade.pnl),
                max_drawdown: Some(trade.max_drawdown),
                max_runup: Some(trade.max_runup),
            })
            .collect(),
        equity_curve: Some(response.equity_curve.clone()),
    }
}

fn normalize_grid_result_payload(result: &pine_gpu::CudaGridResult) -> NormalizedComparePayload {
    NormalizedComparePayload {
        metrics: Some(NormalizedMetrics {
            net_profit: Some(result.net_profit),
            net_profit_percent: Some(result.total_return_pct),
            gross_profit: None,
            gross_loss: None,
            total_trades: Some(result.num_trades),
            winning_trades: None,
            losing_trades: None,
            win_rate: Some(result.win_rate),
            profit_factor: Some(result.profit_factor),
            max_drawdown: None,
            max_drawdown_percent: Some(result.max_drawdown_pct),
            sharpe_ratio: Some(result.sharpe_ratio),
        }),
        trades: Vec::new(),
        equity_curve: None,
    }
}

fn metrics_only_payload(payload: &NormalizedComparePayload) -> NormalizedComparePayload {
    NormalizedComparePayload {
        metrics: payload.metrics.clone(),
        trades: Vec::new(),
        equity_curve: None,
    }
}

async fn load_tv_compare_payload(path: &Path) -> Result<NormalizedComparePayload, String> {
    let raw = tokio::fs::read_to_string(path)
        .await
        .map_err(|error| format!("Failed to read TradingView golden report: {error}"))?;
    let report: TradingViewGoldenRunReport = serde_json::from_str(&raw)
        .map_err(|error| format!("Failed to parse TradingView golden report: {error}"))?;

    let strategy = report
        .store
        .and_then(|store| store.strategy)
        .ok_or_else(|| "TradingView golden report is missing store.strategy.".to_string())?;
    let performance = strategy.performance;
    let all = performance.as_ref().and_then(|value| value.all.as_ref());

    Ok(NormalizedComparePayload {
        metrics: Some(NormalizedMetrics {
            net_profit: all.and_then(|value| value.net_profit),
            net_profit_percent: all.and_then(|value| value.net_profit_percent),
            gross_profit: all.and_then(|value| value.gross_profit),
            gross_loss: all.and_then(|value| value.gross_loss),
            total_trades: all.and_then(|value| value.total_trades),
            winning_trades: all.and_then(|value| value.number_of_wining_trades),
            losing_trades: all.and_then(|value| value.number_of_losing_trades),
            win_rate: all
                .and_then(|value| value.percent_profitable)
                .map(|value| value * 100.0),
            profit_factor: all.and_then(|value| value.profit_factor),
            max_drawdown: performance
                .as_ref()
                .and_then(|value| value.max_strategy_draw_down),
            max_drawdown_percent: performance
                .as_ref()
                .and_then(|value| value.max_strategy_draw_down_percent)
                .map(|value| value * 100.0),
            sharpe_ratio: performance.as_ref().and_then(|value| value.sharpe_ratio),
        }),
        trades: strategy
            .trades
            .unwrap_or_default()
            .into_iter()
            .map(|trade| NormalizedTrade {
                direction: normalize_trade_direction(
                    trade
                        .entry
                        .as_ref()
                        .and_then(|value| value.c.as_deref())
                        .or_else(|| trade.entry.as_ref().and_then(|value| value.tp.as_deref())),
                ),
                entry_time: trade.entry.as_ref().and_then(|value| value.tm),
                entry_price: trade.entry.as_ref().and_then(|value| value.p),
                exit_time: trade.exit.as_ref().and_then(|value| value.tm),
                exit_price: trade.exit.as_ref().and_then(|value| value.p),
                qty: trade.qty,
                pnl: trade.pnl.and_then(|value| value.v),
                max_drawdown: trade.max_drawdown.and_then(|value| value.v),
                max_runup: trade.max_runup.and_then(|value| value.v),
            })
            .collect(),
        equity_curve: None,
    })
}

fn approx_equal(expected: f64, actual: f64) -> bool {
    let abs_tol: f64 = 1e-6;
    let rel_tol: f64 = 1e-6;
    let diff = (expected - actual).abs();
    diff <= abs_tol.max(rel_tol * expected.abs().max(actual.abs()))
}

fn compare_optional_usize_field(
    mismatches: &mut Vec<Value>,
    first_mismatch: &mut Option<String>,
    field: &'static str,
    expected: Option<usize>,
    actual: Option<usize>,
) -> usize {
    match (expected, actual) {
        (Some(expected), Some(actual)) if expected == actual => 0,
        (Some(expected), Some(actual)) => {
            let message = format!("{field} mismatch: expected {expected}, got {actual}");
            mismatches.push(json!({
                "field": field,
                "expected": expected,
                "actual": actual,
            }));
            first_mismatch.get_or_insert(message);
            1
        }
        _ => 0,
    }
}

fn compare_optional_numeric_field(
    mismatches: &mut Vec<Value>,
    first_mismatch: &mut Option<String>,
    field: &'static str,
    expected: Option<f64>,
    actual: Option<f64>,
) -> usize {
    match (expected, actual) {
        (Some(expected), Some(actual)) if approx_equal(expected, actual) => 0,
        (Some(expected), Some(actual)) => {
            let message = format!("{field} mismatch: expected {expected:.8}, got {actual:.8}");
            mismatches.push(json!({
                "field": field,
                "expected": expected,
                "actual": actual,
            }));
            first_mismatch.get_or_insert(message);
            1
        }
        _ => 0,
    }
}

fn compare_payloads(
    expected: &NormalizedComparePayload,
    actual: &NormalizedComparePayload,
    include_equity: bool,
    target: &str,
    checked_at: chrono::DateTime<Utc>,
) -> DebugDimensionCheck {
    let has_metrics_data = metrics_have_comparable_values(expected.metrics.as_ref())
        && metrics_have_comparable_values(actual.metrics.as_ref());
    let has_trade_data = !expected.trades.is_empty() || !actual.trades.is_empty();
    let has_equity_data = include_equity
        && expected
            .equity_curve
            .as_ref()
            .is_some_and(|curve| !curve.is_empty())
        && actual
            .equity_curve
            .as_ref()
            .is_some_and(|curve| !curve.is_empty());
    if !has_metrics_data && !has_trade_data && !has_equity_data {
        return build_debug_check(
            "warning",
            "Comparable debug data is missing.",
            Some(
                "Neither side exposed metrics, trades, or equity data for this comparison."
                    .to_string(),
            ),
            Some(target),
            checked_at,
            Some(json!({
                "reason": "no_comparable_data",
                "expectedTradeCount": expected.trades.len(),
                "actualTradeCount": actual.trades.len(),
                "expectedHasMetrics": expected.metrics.is_some(),
                "actualHasMetrics": actual.metrics.is_some(),
                "expectedHasEquity": expected.equity_curve.as_ref().is_some_and(|curve| !curve.is_empty()),
                "actualHasEquity": actual.equity_curve.as_ref().is_some_and(|curve| !curve.is_empty()),
            })),
        );
    }

    let mut metric_mismatches = Vec::new();
    let mut first_mismatch = None;
    let mut metric_mismatch_count = 0usize;

    if let (Some(expected_metrics), Some(actual_metrics)) =
        (expected.metrics.as_ref(), actual.metrics.as_ref())
    {
        metric_mismatch_count += compare_optional_numeric_field(
            &mut metric_mismatches,
            &mut first_mismatch,
            "net_profit",
            expected_metrics.net_profit,
            actual_metrics.net_profit,
        );
        metric_mismatch_count += compare_optional_numeric_field(
            &mut metric_mismatches,
            &mut first_mismatch,
            "net_profit_percent",
            expected_metrics.net_profit_percent,
            actual_metrics.net_profit_percent,
        );
        metric_mismatch_count += compare_optional_numeric_field(
            &mut metric_mismatches,
            &mut first_mismatch,
            "gross_profit",
            expected_metrics.gross_profit,
            actual_metrics.gross_profit,
        );
        metric_mismatch_count += compare_optional_numeric_field(
            &mut metric_mismatches,
            &mut first_mismatch,
            "gross_loss",
            expected_metrics.gross_loss,
            actual_metrics.gross_loss,
        );
        metric_mismatch_count += compare_optional_usize_field(
            &mut metric_mismatches,
            &mut first_mismatch,
            "total_trades",
            expected_metrics.total_trades,
            actual_metrics.total_trades,
        );
        metric_mismatch_count += compare_optional_usize_field(
            &mut metric_mismatches,
            &mut first_mismatch,
            "winning_trades",
            expected_metrics.winning_trades,
            actual_metrics.winning_trades,
        );
        metric_mismatch_count += compare_optional_usize_field(
            &mut metric_mismatches,
            &mut first_mismatch,
            "losing_trades",
            expected_metrics.losing_trades,
            actual_metrics.losing_trades,
        );
        metric_mismatch_count += compare_optional_numeric_field(
            &mut metric_mismatches,
            &mut first_mismatch,
            "win_rate",
            expected_metrics.win_rate,
            actual_metrics.win_rate,
        );
        metric_mismatch_count += compare_optional_numeric_field(
            &mut metric_mismatches,
            &mut first_mismatch,
            "profit_factor",
            expected_metrics.profit_factor,
            actual_metrics.profit_factor,
        );
        metric_mismatch_count += compare_optional_numeric_field(
            &mut metric_mismatches,
            &mut first_mismatch,
            "max_drawdown",
            expected_metrics.max_drawdown,
            actual_metrics.max_drawdown,
        );
        metric_mismatch_count += compare_optional_numeric_field(
            &mut metric_mismatches,
            &mut first_mismatch,
            "max_drawdown_percent",
            expected_metrics.max_drawdown_percent,
            actual_metrics.max_drawdown_percent,
        );
        metric_mismatch_count += compare_optional_numeric_field(
            &mut metric_mismatches,
            &mut first_mismatch,
            "sharpe_ratio",
            expected_metrics.sharpe_ratio,
            actual_metrics.sharpe_ratio,
        );
    }

    let mut trade_mismatch_count = 0usize;
    if expected.trades.len() != actual.trades.len() {
        trade_mismatch_count += 1;
        first_mismatch.get_or_insert(format!(
            "trade_count mismatch: expected {}, got {}",
            expected.trades.len(),
            actual.trades.len()
        ));
    }
    for (index, (expected_trade, actual_trade)) in
        expected.trades.iter().zip(actual.trades.iter()).enumerate()
    {
        if expected_trade.direction != actual_trade.direction {
            trade_mismatch_count += 1;
            first_mismatch.get_or_insert(format!(
                "trade #{index} direction mismatch: expected {:?}, got {:?}",
                expected_trade.direction, actual_trade.direction
            ));
            break;
        }
        if expected_trade.entry_time != actual_trade.entry_time {
            trade_mismatch_count += 1;
            first_mismatch.get_or_insert(format!(
                "trade #{index} entry_time mismatch: expected {:?}, got {:?}",
                expected_trade.entry_time, actual_trade.entry_time
            ));
            break;
        }
        if expected_trade.exit_time != actual_trade.exit_time {
            trade_mismatch_count += 1;
            first_mismatch.get_or_insert(format!(
                "trade #{index} exit_time mismatch: expected {:?}, got {:?}",
                expected_trade.exit_time, actual_trade.exit_time
            ));
            break;
        }
        for (field, expected_value, actual_value) in [
            (
                "entry_price",
                expected_trade.entry_price,
                actual_trade.entry_price,
            ),
            (
                "exit_price",
                expected_trade.exit_price,
                actual_trade.exit_price,
            ),
            ("qty", expected_trade.qty, actual_trade.qty),
            ("pnl", expected_trade.pnl, actual_trade.pnl),
            (
                "max_drawdown",
                expected_trade.max_drawdown,
                actual_trade.max_drawdown,
            ),
            (
                "max_runup",
                expected_trade.max_runup,
                actual_trade.max_runup,
            ),
        ] {
            match (expected_value, actual_value) {
                (Some(expected_value), Some(actual_value))
                    if approx_equal(expected_value, actual_value) => {}
                (Some(expected_value), Some(actual_value)) => {
                    trade_mismatch_count += 1;
                    first_mismatch.get_or_insert(format!(
                        "trade #{index} {field} mismatch: expected {expected_value:.8}, got {actual_value:.8}"
                    ));
                    break;
                }
                _ => {}
            }
        }
        if trade_mismatch_count > 0 {
            break;
        }
    }

    let mut equity_mismatch_count = 0usize;
    if include_equity {
        match (expected.equity_curve.as_ref(), actual.equity_curve.as_ref()) {
            (Some(expected_curve), Some(actual_curve)) => {
                if expected_curve.len() != actual_curve.len() {
                    equity_mismatch_count += 1;
                    first_mismatch.get_or_insert(format!(
                        "equity length mismatch: expected {}, got {}",
                        expected_curve.len(),
                        actual_curve.len()
                    ));
                }
                for (index, (expected_value, actual_value)) in
                    expected_curve.iter().zip(actual_curve.iter()).enumerate()
                {
                    if !approx_equal(*expected_value, *actual_value) {
                        equity_mismatch_count += 1;
                        first_mismatch.get_or_insert(format!(
                            "equity #{index} mismatch: expected {expected_value:.8}, got {actual_value:.8}"
                        ));
                        break;
                    }
                }
            }
            _ => {
                return build_debug_check(
                    "warning",
                    "Comparable equity curves are missing.",
                    Some("At least one side did not provide an equity curve.".to_string()),
                    Some(target),
                    checked_at,
                    Some(json!({
                        "reason": "missing_equity",
                        "expectedHasEquity": expected.equity_curve.is_some(),
                        "actualHasEquity": actual.equity_curve.is_some(),
                    })),
                );
            }
        }
    }

    let total_mismatch_count = metric_mismatch_count + trade_mismatch_count + equity_mismatch_count;
    let metrics = json!({
        "metricMismatchCount": metric_mismatch_count,
        "tradeMismatchCount": trade_mismatch_count,
        "equityMismatchCount": equity_mismatch_count,
        "tradeCountExpected": expected.trades.len(),
        "tradeCountActual": actual.trades.len(),
        "equityCountExpected": expected.equity_curve.as_ref().map(Vec::len),
        "equityCountActual": actual.equity_curve.as_ref().map(Vec::len),
        "metricMismatches": metric_mismatches,
        "firstMismatch": first_mismatch,
    });

    if total_mismatch_count == 0 {
        let mut sections = vec!["metrics", "trades"];
        if include_equity {
            sections.push("equity");
        }
        build_debug_check(
            "matched",
            format!("{} matched.", sections.join(", ")),
            Some(format!(
                "{} matched without detected divergence.",
                sections.join(", ")
            )),
            Some(target),
            checked_at,
            Some(metrics),
        )
    } else {
        build_debug_check(
            "mismatch",
            format!(
                "{metric_mismatch_count} metric, {trade_mismatch_count} trade, {equity_mismatch_count} equity mismatches"
            ),
            first_mismatch,
            Some(target),
            checked_at,
            Some(metrics),
        )
    }
}

fn build_performance_check(
    cpu_runtime_ms: Option<f64>,
    gpu_exact_runtime_ms: Option<f64>,
    gpu_fast_runtime_ms: Option<f64>,
    checked_at: chrono::DateTime<Utc>,
) -> DebugDimensionCheck {
    match (cpu_runtime_ms, gpu_exact_runtime_ms) {
        (Some(cpu_runtime_ms), Some(gpu_exact_runtime_ms)) if cpu_runtime_ms > 0.0 => {
            let speedup = cpu_runtime_ms / gpu_exact_runtime_ms.max(0.000_001);
            let summary = format!(
                "CPU {cpu_runtime_ms:.2} ms | GPU exact {gpu_exact_runtime_ms:.2} ms | {speedup:.2}x"
            );
            let (status, message) = if gpu_exact_runtime_ms <= cpu_runtime_ms {
                (
                    "matched",
                    format!("GPU exact is {speedup:.2}x as fast as CPU on captured bars."),
                )
            } else if gpu_exact_runtime_ms <= cpu_runtime_ms * 1.25 {
                (
                    "warning",
                    format!("GPU exact is slightly slower than CPU ({speedup:.2}x speedup)."),
                )
            } else {
                (
                    "mismatch",
                    format!("GPU exact is meaningfully slower than CPU ({speedup:.2}x speedup)."),
                )
            };
            build_debug_check(
                status,
                summary,
                Some(message),
                Some("GPU exact <= CPU runtime"),
                checked_at,
                Some(json!({
                    "cpuRuntimeMs": cpu_runtime_ms,
                    "gpuExactRuntimeMs": gpu_exact_runtime_ms,
                    "gpuFastRuntimeMs": gpu_fast_runtime_ms,
                    "exactSpeedupVsCpu": speedup,
                })),
            )
        }
        (Some(cpu_runtime_ms), None) => build_debug_check(
            "warning",
            format!("CPU {cpu_runtime_ms:.2} ms | GPU exact n/a"),
            Some("CPU runtime measured, but GPU exact runtime is unavailable.".to_string()),
            Some("GPU exact <= CPU runtime"),
            checked_at,
            Some(json!({
                "cpuRuntimeMs": cpu_runtime_ms,
                "gpuExactRuntimeMs": gpu_exact_runtime_ms,
                "gpuFastRuntimeMs": gpu_fast_runtime_ms,
            })),
        ),
        _ => build_debug_check(
            "not_run",
            "Performance probe not available.",
            Some("CPU runtime is unavailable for this TradingView compare run.".to_string()),
            Some("GPU exact <= CPU runtime"),
            checked_at,
            Some(json!({
                "cpuRuntimeMs": cpu_runtime_ms,
                "gpuExactRuntimeMs": gpu_exact_runtime_ms,
                "gpuFastRuntimeMs": gpu_fast_runtime_ms,
            })),
        ),
    }
}

fn build_strategy_debug_dimensions(
    golden: Result<NormalizedComparePayload, String>,
    cpu_response: &BacktestResponse,
    gpu_exact_response: Option<&BacktestResponse>,
    gpu_fast_summary: Option<&FastCompareSummary>,
) -> StrategyDebugDimensions {
    let checked_at = Utc::now();
    let cpu_payload = normalize_backtest_payload(cpu_response);
    let cpu_metrics_only_payload = metrics_only_payload(&cpu_payload);
    let cpu_runtime_ms = runtime_total_ms(cpu_response);
    let gpu_exact_runtime_ms = gpu_exact_response
        .filter(|response| response.engine_used == "cuda")
        .and_then(runtime_total_ms);
    let gpu_fast_runtime_ms = gpu_fast_summary.and_then(|summary| summary.runtime_ms);

    let tv_parity = match golden {
        Ok(golden_payload) => compare_payloads(
            &golden_payload,
            &cpu_payload,
            false,
            "TradingView 1:1",
            checked_at,
        ),
        Err(error) => build_debug_check(
            "warning",
            "TradingView golden report unavailable.",
            Some(error),
            Some("TradingView 1:1"),
            checked_at,
            Some(json!({
                "reason": "golden_report_unavailable",
            })),
        ),
    };

    let cpu_gpu_exact_parity = match gpu_exact_response {
        Some(gpu_exact_response) if gpu_exact_response.engine_used == "cuda" => {
            let gpu_payload = normalize_backtest_payload(gpu_exact_response);
            compare_payloads(
                &cpu_payload,
                &gpu_payload,
                true,
                "CPU/GPU exact parity",
                checked_at,
            )
        }
        Some(gpu_exact_response) => build_debug_check(
            "warning",
            "GPU exact compare fell back.",
            Some(
                gpu_exact_response
                    .engine_fallback_reason
                    .clone()
                    .unwrap_or_else(|| "Backtest did not stay on CUDA exact.".to_string()),
            ),
            Some("CPU/GPU exact parity"),
            checked_at,
            Some(json!({
                "engineUsed": gpu_exact_response.engine_used,
                "engineAttempted": gpu_exact_response.engine_attempted,
                "engineFallbackReason": gpu_exact_response.engine_fallback_reason,
            })),
        ),
        None => build_debug_check(
            "warning",
            "GPU exact compare unavailable.",
            Some("GPU exact run did not produce a comparable result.".to_string()),
            Some("CPU/GPU exact parity"),
            checked_at,
            Some(json!({
                "reason": "gpu_exact_compare_unavailable",
            })),
        ),
    };

    let cpu_gpu_fast_parity = match gpu_fast_summary {
        Some(gpu_fast_summary)
            if gpu_fast_summary
                .effective_engine
                .starts_with("fast_minimal") =>
        {
            compare_payloads(
                &cpu_metrics_only_payload,
                &gpu_fast_summary.payload,
                false,
                "CPU/Fast GPU parity",
                checked_at,
            )
        }
        Some(gpu_fast_summary) => build_debug_check(
            "warning",
            "Fast GPU compare fell back.",
            Some(gpu_fast_summary.fallback_reason.clone().unwrap_or_else(|| {
                format!(
                    "Fast compare resolved to '{}' via '{}', not a fast_minimal engine.",
                    gpu_fast_summary.engine_used, gpu_fast_summary.effective_engine
                )
            })),
            Some("CPU/Fast GPU parity"),
            checked_at,
            Some(gpu_fast_summary.metadata.clone()),
        ),
        None => build_debug_check(
            "warning",
            "Fast GPU compare unavailable.",
            Some("Fast optimizer compare did not produce a comparable result.".to_string()),
            Some("CPU/Fast GPU parity"),
            checked_at,
            Some(json!({
                "reason": "gpu_fast_compare_unavailable",
            })),
        ),
    };
    let performance = build_performance_check(
        cpu_runtime_ms,
        gpu_exact_runtime_ms,
        gpu_fast_runtime_ms,
        checked_at,
    );

    StrategyDebugDimensions {
        tv_parity,
        cpu_gpu_exact_parity,
        cpu_gpu_fast_parity,
        performance,
        cpu_runtime_ms,
        gpu_exact_runtime_ms,
        gpu_fast_runtime_ms,
    }
}

async fn persist_strategy_debug_dimensions(
    state: &AppState,
    strategy_id: Uuid,
    session_id: &str,
    debug_dimensions: &StrategyDebugDimensions,
    golden_report_path: &Path,
    local_report_path: &Path,
    bars_path: &Path,
    logs_path: &Path,
    trades_path: &Path,
    golden_screenshot_path: &Path,
    local_screenshot_path: &Path,
) -> Result<(), sqlx::Error> {
    let engine_debug_required = [
        debug_dimensions.tv_parity.status.as_deref(),
        debug_dimensions.cpu_gpu_exact_parity.status.as_deref(),
        debug_dimensions.cpu_gpu_fast_parity.status.as_deref(),
        debug_dimensions.performance.status.as_deref(),
    ]
    .into_iter()
    .flatten()
    .any(|status| matches!(status, "mismatch" | "failed" | "incorrect"));

    state
        .strategy_engine_status_repo()
        .upsert_debug_dimensions(StrategyEngineDebugDimensionsUpsertRequest {
            strategy_id,
            tv_parity_status: debug_dimensions.tv_parity.status.clone(),
            tv_parity_summary: debug_dimensions.tv_parity.summary.clone(),
            tv_parity_message: debug_dimensions.tv_parity.message.clone(),
            tv_parity_target: debug_dimensions.tv_parity.target.clone(),
            tv_parity_checked_at: debug_dimensions.tv_parity.checked_at.clone(),
            tv_parity_metrics: debug_dimensions.tv_parity.metrics.clone(),
            cpu_gpu_parity_status: debug_dimensions.cpu_gpu_exact_parity.status.clone(),
            cpu_gpu_parity_summary: debug_dimensions.cpu_gpu_exact_parity.summary.clone(),
            cpu_gpu_parity_message: debug_dimensions.cpu_gpu_exact_parity.message.clone(),
            cpu_gpu_parity_checked_at: debug_dimensions.cpu_gpu_exact_parity.checked_at.clone(),
            cpu_gpu_parity_metrics: debug_dimensions.cpu_gpu_exact_parity.metrics.clone(),
            cpu_gpu_exact_parity_status: debug_dimensions.cpu_gpu_exact_parity.status.clone(),
            cpu_gpu_exact_parity_summary: debug_dimensions.cpu_gpu_exact_parity.summary.clone(),
            cpu_gpu_exact_parity_message: debug_dimensions.cpu_gpu_exact_parity.message.clone(),
            cpu_gpu_exact_parity_checked_at: debug_dimensions
                .cpu_gpu_exact_parity
                .checked_at
                .clone(),
            cpu_gpu_exact_parity_metrics: debug_dimensions.cpu_gpu_exact_parity.metrics.clone(),
            cpu_gpu_fast_parity_status: debug_dimensions.cpu_gpu_fast_parity.status.clone(),
            cpu_gpu_fast_parity_summary: debug_dimensions.cpu_gpu_fast_parity.summary.clone(),
            cpu_gpu_fast_parity_message: debug_dimensions.cpu_gpu_fast_parity.message.clone(),
            cpu_gpu_fast_parity_checked_at: debug_dimensions.cpu_gpu_fast_parity.checked_at.clone(),
            cpu_gpu_fast_parity_metrics: debug_dimensions.cpu_gpu_fast_parity.metrics.clone(),
            performance_status: debug_dimensions.performance.status.clone(),
            performance_summary: debug_dimensions.performance.summary.clone(),
            performance_message: debug_dimensions.performance.message.clone(),
            performance_target: debug_dimensions.performance.target.clone(),
            performance_checked_at: debug_dimensions.performance.checked_at.clone(),
            cpu_runtime_ms: debug_dimensions.cpu_runtime_ms,
            gpu_exact_runtime_ms: debug_dimensions.gpu_exact_runtime_ms,
            gpu_fast_runtime_ms: debug_dimensions.gpu_fast_runtime_ms,
            engine_debug_required,
        })
        .await?;

    state
        .strategy_engine_status_repo()
        .upsert_debug_artifacts(StrategyEngineDebugArtifactsUpsertRequest {
            strategy_id,
            last_tv_run_session_id: Some(session_id.to_string()),
            last_tv_run_report_path: path_string_if_exists(golden_report_path),
            last_tv_run_local_report_path: path_string_if_exists(local_report_path),
            last_tv_run_bars_path: path_string_if_exists(bars_path),
            last_tv_run_logs_path: path_string_if_exists(logs_path),
            last_tv_run_trades_path: path_string_if_exists(trades_path),
            last_tv_run_golden_screenshot_path: path_string_if_exists(golden_screenshot_path),
            last_tv_run_local_screenshot_path: path_string_if_exists(local_screenshot_path),
        })
        .await
}

fn path_string_if_exists(path: &Path) -> Option<String> {
    path.exists().then(|| path.display().to_string())
}

async fn execute_compare_backtest(
    state: &AppState,
    ir_id: &str,
    symbol: &str,
    timeframe: &str,
    bars: &[BarData],
    engine: &str,
    program: pine_ir::program::IrProgram,
) -> Result<BacktestResponse, String> {
    let request = BacktestRequest {
        ir_id: ir_id.to_string(),
        symbol: symbol.to_string(),
        timeframe: timeframe.to_string(),
        range: None,
        bars: Some(bars.to_vec()),
        bar_index_offset: None,
        engine: Some(engine.to_string()),
        inputs: None,
        strategy_settings: None,
        execution_model: None,
        realtime: false,
        output: Some(BacktestOutputOptions {
            include_alerts: false,
            include_logs: false,
        }),
    };
    let run_hash = build_run_hash(&request, &program, engine);
    execute_backtest_response(
        state,
        &request,
        program,
        false,
        false,
        Uuid::new_v4().to_string(),
        run_hash,
    )
    .await
    .map_err(|error| {
        format!(
            "Failed to execute {engine} compare backtest: {}",
            error.message
        )
    })
}

async fn execute_fast_compare(
    symbol: &str,
    timeframe: &str,
    bars: &[BarData],
    program: pine_ir::program::IrProgram,
) -> Result<FastCompareSummary, String> {
    let symbol = symbol.to_string();
    let timeframe = timeframe.to_string();
    let runtime_bars = bars
        .iter()
        .map(|bar| RuntimeBar {
            time: bar.time,
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
            close_time: None,
            volume: bar.volume,
        })
        .collect::<Vec<_>>();
    let mut data_cache: HashMap<(String, String), Vec<RuntimeBar>> = HashMap::new();
    data_cache.insert((symbol.clone(), timeframe.clone()), runtime_bars);
    let combinations = vec![HashMap::<String, Value>::new()];
    let fast_config = CudaFastOptimizeConfig {
        sort_metric: CudaOptimizerSortMetric::TotalReturn,
        shortlist_size: 1,
        result_limit: 1,
        exact_candidate_limit: Some(0),
    };
    let options = pine_gpu::StrategyRunOptions::fast();
    let execution = tokio::task::spawn_blocking(move || {
        pine_gpu::run_strategy_grid_optimize_fast_with_options(
            &program,
            &data_cache,
            &combinations,
            &fast_config,
            &options,
        )
    })
    .await
    .map_err(|error| format!("Failed to join fast GPU compare task: {error}"))?
    .map_err(|error| format!("Failed to execute fast GPU compare: {error}"))?;

    build_fast_compare_summary(execution)
}

fn build_fast_compare_summary(
    execution: CudaFastGridExecution,
) -> Result<FastCompareSummary, String> {
    let first_row = execution
        .fast_execution
        .results
        .first()
        .ok_or_else(|| "Fast GPU compare produced no summary rows.".to_string())?;
    let runtime_ms = Some(fast_execution_total_ms(&execution.metadata));
    let metadata = json!({
        "effectiveEngine": execution.metadata.fast_engine,
        "engineUsed": execution.fast_execution.metadata.engine_used,
        "engineAttempted": execution.fast_execution.metadata.engine_attempted,
        "fallbackReason": execution.fast_execution.metadata.fallback_reason,
        "shortlistedRows": execution.metadata.shortlisted_rows,
        "shortlistedUniqueInputs": execution.metadata.shortlisted_unique_inputs,
        "finalRows": execution.metadata.final_rows,
        "runtimeMs": runtime_ms,
        "fastMetricProfile": execution.metadata.fast_metric_profile,
        "exactMetricProfile": execution.metadata.exact_metric_profile,
        "kernelRegisters": execution.metadata.fast_kernel_registers,
        "kernelBytes": execution.metadata.fast_kernel_bytes,
    });

    Ok(FastCompareSummary {
        payload: normalize_grid_result_payload(first_row),
        runtime_ms,
        effective_engine: execution.metadata.fast_engine,
        engine_used: execution.fast_execution.metadata.engine_used,
        engine_attempted: Some(execution.fast_execution.metadata.engine_attempted),
        fallback_reason: execution.fast_execution.metadata.fallback_reason,
        metadata,
    })
}

async fn capture_local_compare_artifacts(
    state: &AppState,
    strategy_code: &str,
    script_path: &Path,
    tv_report_path: &Path,
    symbol: &str,
    timeframe: &str,
    tv_bars_path: &Path,
    golden_screenshot_path: &Path,
    output_dir: &Path,
) -> Result<LocalCompareArtifacts, String> {
    if !golden_screenshot_path.exists() {
        return Err("Original TradingView screenshot is missing.".to_string());
    }

    let bars = load_captured_bars(tv_bars_path).await?;
    let compiler = state.compiler_config();
    let config = CompilerConfig {
        pine_version: detect_pine_version(strategy_code),
        strict_mode: compiler.strict_mode,
        dynamic_requests: false,
        max_lookback: compiler.max_lookback as u32,
        library_paths: compiler.library_paths.clone(),
        source_path: Some(script_path.to_path_buf()),
    };

    let cached = compile_cached(state, strategy_code, &config)
        .await
        .map_err(|error| format!("Failed to compile local compare script: {error}"))?;
    let script_metadata = build_script_metadata(&cached.program);
    let cpu_response = execute_compare_backtest(
        state,
        &cached.ir_id,
        symbol,
        timeframe,
        &bars,
        "cpu",
        cached.program.clone(),
    )
    .await?;
    let gpu_exact_response = execute_compare_backtest(
        state,
        &cached.ir_id,
        symbol,
        timeframe,
        &bars,
        "gpu",
        cached.program.clone(),
    )
    .await
    .ok();
    let gpu_fast_summary = execute_fast_compare(symbol, timeframe, &bars, cached.program.clone())
        .await
        .ok();

    let local_report_path = output_dir.join(format!("{RUN_NAME}_local.json"));
    let screenshot_path = output_dir.join(format!("{RUN_NAME}_local.png"));
    let report_body = serde_json::to_vec_pretty(&cpu_response)
        .map_err(|error| format!("Failed to serialize local compare report: {error}"))?;
    tokio::fs::write(&local_report_path, report_body)
        .await
        .map_err(|error| format!("Failed to save local compare report: {error}"))?;

    let debug_dimensions = build_strategy_debug_dimensions(
        load_tv_compare_payload(tv_report_path).await,
        &cpu_response,
        gpu_exact_response.as_ref(),
        gpu_fast_summary.as_ref(),
    );

    let screenshot_meta = load_tv_screenshot_meta(tv_report_path).await?;
    let (fallback_width, fallback_height) =
        read_png_dimensions(golden_screenshot_path).unwrap_or((1600, 900));
    let width = screenshot_meta
        .as_ref()
        .and_then(|meta| meta.width)
        .unwrap_or(fallback_width);
    let height = screenshot_meta
        .as_ref()
        .and_then(|meta| meta.height)
        .unwrap_or(fallback_height);
    let mask_rects = screenshot_meta
        .as_ref()
        .and_then(|meta| meta.mask_rects.clone());
    let pane_proportions = screenshot_meta.as_ref().and_then(|meta| {
        match (meta.main_pane_height, meta.indicator_pane_height) {
            (Some(main), Some(indicator)) if main > 0 && indicator > 0 => Some(json!({
                "main": main,
                "indicator": indicator,
            })),
            _ => None,
        }
    });
    let view_range = screenshot_meta.as_ref().and_then(|meta| {
        let first_loaded = meta.first_loaded_bar_index?;
        let visible = meta.visible_bar_range.as_ref()?;
        let local_first = visible.first_bar - first_loaded as f64;
        let local_last = visible.last_bar - first_loaded as f64;
        if !local_first.is_finite() || !local_last.is_finite() || local_last <= local_first {
            return None;
        }
        let last_index = bars.len().saturating_sub(1);
        let from_index = local_first.max(0.0);
        let to_index = local_last.max(from_index);
        let from_time = bars
            .get(from_index.floor().clamp(0.0, last_index as f64) as usize)
            .map(|bar| bar.time)?;
        let to_time = bars
            .get(to_index.floor().clamp(0.0, last_index as f64) as usize)
            .map(|bar| bar.time)
            .or_else(|| bars.last().map(|bar| bar.time))?;
        Some(json!({
            "from": from_time,
            "to": to_time,
            "fromIndex": from_index,
            "toIndex": to_index,
            "barSpacing": meta.bar_spacing,
        }))
    });
    let render_request = RenderChartRequest {
        payload: json!({
            "bars": bars,
            "result": cpu_response,
            "scriptMetadata": script_metadata,
            "symbol": symbol,
            "timeframe": timeframe,
            "viewRange": view_range,
            "showVolume": false,
            "maskRects": mask_rects,
            "styleSettings": {
                "showLines": true,
                "showTrades": false,
                "showSignalLabels": true,
                "showBoxes": true,
                "showTables": true,
                "showQuantity": false,
                "precision": "Default",
                "labelsOnPriceScale": false,
                "valuesInStatusLine": false,
                "inputsInStatusLine": false,
            },
            "hideLabels": true,
            "paneProportions": pane_proportions,
        }),
        width: Some(width),
        height: Some(height),
        device_scale: Some(1.0),
        timeout_ms: Some(30_000),
        wait_ms: Some(400),
    };
    render_chart_to_file(&render_request, &screenshot_path)
        .await
        .map_err(|error| {
            format!(
                "Failed to render local compare screenshot: {}",
                error.message
            )
        })?;

    Ok(LocalCompareArtifacts {
        report_path: local_report_path,
        screenshot_path,
        debug_dimensions,
    })
}

async fn update_run_snapshot<F>(state: &AppState, owner_id: Uuid, session_id: &str, apply: F)
where
    F: FnOnce(&mut TradingViewRunSnapshot),
{
    if let Some(snapshot) = state
        .tradingview_run()
        .update(owner_id, session_id, apply)
        .await
    {
        emit_run_snapshot(state, owner_id, snapshot);
    }
}

async fn finish_run(
    state: &AppState,
    owner_id: Uuid,
    session_id: &str,
    final_status: &str,
    message: Option<&str>,
    error: Option<String>,
) {
    if let Some(snapshot) = state
        .tradingview_run()
        .finish(owner_id, session_id, final_status, message, error)
        .await
    {
        emit_run_snapshot(state, owner_id, snapshot);
    }
}

fn emit_run_snapshot(state: &AppState, owner_id: Uuid, snapshot: TradingViewRunSnapshot) {
    state.emit_event(AppEvent::new(
        owner_id,
        AppEventPayload::TradingViewRunUpdate { snapshot },
    ));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_metrics() -> NormalizedMetrics {
        NormalizedMetrics {
            net_profit: Some(10.0),
            net_profit_percent: Some(1.0),
            gross_profit: Some(14.0),
            gross_loss: Some(4.0),
            total_trades: Some(2),
            winning_trades: Some(1),
            losing_trades: Some(1),
            win_rate: Some(50.0),
            profit_factor: Some(3.5),
            max_drawdown: Some(2.0),
            max_drawdown_percent: Some(0.2),
            sharpe_ratio: Some(1.25),
        }
    }

    fn sample_trade() -> NormalizedTrade {
        NormalizedTrade {
            direction: Some("long".to_string()),
            entry_time: Some(1_700_000_000_000),
            entry_price: Some(100.0),
            exit_time: Some(1_700_000_060_000),
            exit_price: Some(105.0),
            qty: Some(1.0),
            pnl: Some(5.0),
            max_drawdown: Some(1.0),
            max_runup: Some(6.0),
        }
    }

    #[test]
    fn compare_payloads_marks_exact_match_as_pass() {
        let payload = NormalizedComparePayload {
            metrics: Some(sample_metrics()),
            trades: vec![sample_trade()],
            equity_curve: Some(vec![10_000.0, 10_005.0]),
        };

        let check = compare_payloads(&payload, &payload, true, "CPU/GPU exact parity", Utc::now());

        assert_eq!(check.status.as_deref(), Some("matched"));
    }

    #[test]
    fn compare_payloads_marks_trade_divergence_as_mismatch() {
        let expected = NormalizedComparePayload {
            metrics: Some(sample_metrics()),
            trades: vec![sample_trade()],
            equity_curve: None,
        };
        let mut actual_trade = sample_trade();
        actual_trade.exit_price = Some(106.0);
        let actual = NormalizedComparePayload {
            metrics: Some(sample_metrics()),
            trades: vec![actual_trade],
            equity_curve: None,
        };

        let check = compare_payloads(&expected, &actual, false, "TradingView 1:1", Utc::now());

        assert_eq!(check.status.as_deref(), Some("mismatch"));
        assert!(check
            .message
            .as_deref()
            .is_some_and(|value| value.contains("exit_price")));
    }

    #[test]
    fn compare_payloads_warns_when_no_comparable_data_exists() {
        let expected = NormalizedComparePayload {
            metrics: Some(NormalizedMetrics {
                net_profit: None,
                net_profit_percent: None,
                gross_profit: None,
                gross_loss: None,
                total_trades: None,
                winning_trades: None,
                losing_trades: None,
                win_rate: None,
                profit_factor: None,
                max_drawdown: None,
                max_drawdown_percent: None,
                sharpe_ratio: None,
            }),
            trades: Vec::new(),
            equity_curve: None,
        };
        let actual = expected.clone();

        let check = compare_payloads(&expected, &actual, false, "TradingView 1:1", Utc::now());

        assert_eq!(check.status.as_deref(), Some("warning"));
    }

    #[test]
    fn metrics_only_payload_ignores_trade_level_divergence() {
        let expected = NormalizedComparePayload {
            metrics: Some(sample_metrics()),
            trades: vec![sample_trade()],
            equity_curve: Some(vec![10_000.0, 10_005.0]),
        };
        let mut actual_trade = sample_trade();
        actual_trade.exit_price = Some(250.0);
        let actual = NormalizedComparePayload {
            metrics: Some(sample_metrics()),
            trades: vec![actual_trade],
            equity_curve: Some(vec![10_000.0, 20_000.0]),
        };

        let check = compare_payloads(
            &metrics_only_payload(&expected),
            &metrics_only_payload(&actual),
            false,
            "CPU/Fast GPU parity",
            Utc::now(),
        );

        assert_eq!(check.status.as_deref(), Some("matched"));
    }
}
