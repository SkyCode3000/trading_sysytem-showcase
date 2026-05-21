use super::helpers::{hydrate_symbol_rules, persist_paper_update};
use super::*;

pub async fn paper_process_bar(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<PaperMarketBarRequest>,
) -> Result<Json<PaperMarketUpdate>, (StatusCode, Json<ErrorResponse>)> {
    hydrate_symbol_rules(&state, &req.symbol).await;
    let account_id = auth.id.to_string();
    let update = state
        .paper_trade()
        .process_bar_for_account_with_book(&account_id, &req.symbol, req.bar, req.book)
        .await;
    persist_paper_update(&state, auth.id, &update).await?;
    Ok(Json(update))
}

pub async fn paper_process_tick(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<PaperMarketTickRequest>,
) -> Result<Json<PaperMarketUpdate>, (StatusCode, Json<ErrorResponse>)> {
    hydrate_symbol_rules(&state, &req.symbol).await;
    let account_id = auth.id.to_string();
    let update = state
        .paper_trade()
        .process_tick_for_account_with_book(&account_id, &req.symbol, req.tick, req.book)
        .await;
    persist_paper_update(&state, auth.id, &update).await?;
    Ok(Json(update))
}
