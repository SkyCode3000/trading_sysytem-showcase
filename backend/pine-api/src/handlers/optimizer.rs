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
    GridResultApi,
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
    pub status: String,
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
    pub status: String,
    pub request: serde_json::Value,
    pub result: Option<GridOptimizeApiResponse>,
    pub partial_results: Option<Vec<GridResultApi>>,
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

pub async fn optimizer_run(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<OptimizeRunRequest>,
) -> Result<Json<OptimizeRunResponse>, (StatusCode, Json<ErrorResponse>)> {
    let request_json = serde_json::to_value(&req.request)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let record = repo
        .create_run(auth.id, req.name.as_deref(), &request_json, None)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state
        .optimizer_queue()
        .enqueue(record.id, auth.id, req.request)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state.emit_event(AppEvent::new(
        auth.id,
        AppEventPayload::OptimizerUpdate {
            run_id: record.id.to_string(),
            status: record.status.clone(),
            processed_configs: record.processed_configs,
            total_configs: record.total_configs,
            progress: record.progress,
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
    let summaries = runs
        .into_iter()
        .map(|run| OptimizeRunSummary {
            id: run.id.to_string(),
            name: run.name,
            status: run.status,
            total_configs: run.total_configs,
            processed_configs: run.processed_configs,
            progress: run.progress,
            execution_time_ms: run.execution_time_ms,
            created_at: run.created_at.timestamp_millis(),
            queued_at: run.queued_at.timestamp_millis(),
            started_at: run.started_at.map(|value| value.timestamp_millis()),
            finished_at: run.finished_at.map(|value| value.timestamp_millis()),
        })
        .collect();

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
    let result = if run.status == "completed" {
        run.result.as_ref().and_then(|value| {
            serde_json::from_value(value.clone())
                .map_err(|e| tracing::warn!("Failed to deserialize optimizer result: {}", e))
                .ok()
        })
    } else {
        None
    };
    let partial_results = checkpoint.map(|value| value.partial_results);

    Ok(Json(OptimizeRunDetailResponse {
        id: run.id.to_string(),
        name: run.name,
        status: run.status,
        request: run.request,
        result,
        partial_results,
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
    let name = body
        .name
        .as_deref()
        .map(|value| value.to_string())
        .or_else(|| run_name.map(|value| format!("Repeat of {}", value)))
        .or_else(|| Some(format!("Repeat of {}", run_id)));

    let record = repo
        .create_run(auth.id, name.as_deref(), &run_request, None)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state
        .optimizer_queue()
        .enqueue(record.id, auth.id, request)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state.emit_event(AppEvent::new(
        auth.id,
        AppEventPayload::OptimizerUpdate {
            run_id: record.id.to_string(),
            status: record.status.clone(),
            processed_configs: record.processed_configs,
            total_configs: record.total_configs,
            progress: record.progress,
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
    if status == "completed" || status == "failed" || status == "canceled" {
        return Ok(Json(OptimizeRunSummary {
            id: run.id.to_string(),
            name: run.name,
            status: run.status,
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
    state.emit_event(AppEvent::new(
        auth.id,
        AppEventPayload::OptimizerUpdate {
            run_id: run_id.to_string(),
            status: new_status.to_string(),
            processed_configs: run.processed_configs,
            total_configs: run.total_configs,
            progress: run.progress,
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
        status: new_status.to_string(),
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
