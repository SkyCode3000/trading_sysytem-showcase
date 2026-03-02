//! Paper trading handlers

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::Deserialize;

use super::common::{error_response_with_code, ErrorResponse};
use crate::auth::AuthUser;
use crate::paper_trade::{
    PaperAccount, PaperAccountMetrics, PaperMarketBar, PaperMarketTick, PaperMarketUpdate,
    PaperOrder, PaperOrderRequest, PaperTradeSnapshot, SymbolRules,
};
use crate::repositories::paper_repo::PaperRepository;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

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

#[derive(Debug, Deserialize)]
pub struct PaperAccountRequest {
    pub account_id: String,
    pub currency: String,
    pub balance: f64,
}

#[derive(Debug, Deserialize)]
pub struct PaperMarketBarRequest {
    pub symbol: String,
    pub bar: PaperMarketBar,
}

#[derive(Debug, Deserialize)]
pub struct PaperMarketTickRequest {
    pub symbol: String,
    pub tick: PaperMarketTick,
}

#[derive(Debug, Deserialize)]
pub struct PaperAccountQuery {
    pub account_id: Option<String>,
}

pub async fn paper_upsert_account(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<PaperAccountRequest>,
) -> Result<Json<PaperAccount>, (StatusCode, Json<ErrorResponse>)> {
    let account = state
        .paper_trade()
        .upsert_account(&auth.id.to_string(), &req.currency, req.balance)
        .await;
    let repo = PaperRepository::new(state.db().pool().clone());
    repo.upsert_account(auth.id, &account).await.map_err(|e| {
        error_response_with_code(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorCode::ApiInternal,
            e.to_string(),
            ErrorMetadata::default(),
        )
    })?;
    Ok(Json(account))
}

pub async fn paper_get_account(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(account_id): Path<String>,
) -> Result<Json<PaperAccount>, (StatusCode, Json<ErrorResponse>)> {
    if account_id != auth.id.to_string() {
        return Err(error_response_with_code(
            StatusCode::FORBIDDEN,
            ErrorCode::ApiInvalidRequest,
            "Forbidden".to_string(),
            ErrorMetadata::default(),
        ));
    }
    let account = state
        .paper_trade()
        .get_account(&account_id)
        .await
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                format!("Paper account {account_id} not found."),
                ErrorMetadata::default(),
            )
        })?;
    Ok(Json(account))
}

pub async fn paper_submit_order(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(mut req): Json<PaperOrderRequest>,
) -> Result<Json<PaperOrder>, (StatusCode, Json<ErrorResponse>)> {
    hydrate_symbol_rules(&state, &req.symbol).await;
    req.account_id = auth.id.to_string();
    let order = state.paper_trade().submit_order(req).await;
    if order.status == crate::paper_trade::PaperOrderStatus::Rejected {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Order rejected.",
            ErrorMetadata::default(),
        ));
    }
    let repo = PaperRepository::new(state.db().pool().clone());
    repo.upsert_orders(auth.id, &[order.clone()])
        .await
        .map_err(|e| {
            error_response_with_code(
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::ApiInternal,
                e.to_string(),
                ErrorMetadata::default(),
            )
        })?;
    Ok(Json(order))
}

pub async fn paper_cancel_order(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(order_id): Path<String>,
) -> Result<Json<PaperOrder>, (StatusCode, Json<ErrorResponse>)> {
    let order = state
        .paper_trade()
        .cancel_order(&order_id)
        .await
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                format!("Paper order {order_id} not found."),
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
    let repo = PaperRepository::new(state.db().pool().clone());
    repo.upsert_orders(auth.id, &[order.clone()])
        .await
        .map_err(|e| {
            error_response_with_code(
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::ApiInternal,
                e.to_string(),
                ErrorMetadata::default(),
            )
        })?;
    Ok(Json(order))
}

pub async fn paper_snapshot(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(account_id): Path<String>,
) -> Result<Json<PaperTradeSnapshot>, (StatusCode, Json<ErrorResponse>)> {
    if account_id != auth.id.to_string() {
        return Err(error_response_with_code(
            StatusCode::FORBIDDEN,
            ErrorCode::ApiInvalidRequest,
            "Forbidden".to_string(),
            ErrorMetadata::default(),
        ));
    }
    let account = state
        .paper_trade()
        .get_account(&account_id)
        .await
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                format!("Paper account {account_id} not found."),
                ErrorMetadata::default(),
            )
        })?;
    let orders = state.paper_trade().list_orders(Some(&account_id)).await;
    let positions = state.paper_trade().list_positions(Some(&account_id)).await;
    let fills = state.paper_trade().list_fills(Some(&account_id)).await;
    let metrics = state.paper_trade().get_metrics(&account_id).await;
    Ok(Json(PaperTradeSnapshot {
        accounts: vec![account],
        orders,
        positions,
        fills,
        metrics,
    }))
}

pub async fn paper_list_orders(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<PaperAccountQuery>,
) -> Result<Json<Vec<PaperOrder>>, (StatusCode, Json<ErrorResponse>)> {
    let account_id = query.account_id.unwrap_or_else(|| auth.id.to_string());
    if account_id != auth.id.to_string() {
        return Err(error_response_with_code(
            StatusCode::FORBIDDEN,
            ErrorCode::ApiInvalidRequest,
            "Forbidden".to_string(),
            ErrorMetadata::default(),
        ));
    }
    let orders = state.paper_trade().list_orders(Some(&account_id)).await;
    Ok(Json(orders))
}

pub async fn paper_list_positions(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<PaperAccountQuery>,
) -> Result<Json<Vec<crate::paper_trade::PaperPosition>>, (StatusCode, Json<ErrorResponse>)> {
    let account_id = query.account_id.unwrap_or_else(|| auth.id.to_string());
    if account_id != auth.id.to_string() {
        return Err(error_response_with_code(
            StatusCode::FORBIDDEN,
            ErrorCode::ApiInvalidRequest,
            "Forbidden".to_string(),
            ErrorMetadata::default(),
        ));
    }
    let positions = state.paper_trade().list_positions(Some(&account_id)).await;
    Ok(Json(positions))
}

pub async fn paper_list_fills(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<PaperAccountQuery>,
) -> Result<Json<Vec<crate::paper_trade::PaperFill>>, (StatusCode, Json<ErrorResponse>)> {
    let account_id = query.account_id.unwrap_or_else(|| auth.id.to_string());
    if account_id != auth.id.to_string() {
        return Err(error_response_with_code(
            StatusCode::FORBIDDEN,
            ErrorCode::ApiInvalidRequest,
            "Forbidden".to_string(),
            ErrorMetadata::default(),
        ));
    }
    let fills = state.paper_trade().list_fills(Some(&account_id)).await;
    Ok(Json(fills))
}

pub async fn paper_metrics(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<PaperAccountQuery>,
) -> Result<Json<PaperAccountMetrics>, (StatusCode, Json<ErrorResponse>)> {
    let account_id = query.account_id.unwrap_or_else(|| auth.id.to_string());
    if account_id != auth.id.to_string() {
        return Err(error_response_with_code(
            StatusCode::FORBIDDEN,
            ErrorCode::ApiInvalidRequest,
            "Forbidden".to_string(),
            ErrorMetadata::default(),
        ));
    }
    let metrics = state
        .paper_trade()
        .get_metrics(&account_id)
        .await
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                format!("Paper account {account_id} not found."),
                ErrorMetadata::default(),
            )
        })?;
    Ok(Json(metrics))
}

pub async fn paper_process_bar(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<PaperMarketBarRequest>,
) -> Result<Json<PaperMarketUpdate>, (StatusCode, Json<ErrorResponse>)> {
    hydrate_symbol_rules(&state, &req.symbol).await;
    let update = state.paper_trade().process_bar(&req.symbol, req.bar).await;
    persist_paper_update(&state, auth.id, &update).await?;
    Ok(Json(update))
}

pub async fn paper_process_tick(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<PaperMarketTickRequest>,
) -> Result<Json<PaperMarketUpdate>, (StatusCode, Json<ErrorResponse>)> {
    hydrate_symbol_rules(&state, &req.symbol).await;
    let update = state
        .paper_trade()
        .process_tick(&req.symbol, req.tick)
        .await;
    persist_paper_update(&state, auth.id, &update).await?;
    Ok(Json(update))
}

async fn persist_paper_update(
    state: &AppState,
    user_id: uuid::Uuid,
    update: &PaperMarketUpdate,
) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    let repo = PaperRepository::new(state.db().pool().clone());
    for account in &update.accounts {
        repo.upsert_account(user_id, account).await.map_err(|e| {
            error_response_with_code(
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::ApiInternal,
                e.to_string(),
                ErrorMetadata::default(),
            )
        })?;
    }
    repo.upsert_positions(user_id, &update.positions)
        .await
        .map_err(|e| {
            error_response_with_code(
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::ApiInternal,
                e.to_string(),
                ErrorMetadata::default(),
            )
        })?;
    repo.upsert_orders(user_id, &update.orders)
        .await
        .map_err(|e| {
            error_response_with_code(
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::ApiInternal,
                e.to_string(),
                ErrorMetadata::default(),
            )
        })?;
    repo.insert_fills(user_id, &update.fills)
        .await
        .map_err(|e| {
            error_response_with_code(
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::ApiInternal,
                e.to_string(),
                ErrorMetadata::default(),
            )
        })?;
    Ok(())
}
