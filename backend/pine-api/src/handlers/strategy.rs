//! Strategy CRUD endpoints

use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use uuid::Uuid;

use super::common::{error_response, error_response_with_code, ErrorResponse};
use crate::error::ApiError;
use crate::state::AppState;
use crate::auth::{AuthUser, OptionalAuthUser};
use crate::repositories::strategy_repo::{StrategySaveRequest, StrategyWithCode};
use pine_ir::{ErrorCode, ErrorMetadata};

#[derive(Debug, Deserialize)]
pub struct SaveStrategyRequest {
    pub id: Option<String>,
    pub name: String,
    pub code: String,
    pub kind: Option<String>,
    pub is_public: Option<bool>,
    pub inputs_schema: Option<serde_json::Value>,
}

#[derive(Debug, Serialize)]
pub struct StrategyResponse {
    pub id: String,
    pub name: String,
    pub code: String,
    pub kind: String,
    pub is_public: bool,
    pub version: i32,
    pub created_at: i64,
    pub updated_at: i64,
}

impl From<StrategyWithCode> for StrategyResponse {
    fn from(s: StrategyWithCode) -> Self {
        Self {
            id: s.strategy.id.to_string(),
            name: s.strategy.name,
            code: s.code,
            kind: s.strategy.kind,
            is_public: s.strategy.is_public,
            version: s.version,
            created_at: s.strategy.created_at.timestamp_millis(),
            updated_at: s.strategy.updated_at.timestamp_millis(),
        }
    }
}

fn normalize_kind(raw: Option<String>) -> String {
    match raw.as_deref() {
        Some("indicator") => "indicator",
        _ => "strategy",
    }
    .to_string()
}

/// List all strategies
pub async fn list_strategies(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
) -> Result<Json<Vec<StrategyResponse>>, (StatusCode, Json<ErrorResponse>)> {
    let mut strategies = state
        .strategy_repo()
        .list_public()
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    if let Some(owner_id) = auth.id {
        let mut owned = state
            .strategy_repo()
            .list_owned(owner_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        strategies.append(&mut owned);
    }
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for item in strategies {
        if seen.insert(item.strategy.id) {
            out.push(StrategyResponse::from(item));
        }
    }

    Ok(Json(out))
}

/// Get strategy by ID
pub async fn get_strategy(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
    Path(id): Path<String>,
) -> Result<Json<StrategyResponse>, (StatusCode, Json<ErrorResponse>)> {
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
                Ok(Json(StrategyResponse::from(s)))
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

/// Save or update strategy
pub async fn save_strategy(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SaveStrategyRequest>,
) -> Result<Json<StrategyResponse>, (StatusCode, Json<ErrorResponse>)> {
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

    let strategy = state
        .strategy_repo()
        .save(save_req)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(StrategyResponse::from(strategy)))
}

/// Delete strategy
pub async fn delete_strategy(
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
