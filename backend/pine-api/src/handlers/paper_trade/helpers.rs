use super::*;

pub(super) async fn hydrate_symbol_rules(state: &AppState, symbol: &str) {
    if let Ok(meta) = state.data_provider().get_symbol_metadata(symbol).await {
        let rules = SymbolRules {
            mintick: meta.mintick,
            min_price: None,
            max_price: None,
            min_qty: meta.min_qty,
            max_qty: meta.max_qty,
            qty_step: meta.qty_step,
            min_notional: meta.min_notional,
        };
        state.paper_trade().set_symbol_rules(symbol, rules).await;
    }
}

pub(super) async fn persist_paper_update(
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
    repo.insert_market_replay_gaps(user_id, &update.market_gaps)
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
