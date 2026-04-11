//! Saved script CRUD and compile endpoints

use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::{header, HeaderValue, Response, StatusCode},
    Json,
};
use chrono::{DateTime, Utc};
use pine_compiler::CompilerConfig;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::PathBuf;
use uuid::Uuid;

use super::common::{error_response, error_response_with_code, ErrorResponse};
use crate::auth::{AuthUser, OptionalAuthUser};
use crate::compile_jobs::{StrategyCompileArtifact, StrategyCompileStatus};
use crate::compiler_cache::{
    compile_cached, compiled_ir_artifact_skip_reason, estimate_ir_persistence,
};
use crate::error::ApiError;
use crate::events::{AppEvent, AppEventPayload};
use crate::paths::strategy_artifacts_dir;
use crate::repositories::strategy_engine_status_repo::StrategyEngineStatusUpsertRequest;
use crate::repositories::strategy_repo::{
    SavedScriptSummary, StrategySaveRequest, StrategyWithCode,
};
use crate::state::AppState;
use pine_ir::program::PineVersion;
use pine_ir::{ErrorCode, ErrorMetadata};

mod artifacts;
mod compile_flow;
mod compile_status;
mod types;

use artifacts::*;
pub use compile_flow::resume_interrupted_strategy_compiles;
pub(crate) use compile_flow::{
    queue_owned_strategy_compile, save_owned_strategy_and_queue_compile,
    save_owned_strategy_without_queue_compile,
};
use compile_status::*;
use types::{normalize_kind, ScriptListQuery};
pub use types::{SaveStrategyRequest, ScriptResponse, ScriptSummaryResponse, StrategyResponse};

const COMPILE_STATUS_FILE: &str = "compile-status.json";
const SCRIPT_LIST_DEFAULT_LIMIT: i64 = 200;
const SCRIPT_LIST_MAX_LIMIT: i64 = 500;

fn script_list_search_term(query: &ScriptListQuery) -> Option<String> {
    query
        .q
        .as_deref()
        .or(query.query.as_deref())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

fn script_list_limit(value: Option<i64>) -> i64 {
    value
        .unwrap_or(SCRIPT_LIST_DEFAULT_LIMIT)
        .clamp(1, SCRIPT_LIST_MAX_LIMIT)
}

fn script_list_offset(value: Option<i64>) -> i64 {
    value.unwrap_or(0).max(0)
}

fn script_list_is_windowed(query: &ScriptListQuery) -> bool {
    query.limit.is_some()
        || query.offset.is_some()
        || query.ids.as_deref().is_some_and(|ids| !ids.trim().is_empty())
        || script_list_search_term(query).is_some()
}

fn parse_script_list_ids(raw: Option<&str>) -> Result<Vec<Uuid>, (StatusCode, Json<ErrorResponse>)> {
    let Some(raw) = raw else {
        return Ok(Vec::new());
    };
    raw.split(',')
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| {
            Uuid::parse_str(value).map_err(|_| {
                error_response_with_code(
                    StatusCode::BAD_REQUEST,
                    ErrorCode::ApiInvalidRequest,
                    format!("Invalid strategy id {value}"),
                    ErrorMetadata::default(),
                )
            })
        })
        .collect()
}

/// List all saved scripts without loading their full source code.
pub async fn list_scripts(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
    Query(query): Query<ScriptListQuery>,
) -> Result<Json<Vec<ScriptSummaryResponse>>, (StatusCode, Json<ErrorResponse>)> {
    let ids = parse_script_list_ids(query.ids.as_deref())?;
    if !ids.is_empty() {
        let items = state
            .strategy_repo()
            .list_visible_summaries_by_ids(auth.id, &ids)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        return Ok(Json(items.into_iter().map(ScriptSummaryResponse::from).collect()));
    }

    if script_list_is_windowed(&query) {
        let search = script_list_search_term(&query);
        let items = state
            .strategy_repo()
            .list_visible_summaries(
                auth.id,
                search.as_deref(),
                script_list_limit(query.limit),
                script_list_offset(query.offset),
            )
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        return Ok(Json(items.into_iter().map(ScriptSummaryResponse::from).collect()));
    }

    let mut scripts = state
        .strategy_repo()
        .list_public_summaries()
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    if let Some(owner_id) = auth.id {
        let mut owned = state
            .strategy_repo()
            .list_owned_summaries(owner_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        scripts.append(&mut owned);
    }
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for item in scripts {
        if seen.insert(item.strategy.id) {
            out.push(ScriptSummaryResponse::from(item));
        }
    }

    Ok(Json(out))
}

pub async fn list_strategies(
    state: State<AppState>,
    auth: OptionalAuthUser,
    query: Query<ScriptListQuery>,
) -> Result<Json<Vec<ScriptSummaryResponse>>, (StatusCode, Json<ErrorResponse>)> {
    list_scripts(state, auth, query).await
}

/// Get saved script by ID.
pub async fn get_script(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
    Path(id): Path<String>,
) -> Result<Json<ScriptResponse>, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid strategy id {id}"),
            ErrorMetadata::default(),
        )
    })?;
    let strategy = state
        .strategy_repo()
        .get(strategy_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    match strategy {
        Some(s) => {
            let is_owner = auth.id.map(|id| id == s.strategy.owner_id).unwrap_or(false);
            if s.strategy.is_public || is_owner {
                Ok(Json(ScriptResponse::from(s)))
            } else {
                Err(error_response_with_code(
                    StatusCode::NOT_FOUND,
                    ErrorCode::ApiInvalidRequest,
                    format!("Strategy {} not found", id),
                    ErrorMetadata::default(),
                ))
            }
        }
        None => Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Strategy {} not found", id),
            ErrorMetadata::default(),
        )),
    }
}

pub async fn get_strategy(
    state: State<AppState>,
    auth: OptionalAuthUser,
    id: Path<String>,
) -> Result<Json<ScriptResponse>, (StatusCode, Json<ErrorResponse>)> {
    get_script(state, auth, id).await
}

/// Save or update saved script.
pub async fn save_script(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SaveStrategyRequest>,
) -> Result<Json<ScriptResponse>, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = match req.id {
        Some(id) => Uuid::parse_str(&id).map_err(|_| {
            error_response_with_code(
                StatusCode::BAD_REQUEST,
                ErrorCode::ApiInvalidRequest,
                format!("Invalid strategy id {id}"),
                ErrorMetadata::default(),
            )
        })?,
        None => Uuid::new_v4(),
    };
    let save_req = StrategySaveRequest {
        id: strategy_id,
        owner_id: auth.id,
        name: req.name,
        kind: normalize_kind(req.kind),
        is_public: req.is_public.unwrap_or(true),
        code: req.code,
        inputs_schema: req.inputs_schema.unwrap_or_else(|| serde_json::json!({})),
    };

    let (strategy, _initial_status) =
        save_owned_strategy_and_queue_compile(&state, auth.id, save_req)
            .await
            .map_err(error_response)?;

    Ok(Json(ScriptResponse::from(strategy)))
}

pub async fn save_strategy(
    state: State<AppState>,
    auth: AuthUser,
    req: Json<SaveStrategyRequest>,
) -> Result<Json<ScriptResponse>, (StatusCode, Json<ErrorResponse>)> {
    save_script(state, auth, req).await
}

pub async fn get_strategy_compile_status(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
    Path(id): Path<String>,
) -> Result<Json<StrategyCompileStatus>, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid strategy id {id}"),
            ErrorMetadata::default(),
        )
    })?;
    let strategy = visible_strategy(&state, &auth, strategy_id).await?;
    if let Some(status) = state.compile_jobs().get(strategy_id).await {
        if status.version == strategy.version {
            return Ok(Json(status));
        }
    }
    Ok(Json(strategy_compile_status_or_default(&strategy)))
}

pub async fn queue_strategy_compile(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<StrategyCompileStatus>, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid strategy id {id}"),
            ErrorMetadata::default(),
        )
    })?;
    let visible_auth = OptionalAuthUser { id: Some(auth.id) };
    let strategy = visible_strategy(&state, &visible_auth, strategy_id).await?;
    ensure_owned_strategy(&auth, &strategy, &id)?;
    let status = queue_owned_strategy_compile(&state, auth.id, strategy).await;
    Ok(Json(status))
}

pub async fn download_strategy_artifact(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
    Path((id, artifact_id)): Path<(String, String)>,
) -> Result<Response<Body>, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid strategy id {id}"),
            ErrorMetadata::default(),
        )
    })?;
    let strategy = visible_strategy(&state, &auth, strategy_id).await?;
    let status = state
        .compile_jobs()
        .get(strategy_id)
        .await
        .filter(|status| status.version == strategy.version)
        .or_else(|| load_compile_status_from_disk(strategy_id, strategy.version))
        .unwrap_or_else(|| strategy_compile_status_or_default(&strategy));
    let artifact = status
        .artifacts
        .iter()
        .find(|artifact| artifact.id == artifact_id)
        .cloned()
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                format!("Artifact {artifact_id} not found for strategy {id}"),
                ErrorMetadata::default(),
            )
        })?;
    let path = strategy_artifacts_dir(strategy_id, strategy.version).join(&artifact.file_name);
    let bytes = tokio::fs::read(&path)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let mut response = Response::new(Body::from(bytes));
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static(content_type_for_file(&artifact.file_name)),
    );
    let disposition = format!("attachment; filename=\"{}\"", artifact.file_name);
    response.headers_mut().insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_str(&disposition)
            .unwrap_or_else(|_| HeaderValue::from_static("attachment")),
    );
    Ok(response)
}

/// Delete saved script.
pub async fn delete_script(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid strategy id {id}"),
            ErrorMetadata::default(),
        )
    })?;
    let deleted = state
        .strategy_repo()
        .delete_owned(strategy_id, auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    if deleted {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Strategy {} not found", id),
            ErrorMetadata::default(),
        ))
    }
}

pub async fn delete_strategy(
    state: State<AppState>,
    auth: AuthUser,
    id: Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    delete_script(state, auth, id).await
}

pub async fn get_script_compile_status(
    state: State<AppState>,
    auth: OptionalAuthUser,
    id: Path<String>,
) -> Result<Json<StrategyCompileStatus>, (StatusCode, Json<ErrorResponse>)> {
    get_strategy_compile_status(state, auth, id).await
}

pub async fn queue_script_compile(
    state: State<AppState>,
    auth: AuthUser,
    id: Path<String>,
) -> Result<Json<StrategyCompileStatus>, (StatusCode, Json<ErrorResponse>)> {
    queue_strategy_compile(state, auth, id).await
}

pub async fn download_script_artifact(
    state: State<AppState>,
    auth: OptionalAuthUser,
    id: Path<(String, String)>,
) -> Result<Response<Body>, (StatusCode, Json<ErrorResponse>)> {
    download_strategy_artifact(state, auth, id).await
}
