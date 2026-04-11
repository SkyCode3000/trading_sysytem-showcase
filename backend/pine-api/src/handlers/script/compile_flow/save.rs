use super::*;

pub(crate) async fn save_owned_script_and_queue_compile(
    state: &AppState,
    owner_id: Uuid,
    save_req: ScriptSaveRequest,
) -> Result<(ScriptWithCode, ScriptCompileStatus), ApiError> {
    let script = state
        .script_repo()
        .save(save_req)
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;

    let initial_status = build_initial_compile_status(&script);
    state
        .compile_jobs()
        .replace(script.script.id, initial_status.clone())
        .await;
    persist_compile_status(&initial_status);
    emit_compile_status_event(state, owner_id, &initial_status);
    sync_script_engine_status(state, &initial_status).await;
    spawn_script_compile_task(
        state.clone(),
        owner_id,
        script.clone(),
        initial_status.clone(),
    );

    Ok((script, initial_status))
}

pub(crate) async fn save_owned_script_without_queue_compile(
    state: &AppState,
    owner_id: Uuid,
    save_req: ScriptSaveRequest,
) -> Result<(ScriptWithCode, ScriptCompileStatus), ApiError> {
    let script = state
        .script_repo()
        .save(save_req)
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;

    let now = Utc::now().timestamp_millis();
    let status = ScriptCompileStatus {
        job_id: String::new(),
        script_id: script.script.id.to_string(),
        script_name: script.script.name.clone(),
        version: script.version,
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
        .replace(script.script.id, status.clone())
        .await;
    persist_compile_status(&status);
    emit_compile_status_event(state, owner_id, &status);
    state
        .script_engine_status_repo()
        .mark_pending_verification(script.script.id, script.version, status.message.as_deref())
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;

    Ok((script, status))
}

pub(crate) async fn queue_owned_script_compile(
    state: &AppState,
    owner_id: Uuid,
    script: ScriptWithCode,
) -> ScriptCompileStatus {
    let script_id = script.script.id;
    if let Some(status) = state.compile_jobs().get(script_id).await {
        if status.version == script.version
            && matches!(status.status.as_str(), "queued" | "running")
        {
            return status;
        }
    }

    let status = build_initial_compile_status(&script);
    state
        .compile_jobs()
        .replace(script_id, status.clone())
        .await;
    persist_compile_status(&status);
    emit_compile_status_event(state, owner_id, &status);
    sync_script_engine_status(state, &status).await;
    spawn_script_compile_task(state.clone(), owner_id, script, status.clone());
    status
}
