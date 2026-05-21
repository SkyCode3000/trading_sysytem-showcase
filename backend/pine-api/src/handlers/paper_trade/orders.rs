use super::helpers::hydrate_symbol_rules;
use super::*;

pub async fn paper_submit_order(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(mut req): Json<PaperOrderRequest>,
) -> Result<Json<PaperOrder>, (StatusCode, Json<ErrorResponse>)> {
    hydrate_symbol_rules(&state, &req.symbol).await;
    req.account_id = auth.id.to_string();
    let order = state.paper_trade().submit_order(req).await;
    if order.status == crate::paper_trade::PaperOrderStatus::Rejected {
        let message = format!(
            "Order rejected: {}.",
            order
                .rejection_reason
                .as_deref()
                .unwrap_or("unknown_reason")
        );
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            message,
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

pub async fn paper_replace_order(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(order_id): Path<String>,
    Json(req): Json<PaperOrderReplaceRequest>,
) -> Result<Json<PaperOrderReplaceResult>, (StatusCode, Json<ErrorResponse>)> {
    let current_order = state
        .paper_trade()
        .get_order(&order_id)
        .await
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                format!("Paper order {order_id} not found."),
                ErrorMetadata::default(),
            )
        })?;
    if current_order.account_id != auth.id.to_string() {
        return Err(error_response_with_code(
            StatusCode::FORBIDDEN,
            ErrorCode::ApiInvalidRequest,
            "Forbidden".to_string(),
            ErrorMetadata::default(),
        ));
    }
    hydrate_symbol_rules(&state, &current_order.symbol).await;
    let result = state
        .paper_trade()
        .replace_order(&order_id, req)
        .await
        .map_err(|message| {
            error_response_with_code(
                StatusCode::BAD_REQUEST,
                ErrorCode::ApiInvalidRequest,
                message,
                ErrorMetadata::default(),
            )
        })?;
    let repo = PaperRepository::new(state.db().pool().clone());
    repo.upsert_orders(
        auth.id,
        &[
            result.canceled_order.clone(),
            result.replacement_order.clone(),
        ],
    )
    .await
    .map_err(|e| {
        error_response_with_code(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorCode::ApiInternal,
            e.to_string(),
            ErrorMetadata::default(),
        )
    })?;
    Ok(Json(result))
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
