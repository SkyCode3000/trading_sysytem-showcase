use std::path::{Path, PathBuf};
use std::process::Stdio;

use axum::{
    body::Body,
    extract::{Path as AxumPath, Query, State},
    http::{header, HeaderValue, Response, StatusCode},
    Json,
};
use pine_compiler::CompilerConfig;
use pine_ir::program::PineVersion;
use serde::Deserialize;
use serde_json::json;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use uuid::Uuid;

use super::backtest::{
    build_run_hash, execute_backtest_response, BacktestOutputOptions, BacktestRequest,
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
use crate::state::AppState;
use crate::tradingview_runner::{
    append_run_log, TradingViewRunArtifact, TradingViewRunSnapshot, TradingViewRunStartConfig,
};

const DEFAULT_RUN_SYMBOL: &str = "BINANCE:SOLUSDT";
const DEFAULT_RUN_TIMEFRAME: &str = "1m";
const RUN_NAME: &str = "capture";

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
        .arg("true")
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
                            Some("TradingView capture finished, but local compare rendering failed."),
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
    let bytes = std::fs::read(path)
        .map_err(|error| format!("Failed to read screenshot dimensions from {}: {error}", path.display()))?;
    if bytes.len() < 24 {
        return Err(format!(
            "Screenshot {} is too small to be a valid PNG.",
            path.display()
        ));
    }
    const PNG_SIGNATURE: &[u8; 8] = b"\x89PNG\r\n\x1a\n";
    if &bytes[0..8] != PNG_SIGNATURE {
        return Err(format!(
            "Screenshot {} is not a PNG file.",
            path.display()
        ));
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

async fn capture_local_compare_artifacts(
    state: &AppState,
    strategy_code: &str,
    script_path: &Path,
    report_path: &Path,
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

    let request = BacktestRequest {
        ir_id: cached.ir_id,
        symbol: symbol.to_string(),
        timeframe: timeframe.to_string(),
        range: None,
        bars: Some(bars.clone()),
        bar_index_offset: None,
        engine: Some("cpu".to_string()),
        inputs: None,
        strategy_settings: None,
        execution_model: None,
        realtime: false,
        output: Some(BacktestOutputOptions {
            include_alerts: false,
            include_logs: false,
        }),
    };
    let run_hash = build_run_hash(&request, &cached.program, "cpu");
    let response = execute_backtest_response(
        state,
        &request,
        cached.program,
        false,
        false,
        Uuid::new_v4().to_string(),
        run_hash,
    )
    .await
    .map_err(|error| format!("Failed to execute local compare backtest: {}", error.message))?;

    let report_path = output_dir.join(format!("{RUN_NAME}_local.json"));
    let screenshot_path = output_dir.join(format!("{RUN_NAME}_local.png"));
    let report_body = serde_json::to_vec_pretty(&response)
        .map_err(|error| format!("Failed to serialize local compare report: {error}"))?;
    tokio::fs::write(&report_path, report_body)
        .await
        .map_err(|error| format!("Failed to save local compare report: {error}"))?;

    let screenshot_meta = load_tv_screenshot_meta(&report_path).await?;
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
            "result": response,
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
        .map_err(|error| format!("Failed to render local compare screenshot: {}", error.message))?;

    Ok(LocalCompareArtifacts {
        report_path,
        screenshot_path,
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
