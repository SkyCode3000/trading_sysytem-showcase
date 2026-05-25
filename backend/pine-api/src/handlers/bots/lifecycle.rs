use super::*;

pub async fn create_bot(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateBotRequest>,
) -> Result<Json<BotResponse>, (StatusCode, Json<ErrorResponse>)> {
    let mode = req.mode.unwrap_or_else(|| "strategy".to_string());
    let script_id = match req.script_id {
        Some(id) => Some(Uuid::parse_str(&id).map_err(|_| {
            error_response_with_code(
                StatusCode::BAD_REQUEST,
                ErrorCode::ApiInvalidRequest,
                "Invalid script id".to_string(),
                ErrorMetadata::default(),
            )
        })?),
        None => None,
    };

    let repo = BotRepository::new(state.db().pool().clone());
    let bot = repo
        .create(
            auth.id,
            script_id,
            &req.symbol,
            &req.timeframe,
            &mode,
            req.config.unwrap_or_else(|| serde_json::json!({})),
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(BotResponse::from_record(bot, None, None, None)))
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
        let latest_run = repo
            .latest_run(bot.id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        let stats = latest_run.as_ref().map(|run| run.stats.clone());
        let latest_run_started_at = latest_run
            .as_ref()
            .map(|run| run.started_at.timestamp_millis());
        let first_run_started_at = repo
            .first_run_started_at(bot.id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?
            .map(|started_at| started_at.timestamp_millis());
        responses.push(BotResponse::from_record(
            bot,
            stats,
            latest_run_started_at,
            first_run_started_at,
        ));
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
    // Ensure bot run row isn't left "running" if the worker crashed or was killed.
    let _ = repo
        .stop_active_runs(bot_id, "stopped", Some("stopped_by_api"))
        .await;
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
