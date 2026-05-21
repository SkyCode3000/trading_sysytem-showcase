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
