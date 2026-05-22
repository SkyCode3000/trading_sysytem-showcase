use super::*;

pub async fn paper_upsert_account(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<PaperAccountRequest>,
) -> Result<Json<PaperAccount>, (StatusCode, Json<ErrorResponse>)> {
    let account = state
        .paper_trade()
        .upsert_account(&auth.id.to_string(), &req.currency, req.balance)
        .await;
    let account = if req.mode.is_some()
        || req.margin_mode.is_some()
        || req.leverage.is_some()
        || req.maintenance_margin_rate.is_some()
    {
        state
            .paper_trade()
            .set_account_mode(
                &auth.id.to_string(),
                req.mode.unwrap_or(account.mode),
                req.margin_mode.unwrap_or(account.margin_mode),
                req.leverage.unwrap_or(account.leverage),
                req.maintenance_margin_rate
                    .unwrap_or(account.maintenance_margin_rate),
            )
            .await
            .unwrap_or(account)
    } else {
        account
    };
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

pub async fn paper_set_account_mode(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(account_id): Path<String>,
    Json(req): Json<PaperAccountModeRequest>,
) -> Result<Json<PaperAccount>, (StatusCode, Json<ErrorResponse>)> {
    if account_id != auth.id.to_string() {
        return Err(error_response_with_code(
            StatusCode::FORBIDDEN,
            ErrorCode::ApiInvalidRequest,
            "Forbidden".to_string(),
            ErrorMetadata::default(),
        ));
    }
    let current = state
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
    let account = state
        .paper_trade()
        .set_account_mode(
            &account_id,
            req.mode,
            req.margin_mode.unwrap_or(current.margin_mode),
            req.leverage.unwrap_or(current.leverage),
            req.maintenance_margin_rate
                .unwrap_or(current.maintenance_margin_rate),
        )
        .await
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                format!("Paper account {account_id} not found."),
                ErrorMetadata::default(),
            )
        })?;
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

pub async fn paper_apply_funding(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<PaperFundingRequest>,
) -> Result<Json<Vec<PaperAccount>>, (StatusCode, Json<ErrorResponse>)> {
    let account_id = auth.id.to_string();
    let accounts = state
        .paper_trade()
        .apply_funding_rate_bps(
            Some(&account_id),
            &req.symbol,
            req.rate_bps,
            req.timestamp
                .unwrap_or_else(|| chrono::Utc::now().timestamp_millis()),
        )
        .await;
    let repo = PaperRepository::new(state.db().pool().clone());
    for account in &accounts {
        repo.upsert_account(auth.id, account).await.map_err(|e| {
            error_response_with_code(
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::ApiInternal,
                e.to_string(),
                ErrorMetadata::default(),
            )
        })?;
    }
    let positions = state.paper_trade().list_positions(Some(&account_id)).await;
    repo.upsert_positions(auth.id, &positions)
        .await
        .map_err(|e| {
            error_response_with_code(
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorCode::ApiInternal,
                e.to_string(),
                ErrorMetadata::default(),
            )
        })?;
    Ok(Json(accounts))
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
        events: state
            .paper_trade()
            .list_order_events(Some(&account_id))
            .await,
        market_events: state.paper_trade().list_market_stream_events(None).await,
        market_gaps: state.paper_trade().list_market_replay_gaps(None).await,
        metrics,
    }))
}
