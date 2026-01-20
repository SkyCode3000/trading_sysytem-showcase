//! Bot management handlers

use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::repositories::bot_repo::{BotRecord, BotRepository};
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

#[derive(Debug, Deserialize)]
pub struct CreateBotRequest {
    pub strategy_id: Option<String>,
    pub symbol: String,
    pub timeframe: String,
    pub mode: Option<String>,
    pub config: Option<serde_json::Value>,
}

#[derive(Debug, Serialize)]
pub struct BotResponse {
    pub id: String,
    pub strategy_id: Option<String>,
    pub status: String,
    pub symbol: String,
    pub timeframe: String,
    pub mode: String,
    pub config: serde_json::Value,
    pub created_at: i64,
    pub updated_at: i64,
}

impl From<BotRecord> for BotResponse {
    fn from(bot: BotRecord) -> Self {
        Self {
            id: bot.id.to_string(),
            strategy_id: bot.strategy_id.map(|id| id.to_string()),
            status: bot.status,
            symbol: bot.symbol,
            timeframe: bot.timeframe,
            mode: bot.mode,
            config: bot.config,
            created_at: bot.created_at.timestamp_millis(),
            updated_at: bot.updated_at.timestamp_millis(),
        }
    }
}

pub async fn create_bot(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateBotRequest>,
) -> Result<Json<BotResponse>, (StatusCode, Json<ErrorResponse>)> {
    let mode = req.mode.unwrap_or_else(|| "strategy".to_string());
    let strategy_id = match req.strategy_id {
        Some(id) => Some(Uuid::parse_str(&id).map_err(|_| {
            error_response_with_code(
                StatusCode::BAD_REQUEST,
                ErrorCode::ApiInvalidRequest,
                "Invalid strategy id".to_string(),
                ErrorMetadata::default(),
            )
        })?),
        None => None,
    };

    let repo = BotRepository::new(state.db().pool().clone());
    let bot = repo
        .create(
            auth.id,
            strategy_id,
            &req.symbol,
            &req.timeframe,
            &mode,
            req.config.unwrap_or_else(|| serde_json::json!({})),
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(BotResponse::from(bot)))
}

pub async fn list_bots(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<Vec<BotResponse>>, (StatusCode, Json<ErrorResponse>)> {
    let repo = BotRepository::new(state.db().pool().clone());
    let bots = repo
        .list_owned(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    Ok(Json(bots.into_iter().map(BotResponse::from).collect()))
}

pub async fn start_bot(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    let bot_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Invalid bot id".to_string(),
            ErrorMetadata::default(),
        )
    })?;
    let repo = BotRepository::new(state.db().pool().clone());
    let bot = repo
        .get(bot_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let bot = bot.ok_or_else(|| {
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            "Bot not found".to_string(),
            ErrorMetadata::default(),
        )
    })?;
    if bot.owner_id != auth.id {
        return Err(error_response_with_code(
            StatusCode::FORBIDDEN,
            ErrorCode::ApiInvalidRequest,
            "Forbidden".to_string(),
            ErrorMetadata::default(),
        ));
    }
    repo.update_status(bot_id, auth.id, "starting")
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state
        .bot_manager()
        .start_bot(state.clone(), bot_id, auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    Ok(StatusCode::ACCEPTED)
}

pub async fn stop_bot(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    let bot_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Invalid bot id".to_string(),
            ErrorMetadata::default(),
        )
    })?;
    let repo = BotRepository::new(state.db().pool().clone());
    let bot = repo
        .get(bot_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let bot = bot.ok_or_else(|| {
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            "Bot not found".to_string(),
            ErrorMetadata::default(),
        )
    })?;
    if bot.owner_id != auth.id {
        return Err(error_response_with_code(
            StatusCode::FORBIDDEN,
            ErrorCode::ApiInvalidRequest,
            "Forbidden".to_string(),
            ErrorMetadata::default(),
        ));
    }
    repo.update_status(bot_id, auth.id, "stopping")
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state.bot_manager().stop_bot(bot_id).await;
    repo.update_status(bot_id, auth.id, "stopped")
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    Ok(StatusCode::OK)
}
