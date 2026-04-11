use super::*;

pub(crate) async fn save_owned_strategy_and_queue_compile(
    state: &AppState,
    owner_id: Uuid,
    save_req: StrategySaveRequest,
) -> Result<(StrategyWithCode, StrategyCompileStatus), ApiError> {
    let strategy = state
        .strategy_repo()
        .save(save_req)
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;

    let initial_status = build_initial_compile_status(&strategy);
    state
        .compile_jobs()
        .replace(strategy.strategy.id, initial_status.clone())
        .await;
    persist_compile_status(&initial_status);
    emit_compile_status_event(state, owner_id, &initial_status);
    sync_strategy_engine_status(state, &initial_status).await;
    spawn_strategy_compile_task(
        state.clone(),
        owner_id,
        strategy.clone(),
        initial_status.clone(),
    );

    Ok((strategy, initial_status))
}

pub(crate) async fn save_owned_strategy_without_queue_compile(
    state: &AppState,
    owner_id: Uuid,
    save_req: StrategySaveRequest,
) -> Result<(StrategyWithCode, StrategyCompileStatus), ApiError> {
    let strategy = state
        .strategy_repo()
        .save(save_req)
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;

    let now = Utc::now().timestamp_millis();
    let status = StrategyCompileStatus {
        job_id: String::new(),
        strategy_id: strategy.strategy.id.to_string(),
        strategy_name: strategy.strategy.name.clone(),
        version: strategy.version,
        status: "pending".to_string(),
        stage: "pending_verification".to_string(),
        progress: Some(0.0),
        message: Some("Collected only. Verification not queued yet.".to_string()),
        ir_id: None,
        ir_hash: None,
        cuda_ready: false,
        cuda_fast_ready: false,
        cuda_supported: None,
        cuda_reason: None,
        cuda_fast_reason: None,
        artifacts: Vec::new(),
        created_at: now,
        updated_at: now,
        started_at: None,
        finished_at: None,
        error: None,
    };

    state
        .compile_jobs()
        .replace(strategy.strategy.id, status.clone())
        .await;
    persist_compile_status(&status);
    emit_compile_status_event(state, owner_id, &status);
    state
        .strategy_engine_status_repo()
        .mark_pending_verification(
            strategy.strategy.id,
            strategy.version,
            status.message.as_deref(),
        )
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;

    Ok((strategy, status))
}

pub(crate) async fn queue_owned_strategy_compile(
    state: &AppState,
    owner_id: Uuid,
    strategy: StrategyWithCode,
) -> StrategyCompileStatus {
    let strategy_id = strategy.strategy.id;
    if let Some(status) = state.compile_jobs().get(strategy_id).await {
        if status.version == strategy.version
            && matches!(status.status.as_str(), "queued" | "running")
        {
            return status;
        }
    }

    let status = build_initial_compile_status(&strategy);
    state
        .compile_jobs()
        .replace(strategy_id, status.clone())
        .await;
    persist_compile_status(&status);
    emit_compile_status_event(state, owner_id, &status);
    sync_strategy_engine_status(state, &status).await;
    spawn_strategy_compile_task(state.clone(), owner_id, strategy, status.clone());
    status
}
