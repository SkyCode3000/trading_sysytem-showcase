use super::*;

pub(super) fn compiler_config_from_state(state: &AppState) -> CompilerConfig {
    CompilerConfig {
        pine_version: PineVersion::V1,
        strict_mode: state.compiler_config().strict_mode,
        dynamic_requests: false,
        max_lookback: state.compiler_config().max_lookback as u32,
        library_paths: state.compiler_config().library_paths.clone(),
        source_path: None,
    }
}

pub(super) fn artifact_download_url(strategy_id: Uuid, artifact_id: &str) -> String {
    format!("/v1/strategies/{strategy_id}/artifacts/{artifact_id}")
}

pub(super) fn compile_status_path(strategy_id: Uuid, version: i32) -> PathBuf {
    strategy_artifacts_dir(strategy_id, version).join(COMPILE_STATUS_FILE)
}

pub(super) fn persist_compile_status(status: &StrategyCompileStatus) {
    let strategy_id = match Uuid::parse_str(&status.strategy_id) {
        Ok(value) => value,
        Err(_) => return,
    };
    let dir = strategy_artifacts_dir(strategy_id, status.version);
    if std::fs::create_dir_all(&dir).is_err() {
        return;
    }
    let path = dir.join(COMPILE_STATUS_FILE);
    let Ok(bytes) = serde_json::to_vec_pretty(status) else {
        return;
    };
    let _ = std::fs::write(path, bytes);
}

pub(super) fn load_compile_status_from_disk(
    strategy_id: Uuid,
    version: i32,
) -> Option<StrategyCompileStatus> {
    let path = compile_status_path(strategy_id, version);
    let bytes = std::fs::read(path).ok()?;
    serde_json::from_slice(&bytes).ok()
}

pub(super) fn emit_compile_status_event(
    state: &AppState,
    user_id: Uuid,
    status: &StrategyCompileStatus,
) {
    state.emit_event(AppEvent::new(
        user_id,
        AppEventPayload::StrategyCompileUpdate {
            strategy_id: status.strategy_id.clone(),
            strategy_name: status.strategy_name.clone(),
            version: status.version,
            job_id: status.job_id.clone(),
            status: status.status.clone(),
            stage: status.stage.clone(),
            progress: status.progress,
            message: status.message.clone(),
            ir_id: status.ir_id.clone(),
            cuda_ready: status.cuda_ready,
            cuda_fast_ready: status.cuda_fast_ready,
            cuda_supported: status.cuda_supported,
            cuda_reason: status.cuda_reason.clone(),
            cuda_fast_reason: status.cuda_fast_reason.clone(),
            error: status.error.clone(),
            created_at: status.created_at,
            updated_at: status.updated_at,
            started_at: status.started_at,
            finished_at: status.finished_at,
            artifacts: status.artifacts.clone(),
        },
    ));
}

pub(super) fn millis_to_datetime(value: Option<i64>) -> Option<DateTime<Utc>> {
    value.and_then(DateTime::<Utc>::from_timestamp_millis)
}

pub(super) fn compile_kernel_outcome(label: &str, ready: bool, reason: Option<&str>) -> String {
    if ready {
        format!("{label}: ready")
    } else if let Some(reason) = reason {
        format!("{label}: {reason}")
    } else {
        format!("{label}: unavailable")
    }
}

pub(super) fn compile_kernel_summary(status: &StrategyCompileStatus) -> String {
    [
        compile_kernel_outcome("exact", status.cuda_ready, status.cuda_reason.as_deref()),
        compile_kernel_outcome(
            "fast",
            status.cuda_fast_ready,
            status.cuda_fast_reason.as_deref(),
        ),
    ]
    .join(" | ")
}

pub(super) fn compile_status_needs_engine_debug(status: &StrategyCompileStatus) -> bool {
    if status.status == "failed" {
        return true;
    }

    status.status == "completed"
        && (status.error.is_some()
            || status.cuda_reason.is_some()
            || status.cuda_fast_reason.is_some()
            || !status.cuda_ready
            || !status.cuda_fast_ready)
}

pub(super) fn compile_failure_stage(status: &StrategyCompileStatus) -> Option<String> {
    if status.status == "failed" {
        return Some(status.stage.clone());
    }
    if compile_status_needs_engine_debug(status) {
        return Some("native_codegen".to_string());
    }
    None
}

pub(super) fn compile_failure_message(status: &StrategyCompileStatus) -> Option<String> {
    if status.status == "failed" {
        return status.error.clone().or_else(|| status.message.clone());
    }
    if compile_status_needs_engine_debug(status) {
        return status
            .message
            .clone()
            .or_else(|| Some(compile_kernel_summary(status)));
    }
    None
}

pub(super) async fn sync_strategy_engine_status(state: &AppState, status: &StrategyCompileStatus) {
    let Ok(strategy_id) = Uuid::parse_str(&status.strategy_id) else {
        return;
    };
    let updated_at = millis_to_datetime(Some(status.updated_at)).unwrap_or_else(Utc::now);
    let needs_engine_debug = compile_status_needs_engine_debug(status);
    let failure_at = if needs_engine_debug {
        millis_to_datetime(status.finished_at)
            .or_else(|| millis_to_datetime(Some(status.updated_at)))
            .or_else(|| Some(Utc::now()))
    } else {
        None
    };
    let success_at = if status.status == "completed" && !needs_engine_debug {
        millis_to_datetime(status.finished_at)
            .or_else(|| millis_to_datetime(Some(status.updated_at)))
            .or_else(|| Some(Utc::now()))
    } else {
        None
    };

    let request = StrategyEngineStatusUpsertRequest {
        strategy_id,
        last_job_id: (!status.job_id.is_empty()).then_some(status.job_id.clone()),
        last_version: Some(status.version),
        last_status: status.status.clone(),
        last_stage: (!status.stage.is_empty()).then_some(status.stage.clone()),
        last_message: status.message.clone(),
        last_error: status.error.clone(),
        last_ir_id: status.ir_id.clone(),
        last_ir_hash: status.ir_hash.clone(),
        last_started_at: millis_to_datetime(status.started_at),
        last_finished_at: millis_to_datetime(status.finished_at),
        last_status_updated_at: updated_at,
        last_success_at: success_at,
        last_failure_at: failure_at,
        last_failure_stage: compile_failure_stage(status),
        last_failure_error: compile_failure_message(status),
        failure_count_delta: i64::from(needs_engine_debug),
        engine_debug_required: needs_engine_debug,
    };

    if let Err(error) = state
        .strategy_engine_status_repo()
        .upsert_compile_status(request)
        .await
    {
        tracing::warn!(
            strategy_id = %status.strategy_id,
            error = %error,
            "failed to sync strategy engine status"
        );
    }
}

pub(super) async fn publish_compile_status(
    state: &AppState,
    owner_id: Uuid,
    strategy_id: Uuid,
    status: StrategyCompileStatus,
) -> bool {
    let updated = state
        .compile_jobs()
        .replace_if_current(strategy_id, &status.job_id, status.clone())
        .await;
    if !updated {
        return false;
    }
    persist_compile_status(&status);
    emit_compile_status_event(state, owner_id, &status);
    sync_strategy_engine_status(state, &status).await;
    true
}

pub(super) fn build_status(
    strategy: &StrategyWithCode,
    job_id: Uuid,
    status: &str,
    stage: &str,
    progress: Option<f64>,
    message: Option<String>,
) -> StrategyCompileStatus {
    let now = Utc::now().timestamp_millis();
    StrategyCompileStatus {
        job_id: job_id.to_string(),
        strategy_id: strategy.strategy.id.to_string(),
        strategy_name: strategy.strategy.name.clone(),
        version: strategy.version,
        status: status.to_string(),
        stage: stage.to_string(),
        progress,
        message,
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
    }
}

pub(super) fn visible_to(auth: &OptionalAuthUser, strategy: &StrategyWithCode) -> bool {
    strategy.strategy.is_public
        || auth
            .id
            .map(|id| id == strategy.strategy.owner_id)
            .unwrap_or(false)
}

pub(super) async fn visible_strategy(
    state: &AppState,
    auth: &OptionalAuthUser,
    id: Uuid,
) -> Result<StrategyWithCode, (StatusCode, Json<ErrorResponse>)> {
    let strategy = state
        .strategy_repo()
        .get(id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    match strategy {
        Some(strategy) if visible_to(auth, &strategy) => Ok(strategy),
        _ => Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Strategy {id} not found"),
            ErrorMetadata::default(),
        )),
    }
}

pub(super) fn ensure_owned_strategy(
    auth: &AuthUser,
    strategy: &StrategyWithCode,
    id: &str,
) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    if strategy.strategy.owner_id == auth.id {
        Ok(())
    } else {
        Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Strategy {} not found", id),
            ErrorMetadata::default(),
        ))
    }
}

pub(super) fn strategy_compile_status_or_default(
    strategy: &StrategyWithCode,
) -> StrategyCompileStatus {
    load_compile_status_from_disk(strategy.strategy.id, strategy.version).unwrap_or_else(|| {
        let now = Utc::now().timestamp_millis();
        StrategyCompileStatus {
            job_id: String::new(),
            strategy_id: strategy.strategy.id.to_string(),
            strategy_name: strategy.strategy.name.clone(),
            version: strategy.version,
            status: "not_started".to_string(),
            stage: "idle".to_string(),
            progress: Some(0.0),
            message: Some(
                "No background compilation has been started for this saved version yet."
                    .to_string(),
            ),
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
        }
    })
}
