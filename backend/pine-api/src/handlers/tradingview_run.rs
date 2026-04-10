use std::path::Path;
use std::process::Stdio;

use axum::{
    body::Body,
    extract::{Path as AxumPath, Query, State},
    http::{header, HeaderValue, Response, StatusCode},
    Json,
};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use uuid::Uuid;

use super::common::{error_response, ErrorResponse};
use crate::auth::AuthUser;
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

    if let Err(error) = tokio::fs::write(&script_path, strategy_code).await {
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
                );
            })
            .await;

            if status.success() {
                finish_run(
                    &state,
                    owner_id,
                    &session_id,
                    "completed",
                    Some("TradingView capture completed."),
                    None,
                )
                .await;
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
) {
    snapshot.report_path = path_if_exists(report_path);
    snapshot.bars_json_path = path_if_exists(bars_path);
    snapshot.logs_csv_path = path_if_exists(logs_path);
    snapshot.trades_xlsx_path = path_if_exists(trades_path);
    snapshot.screenshot_path = path_if_exists(screenshot_path);

    let mut artifacts = Vec::new();
    if let Some(artifact) = build_artifact("report", "application/json", report_path, session_id) {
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
