//! Saved script CRUD and compile endpoints

use axum::{
    body::Body,
    extract::{Path, State},
    http::{header, HeaderValue, Response, StatusCode},
    Json,
};
use chrono::{DateTime, Utc};
use pine_compiler::CompilerConfig;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::PathBuf;
use uuid::Uuid;

use super::common::{error_response, error_response_with_code, ErrorResponse};
use crate::auth::{AuthUser, OptionalAuthUser};
use crate::compile_jobs::{StrategyCompileArtifact, StrategyCompileStatus};
use crate::compiler_cache::{
    compile_cached, compiled_ir_artifact_skip_reason, estimate_ir_persistence,
};
use crate::error::ApiError;
use crate::events::{AppEvent, AppEventPayload};
use crate::paths::strategy_artifacts_dir;
use crate::repositories::strategy_engine_status_repo::StrategyEngineStatusUpsertRequest;
use crate::repositories::strategy_repo::{
    SavedScriptSummary, StrategySaveRequest, StrategyWithCode,
};
use crate::state::AppState;
use pine_ir::program::PineVersion;
use pine_ir::{ErrorCode, ErrorMetadata};

const COMPILE_STATUS_FILE: &str = "compile-status.json";

fn compiler_config_from_state(state: &AppState) -> CompilerConfig {
    CompilerConfig {
        pine_version: PineVersion::V1,
        strict_mode: state.compiler_config().strict_mode,
        dynamic_requests: false,
        max_lookback: state.compiler_config().max_lookback as u32,
        library_paths: state.compiler_config().library_paths.clone(),
        source_path: None,
    }
}

fn artifact_download_url(strategy_id: Uuid, artifact_id: &str) -> String {
    format!("/v1/strategies/{strategy_id}/artifacts/{artifact_id}")
}

fn compile_status_path(strategy_id: Uuid, version: i32) -> PathBuf {
    strategy_artifacts_dir(strategy_id, version).join(COMPILE_STATUS_FILE)
}

fn persist_compile_status(status: &StrategyCompileStatus) {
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

fn load_compile_status_from_disk(strategy_id: Uuid, version: i32) -> Option<StrategyCompileStatus> {
    let path = compile_status_path(strategy_id, version);
    let bytes = std::fs::read(path).ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn emit_compile_status_event(state: &AppState, user_id: Uuid, status: &StrategyCompileStatus) {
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

fn millis_to_datetime(value: Option<i64>) -> Option<DateTime<Utc>> {
    value.and_then(DateTime::<Utc>::from_timestamp_millis)
}

fn compile_kernel_outcome(label: &str, ready: bool, reason: Option<&str>) -> String {
    if ready {
        format!("{label}: ready")
    } else if let Some(reason) = reason {
        format!("{label}: {reason}")
    } else {
        format!("{label}: unavailable")
    }
}

fn compile_kernel_summary(status: &StrategyCompileStatus) -> String {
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

fn compile_status_needs_engine_debug(status: &StrategyCompileStatus) -> bool {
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

fn compile_failure_stage(status: &StrategyCompileStatus) -> Option<String> {
    if status.status == "failed" {
        return Some(status.stage.clone());
    }
    if compile_status_needs_engine_debug(status) {
        return Some("native_codegen".to_string());
    }
    None
}

fn compile_failure_message(status: &StrategyCompileStatus) -> Option<String> {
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

async fn sync_strategy_engine_status(state: &AppState, status: &StrategyCompileStatus) {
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

async fn publish_compile_status(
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

fn build_status(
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

fn visible_to(auth: &OptionalAuthUser, strategy: &StrategyWithCode) -> bool {
    strategy.strategy.is_public
        || auth
            .id
            .map(|id| id == strategy.strategy.owner_id)
            .unwrap_or(false)
}

async fn visible_strategy(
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

fn ensure_owned_strategy(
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

fn strategy_compile_status_or_default(strategy: &StrategyWithCode) -> StrategyCompileStatus {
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

fn content_type_for_file(file_name: &str) -> &'static str {
    if file_name.ends_with(".json") {
        "application/json"
    } else if file_name.ends_with(".cu") {
        "text/plain; charset=utf-8"
    } else if file_name.ends_with(".ptx") {
        "text/plain; charset=utf-8"
    } else {
        "application/octet-stream"
    }
}

struct NativeCudaExportSummary {
    artifacts: Vec<StrategyCompileArtifact>,
    exact_ready: bool,
    exact_error: Option<String>,
    fast_ready: bool,
    fast_error: Option<String>,
}

fn build_cuda_artifacts(
    strategy_id: Uuid,
    export: &pine_gpu::ExportedNativeCudaArtifact,
    cu_file_name: String,
    ptx_file_name: String,
    cu_size: u64,
    ptx_size: u64,
) -> Vec<StrategyCompileArtifact> {
    let (cu_id, ptx_id, flavor_label) = match export.kernel_flavor.as_str() {
        "fast" => ("fast-native-cu", "fast-native-ptx", "fast"),
        _ => ("native-cu", "native-ptx", "exact"),
    };

    vec![
        StrategyCompileArtifact {
            id: cu_id.to_string(),
            label: format!("{flavor_label} CUDA source"),
            kind: "cu".to_string(),
            file_name: cu_file_name,
            download_url: artifact_download_url(strategy_id, cu_id),
            size_bytes: cu_size,
            kernel_flavor: Some(export.kernel_flavor.clone()),
            entry_point: Some(export.entry_point.clone()),
            register_count: Some(export.register_count),
            max_threads_per_block: Some(export.max_threads_per_block),
            variable_count: Some(export.variable_count),
            hist_depth: Some(export.hist_depth),
            hist_slot_count: Some(export.hist_slot_count),
            ta_state_doubles: Some(export.ta_state_doubles),
            metric_count: Some(export.metric_count),
        },
        StrategyCompileArtifact {
            id: ptx_id.to_string(),
            label: format!("{flavor_label} PTX"),
            kind: "ptx".to_string(),
            file_name: ptx_file_name,
            download_url: artifact_download_url(strategy_id, ptx_id),
            size_bytes: ptx_size,
            kernel_flavor: Some(export.kernel_flavor.clone()),
            entry_point: Some(export.entry_point.clone()),
            register_count: Some(export.register_count),
            max_threads_per_block: Some(export.max_threads_per_block),
            variable_count: Some(export.variable_count),
            hist_depth: Some(export.hist_depth),
            hist_slot_count: Some(export.hist_slot_count),
            ta_state_doubles: Some(export.ta_state_doubles),
            metric_count: Some(export.metric_count),
        },
    ]
}

fn build_ir_summary_artifact(
    strategy_id: Uuid,
    strategy_name: &str,
    file_name: &str,
    size_bytes: u64,
) -> StrategyCompileArtifact {
    StrategyCompileArtifact {
        id: "ir-summary".to_string(),
        label: format!("{strategy_name} IR summary"),
        kind: "ir-summary".to_string(),
        file_name: file_name.to_string(),
        download_url: artifact_download_url(strategy_id, "ir-summary"),
        size_bytes,
        kernel_flavor: None,
        entry_point: None,
        register_count: None,
        max_threads_per_block: None,
        variable_count: None,
        hist_depth: None,
        hist_slot_count: None,
        ta_state_doubles: None,
        metric_count: None,
    }
}

fn build_initial_compile_status(strategy: &StrategyWithCode) -> StrategyCompileStatus {
    let job_id = Uuid::new_v4();
    let mut initial = build_status(
        strategy,
        job_id,
        "queued",
        "queued",
        Some(0.02),
        Some("Queued background compilation for the saved script.".to_string()),
    );
    initial.artifacts = load_compile_status_from_disk(strategy.strategy.id, strategy.version)
        .map(|status| status.artifacts)
        .unwrap_or_default();
    initial
}

pub(crate) fn compile_status_or_default(strategy: &StrategyWithCode) -> StrategyCompileStatus {
    strategy_compile_status_or_default(strategy)
}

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

pub async fn resume_interrupted_strategy_compiles(state: AppState) {
    let candidates = match state
        .strategy_engine_status_repo()
        .list_restart_compile_candidates()
        .await
    {
        Ok(items) => items,
        Err(error) => {
            tracing::warn!(error = %error, "failed to load interrupted compile candidates");
            return;
        }
    };

    if candidates.is_empty() {
        return;
    }

    let mut resumed = 0usize;
    let mut seen = HashSet::new();
    for candidate in candidates {
        if !seen.insert(candidate.strategy_id) {
            continue;
        }

        let strategy = match state.strategy_repo().get(candidate.strategy_id).await {
            Ok(Some(strategy)) => strategy,
            Ok(None) => continue,
            Err(error) => {
                tracing::warn!(
                    strategy_id = %candidate.strategy_id,
                    error = %error,
                    "failed to load strategy for compile resume"
                );
                continue;
            }
        };

        if strategy.strategy.owner_id != candidate.owner_id {
            continue;
        }

        let _ = queue_owned_strategy_compile(&state, candidate.owner_id, strategy).await;
        resumed += 1;
    }

    tracing::info!(
        resumed,
        "resumed interrupted strategy compiles after restart"
    );
}

fn spawn_strategy_compile_task(
    state: AppState,
    owner_id: Uuid,
    strategy: StrategyWithCode,
    initial_for_task: StrategyCompileStatus,
) {
    let state_for_task = state.clone();
    let strategy_for_task = strategy.clone();
    tokio::spawn(async move {
        let strategy_id = strategy_for_task.strategy.id;
        let version = strategy_for_task.version;
        let now = Utc::now().timestamp_millis();
        let mut status = initial_for_task.clone();
        status.status = "running".to_string();
        status.stage = "compiling_ir".to_string();
        status.progress = Some(0.12);
        status.message = Some("Compiling Pine strategy to IR.".to_string());
        status.started_at = Some(now);
        status.updated_at = now;
        if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone()).await {
            return;
        }

        let compile_result = compile_cached(
            &state_for_task,
            &strategy_for_task.code,
            &compiler_config_from_state(&state_for_task),
        )
        .await;

        let compiled = match compile_result {
            Ok(compiled) => compiled,
            Err(err) => {
                let failed_at = Utc::now().timestamp_millis();
                status.status = "failed".to_string();
                status.progress = Some(1.0);
                status.message = Some("Compilation failed.".to_string());
                status.error = Some(err.to_string());
                status.updated_at = failed_at;
                status.finished_at = Some(failed_at);
                let _ =
                    publish_compile_status(&state_for_task, owner_id, strategy_id, status).await;
                return;
            }
        };
        let compiled_program = compiled.program.clone();

        status.stage = "persisting_ir".to_string();
        status.progress = Some(0.32);
        status.message = Some("Saving compiled IR and diagnostics.".to_string());
        status.ir_id = Some(compiled.ir_id.clone());
        status.ir_hash = Some(compiled.ir_hash.clone());
        status.updated_at = Utc::now().timestamp_millis();
        if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone()).await {
            return;
        }

        let strategy_id_for_export = strategy_id;
        let strategy_name = strategy_for_task.strategy.name.clone();
        let ir_persistence_estimate = estimate_ir_persistence(&compiled_program);
        let ir_artifact_skip_reason = compiled_ir_artifact_skip_reason(&compiled_program);
        let compiled_ir_id = compiled.ir_id.clone();
        let compiled_ir_hash = compiled.ir_hash.clone();
        let ir_artifact =
            tokio::task::spawn_blocking(move || -> Result<StrategyCompileArtifact, String> {
                let dir = strategy_artifacts_dir(strategy_id_for_export, version);
                std::fs::create_dir_all(&dir).map_err(|err| err.to_string())?;

                if let Some(reason) = ir_artifact_skip_reason {
                    let summary_path = dir.join("ir-summary.json");
                    let summary = serde_json::json!({
                        "strategy_id": strategy_id_for_export,
                        "strategy_name": strategy_name,
                        "ir_id": compiled_ir_id,
                        "ir_hash": compiled_ir_hash,
                        "skipped_full_ir_artifact": true,
                        "reason": reason,
                        "estimate": {
                            "top_level_instructions": ir_persistence_estimate.top_level_instructions,
                            "function_instructions": ir_persistence_estimate.function_instructions,
                            "total_instructions": ir_persistence_estimate.total_instructions(),
                            "function_count": ir_persistence_estimate.function_count,
                            "variables": ir_persistence_estimate.variables,
                            "inputs": ir_persistence_estimate.inputs,
                            "plots": ir_persistence_estimate.plots,
                            "estimated_json_bytes": ir_persistence_estimate.estimated_json_bytes,
                        }
                    });
                    let summary_bytes =
                        serde_json::to_vec_pretty(&summary).map_err(|err| err.to_string())?;
                    std::fs::write(&summary_path, summary_bytes).map_err(|err| err.to_string())?;
                    let size_bytes = std::fs::metadata(&summary_path)
                        .map(|meta| meta.len())
                        .unwrap_or(0);
                    return Ok(build_ir_summary_artifact(
                        strategy_id_for_export,
                        &strategy_name,
                        "ir-summary.json",
                        size_bytes,
                    ));
                }

                let ir_path = dir.join("ir.json");
                let ir_bytes =
                    serde_json::to_vec_pretty(&compiled_program).map_err(|err| err.to_string())?;
                std::fs::write(&ir_path, ir_bytes).map_err(|err| err.to_string())?;
                let size_bytes = std::fs::metadata(&ir_path)
                    .map(|meta| meta.len())
                    .unwrap_or(0);
                Ok(StrategyCompileArtifact {
                    id: "ir".to_string(),
                    label: format!("{strategy_name} IR"),
                    kind: "ir".to_string(),
                    file_name: "ir.json".to_string(),
                    download_url: artifact_download_url(strategy_id_for_export, "ir"),
                    size_bytes,
                    kernel_flavor: None,
                    entry_point: None,
                    register_count: None,
                    max_threads_per_block: None,
                    variable_count: None,
                    hist_depth: None,
                    hist_slot_count: None,
                    ta_state_doubles: None,
                    metric_count: None,
                })
            })
            .await
            .map_err(|err| err.to_string())
            .and_then(|result| result);

        let ir_artifact = match ir_artifact {
            Ok(artifact) => artifact,
            Err(err) => {
                let failed_at = Utc::now().timestamp_millis();
                status.status = "failed".to_string();
                status.progress = Some(1.0);
                status.message = Some("Failed to persist IR artifacts.".to_string());
                status.error = Some(err);
                status.updated_at = failed_at;
                status.finished_at = Some(failed_at);
                let _ =
                    publish_compile_status(&state_for_task, owner_id, strategy_id, status).await;
                return;
            }
        };
        status.artifacts = vec![ir_artifact];
        status.stage = "checking_cuda_support".to_string();
        status.progress = Some(0.52);
        status.message =
            Some("Preparing exact and fast CUDA kernel export for the saved script.".to_string());
        status.updated_at = Utc::now().timestamp_millis();
        if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone()).await {
            return;
        }

        let base_artifacts = status.artifacts.clone();
        status.stage = "native_codegen".to_string();
        status.progress = Some(0.82);
        status.message = Some("Building exact and fast CUDA kernels and PTX.".to_string());
        status.updated_at = Utc::now().timestamp_millis();
        if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone()).await {
            return;
        }

        let program = compiled.program.clone();
        let export_result =
            tokio::task::spawn_blocking(move || -> Result<NativeCudaExportSummary, String> {
                let dir = strategy_artifacts_dir(strategy_id, version);
                std::fs::create_dir_all(&dir).map_err(|err| err.to_string())?;
                let mut summary = NativeCudaExportSummary {
                    artifacts: Vec::new(),
                    exact_ready: false,
                    exact_error: None,
                    fast_ready: false,
                    fast_error: None,
                };

                match pine_gpu::export_native_cuda_artifact(&program) {
                    Ok(exact_artifact) => {
                        let cu_file_name = "native.cu".to_string();
                        let ptx_file_name = "native.ptx".to_string();
                        let cu_path = dir.join(&cu_file_name);
                        let ptx_path = dir.join(&ptx_file_name);
                        std::fs::write(&cu_path, exact_artifact.source.as_bytes())
                            .map_err(|err| err.to_string())?;
                        std::fs::copy(&exact_artifact.ptx_path, &ptx_path)
                            .map_err(|err| err.to_string())?;
                        let cu_size = std::fs::metadata(&cu_path)
                            .map(|meta| meta.len())
                            .unwrap_or(0);
                        let ptx_size = std::fs::metadata(&ptx_path)
                            .map(|meta| meta.len())
                            .unwrap_or(0);
                        summary.artifacts.extend(build_cuda_artifacts(
                            strategy_id,
                            &exact_artifact,
                            cu_file_name,
                            ptx_file_name,
                            cu_size,
                            ptx_size,
                        ));
                        summary.exact_ready = true;
                    }
                    Err(err) => {
                        summary.exact_error = Some(err.to_string());
                    }
                }

                match pine_gpu::export_fast_native_cuda_artifact(&program) {
                    Ok(fast_artifact) => {
                        let cu_file_name = "fast-native.cu".to_string();
                        let ptx_file_name = "fast-native.ptx".to_string();
                        let cu_path = dir.join(&cu_file_name);
                        let ptx_path = dir.join(&ptx_file_name);
                        std::fs::write(&cu_path, fast_artifact.source.as_bytes())
                            .map_err(|err| err.to_string())?;
                        std::fs::copy(&fast_artifact.ptx_path, &ptx_path)
                            .map_err(|err| err.to_string())?;
                        let cu_size = std::fs::metadata(&cu_path)
                            .map(|meta| meta.len())
                            .unwrap_or(0);
                        let ptx_size = std::fs::metadata(&ptx_path)
                            .map(|meta| meta.len())
                            .unwrap_or(0);
                        summary.artifacts.extend(build_cuda_artifacts(
                            strategy_id,
                            &fast_artifact,
                            cu_file_name,
                            ptx_file_name,
                            cu_size,
                            ptx_size,
                        ));
                        summary.fast_ready = true;
                    }
                    Err(err) => {
                        summary.fast_error = Some(err.to_string());
                    }
                }

                Ok(summary)
            })
            .await
            .map_err(|err| err.to_string())
            .and_then(|result| result);

        match export_result {
            Ok(summary) => {
                let mut all_artifacts = base_artifacts.clone();
                all_artifacts.extend(summary.artifacts);
                status.artifacts = all_artifacts;
                status.cuda_ready = summary.exact_ready;
                status.cuda_fast_ready = summary.fast_ready;
                status.cuda_supported = Some(summary.exact_ready || summary.fast_ready);
                status.cuda_reason = summary.exact_error;
                status.cuda_fast_reason = summary.fast_error;
                status.message = Some(format!(
                    "Native CUDA export finished. {}",
                    compile_kernel_summary(&status)
                ));
                status.updated_at = Utc::now().timestamp_millis();
                if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone())
                    .await
                {
                    return;
                }
            }
            Err(err) => {
                let failed_at = Utc::now().timestamp_millis();
                status.status = "failed".to_string();
                status.progress = Some(1.0);
                status.message = Some("Failed while exporting native CUDA artifacts.".to_string());
                status.error = Some(err);
                status.updated_at = failed_at;
                status.finished_at = Some(failed_at);
                let _ =
                    publish_compile_status(&state_for_task, owner_id, strategy_id, status).await;
                return;
            }
        }

        status.stage = "finalizing_artifacts".to_string();
        status.progress = Some(0.97);
        status.message = Some("Finalizing compile artifacts and GPU diagnostics.".to_string());
        status.updated_at = Utc::now().timestamp_millis();
        if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone()).await {
            return;
        }

        let finished_at = Utc::now().timestamp_millis();
        status.status = "completed".to_string();
        status.stage = "completed".to_string();
        status.progress = Some(1.0);
        status.message = Some(format!(
            "Compile pipeline finished. {}",
            compile_kernel_summary(&status)
        ));
        status.cuda_supported = Some(status.cuda_ready || status.cuda_fast_ready);
        status.updated_at = finished_at;
        status.finished_at = Some(finished_at);
        let _ = publish_compile_status(&state_for_task, owner_id, strategy_id, status).await;
    });
}

#[derive(Debug, Deserialize)]
pub struct SaveStrategyRequest {
    pub id: Option<String>,
    pub name: String,
    pub code: String,
    pub kind: Option<String>,
    pub is_public: Option<bool>,
    pub inputs_schema: Option<serde_json::Value>,
}

#[derive(Debug, Serialize)]
pub struct ScriptSummaryResponse {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub is_public: bool,
    pub version: i32,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct ScriptResponse {
    pub id: String,
    pub name: String,
    pub code: String,
    pub kind: String,
    pub is_public: bool,
    pub version: i32,
    pub created_at: i64,
    pub updated_at: i64,
}

pub type StrategyResponse = ScriptResponse;

impl From<SavedScriptSummary> for ScriptSummaryResponse {
    fn from(s: SavedScriptSummary) -> Self {
        Self {
            id: s.strategy.id.to_string(),
            name: s.strategy.name,
            kind: s.strategy.kind,
            is_public: s.strategy.is_public,
            version: s.version,
            created_at: s.strategy.created_at.timestamp_millis(),
            updated_at: s.strategy.updated_at.timestamp_millis(),
        }
    }
}

impl From<StrategyWithCode> for ScriptResponse {
    fn from(s: StrategyWithCode) -> Self {
        Self {
            id: s.strategy.id.to_string(),
            name: s.strategy.name,
            code: s.code,
            kind: s.strategy.kind,
            is_public: s.strategy.is_public,
            version: s.version,
            created_at: s.strategy.created_at.timestamp_millis(),
            updated_at: s.strategy.updated_at.timestamp_millis(),
        }
    }
}

fn normalize_kind(raw: Option<String>) -> String {
    match raw.as_deref() {
        Some("library") => "library",
        Some("indicator") => "indicator",
        _ => "strategy",
    }
    .to_string()
}

/// List all saved scripts without loading their full source code.
pub async fn list_scripts(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
) -> Result<Json<Vec<ScriptSummaryResponse>>, (StatusCode, Json<ErrorResponse>)> {
    let mut scripts = state
        .strategy_repo()
        .list_public_summaries()
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    if let Some(owner_id) = auth.id {
        let mut owned = state
            .strategy_repo()
            .list_owned_summaries(owner_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        scripts.append(&mut owned);
    }
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for item in scripts {
        if seen.insert(item.strategy.id) {
            out.push(ScriptSummaryResponse::from(item));
        }
    }

    Ok(Json(out))
}

pub async fn list_strategies(
    state: State<AppState>,
    auth: OptionalAuthUser,
) -> Result<Json<Vec<ScriptSummaryResponse>>, (StatusCode, Json<ErrorResponse>)> {
    list_scripts(state, auth).await
}

/// Get saved script by ID.
pub async fn get_script(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
    Path(id): Path<String>,
) -> Result<Json<ScriptResponse>, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid strategy id {id}"),
            ErrorMetadata::default(),
        )
    })?;
    let strategy = state
        .strategy_repo()
        .get(strategy_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    match strategy {
        Some(s) => {
            let is_owner = auth.id.map(|id| id == s.strategy.owner_id).unwrap_or(false);
            if s.strategy.is_public || is_owner {
                Ok(Json(ScriptResponse::from(s)))
            } else {
                Err(error_response_with_code(
                    StatusCode::NOT_FOUND,
                    ErrorCode::ApiInvalidRequest,
                    format!("Strategy {} not found", id),
                    ErrorMetadata::default(),
                ))
            }
        }
        None => Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Strategy {} not found", id),
            ErrorMetadata::default(),
        )),
    }
}

pub async fn get_strategy(
    state: State<AppState>,
    auth: OptionalAuthUser,
    id: Path<String>,
) -> Result<Json<ScriptResponse>, (StatusCode, Json<ErrorResponse>)> {
    get_script(state, auth, id).await
}

/// Save or update saved script.
pub async fn save_script(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SaveStrategyRequest>,
) -> Result<Json<ScriptResponse>, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = match req.id {
        Some(id) => Uuid::parse_str(&id).map_err(|_| {
            error_response_with_code(
                StatusCode::BAD_REQUEST,
                ErrorCode::ApiInvalidRequest,
                format!("Invalid strategy id {id}"),
                ErrorMetadata::default(),
            )
        })?,
        None => Uuid::new_v4(),
    };
    let save_req = StrategySaveRequest {
        id: strategy_id,
        owner_id: auth.id,
        name: req.name,
        kind: normalize_kind(req.kind),
        is_public: req.is_public.unwrap_or(true),
        code: req.code,
        inputs_schema: req.inputs_schema.unwrap_or_else(|| serde_json::json!({})),
    };

    let (strategy, _initial_status) =
        save_owned_strategy_and_queue_compile(&state, auth.id, save_req)
            .await
            .map_err(error_response)?;

    Ok(Json(ScriptResponse::from(strategy)))
}

pub async fn save_strategy(
    state: State<AppState>,
    auth: AuthUser,
    req: Json<SaveStrategyRequest>,
) -> Result<Json<ScriptResponse>, (StatusCode, Json<ErrorResponse>)> {
    save_script(state, auth, req).await
}

pub async fn get_strategy_compile_status(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
    Path(id): Path<String>,
) -> Result<Json<StrategyCompileStatus>, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid strategy id {id}"),
            ErrorMetadata::default(),
        )
    })?;
    let strategy = visible_strategy(&state, &auth, strategy_id).await?;
    if let Some(status) = state.compile_jobs().get(strategy_id).await {
        if status.version == strategy.version {
            return Ok(Json(status));
        }
    }
    Ok(Json(strategy_compile_status_or_default(&strategy)))
}

pub async fn queue_strategy_compile(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<StrategyCompileStatus>, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid strategy id {id}"),
            ErrorMetadata::default(),
        )
    })?;
    let visible_auth = OptionalAuthUser { id: Some(auth.id) };
    let strategy = visible_strategy(&state, &visible_auth, strategy_id).await?;
    ensure_owned_strategy(&auth, &strategy, &id)?;
    let status = queue_owned_strategy_compile(&state, auth.id, strategy).await;
    Ok(Json(status))
}

pub async fn download_strategy_artifact(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
    Path((id, artifact_id)): Path<(String, String)>,
) -> Result<Response<Body>, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid strategy id {id}"),
            ErrorMetadata::default(),
        )
    })?;
    let strategy = visible_strategy(&state, &auth, strategy_id).await?;
    let status = state
        .compile_jobs()
        .get(strategy_id)
        .await
        .filter(|status| status.version == strategy.version)
        .or_else(|| load_compile_status_from_disk(strategy_id, strategy.version))
        .unwrap_or_else(|| strategy_compile_status_or_default(&strategy));
    let artifact = status
        .artifacts
        .iter()
        .find(|artifact| artifact.id == artifact_id)
        .cloned()
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                format!("Artifact {artifact_id} not found for strategy {id}"),
                ErrorMetadata::default(),
            )
        })?;
    let path = strategy_artifacts_dir(strategy_id, strategy.version).join(&artifact.file_name);
    let bytes = tokio::fs::read(&path)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let mut response = Response::new(Body::from(bytes));
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static(content_type_for_file(&artifact.file_name)),
    );
    let disposition = format!("attachment; filename=\"{}\"", artifact.file_name);
    response.headers_mut().insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_str(&disposition)
            .unwrap_or_else(|_| HeaderValue::from_static("attachment")),
    );
    Ok(response)
}

/// Delete saved script.
pub async fn delete_script(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid strategy id {id}"),
            ErrorMetadata::default(),
        )
    })?;
    let deleted = state
        .strategy_repo()
        .delete_owned(strategy_id, auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    if deleted {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Strategy {} not found", id),
            ErrorMetadata::default(),
        ))
    }
}

pub async fn delete_strategy(
    state: State<AppState>,
    auth: AuthUser,
    id: Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    delete_script(state, auth, id).await
}

pub async fn get_script_compile_status(
    state: State<AppState>,
    auth: OptionalAuthUser,
    id: Path<String>,
) -> Result<Json<StrategyCompileStatus>, (StatusCode, Json<ErrorResponse>)> {
    get_strategy_compile_status(state, auth, id).await
}

pub async fn queue_script_compile(
    state: State<AppState>,
    auth: AuthUser,
    id: Path<String>,
) -> Result<Json<StrategyCompileStatus>, (StatusCode, Json<ErrorResponse>)> {
    queue_strategy_compile(state, auth, id).await
}

pub async fn download_script_artifact(
    state: State<AppState>,
    auth: OptionalAuthUser,
    id: Path<(String, String)>,
) -> Result<Response<Body>, (StatusCode, Json<ErrorResponse>)> {
    download_strategy_artifact(state, auth, id).await
}
