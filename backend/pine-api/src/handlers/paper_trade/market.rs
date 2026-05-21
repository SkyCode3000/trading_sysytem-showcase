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

pub async fn paper_process_stream_event(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<PaperMarketStreamEventRequest>,
) -> Result<Json<PaperMarketUpdate>, (StatusCode, Json<ErrorResponse>)> {
    hydrate_symbol_rules(&state, &req.event.symbol).await;
    let repo = PaperRepository::new(state.db().pool().clone());
    repo.insert_market_stream_events(auth.id, &[req.event.clone()])
        .await
        .map_err(repo_error)?;

    let account_id = auth.id.to_string();
    let update = state
        .paper_trade()
        .apply_market_stream_event_for_account(&account_id, req.event)
        .await;
    persist_paper_update(&state, auth.id, &update).await?;
    Ok(Json(update))
}

pub async fn paper_replay_market_stream(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<PaperMarketReplayRequest>,
) -> Result<Json<PaperMarketReplayReport>, (StatusCode, Json<ErrorResponse>)> {
    for event in &req.events {
        hydrate_symbol_rules(&state, &event.symbol).await;
    }

    let repo = PaperRepository::new(state.db().pool().clone());
    repo.insert_market_stream_events(auth.id, &req.events)
        .await
        .map_err(repo_error)?;

    let account_id = auth.id.to_string();
    let report = state
        .paper_trade()
        .replay_market_stream_for_account(&account_id, req.events)
        .await;
    for update in &report.updates {
        persist_paper_update(&state, auth.id, update).await?;
    }
    Ok(Json(report))
}

pub async fn paper_list_market_stream(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<PaperMarketStreamQuery>,
) -> Result<Json<Vec<PaperMarketStreamEvent>>, (StatusCode, Json<ErrorResponse>)> {
    let repo = PaperRepository::new(state.db().pool().clone());
    let events = repo
        .list_market_stream_events(auth.id, query.symbol.as_deref())
        .await
        .map_err(repo_error)?;
    Ok(Json(events))
}

pub async fn paper_list_market_gaps(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<PaperMarketStreamQuery>,
) -> Result<Json<Vec<PaperMarketReplayGap>>, (StatusCode, Json<ErrorResponse>)> {
    let repo = PaperRepository::new(state.db().pool().clone());
    let gaps = repo
        .list_market_replay_gaps(auth.id, query.symbol.as_deref())
        .await
        .map_err(repo_error)?;
    Ok(Json(gaps))
}

pub async fn paper_set_symbol_execution_rules(
    State(state): State<AppState>,
    _auth: AuthUser,
    Json(req): Json<PaperSymbolExecutionRulesRequest>,
) -> Result<Json<SymbolExecutionRules>, (StatusCode, Json<ErrorResponse>)> {
    let rules = state
        .paper_trade()
        .set_symbol_execution_rules(&req.symbol, req.rules)
        .await;
    Ok(Json(rules))
}

pub async fn paper_sync_binance_symbol_rules(
    State(state): State<AppState>,
    _auth: AuthUser,
    Json(req): Json<PaperSyncBinanceRulesRequest>,
) -> Result<Json<BinanceSymbolRuleSet>, (StatusCode, Json<ErrorResponse>)> {
    let rule_set = if let Some(exchange_info) = req.exchange_info {
        parse_binance_exchange_info(&exchange_info, &req.symbol, req.market, req.max_leverage)
    } else {
        fetch_binance_symbol_rules(
            &req.symbol,
            req.market,
            req.testnet,
            req.endpoint.as_deref(),
            req.max_leverage,
        )
        .await
    }
    .map_err(|error| {
        error_response_with_code(
            StatusCode::BAD_GATEWAY,
            ErrorCode::ApiInvalidRequest,
            error.to_string(),
            ErrorMetadata::default(),
        )
    })?;

    state
        .paper_trade()
        .set_symbol_rules(&rule_set.symbol, rule_set.symbol_rules.clone())
        .await;
    state
        .paper_trade()
        .set_symbol_execution_rules(&rule_set.symbol, rule_set.execution_rules.clone())
        .await;

    Ok(Json(rule_set))
}

fn repo_error(error: sqlx::Error) -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::INTERNAL_SERVER_ERROR,
        ErrorCode::ApiInternal,
        error.to_string(),
        ErrorMetadata::default(),
    )
}
