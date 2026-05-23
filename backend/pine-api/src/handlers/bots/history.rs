use super::*;

const BOT_EXECUTION_HISTORY_LIMIT_MAX: i64 = 100_000;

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

    let limit = query
        .limit
        .unwrap_or(100)
        .clamp(1, BOT_EXECUTION_HISTORY_LIMIT_MAX);
    let since = query
        .since
        .and_then(|ms| Utc.timestamp_millis_opt(ms).single());
    let before = query
        .before
        .and_then(|ms| Utc.timestamp_millis_opt(ms).single());
    let orders = repo
        .list_bot_orders(bot_id, limit, since, before)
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
            stop_price: order.stop_price,
            status: order.status,
            rejection_reason: order.rejection_reason,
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

    let limit = query
        .limit
        .unwrap_or(100)
        .clamp(1, BOT_EXECUTION_HISTORY_LIMIT_MAX);
    let since = query
        .since
        .and_then(|ms| Utc.timestamp_millis_opt(ms).single());
    let before = query
        .before
        .and_then(|ms| Utc.timestamp_millis_opt(ms).single());
    let fills = repo
        .list_bot_fills(bot_id, limit, since, before)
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
