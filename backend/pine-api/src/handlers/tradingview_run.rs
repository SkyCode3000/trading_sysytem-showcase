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

mod artifacts;
mod compare;
mod local_compare;
mod snapshots;
mod types;
use artifacts::*;
use compare::*;
use local_compare::*;
use snapshots::*;
use types::{
    DebugDimensionCheck, FastCompareSummary, LocalCompareArtifacts, NormalizedComparePayload,
    NormalizedMetrics, NormalizedTrade, StrategyDebugDimensions, TradingViewBarsCapture,
    TradingViewGoldenRunReport, TradingViewRunReportCapture, TradingViewScreenshotMeta,
};
pub use types::{
    TradingViewRunArtifactQuery, TradingViewRunStartRequest, TradingViewRunStatusResponse,
};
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
