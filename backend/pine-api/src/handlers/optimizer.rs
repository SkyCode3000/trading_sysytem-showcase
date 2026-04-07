//! Optimizer run persistence endpoints.

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::events::{AppEvent, AppEventPayload};
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::handlers::gpu::{
    grid_optimize_checkpoint_from_value, GridOptimizeApiRequest, GridOptimizeApiResponse,
    GridOptimizeCheckpoint, GridResultApi, RelativeTimeRange, TimeRange,
};
use crate::repositories::optimizer_repo::OptimizerRepository;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

#[derive(Debug, Deserialize)]
pub struct OptimizeRunRequest {
    pub name: Option<String>,
    #[serde(flatten)]
    pub request: GridOptimizeApiRequest,
}

#[derive(Debug, Deserialize)]
pub struct OptimizeRunsQuery {
    pub limit: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct OptimizeRepeatRequest {
    pub name: Option<String>,
    pub resume_from_checkpoint: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct OptimizeRunResponse {
    pub run_id: String,
    pub status: String,
    pub queued_at: i64,
}

#[derive(Debug, Serialize)]
pub struct OptimizeRunSummary {
    pub id: String,
    pub name: Option<String>,
    pub trigger_source: String,
    pub schedule_id: Option<String>,
    pub status: String,
    pub request_summary: Option<OptimizeRunRequestSummary>,
    pub result_summary: Option<OptimizeRunResultSummary>,
    pub error: Option<String>,
    pub queue_position: Option<i64>,
    pub eta_ms: Option<i64>,
    pub total_configs: Option<i64>,
    pub processed_configs: Option<i64>,
    pub progress: Option<f64>,
    pub execution_time_ms: Option<i64>,
    pub created_at: i64,
    pub queued_at: i64,
    pub started_at: Option<i64>,
    pub finished_at: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct OptimizeRunsResponse {
    pub runs: Vec<OptimizeRunSummary>,
}

#[derive(Debug, Serialize)]
pub struct OptimizeRunDetailResponse {
    pub id: String,
    pub name: Option<String>,
    pub trigger_source: String,
    pub schedule_id: Option<String>,
    pub status: String,
    pub request: serde_json::Value,
    pub request_summary: Option<OptimizeRunRequestSummary>,
    pub result: Option<GridOptimizeApiResponse>,
    pub result_summary: Option<OptimizeRunResultSummary>,
    pub partial_results: Option<Vec<GridResultApi>>,
    pub queue_position: Option<i64>,
    pub eta_ms: Option<i64>,
    pub total_configs: Option<i64>,
    pub processed_configs: Option<i64>,
    pub progress: Option<f64>,
    pub execution_time_ms: Option<i64>,
    pub created_at: i64,
    pub queued_at: i64,
    pub started_at: Option<i64>,
    pub finished_at: Option<i64>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize, Clone)]
pub struct OptimizeRunRequestSummary {
    pub symbols: Vec<String>,
    pub timeframes: Vec<String>,
    pub range: Option<TimeRange>,
    pub lookback: Option<RelativeTimeRange>,
    pub execution_mode: String,
    pub sort_by: String,
    pub top_k: usize,
    pub param_count: usize,
}

#[derive(Debug, Serialize, Clone)]
pub struct OptimizeRunResultSummary {
    pub symbol: Option<String>,
    pub timeframe: Option<String>,
    pub net_profit: Option<f64>,
    pub total_return_pct: Option<f64>,
    pub win_rate: Option<f64>,
    pub max_drawdown_pct: Option<f64>,
    pub engine_attempted: Option<String>,
    pub engine_used: Option<String>,
    pub engine_fallback_reason: Option<String>,
    pub optimizer_planner_tier: Option<String>,
    pub specialized_engine: Option<String>,
}

#[derive(Debug, Clone, Copy)]
struct OptimizeRunTiming {
    queue_position: Option<i64>,
    eta_ms: Option<i64>,
}

fn estimate_running_eta_ms(
    started_at: Option<chrono::DateTime<Utc>>,
    processed_configs: Option<i64>,
    total_configs: Option<i64>,
    fallback_ms: Option<i64>,
) -> Option<i64> {
    let started_at = started_at?;
    let processed = processed_configs?;
    let total = total_configs?;
    if processed > 0 && total > processed {
        let elapsed_ms = (Utc::now() - started_at).num_milliseconds().max(1);
        let remaining = total - processed;
        return Some(
            ((elapsed_ms as f64) * (remaining as f64) / (processed as f64)).round() as i64,
        );
    }
    fallback_ms
}

async fn build_run_timing(
    state: &AppState,
    run: &crate::repositories::optimizer_repo::OptimizerRunRecord,
    average_completed_ms: Option<i64>,
    active_run: Option<&crate::repositories::optimizer_repo::OptimizerRunRecord>,
) -> OptimizeRunTiming {
    match run.status.as_str() {
        "running" | "canceling" => OptimizeRunTiming {
            queue_position: None,
            eta_ms: estimate_running_eta_ms(
                run.started_at,
                run.processed_configs,
                run.total_configs,
                average_completed_ms,
            ),
        },
        "queued" => {
            let queue_position = state
                .optimizer_queue()
                .queue_position(run.id)
                .await
                .map(|value| value as i64);
            let pending_before = queue_position.unwrap_or(1).saturating_sub(1);
            let active_remaining = active_run.and_then(|active| {
                estimate_running_eta_ms(
                    active.started_at,
                    active.processed_configs,
                    active.total_configs,
                    average_completed_ms,
                )
            });
            let eta_ms = if pending_before == 0 && active_remaining.is_none() {
                Some(0)
            } else {
                match (active_remaining, average_completed_ms) {
                    (Some(active_eta), Some(avg)) => {
                        Some(active_eta + avg.saturating_mul(pending_before))
                    }
                    (Some(active_eta), None) if pending_before == 0 => Some(active_eta),
                    (None, Some(avg)) => Some(avg.saturating_mul(pending_before)),
                    _ => None,
                }
            };
            OptimizeRunTiming {
                queue_position,
                eta_ms,
            }
        }
        _ => OptimizeRunTiming {
            queue_position: None,
            eta_ms: None,
        },
    }
}

fn summarize_request(request: &serde_json::Value) -> Option<OptimizeRunRequestSummary> {
    let parsed: GridOptimizeApiRequest = serde_json::from_value(request.clone()).ok()?;
    Some(OptimizeRunRequestSummary {
        symbols: parsed.symbols,
        timeframes: parsed.timeframes,
        range: parsed.range,
        lookback: parsed.lookback,
        execution_mode: parsed.execution_mode,
        sort_by: parsed.sort_by,
        top_k: parsed.top_k,
        param_count: parsed.param_overrides.len(),
    })
}

fn summarize_result(result: &Option<serde_json::Value>) -> Option<OptimizeRunResultSummary> {
    let parsed: GridOptimizeApiResponse = serde_json::from_value(result.clone()?).ok()?;
    let best = parsed.results.first();
    Some(OptimizeRunResultSummary {
        symbol: best.map(|item| item.symbol.clone()),
        timeframe: best.map(|item| item.timeframe.clone()),
        net_profit: best.map(|item| item.net_profit),
        total_return_pct: best.map(|item| item.total_return_pct),
        win_rate: best.map(|item| item.win_rate),
        max_drawdown_pct: best.map(|item| item.max_drawdown_pct),
        engine_attempted: parsed.engine_attempted,
        engine_used: parsed.engine_used,
        engine_fallback_reason: parsed.engine_fallback_reason,
        optimizer_planner_tier: parsed.optimizer_planner_tier,
        specialized_engine: parsed.specialized_engine,
    })
}

fn repeat_resume_checkpoint(
    run: &crate::repositories::optimizer_repo::OptimizerRunRecord,
    resume_from_checkpoint: Option<bool>,
) -> Option<GridOptimizeCheckpoint> {
    let checkpoint = run
        .result
        .as_ref()
        .and_then(grid_optimize_checkpoint_from_value)?;
    let should_resume = resume_from_checkpoint.unwrap_or(matches!(
        run.status.as_str(),
        "failed" | "canceled" | "canceling"
    ));
    should_resume.then_some(checkpoint)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn summarize_result_preserves_optimizer_engine_metadata() {
        let result = serde_json::json!({
            "total_configs": 12,
            "execution_time_ms": 42,
            "input_schema": [],
            "engine_attempted": "native_codegen_optimizer",
            "engine_used": "native_codegen_optimizer",
            "engine_fallback_reason": "native optimizer metadata missing",
            "optimizer_planner_tier": "native_exact",
            "specialized_engine": "native_codegen",
            "results": [{
                "symbol": "BTCUSDT",
                "timeframe": "1h",
                "inputs": {"fast": 5, "slow": 20},
                "net_profit": 100.0,
                "total_return_pct": 10.0,
                "num_trades": 4,
                "win_rate": 0.75,
                "max_drawdown_pct": 5.0,
                "sharpe_ratio": 1.2,
                "profit_factor": 1.8
            }]
        });

        let summary = summarize_result(&Some(result)).expect("summary should deserialize");

        assert_eq!(summary.symbol.as_deref(), Some("BTCUSDT"));
        assert_eq!(
            summary.engine_attempted.as_deref(),
            Some("native_codegen_optimizer")
        );
        assert_eq!(
            summary.engine_used.as_deref(),
            Some("native_codegen_optimizer")
        );
        assert_eq!(
            summary.optimizer_planner_tier.as_deref(),
            Some("native_exact")
        );
        assert_eq!(
            summary.specialized_engine.as_deref(),
            Some("native_codegen")
        );
    }

    #[test]
    fn repeat_resume_checkpoint_defaults_to_canceled_runs() {
        let run = crate::repositories::optimizer_repo::OptimizerRunRecord {
            id: Uuid::nil(),
            user_id: Uuid::nil(),
            name: Some("resume me".to_string()),
            trigger_source: "manual".to_string(),
            schedule_id: None,
            status: "canceled".to_string(),
            request: serde_json::json!({}),
            result: Some(serde_json::json!({
                "kind": "optimizer_checkpoint",
                "processed": 32,
                "total": 64,
                "partial_results": []
            })),
            total_configs: Some(64),
            execution_time_ms: None,
            created_at: Utc::now(),
            queued_at: Utc::now(),
            started_at: None,
            finished_at: None,
            updated_at: Utc::now(),
            processed_configs: Some(32),
            progress: Some(0.5),
            error: None,
        };

        let checkpoint =
            repeat_resume_checkpoint(&run, None).expect("canceled run should resume by default");
        assert_eq!(checkpoint.processed_configs, 32);
        assert_eq!(checkpoint.total_configs, 64);
    }

    #[test]
    fn repeat_resume_checkpoint_skips_completed_runs_without_override() {
        let run = crate::repositories::optimizer_repo::OptimizerRunRecord {
            id: Uuid::nil(),
            user_id: Uuid::nil(),
            name: Some("done".to_string()),
            trigger_source: "manual".to_string(),
            schedule_id: None,
            status: "completed".to_string(),
            request: serde_json::json!({}),
            result: Some(serde_json::json!({
                "kind": "optimizer_checkpoint",
                "processed": 64,
                "total": 64,
                "partial_results": []
            })),
            total_configs: Some(64),
            execution_time_ms: Some(10),
            created_at: Utc::now(),
            queued_at: Utc::now(),
            started_at: None,
            finished_at: None,
            updated_at: Utc::now(),
            processed_configs: Some(64),
            progress: Some(1.0),
            error: None,
        };

        assert!(repeat_resume_checkpoint(&run, None).is_none());
        assert!(repeat_resume_checkpoint(&run, Some(true)).is_some());
    }
}

pub async fn optimizer_run(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<OptimizeRunRequest>,
) -> Result<Json<OptimizeRunResponse>, (StatusCode, Json<ErrorResponse>)> {
    let request_json = serde_json::to_value(&req.request)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let record = repo
        .create_run(
            auth.id,
            req.name.as_deref(),
            "manual",
            None,
            &request_json,
            None,
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state
        .optimizer_queue()
        .enqueue(record.id, auth.id, req.request)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let average_completed_ms = repo
        .average_completed_execution_ms(auth.id, 20)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let active_run = match state.optimizer_queue().active_run_id().await {
        Some(active_run_id) if active_run_id != record.id => repo
            .get_run(auth.id, active_run_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        _ => None,
    };
    let timing = build_run_timing(&state, &record, average_completed_ms, active_run.as_ref()).await;
    state.emit_event(AppEvent::new(
        auth.id,
        AppEventPayload::OptimizerUpdate {
            run_id: record.id.to_string(),
            trigger_source: Some(record.trigger_source.clone()),
            schedule_id: record.schedule_id.map(|value| value.to_string()),
            status: record.status.clone(),
            stage: None,
            stage_progress: None,
            stage_current: None,
            stage_total: None,
            message: None,
            processed_configs: record.processed_configs,
            total_configs: record.total_configs,
            progress: record.progress,
            queue_position: timing.queue_position,
            eta_ms: timing.eta_ms,
            execution_time_ms: record.execution_time_ms,
            queued_at: Some(record.queued_at.timestamp_millis()),
            started_at: record.started_at.map(|value| value.timestamp_millis()),
            finished_at: record.finished_at.map(|value| value.timestamp_millis()),
            error: record.error.clone(),
            partial_results: None,
        },
    ));

    Ok(Json(OptimizeRunResponse {
        run_id: record.id.to_string(),
        status: record.status,
        queued_at: record.queued_at.timestamp_millis(),
    }))
}

pub async fn optimizer_list(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<OptimizeRunsQuery>,
) -> Result<Json<OptimizeRunsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let limit = query.limit.unwrap_or(50);
    let runs = repo
        .list_runs(auth.id, limit)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let average_completed_ms = repo
        .average_completed_execution_ms(auth.id, 20)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let active_run = match state.optimizer_queue().active_run_id().await {
        Some(active_run_id) => repo
            .get_run(auth.id, active_run_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        None => None,
    };
    let mut summaries = Vec::with_capacity(runs.len());
    for run in runs {
        let timing =
            build_run_timing(&state, &run, average_completed_ms, active_run.as_ref()).await;
        let request_summary = summarize_request(&run.request);
        let result_summary = summarize_result(&run.result);
        summaries.push(OptimizeRunSummary {
            id: run.id.to_string(),
            name: run.name,
            trigger_source: run.trigger_source,
            schedule_id: run.schedule_id.map(|value| value.to_string()),
            status: run.status,
            request_summary,
            result_summary,
            error: run.error,
            queue_position: timing.queue_position,
            eta_ms: timing.eta_ms,
            total_configs: run.total_configs,
            processed_configs: run.processed_configs,
            progress: run.progress,
            execution_time_ms: run.execution_time_ms,
            created_at: run.created_at.timestamp_millis(),
            queued_at: run.queued_at.timestamp_millis(),
            started_at: run.started_at.map(|value| value.timestamp_millis()),
            finished_at: run.finished_at.map(|value| value.timestamp_millis()),
        });
    }

    Ok(Json(OptimizeRunsResponse { runs: summaries }))
}

pub async fn optimizer_get(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<OptimizeRunDetailResponse>, (StatusCode, Json<ErrorResponse>)> {
    let run_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Invalid run id".to_string(),
            ErrorMetadata::default(),
        )
    })?;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let run = repo
        .get_run(auth.id, run_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                "Run not found".to_string(),
                ErrorMetadata::default(),
            )
        })?;
    let checkpoint = run
        .result
        .as_ref()
        .and_then(grid_optimize_checkpoint_from_value);
    let average_completed_ms = repo
        .average_completed_execution_ms(auth.id, 20)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let active_run = match state.optimizer_queue().active_run_id().await {
        Some(active_run_id) => repo
            .get_run(auth.id, active_run_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        None => None,
    };
    let timing = build_run_timing(&state, &run, average_completed_ms, active_run.as_ref()).await;
    let request_summary = summarize_request(&run.request);
    let result = if run.status == "completed" {
        run.result.as_ref().and_then(|value| {
            serde_json::from_value(value.clone())
                .map_err(|e| tracing::warn!("Failed to deserialize optimizer result: {}", e))
                .ok()
        })
    } else {
        None
    };
    let result_summary = summarize_result(&run.result);
    let partial_results = checkpoint.map(|value| value.partial_results);

    Ok(Json(OptimizeRunDetailResponse {
        id: run.id.to_string(),
        name: run.name,
        trigger_source: run.trigger_source,
        schedule_id: run.schedule_id.map(|value| value.to_string()),
        status: run.status,
        request: run.request,
        request_summary,
        result,
        result_summary,
        partial_results,
        queue_position: timing.queue_position,
        eta_ms: timing.eta_ms,
        total_configs: run.total_configs,
        processed_configs: run.processed_configs,
        progress: run.progress,
        execution_time_ms: run.execution_time_ms,
        created_at: run.created_at.timestamp_millis(),
        queued_at: run.queued_at.timestamp_millis(),
        started_at: run.started_at.map(|value| value.timestamp_millis()),
        finished_at: run.finished_at.map(|value| value.timestamp_millis()),
        error: run.error,
    }))
}

pub async fn optimizer_repeat(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(body): Json<OptimizeRepeatRequest>,
) -> Result<Json<OptimizeRunResponse>, (StatusCode, Json<ErrorResponse>)> {
    let run_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Invalid run id".to_string(),
            ErrorMetadata::default(),
        )
    })?;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let run = repo
        .get_run(auth.id, run_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                "Run not found".to_string(),
                ErrorMetadata::default(),
            )
        })?;

    let run_request = run.request.clone();
    let run_name = run.name.clone();
    let request: GridOptimizeApiRequest = serde_json::from_value(run_request.clone())
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let resume_checkpoint = repeat_resume_checkpoint(&run, body.resume_from_checkpoint);
    let name = body
        .name
        .as_deref()
        .map(|value| value.to_string())
        .or_else(|| run_name.map(|value| format!("Repeat of {}", value)))
        .or_else(|| Some(format!("Repeat of {}", run_id)));

    let record = repo
        .create_run(
            auth.id,
            name.as_deref(),
            "manual",
            None,
            &run_request,
            resume_checkpoint
                .as_ref()
                .map(|checkpoint| checkpoint.total_configs as i64)
                .or(run.total_configs),
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    if let Some(checkpoint) = resume_checkpoint.as_ref() {
        let checkpoint_json = serde_json::to_value(checkpoint)
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        repo.update_checkpoint(
            record.id,
            &checkpoint_json,
            checkpoint.processed_configs as i64,
            Some(checkpoint.total_configs as i64),
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    }
    state
        .optimizer_queue()
        .enqueue(record.id, auth.id, request)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let average_completed_ms = repo
        .average_completed_execution_ms(auth.id, 20)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let active_run = match state.optimizer_queue().active_run_id().await {
        Some(active_run_id) if active_run_id != record.id => repo
            .get_run(auth.id, active_run_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        _ => None,
    };
    let timing = build_run_timing(&state, &record, average_completed_ms, active_run.as_ref()).await;
    state.emit_event(AppEvent::new(
        auth.id,
        AppEventPayload::OptimizerUpdate {
            run_id: record.id.to_string(),
            trigger_source: Some(record.trigger_source.clone()),
            schedule_id: record.schedule_id.map(|value| value.to_string()),
            status: record.status.clone(),
            stage: None,
            stage_progress: None,
            stage_current: None,
            stage_total: None,
            message: None,
            processed_configs: resume_checkpoint
                .as_ref()
                .map(|checkpoint| checkpoint.processed_configs as i64)
                .or(record.processed_configs),
            total_configs: resume_checkpoint
                .as_ref()
                .map(|checkpoint| checkpoint.total_configs as i64)
                .or(record.total_configs),
            progress: resume_checkpoint
                .as_ref()
                .and_then(|checkpoint| {
                    (checkpoint.total_configs > 0).then_some(
                        checkpoint.processed_configs as f64 / checkpoint.total_configs as f64,
                    )
                })
                .or(record.progress),
            queue_position: timing.queue_position,
            eta_ms: timing.eta_ms,
            execution_time_ms: record.execution_time_ms,
            queued_at: Some(record.queued_at.timestamp_millis()),
            started_at: record.started_at.map(|value| value.timestamp_millis()),
            finished_at: record.finished_at.map(|value| value.timestamp_millis()),
            error: record.error.clone(),
            partial_results: resume_checkpoint
                .as_ref()
                .and_then(|checkpoint| serde_json::to_value(&checkpoint.partial_results).ok()),
        },
    ));

    Ok(Json(OptimizeRunResponse {
        run_id: record.id.to_string(),
        status: record.status,
        queued_at: record.queued_at.timestamp_millis(),
    }))
}

pub async fn optimizer_delete(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    let run_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Invalid run id".to_string(),
            ErrorMetadata::default(),
        )
    })?;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let run = repo
        .get_run(auth.id, run_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                "Run not found".to_string(),
                ErrorMetadata::default(),
            )
        })?;

    let is_terminal = matches!(run.status.as_str(), "completed" | "failed" | "canceled");
    if is_terminal {
        state.optimizer_queue().forget(run_id).await;
    }
    let is_active = state.optimizer_queue().active_run_id().await == Some(run_id);
    let is_pending = state
        .optimizer_queue()
        .queue_position(run_id)
        .await
        .is_some();
    if is_active || is_pending {
        return Err(error_response_with_code(
            StatusCode::CONFLICT,
            ErrorCode::ApiInvalidRequest,
            "Active runs must be canceled before deletion".to_string(),
            ErrorMetadata::default(),
        ));
    }

    let deleted = repo
        .delete_run(auth.id, run_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    if deleted {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            "Run not found".to_string(),
            ErrorMetadata::default(),
        ))
    }
}

pub async fn optimizer_cancel(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<OptimizeRunSummary>, (StatusCode, Json<ErrorResponse>)> {
    let run_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Invalid run id".to_string(),
            ErrorMetadata::default(),
        )
    })?;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let run = repo
        .get_run(auth.id, run_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                "Run not found".to_string(),
                ErrorMetadata::default(),
            )
        })?;
    let status = run.status.as_str();
    let average_completed_ms = repo
        .average_completed_execution_ms(auth.id, 20)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let active_run_id = state.optimizer_queue().active_run_id().await;
    let active_run = match active_run_id {
        Some(active_run_id) => repo
            .get_run(auth.id, active_run_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        None => None,
    };
    let timing = build_run_timing(&state, &run, average_completed_ms, active_run.as_ref()).await;
    if status == "completed" || status == "failed" || status == "canceled" {
        return Ok(Json(OptimizeRunSummary {
            id: run.id.to_string(),
            name: run.name,
            trigger_source: run.trigger_source,
            schedule_id: run.schedule_id.map(|value| value.to_string()),
            status: run.status,
            request_summary: summarize_request(&run.request),
            result_summary: summarize_result(&run.result),
            error: run.error,
            queue_position: timing.queue_position,
            eta_ms: timing.eta_ms,
            total_configs: run.total_configs,
            processed_configs: run.processed_configs,
            progress: run.progress,
            execution_time_ms: run.execution_time_ms,
            created_at: run.created_at.timestamp_millis(),
            queued_at: run.queued_at.timestamp_millis(),
            started_at: run.started_at.map(|value| value.timestamp_millis()),
            finished_at: run.finished_at.map(|value| value.timestamp_millis()),
        }));
    }

    let live_known = active_run_id == Some(run_id)
        || state
            .optimizer_queue()
            .queue_position(run_id)
            .await
            .is_some();
    if !live_known {
        let finished_at = Utc::now();
        repo.update_status(run_id, "canceled", None, Some(finished_at), None)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        state.optimizer_queue().forget(run_id).await;
        state.emit_event(AppEvent::new(
            auth.id,
            AppEventPayload::OptimizerUpdate {
                run_id: run_id.to_string(),
                trigger_source: Some(run.trigger_source.clone()),
                schedule_id: run.schedule_id.map(|value| value.to_string()),
                status: "canceled".to_string(),
                stage: None,
                stage_progress: None,
                stage_current: None,
                stage_total: None,
                message: Some(
                    "Canceled. No live optimizer worker remained for this run.".to_string(),
                ),
                processed_configs: run.processed_configs,
                total_configs: run.total_configs,
                progress: run.progress,
                queue_position: None,
                eta_ms: None,
                execution_time_ms: run.execution_time_ms,
                queued_at: Some(run.queued_at.timestamp_millis()),
                started_at: run.started_at.map(|value| value.timestamp_millis()),
                finished_at: Some(finished_at.timestamp_millis()),
                error: None,
                partial_results: None,
            },
        ));

        return Ok(Json(OptimizeRunSummary {
            id: run.id.to_string(),
            name: run.name,
            trigger_source: run.trigger_source,
            schedule_id: run.schedule_id.map(|value| value.to_string()),
            status: "canceled".to_string(),
            request_summary: summarize_request(&run.request),
            result_summary: summarize_result(&run.result),
            error: None,
            queue_position: None,
            eta_ms: None,
            total_configs: run.total_configs,
            processed_configs: run.processed_configs,
            progress: run.progress,
            execution_time_ms: run.execution_time_ms,
            created_at: run.created_at.timestamp_millis(),
            queued_at: run.queued_at.timestamp_millis(),
            started_at: run.started_at.map(|value| value.timestamp_millis()),
            finished_at: Some(finished_at.timestamp_millis()),
        }));
    }

    let new_status = if status == "queued" {
        "canceled"
    } else {
        "canceling"
    };
    let finished_at = (new_status == "canceled").then_some(Utc::now());
    repo.update_status(run_id, new_status, None, finished_at, None)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state.optimizer_queue().cancel(run_id).await;
    let updated_timing = OptimizeRunTiming {
        queue_position: None,
        eta_ms: if new_status == "canceling" {
            estimate_running_eta_ms(
                run.started_at,
                run.processed_configs,
                run.total_configs,
                average_completed_ms,
            )
        } else {
            None
        },
    };
    state.emit_event(AppEvent::new(
        auth.id,
        AppEventPayload::OptimizerUpdate {
            run_id: run_id.to_string(),
            trigger_source: Some(run.trigger_source.clone()),
            schedule_id: run.schedule_id.map(|value| value.to_string()),
            status: new_status.to_string(),
            stage: None,
            stage_progress: None,
            stage_current: None,
            stage_total: None,
            message: (new_status == "canceling").then_some(
                "Cancel requested. Waiting for the current data fetch or GPU batch to finish."
                    .to_string(),
            ),
            processed_configs: run.processed_configs,
            total_configs: run.total_configs,
            progress: run.progress,
            queue_position: updated_timing.queue_position,
            eta_ms: updated_timing.eta_ms,
            execution_time_ms: run.execution_time_ms,
            queued_at: Some(run.queued_at.timestamp_millis()),
            started_at: run.started_at.map(|value| value.timestamp_millis()),
            finished_at: finished_at.map(|value| value.timestamp_millis()),
            error: None,
            partial_results: None,
        },
    ));

    Ok(Json(OptimizeRunSummary {
        id: run.id.to_string(),
        name: run.name,
        trigger_source: run.trigger_source,
        schedule_id: run.schedule_id.map(|value| value.to_string()),
        status: new_status.to_string(),
        request_summary: summarize_request(&run.request),
        result_summary: summarize_result(&run.result),
        error: run.error,
        queue_position: updated_timing.queue_position,
        eta_ms: updated_timing.eta_ms,
        total_configs: run.total_configs,
        processed_configs: run.processed_configs,
        progress: run.progress,
        execution_time_ms: run.execution_time_ms,
        created_at: run.created_at.timestamp_millis(),
        queued_at: run.queued_at.timestamp_millis(),
        started_at: run.started_at.map(|value| value.timestamp_millis()),
        finished_at: finished_at.map(|value| value.timestamp_millis()),
    }))
}
