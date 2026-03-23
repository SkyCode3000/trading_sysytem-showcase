//! Strategy CRUD endpoints

use axum::{
    body::Body,
    extract::{Path, State},
    http::{header, HeaderValue, Response, StatusCode},
    Json,
};
use chrono::Utc;
use pine_compiler::CompilerConfig;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::PathBuf;
use uuid::Uuid;

use super::common::{error_response, error_response_with_code, ErrorResponse};
use crate::auth::{AuthUser, OptionalAuthUser};
use crate::compile_jobs::{StrategyCompileArtifact, StrategyCompileStatus};
use crate::compiler_cache::compile_cached;
use crate::error::ApiError;
use crate::events::{AppEvent, AppEventPayload};
use crate::paths::strategy_artifacts_dir;
use crate::repositories::strategy_repo::{StrategySaveRequest, StrategyWithCode};
use crate::state::AppState;
use pine_ir::program::PineVersion;
use pine_ir::{ErrorCode, ErrorMetadata};

const COMPILE_STATUS_FILE: &str = "compile-status.json";

fn compiler_config_from_state(state: &AppState) -> CompilerConfig {
    CompilerConfig {
        pine_version: PineVersion::V5,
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
            cuda_supported: status.cuda_supported,
            cuda_reason: status.cuda_reason.clone(),
            error: status.error.clone(),
            created_at: status.created_at,
            updated_at: status.updated_at,
            started_at: status.started_at,
            finished_at: status.finished_at,
            artifacts: status.artifacts.clone(),
        },
    ));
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
        cuda_supported: None,
        cuda_reason: None,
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
            cuda_supported: None,
            cuda_reason: None,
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

fn cuda_flavor_stage_name(flavor: pine_gpu::GenericCudaVmArtifactFlavor) -> &'static str {
    match flavor {
        pine_gpu::GenericCudaVmArtifactFlavor::Full => "prewarming_cuda_full",
        pine_gpu::GenericCudaVmArtifactFlavor::Summary => "prewarming_cuda_summary",
        pine_gpu::GenericCudaVmArtifactFlavor::SummaryNoDrawdown => {
            "prewarming_cuda_summary_no_drawdown"
        }
    }
}

fn cuda_flavor_label(flavor: pine_gpu::GenericCudaVmArtifactFlavor) -> &'static str {
    match flavor {
        pine_gpu::GenericCudaVmArtifactFlavor::Full => "full",
        pine_gpu::GenericCudaVmArtifactFlavor::Summary => "summary",
        pine_gpu::GenericCudaVmArtifactFlavor::SummaryNoDrawdown => "summary_no_drawdown",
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
        Some("Queued background compilation for the saved strategy.".to_string()),
    );
    initial.artifacts = load_compile_status_from_disk(strategy.strategy.id, strategy.version)
        .map(|status| status.artifacts)
        .unwrap_or_default();
    initial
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
                status.stage = "failed".to_string();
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
        let ir_artifact =
            tokio::task::spawn_blocking(move || -> Result<StrategyCompileArtifact, String> {
                let dir = strategy_artifacts_dir(strategy_id_for_export, version);
                std::fs::create_dir_all(&dir).map_err(|err| err.to_string())?;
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
                status.stage = "failed".to_string();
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
        status.message = Some("Checking CUDA compatibility for the saved strategy.".to_string());
        status.updated_at = Utc::now().timestamp_millis();
        if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone()).await {
            return;
        }

        let program = compiled.program.clone();
        let cuda_support = tokio::task::spawn_blocking(move || {
            pine_gpu::check_cuda_backtest_support(&program, None)
        })
        .await
        .map_err(|err| err.to_string());

        let cuda_supported = match cuda_support {
            Ok(Ok(())) => true,
            Ok(Err(err)) => {
                let finished_at = Utc::now().timestamp_millis();
                status.status = "completed".to_string();
                status.stage = "completed".to_string();
                status.progress = Some(1.0);
                status.message = Some(
                    "IR is ready, but CUDA is not available for this strategy version.".to_string(),
                );
                status.cuda_supported = Some(false);
                status.cuda_reason = Some(err.to_string());
                status.cuda_ready = false;
                status.updated_at = finished_at;
                status.finished_at = Some(finished_at);
                let _ =
                    publish_compile_status(&state_for_task, owner_id, strategy_id, status).await;
                return;
            }
            Err(err) => {
                let failed_at = Utc::now().timestamp_millis();
                status.status = "failed".to_string();
                status.stage = "failed".to_string();
                status.progress = Some(1.0);
                status.message = Some("CUDA compatibility check failed.".to_string());
                status.error = Some(err);
                status.updated_at = failed_at;
                status.finished_at = Some(failed_at);
                let _ =
                    publish_compile_status(&state_for_task, owner_id, strategy_id, status).await;
                return;
            }
        };

        if cuda_supported {
            status.stage = "prewarming_cuda".to_string();
            status.progress = Some(0.66);
            status.message = Some(
                "Starting CUDA kernel build and artifact export for all optimizer flavors."
                    .to_string(),
            );
            status.cuda_supported = Some(true);
            status.updated_at = Utc::now().timestamp_millis();
            if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone())
                .await
            {
                return;
            }
        }

        let base_artifacts = status.artifacts.clone();
        let mut exported_artifacts = Vec::new();
        let flavors = [
            (
                pine_gpu::GenericCudaVmArtifactFlavor::Full,
                0.74_f64,
                "Building CUDA full kernel and PTX.",
            ),
            (
                pine_gpu::GenericCudaVmArtifactFlavor::Summary,
                0.82_f64,
                "Building CUDA summary kernel and PTX.",
            ),
            (
                pine_gpu::GenericCudaVmArtifactFlavor::SummaryNoDrawdown,
                0.90_f64,
                "Building CUDA summary_no_drawdown kernel and PTX.",
            ),
        ];

        for (flavor, progress, message) in flavors {
            status.stage = cuda_flavor_stage_name(flavor).to_string();
            status.progress = Some(progress);
            status.message = Some(message.to_string());
            status.updated_at = Utc::now().timestamp_millis();
            if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone())
                .await
            {
                return;
            }

            let program = compiled.program.clone();
            let flavor_label = cuda_flavor_label(flavor).to_string();
            let export_result = tokio::task::spawn_blocking(
                move || -> Result<Vec<StrategyCompileArtifact>, String> {
                    let dir = strategy_artifacts_dir(strategy_id, version);
                    std::fs::create_dir_all(&dir).map_err(|err| err.to_string())?;
                    let kernel_artifact =
                        pine_gpu::export_generic_cuda_vm_artifact(&program, None, flavor)
                            .map_err(|err| err.to_string())?;
                    let cu_file_name = format!("{flavor_label}.cu");
                    let ptx_file_name = format!("{flavor_label}.ptx");
                    let cu_path = dir.join(&cu_file_name);
                    let ptx_path = dir.join(&ptx_file_name);
                    std::fs::write(&cu_path, kernel_artifact.source.as_bytes())
                        .map_err(|err| err.to_string())?;
                    std::fs::copy(&kernel_artifact.ptx_path, &ptx_path)
                        .map_err(|err| err.to_string())?;
                    let cu_size = std::fs::metadata(&cu_path)
                        .map(|meta| meta.len())
                        .unwrap_or(0);
                    let ptx_size = std::fs::metadata(&ptx_path)
                        .map(|meta| meta.len())
                        .unwrap_or(0);
                    Ok(vec![
                        StrategyCompileArtifact {
                            id: format!("{flavor_label}-cu"),
                            label: format!("{flavor_label} CUDA source"),
                            kind: "cu".to_string(),
                            file_name: cu_file_name,
                            download_url: artifact_download_url(
                                strategy_id,
                                &format!("{flavor_label}-cu"),
                            ),
                            size_bytes: cu_size,
                        },
                        StrategyCompileArtifact {
                            id: format!("{flavor_label}-ptx"),
                            label: format!("{flavor_label} PTX"),
                            kind: "ptx".to_string(),
                            file_name: ptx_file_name,
                            download_url: artifact_download_url(
                                strategy_id,
                                &format!("{flavor_label}-ptx"),
                            ),
                            size_bytes: ptx_size,
                        },
                    ])
                },
            )
            .await
            .map_err(|err| err.to_string())
            .and_then(|result| result);

            match export_result {
                Ok(mut artifacts) => {
                    exported_artifacts.append(&mut artifacts);
                    let mut all_artifacts = base_artifacts.clone();
                    all_artifacts.extend(exported_artifacts.clone());
                    status.artifacts = all_artifacts;
                    status.updated_at = Utc::now().timestamp_millis();
                    if !publish_compile_status(
                        &state_for_task,
                        owner_id,
                        strategy_id,
                        status.clone(),
                    )
                    .await
                    {
                        return;
                    }
                }
                Err(err) => {
                    let failed_at = Utc::now().timestamp_millis();
                    status.status = "failed".to_string();
                    status.stage = "failed".to_string();
                    status.progress = Some(1.0);
                    status.message =
                        Some("Failed while exporting one of the CUDA kernel flavors.".to_string());
                    status.error = Some(err);
                    status.updated_at = failed_at;
                    status.finished_at = Some(failed_at);
                    let _ =
                        publish_compile_status(&state_for_task, owner_id, strategy_id, status)
                            .await;
                    return;
                }
            }
        }

        status.stage = "finalizing_artifacts".to_string();
        status.progress = Some(0.97);
        status.message = Some("Finalizing compile artifacts and marking CUDA as ready.".to_string());
        status.updated_at = Utc::now().timestamp_millis();
        if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone()).await {
            return;
        }

        let finished_at = Utc::now().timestamp_millis();
        status.status = "completed".to_string();
        status.stage = "completed".to_string();
        status.progress = Some(1.0);
        status.message = Some("Compile pipeline finished. CUDA kernels are ready.".to_string());
        status.cuda_ready = true;
        status.cuda_supported = Some(true);
        status.cuda_reason = None;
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
pub struct StrategyResponse {
    pub id: String,
    pub name: String,
    pub code: String,
    pub kind: String,
    pub is_public: bool,
    pub version: i32,
    pub created_at: i64,
    pub updated_at: i64,
}

impl From<StrategyWithCode> for StrategyResponse {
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
        Some("indicator") => "indicator",
        _ => "strategy",
    }
    .to_string()
}

/// List all strategies
pub async fn list_strategies(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
) -> Result<Json<Vec<StrategyResponse>>, (StatusCode, Json<ErrorResponse>)> {
    let mut strategies = state
        .strategy_repo()
        .list_public()
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    if let Some(owner_id) = auth.id {
        let mut owned = state
            .strategy_repo()
            .list_owned(owner_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        strategies.append(&mut owned);
    }
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for item in strategies {
        if seen.insert(item.strategy.id) {
            out.push(StrategyResponse::from(item));
        }
    }

    Ok(Json(out))
}

/// Get strategy by ID
pub async fn get_strategy(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
    Path(id): Path<String>,
) -> Result<Json<StrategyResponse>, (StatusCode, Json<ErrorResponse>)> {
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
                Ok(Json(StrategyResponse::from(s)))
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

/// Save or update strategy
pub async fn save_strategy(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SaveStrategyRequest>,
) -> Result<Json<StrategyResponse>, (StatusCode, Json<ErrorResponse>)> {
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

    let strategy = state
        .strategy_repo()
        .save(save_req)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let initial_status = build_initial_compile_status(&strategy);
    state
        .compile_jobs()
        .replace(strategy.strategy.id, initial_status.clone())
        .await;
    persist_compile_status(&initial_status);
    emit_compile_status_event(&state, auth.id, &initial_status);
    spawn_strategy_compile_task(
        state.clone(),
        auth.id,
        strategy.clone(),
        initial_status.clone(),
    );

    Ok(Json(StrategyResponse::from(strategy)))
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
    if let Some(status) = state.compile_jobs().get(strategy_id).await {
        if status.version == strategy.version
            && matches!(status.status.as_str(), "queued" | "running" | "completed")
        {
            return Ok(Json(status));
        }
    }
    let status = build_initial_compile_status(&strategy);
    state
        .compile_jobs()
        .replace(strategy_id, status.clone())
        .await;
    persist_compile_status(&status);
    emit_compile_status_event(&state, auth.id, &status);
    spawn_strategy_compile_task(state.clone(), auth.id, strategy.clone(), status.clone());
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

/// Delete strategy
pub async fn delete_strategy(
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
