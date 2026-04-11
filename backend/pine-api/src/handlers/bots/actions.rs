use super::*;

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
    let account_currency = state
        .resolve_account_currency(&account_id, &bot.symbol)
        .await;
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
