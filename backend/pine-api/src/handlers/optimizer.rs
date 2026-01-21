//! Optimizer run persistence endpoints.

use axum::{extract::{Path, Query, State}, http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::handlers::gpu::{run_grid_optimize, GridOptimizeApiRequest, GridOptimizeApiResponse};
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
    pub result: GridOptimizeApiResponse,
}

#[derive(Debug, Serialize)]
pub struct OptimizeRunSummary {
    pub id: String,
    pub name: Option<String>,
    pub status: String,
    pub total_configs: Option<i64>,
    pub execution_time_ms: Option<i64>,
    pub created_at: i64,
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
    pub result: Option<serde_json::Value>,
    pub total_configs: Option<i64>,
    pub execution_time_ms: Option<i64>,
    pub created_at: i64,
}

pub async fn optimizer_run(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<OptimizeRunRequest>,
) -> Result<Json<OptimizeRunResponse>, (StatusCode, Json<ErrorResponse>)> {
    let result = run_grid_optimize(&state, &req.request).await?;
    let request_json = serde_json::to_value(&req.request)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let result_json = serde_json::to_value(&result)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let record = repo
        .create_run(
            auth.id,
            req.name.as_deref(),
            &request_json,
            Some(&result_json),
            Some(result.total_configs as i64),
            Some(result.execution_time_ms as i64),
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(OptimizeRunResponse {
        run_id: record.id.to_string(),
        result,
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
            execution_time_ms: run.execution_time_ms,
            created_at: run.created_at.timestamp(),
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

    Ok(Json(OptimizeRunDetailResponse {
        id: run.id.to_string(),
        name: run.name,
        status: run.status,
        request: run.request,
        result: run.result,
        total_configs: run.total_configs,
        execution_time_ms: run.execution_time_ms,
        created_at: run.created_at.timestamp(),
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
    let result = run_grid_optimize(&state, &request).await?;
    let result_json = serde_json::to_value(&result)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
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
            &run_request,
            Some(&result_json),
            Some(result.total_configs as i64),
            Some(result.execution_time_ms as i64),
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(OptimizeRunResponse {
        run_id: record.id.to_string(),
        result,
    }))
}
