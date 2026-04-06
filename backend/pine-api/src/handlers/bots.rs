//! Bot management handlers

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use chrono::{TimeZone, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::paper_trade::{
    PaperMarketTick, PaperOrderRequest, PaperOrderStatus, PaperOrderType, PaperSide,
    PaperTimeInForce, SymbolRules,
};
use crate::repositories::bot_repo::{BotRecord, BotRepository};
use crate::repositories::paper_repo::PaperRepository;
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
    pub stats: Option<serde_json::Value>,
}

impl BotResponse {
    fn from_record(bot: BotRecord, stats: Option<serde_json::Value>) -> Self {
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
            stats,
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct BotListQuery {
    pub limit: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct BotLogsQuery {
    pub limit: Option<i64>,
    pub before: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct BotOrderResponse {
    pub id: String,
    pub order_id: Option<String>,
    pub side: String,
    pub order_type: String,
    pub qty: f64,
    pub price: Option<f64>,
    pub status: String,
    pub filled_qty: f64,
    pub avg_fill_price: Option<f64>,
    pub created_at: i64,
}

#[derive(Debug, Serialize)]
pub struct BotFillResponse {
    pub id: String,
    pub order_id: Option<String>,
    pub price: f64,
    pub qty: f64,
    pub fee: f64,
    pub timestamp: i64,
}

#[derive(Debug, Serialize)]
pub struct BotLogResponse {
    pub id: String,
    pub run_id: Option<String>,
    pub level: String,
    pub message: String,
    pub context: serde_json::Value,
    pub created_at: i64,
}

#[derive(Debug, Serialize)]
pub struct BotPositionActionResponse {
    pub order: BotOrderResponse,
    pub fills: Vec<BotFillResponse>,
}

#[derive(Debug, Default, Deserialize, Serialize)]
struct BotStatsPayload {
    realized_pnl: f64,
    unrealized_pnl: f64,
    net_pnl: f64,
    position_qty: f64,
    position_avg_price: f64,
    fees_paid: f64,
    orders: u64,
    trades: u64,
    last_price: Option<f64>,
    last_update: Option<i64>,
}

impl BotStatsPayload {
    fn from_value(value: Option<serde_json::Value>) -> Self {
        value
            .and_then(|v| serde_json::from_value(v).ok())
            .unwrap_or_default()
    }

    fn apply_position(&mut self, position: Option<&crate::paper_trade::PaperPosition>) {
        if let Some(position) = position {
            self.position_qty = position.qty;
            self.position_avg_price = position.avg_price;
            self.realized_pnl = position.realized_pnl;
            self.unrealized_pnl = position.unrealized_pnl;
        } else {
            self.position_qty = 0.0;
            self.position_avg_price = 0.0;
            self.realized_pnl = 0.0;
            self.unrealized_pnl = 0.0;
        }
    }

    fn finalize(&mut self) {
        self.net_pnl = self.realized_pnl + self.unrealized_pnl - self.fees_paid;
    }

    fn to_value(&self) -> serde_json::Value {
        serde_json::to_value(self).unwrap_or_else(|_| serde_json::json!({}))
    }
}

async fn hydrate_symbol_rules(state: &AppState, symbol: &str) {
    if let Ok(meta) = state.data_provider().get_symbol_metadata(symbol).await {
        let rules = SymbolRules {
            mintick: meta.mintick,
            min_qty: meta.min_qty,
            max_qty: meta.max_qty,
            qty_step: meta.qty_step,
            min_notional: meta.min_notional,
        };
        state.paper_trade().set_symbol_rules(symbol, rules).await;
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

    Ok(Json(BotResponse::from_record(bot, None)))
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

    let mut responses = Vec::with_capacity(bots.len());
    for bot in bots {
        let stats = repo
            .latest_run(bot.id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?
            .map(|run| run.stats);
        responses.push(BotResponse::from_record(bot, stats));
    }

    Ok(Json(responses))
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

pub async fn delete_bot(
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

    state.bot_manager().stop_bot(bot_id).await;

    let deleted = repo
        .delete_owned(bot_id, auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    if deleted {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            "Bot not found".to_string(),
            ErrorMetadata::default(),
        ))
    }
}

pub async fn list_bot_orders(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Query(query): Query<BotListQuery>,
) -> Result<Json<Vec<BotOrderResponse>>, (StatusCode, Json<ErrorResponse>)> {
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

    let limit = query.limit.unwrap_or(100).clamp(1, 1000);
    let orders = repo
        .list_bot_orders(bot_id, limit)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let response = orders
        .into_iter()
        .map(|order| BotOrderResponse {
            id: order.id.to_string(),
            order_id: order.order_id,
            side: order.side,
            order_type: order.order_type,
            qty: order.qty,
            price: order.price,
            status: order.status,
            filled_qty: order.filled_qty,
            avg_fill_price: order.avg_fill_price,
            created_at: order.created_at.timestamp_millis(),
        })
        .collect();
    Ok(Json(response))
}

pub async fn list_bot_fills(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Query(query): Query<BotListQuery>,
) -> Result<Json<Vec<BotFillResponse>>, (StatusCode, Json<ErrorResponse>)> {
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

    let limit = query.limit.unwrap_or(100).clamp(1, 1000);
    let fills = repo
        .list_bot_fills(bot_id, limit)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let response = fills
        .into_iter()
        .map(|fill| BotFillResponse {
            id: fill.id.to_string(),
            order_id: fill.order_id,
            price: fill.price,
            qty: fill.qty,
            fee: fill.fee,
            timestamp: fill.timestamp.timestamp_millis(),
        })
        .collect();
    Ok(Json(response))
}

pub async fn list_bot_logs(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Query(query): Query<BotLogsQuery>,
) -> Result<Json<Vec<BotLogResponse>>, (StatusCode, Json<ErrorResponse>)> {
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

    let limit = query.limit.unwrap_or(200).clamp(1, 500);
    let before = query
        .before
        .and_then(|ms| Utc.timestamp_millis_opt(ms).single());
    let logs = repo
        .list_logs(bot_id, limit, before)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let response = logs
        .into_iter()
        .map(|log| BotLogResponse {
            id: log.id.to_string(),
            run_id: log.run_id.map(|id| id.to_string()),
            level: log.level,
            message: log.message,
            context: log.context,
            created_at: log.created_at.timestamp_millis(),
        })
        .collect();
    Ok(Json(response))
}

pub async fn cancel_bot_order(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((id, order_id)): Path<(String, String)>,
) -> Result<Json<BotOrderResponse>, (StatusCode, Json<ErrorResponse>)> {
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
    if state.bot_manager().is_running(bot_id).await {
        let order = state
            .bot_manager()
            .cancel_order(bot_id, order_id.clone())
            .await
            .map_err(|message| {
                error_response_with_code(
                    StatusCode::BAD_REQUEST,
                    ErrorCode::ApiInvalidRequest,
                    message,
                    ErrorMetadata::default(),
                )
            })?;

        let status = format!("{:?}", order.status).to_lowercase();
        let side = format!("{:?}", order.side).to_lowercase();
        let order_type = format!("{:?}", order.order_type).to_lowercase();
        return Ok(Json(BotOrderResponse {
            id: order.id.clone(),
            order_id: Some(order.id),
            side,
            order_type,
            qty: order.qty,
            price: order.price,
            status,
            filled_qty: order.filled_qty,
            avg_fill_price: order.avg_fill_price,
            created_at: order.created_at,
        }));
    }

    let bot_order = repo
        .get_bot_order_by_order_id(bot_id, &order_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let bot_order = bot_order.ok_or_else(|| {
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            "Order not found".to_string(),
            ErrorMetadata::default(),
        )
    })?;
    let status = bot_order.status.to_lowercase();
    if status != "new" && status != "partially_filled" {
        return Err(error_response_with_code(
            StatusCode::CONFLICT,
            ErrorCode::ApiInvalidRequest,
            "Order is not cancelable.".to_string(),
            ErrorMetadata::default(),
        ));
    }

    let order = state
        .paper_trade()
        .cancel_order(&order_id)
        .await
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                "Order not found".to_string(),
                ErrorMetadata::default(),
            )
        })?;
    if order.account_id != auth.id.to_string() {
        return Err(error_response_with_code(
            StatusCode::FORBIDDEN,
            ErrorCode::ApiInvalidRequest,
            "Forbidden".to_string(),
            ErrorMetadata::default(),
        ));
    }

    let paper_repo = PaperRepository::new(state.db().pool().clone());
    paper_repo
        .upsert_orders(auth.id, &[order.clone()])
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let status = format!("{:?}", order.status).to_lowercase();
    let side = format!("{:?}", order.side).to_lowercase();
    let order_type = format!("{:?}", order.order_type).to_lowercase();
    repo.upsert_bot_order(
        bot_id,
        Some(order.id.as_str()),
        &side,
        &order_type,
        order.qty,
        order.price,
        &status,
        order.filled_qty,
        order.avg_fill_price,
    )
    .await
    .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(BotOrderResponse {
        id: bot_order.id.to_string(),
        order_id: Some(order.id),
        side,
        order_type,
        qty: order.qty,
        price: order.price,
        status,
        filled_qty: order.filled_qty,
        avg_fill_price: order.avg_fill_price,
        created_at: order.created_at,
    }))
}

pub async fn close_bot_position(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<BotPositionActionResponse>, (StatusCode, Json<ErrorResponse>)> {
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
    if state.bot_manager().is_running(bot_id).await {
        let action = state
            .bot_manager()
            .close_position(bot_id)
            .await
            .map_err(|message| {
                error_response_with_code(
                    StatusCode::BAD_REQUEST,
                    ErrorCode::ApiInvalidRequest,
                    message,
                    ErrorMetadata::default(),
                )
            })?;
        let status = format!("{:?}", action.order.status).to_lowercase();
        let side = format!("{:?}", action.order.side).to_lowercase();
        let order_type = format!("{:?}", action.order.order_type).to_lowercase();
        return Ok(Json(BotPositionActionResponse {
            order: BotOrderResponse {
                id: action.order.id.clone(),
                order_id: Some(action.order.id.clone()),
                side,
                order_type,
                qty: action.order.qty,
                price: action.order.price,
                status,
                filled_qty: action.order.filled_qty,
                avg_fill_price: action.order.avg_fill_price,
                created_at: action.order.created_at,
            },
            fills: action
                .fills
                .into_iter()
                .map(|fill| BotFillResponse {
                    id: fill.order_id.clone(),
                    order_id: Some(fill.order_id),
                    price: fill.price,
                    qty: fill.qty,
                    fee: fill.commission,
                    timestamp: fill.timestamp,
                })
                .collect(),
        }));
    }

    hydrate_symbol_rules(&state, &bot.symbol).await;

    let account_id = auth.id.to_string();
    let mut account_currency = "USDT".to_string();
    if let Ok(meta) = state.data_provider().get_symbol_metadata(&bot.symbol).await {
        if let Some(currency) = meta.currency.as_ref() {
            if !currency.trim().is_empty() {
                account_currency = currency.clone();
            }
        }
    }
    state
        .paper_trade()
        .ensure_account(&account_id, &account_currency)
        .await;

    let positions = state.paper_trade().list_positions(Some(&account_id)).await;
    let position = positions
        .iter()
        .find(|pos| pos.symbol == bot.symbol)
        .cloned()
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::BAD_REQUEST,
                ErrorCode::ApiInvalidRequest,
                "No open position for this symbol.".to_string(),
                ErrorMetadata::default(),
            )
        })?;
    if position.qty.abs() < 1e-12 {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Position size is zero.".to_string(),
            ErrorMetadata::default(),
        ));
    }

    let bars = state
        .data_provider()
        .get_ohlcv(&bot.symbol, &bot.timeframe, None, None, Some(1))
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let last_bar = bars.last().ok_or_else(|| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Unable to fetch latest price.".to_string(),
            ErrorMetadata::default(),
        )
    })?;
    let last_price = last_bar.close;
    let last_time = last_bar.time;

    let side = if position.qty > 0.0 {
        PaperSide::Sell
    } else {
        PaperSide::Buy
    };
    state
        .paper_trade()
        .set_last_price(&bot.symbol, last_price)
        .await;
    let order = state
        .paper_trade()
        .submit_order(PaperOrderRequest {
            account_id: account_id.clone(),
            symbol: bot.symbol.clone(),
            side,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: position.qty.abs(),
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
        })
        .await;
    if order.status == PaperOrderStatus::Rejected {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Close order rejected.".to_string(),
            ErrorMetadata::default(),
        ));
    }

    let update = state
        .paper_trade()
        .process_tick(
            &bot.symbol,
            PaperMarketTick {
                time: last_time,
                price: last_price,
                volume: f64::INFINITY,
            },
        )
        .await;

    let paper_repo = PaperRepository::new(state.db().pool().clone());
    paper_repo
        .upsert_orders(auth.id, &[order.clone()])
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    paper_repo
        .upsert_positions(auth.id, &update.positions)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    paper_repo
        .insert_fills(auth.id, &update.fills)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    paper_repo
        .upsert_orders(auth.id, &update.orders)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let updated_order = update
        .orders
        .iter()
        .find(|item| item.id == order.id)
        .cloned()
        .unwrap_or(order.clone());
    let status = format!("{:?}", updated_order.status).to_lowercase();
    let side = format!("{:?}", updated_order.side).to_lowercase();
    let order_type = format!("{:?}", updated_order.order_type).to_lowercase();
    repo.upsert_bot_order(
        bot_id,
        Some(updated_order.id.as_str()),
        &side,
        &order_type,
        updated_order.qty,
        updated_order.price,
        &status,
        updated_order.filled_qty,
        updated_order.avg_fill_price,
    )
    .await
    .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let bot_fills: Vec<_> = update
        .fills
        .iter()
        .filter(|fill| fill.order_id == updated_order.id)
        .cloned()
        .collect();
    if !bot_fills.is_empty() {
        repo.insert_bot_fills(bot_id, &bot_fills)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    }

    if let Some(run) = repo
        .latest_run(bot_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
    {
        let mut stats = BotStatsPayload::from_value(Some(run.stats));
        stats.orders = stats.orders.saturating_add(1);
        stats.trades = stats.trades.saturating_add(bot_fills.len() as u64);
        let fees: f64 = bot_fills.iter().map(|fill| fill.commission).sum();
        stats.fees_paid += fees;
        let position_state = update
            .positions
            .iter()
            .find(|pos| pos.account_id == account_id && pos.symbol == bot.symbol);
        stats.apply_position(position_state);
        stats.last_price = Some(last_price);
        stats.last_update = Some(last_time);
        stats.finalize();
        repo.update_run_stats(run.id, stats.to_value())
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    }

    let response = BotPositionActionResponse {
        order: BotOrderResponse {
            id: updated_order.id.clone(),
            order_id: Some(updated_order.id.clone()),
            side,
            order_type,
            qty: updated_order.qty,
            price: updated_order.price,
            status,
            filled_qty: updated_order.filled_qty,
            avg_fill_price: updated_order.avg_fill_price,
            created_at: updated_order.created_at,
        },
        fills: bot_fills
            .into_iter()
            .map(|fill| BotFillResponse {
                id: fill.order_id.clone(),
                order_id: Some(fill.order_id),
                price: fill.price,
                qty: fill.qty,
                fee: fill.commission,
                timestamp: fill.timestamp,
            })
            .collect(),
    };

    Ok(Json(response))
}
