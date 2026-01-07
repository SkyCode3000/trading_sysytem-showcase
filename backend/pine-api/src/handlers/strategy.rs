//! Strategy CRUD endpoints

use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};

use super::common::ErrorResponse;
use crate::state::AppState;
use crate::storage::Strategy;

#[derive(Debug, Deserialize)]
pub struct SaveStrategyRequest {
    pub id: Option<String>,
    pub name: String,
    pub code: String,
}

#[derive(Debug, Serialize)]
pub struct StrategyResponse {
    pub id: String,
    pub name: String,
    pub code: String,
    pub created_at: i64,
    pub updated_at: i64,
}

impl From<Strategy> for StrategyResponse {
    fn from(s: Strategy) -> Self {
        Self {
            id: s.id,
            name: s.name,
            code: s.code,
            created_at: s.created_at,
            updated_at: s.updated_at,
        }
    }
}

/// List all strategies
pub async fn list_strategies(
    State(state): State<AppState>,
) -> Result<Json<Vec<StrategyResponse>>, (StatusCode, Json<ErrorResponse>)> {
    let strategies = state.strategy_storage().list().map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: "STORAGE_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;

    Ok(Json(
        strategies.into_iter().map(StrategyResponse::from).collect(),
    ))
}

/// Get strategy by ID
pub async fn get_strategy(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<StrategyResponse>, (StatusCode, Json<ErrorResponse>)> {
    let strategy = state.strategy_storage().get(&id).map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: "STORAGE_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;

    match strategy {
        Some(s) => Ok(Json(StrategyResponse::from(s))),
        None => Err((
            StatusCode::NOT_FOUND,
            Json(ErrorResponse {
                error: "NOT_FOUND".to_string(),
                message: format!("Strategy {} not found", id),
            }),
        )),
    }
}

/// Save or update strategy
pub async fn save_strategy(
    State(state): State<AppState>,
    Json(req): Json<SaveStrategyRequest>,
) -> Result<Json<StrategyResponse>, (StatusCode, Json<ErrorResponse>)> {
    let now = chrono::Utc::now().timestamp_millis();
    let id = req.id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

    let strategy = Strategy {
        id: id.clone(),
        name: req.name,
        code: req.code,
        created_at: now,
        updated_at: now,
    };

    state.strategy_storage().save(&strategy).map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: "STORAGE_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;

    Ok(Json(StrategyResponse::from(strategy)))
}

/// Delete strategy
pub async fn delete_strategy(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    let deleted = state.strategy_storage().delete(&id).map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: "STORAGE_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;

    if deleted {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err((
            StatusCode::NOT_FOUND,
            Json(ErrorResponse {
                error: "NOT_FOUND".to_string(),
                message: format!("Strategy {} not found", id),
            }),
        ))
    }
}
