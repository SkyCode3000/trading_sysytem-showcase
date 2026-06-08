use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use super::certification_grid::{
    build_certification_scan_request, build_exact_verification_request, scan_depth_label,
    CertificationScanDepth, MARKET_FIT_MIN_HEALTH_SCORE, MARKET_FIT_MIN_MARKET_SLOTS,
    MARKET_FIT_STRONG_HEALTH_SCORE,
};
use super::context::{load_control_context, parse_uuid, snapshot_from_context, ControlContext};
use super::passport::latest_exact_run_completed;
use super::passport_artifacts::artifact_summary;
use super::types::{
    StrategyCertificationEventSummary, StrategyCertificationJobSummary,
    StrategyCertificationResponse, StrategyCertificationStartRequest,
    StrategyPassportArtifactSummary,
};
use crate::api_models::gpu::GridOptimizeApiRequest;
use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::events::{AppEvent, AppEventPayload};
use crate::handlers::common::{error_response, ErrorResponse};
use crate::handlers::script::queue_owned_script_compile;
use crate::repositories::optimizer_repo::{OptimizerRepository, OptimizerRunRecord};
use crate::repositories::strategy_certification_event_repo::{
    NewStrategyCertificationEvent, StrategyCertificationEventRecord,
    StrategyCertificationEventRepository,
};
use crate::repositories::strategy_certification_job_repo::{
    StrategyCertificationJobRecord, StrategyCertificationJobRepository,
    StrategyCertificationJobUpdate,
};
use crate::repositories::strategy_passport_artifact_repo::{
    NewStrategyPassportArtifact, StrategyPassportArtifactRecord, StrategyPassportArtifactRepository,
};
use crate::state::AppState;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct CertificationPayload {
    #[serde(default)]
    force_rescan: bool,
    #[serde(default)]
    market_fit_attempted: bool,
    #[serde(default)]
    exact_attempted: bool,
    #[serde(default)]
    queued_runs: Vec<CertificationQueuedRun>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CertificationQueuedRun {
    run_id: String,
    depth: String,
}

pub async fn start_strategy_certification(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(script_id): Path<String>,
    Json(body): Json<StrategyCertificationStartRequest>,
) -> Result<Json<StrategyCertificationResponse>, (StatusCode, Json<ErrorResponse>)> {
    let context = load_control_context(&state, auth.id, &script_id).await?;
    let repo = StrategyCertificationJobRepository::new(state.db().pool().clone());
    let force = body.force.unwrap_or(false);
    let job = if !force {
        repo.active_for_script(auth.id, context.script_uuid)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?
    } else {
        None
    };
    let job = match job {
        Some(job) => job,
        None => {
            let payload = json!({
                "script_version": context.script.version,
                "health_formula": "strategy_health_v2_market_coverage",
                "force_rescan": force,
                "market_fit_attempted": false,
                "exact_attempted": false,
                "queued_runs": [],
            });
            repo.create(auth.id, context.script_uuid, payload)
                .await
                .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        }
    };

    append_job_event(&state, &job).await?;
    let job = advance_certification_job(&state, auth.id, &script_id, job).await?;
    certification_response(&state, auth.id, &script_id, job).await
}

pub async fn strategy_certification_status(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(script_id): Path<String>,
) -> Result<Json<StrategyCertificationResponse>, (StatusCode, Json<ErrorResponse>)> {
    let script_uuid = parse_uuid(&script_id, "script_id")?;
    let repo = StrategyCertificationJobRepository::new(state.db().pool().clone());
    let job = repo
        .latest_for_script(auth.id, script_uuid)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| {
            error_response(ApiError::not_found(
                "No certification job exists for this strategy.",
            ))
        })?;
    append_job_event(&state, &job).await?;
    let job = advance_certification_job(&state, auth.id, &script_id, job).await?;
    certification_response(&state, auth.id, &script_id, job).await
}

async fn advance_certification_job(
    state: &AppState,
    user_id: Uuid,
    script_id: &str,
    job: StrategyCertificationJobRecord,
) -> Result<StrategyCertificationJobRecord, (StatusCode, Json<ErrorResponse>)> {
    if is_terminal_job(&job.status) {
        append_job_event(state, &job).await?;
        ensure_passport_artifact(state, user_id, script_id, &job).await?;
        return Ok(job);
    }

    let context = load_control_context(state, user_id, script_id).await?;
    if context.script.script.kind != "strategy" {
        return update_job(
            state,
            job,
            "blocked",
            "blocked",
            "Blocked",
            "Only strategy scripts can be certified.",
            None,
            1.0,
            None,
            None,
            None,
            None,
            Some("Script kind is not strategy.".to_string()),
            true,
        )
        .await;
    }

    if context.compile_status.status == "failed" {
        return update_job(
            state,
            job,
            "failed",
            "compile",
            "Compile failed",
            "Certification stopped because saved compile failed.",
            context.compile_status.error.clone(),
            1.0,
            Some(1.0),
            None,
            Some(context.compile_status.job_id),
            None,
            context.compile_status.error,
            true,
        )
        .await;
    }

    if context.compile_status.status != "completed" {
        let status = if matches!(context.compile_status.status.as_str(), "queued" | "running") {
            context.compile_status
        } else {
            queue_owned_script_compile(state, user_id, context.script.clone()).await
        };
        let progress = status.progress.unwrap_or(0.0).clamp(0.0, 1.0);
        return update_job(
            state,
            job,
            "running",
            "compile",
            "Compile",
            status
                .message
                .clone()
                .unwrap_or_else(|| "Compiling saved strategy artifacts.".to_string()),
            Some(status.stage.clone()),
            0.08 + 0.18 * progress,
            Some(progress),
            None,
            Some(status.job_id),
            None,
            None,
            false,
        )
        .await;
    }

    let tracked_run = if let Some(run_id) = job.current_optimizer_run_id {
        OptimizerRepository::new(state.db().pool().clone())
            .get_run(user_id, run_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?
    } else {
        None
    };
    if job.current_optimizer_run_id.is_some() && tracked_run.is_none() {
        return update_job(
            state,
            job,
            "failed",
            "optimizer_missing",
            "Optimizer scan",
            "Certification stopped because the tracked optimizer run no longer exists.",
            None,
            1.0,
            Some(1.0),
            None,
            None,
            None,
            Some("optimizer_run_missing".to_string()),
            true,
        )
        .await;
    }
    if let Some(run) = tracked_run.as_ref() {
        if matches!(run.status.as_str(), "queued" | "running" | "canceling") {
            let progress = run.progress.unwrap_or(0.0).clamp(0.0, 1.0);
            return update_job(
                state,
                job,
                "running",
                "scan_running",
                if run.status == "canceling" {
                    "Canceling scan"
                } else {
                    "Optimizer scan"
                },
                if run.status == "queued" {
                    "Waiting for the queued optimizer run to start."
                } else if run.status == "canceling" {
                    "Cancel requested. Waiting for the optimizer worker to stop."
                } else {
                    "Waiting for the active optimizer run to finish."
                },
                Some(optimizer_run_progress_detail(run)),
                0.32 + 0.42 * progress,
                Some(progress),
                Some(run.id),
                None,
                None,
                None,
                false,
            )
            .await;
        }
        if run.status == "failed" {
            return update_job(
                state,
                job,
                "failed",
                "optimizer_failed",
                "Optimizer scan",
                "Certification stopped because the optimizer run failed.",
                Some(optimizer_run_progress_detail(run)),
                1.0,
                Some(1.0),
                Some(run.id),
                None,
                None,
                run.error
                    .clone()
                    .or_else(|| Some("optimizer_run_failed".to_string())),
                true,
            )
            .await;
        }
        if run.status == "canceled" {
            return update_job(
                state,
                job,
                "canceled",
                "optimizer_canceled",
                "Optimizer scan",
                "Certification stopped because the optimizer run was canceled.",
                Some(optimizer_run_progress_detail(run)),
                1.0,
                Some(1.0),
                Some(run.id),
                None,
                None,
                run.error.clone(),
                true,
            )
            .await;
        }
    }

    if job.current_optimizer_run_id.is_none() {
        if let Some(run) = context
            .latest_run
            .as_ref()
            .filter(|run| matches!(run.status.as_str(), "queued" | "running" | "canceling"))
        {
            let progress = run.progress.unwrap_or(0.0).clamp(0.0, 1.0);
            return update_job(
                state,
                job,
                "running",
                "scan_running",
                "Optimizer scan",
                "Waiting for the active optimizer run to finish.",
                Some(optimizer_run_progress_detail(run)),
                0.32 + 0.42 * progress,
                Some(progress),
                Some(run.id),
                None,
                None,
                None,
                false,
            )
            .await;
        }
    }

    let mut payload = certification_payload(&job);
    if needs_backend_scan(&context, &payload) {
        return queue_certification_scan(
            state,
            user_id,
            job,
            &context,
            &mut payload,
            CertificationScanDepth::Deep,
        )
        .await;
    }

    if needs_market_fit(&context, &payload) {
        payload.market_fit_attempted = true;
        return queue_certification_scan(
            state,
            user_id,
            job,
            &context,
            &mut payload,
            CertificationScanDepth::MarketFit,
        )
        .await;
    }

    if context.latest_health.is_none() && payload_has_any_scan(&payload) {
        return update_job(
            state,
            job,
            "blocked",
            "health_snapshot",
            "Health evidence",
            "Certification scan finished, but no health snapshot was recorded.",
            Some(
                "The optimizer run completed without usable health evidence. Check the scan history for errors or retry a fresh certification."
                    .to_string(),
            ),
            1.0,
            Some(1.0),
            None,
            None,
            Some(json!(payload)),
            Some("health_snapshot_missing".to_string()),
            true,
        )
        .await;
    }

    if context.decision.action == "verify_exact" && !payload.exact_attempted {
        payload.exact_attempted = true;
        return queue_exact_verification(state, user_id, job, &context, &mut payload).await;
    }

    if context.decision.action == "verify_exact" && payload.exact_attempted {
        return update_job(
            state,
            job,
            "blocked",
            "exact_verification",
            "Exact verify",
            "Exact verification still required after the automatic attempt.",
            Some(context.decision.reason.clone()),
            1.0,
            Some(1.0),
            None,
            None,
            Some(json!(payload)),
            Some("exact_verification_inconclusive".to_string()),
            true,
        )
        .await;
    }

    let terminal_status = if matches!(context.decision.state.as_str(), "blocked" | "stop_required")
    {
        "blocked"
    } else {
        "completed"
    };
    update_job(
        state,
        job,
        terminal_status,
        "passport",
        if terminal_status == "completed" {
            "Complete"
        } else {
            "Blocked"
        },
        context.decision.reason.clone(),
        Some(context.decision.label.clone()),
        1.0,
        Some(1.0),
        None,
        None,
        Some(json!(payload)),
        None,
        true,
    )
    .await
}

async fn queue_certification_scan(
    state: &AppState,
    user_id: Uuid,
    job: StrategyCertificationJobRecord,
    context: &ControlContext,
    payload: &mut CertificationPayload,
    depth: CertificationScanDepth,
) -> Result<StrategyCertificationJobRecord, (StatusCode, Json<ErrorResponse>)> {
    let plan = build_certification_scan_request(state, user_id, context, depth)
        .await
        .map_err(|message| error_response(ApiError::internal(message)))?;
    let request = plan.request;
    let name = match depth {
        CertificationScanDepth::Deep => {
            format!("Certification deep scan: {}", context.script.script.name)
        }
        CertificationScanDepth::MarketFit => {
            format!("Certification market fit: {}", context.script.script.name)
        }
    };
    let estimated_total_configs = estimated_adaptive_progress_total(&request, plan.input_configs);
    let run_id = enqueue_certification_optimizer_run(
        state,
        user_id,
        Some(&name),
        &request,
        Some(estimated_total_configs),
    )
    .await
    .map_err(|message| error_response(ApiError::internal(message)))?;
    payload.queued_runs.push(CertificationQueuedRun {
        run_id: run_id.to_string(),
        depth: scan_depth_label(depth).to_string(),
    });
    update_job(
        state,
        job,
        "running",
        match depth {
            CertificationScanDepth::Deep => "deep_scan_running",
            CertificationScanDepth::MarketFit => "market_fit_running",
        },
        match depth {
            CertificationScanDepth::Deep => "Deep scan",
            CertificationScanDepth::MarketFit => "Market fit",
        },
        "Queued optimizer run for automatic certification.",
        Some(format!(
            "{} symbols / {} timeframes / {} params / {} grid / {} input configs / {}",
            request.symbols.len(),
            request.timeframes.len(),
            plan.param_count,
            plan.grid_source,
            plan.input_configs,
            plan.grid_summary
        )),
        match depth {
            CertificationScanDepth::Deep => 0.36,
            CertificationScanDepth::MarketFit => 0.68,
        },
        Some(0.0),
        Some(run_id),
        None,
        Some(json!(payload)),
        None,
        false,
    )
    .await
}

async fn queue_exact_verification(
    state: &AppState,
    user_id: Uuid,
    job: StrategyCertificationJobRecord,
    context: &ControlContext,
    payload: &mut CertificationPayload,
) -> Result<StrategyCertificationJobRecord, (StatusCode, Json<ErrorResponse>)> {
    let request = build_exact_verification_request(context)
        .map_err(|message| error_response(ApiError::internal(message)))?;
    let name = format!("Certification exact verify: {}", context.script.script.name);
    let run_id =
        enqueue_certification_optimizer_run(state, user_id, Some(&name), &request, Some(1))
            .await
            .map_err(|message| error_response(ApiError::internal(message)))?;
    payload.queued_runs.push(CertificationQueuedRun {
        run_id: run_id.to_string(),
        depth: "exact".to_string(),
    });
    update_job(
        state,
        job,
        "running",
        "exact_verify",
        "Exact verify",
        "Queued narrow CPU Exact verification for the best health candidate.",
        None,
        0.88,
        Some(0.0),
        Some(run_id),
        None,
        Some(json!(payload)),
        None,
        false,
    )
    .await
}

async fn enqueue_certification_optimizer_run(
    state: &AppState,
    user_id: Uuid,
    name: Option<&str>,
    request: &GridOptimizeApiRequest,
    total_configs: Option<i64>,
) -> Result<Uuid, String> {
    let request_json = serde_json::to_value(request).map_err(|error| error.to_string())?;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let record = repo
        .create_run(
            user_id,
            name,
            "certification",
            None,
            &request_json,
            total_configs,
        )
        .await
        .map_err(|error| error.to_string())?;
    if let Err(error) = state
        .optimizer_queue()
        .enqueue(record.id, user_id, request.clone())
        .await
    {
        let _ = repo.delete_run(user_id, record.id).await;
        return Err(error.to_string());
    }
    let queue_position = state
        .optimizer_queue()
        .queue_position(record.id)
        .await
        .map(|value| value as i64);
    state.emit_event(AppEvent::new(
        user_id,
        AppEventPayload::OptimizerUpdate {
            run_id: record.id.to_string(),
            trigger_source: Some(record.trigger_source.clone()),
            schedule_id: None,
            status: record.status.clone(),
            stage: None,
            stage_progress: None,
            stage_current: None,
            stage_total: None,
            message: Some("Queued by strategy certification.".to_string()),
            processed_configs: record.processed_configs,
            total_configs: record.total_configs,
            progress: record.progress,
            queue_position,
            eta_ms: None,
            execution_time_ms: record.execution_time_ms,
            queued_at: Some(record.queued_at.timestamp_millis()),
            started_at: None,
            finished_at: None,
            error: None,
            partial_results: None,
        },
    ));
    Ok(record.id)
}

fn estimated_adaptive_progress_total(
    request: &GridOptimizeApiRequest,
    input_configs: usize,
) -> i64 {
    let market_slots = request
        .symbols
        .len()
        .saturating_mul(request.timeframes.len());
    if market_slots == 0 || input_configs == 0 {
        return 0;
    }
    let full_total = input_configs.saturating_mul(market_slots);
    let max_evals = request
        .adaptive_max_evals
        .filter(|value| *value > 0)
        .unwrap_or(full_total)
        .min(full_total)
        .max(1);
    let target_combinations = max_evals.div_ceil(market_slots).min(input_configs).max(1);
    target_combinations
        .saturating_mul(market_slots)
        .min(i64::MAX as usize) as i64
}

fn needs_backend_scan(context: &ControlContext, payload: &CertificationPayload) -> bool {
    if payload_has_run_depth(payload, CertificationScanDepth::Deep) {
        return false;
    }
    if payload.force_rescan {
        return true;
    }
    context.latest_run.is_none()
        || context.latest_health.is_none()
        || matches!(
            context.decision.state.as_str(),
            "needs_optimization" | "needs_health_scan"
        )
        || context.decision.action == "optimize"
}

fn payload_has_run_depth(payload: &CertificationPayload, depth: CertificationScanDepth) -> bool {
    let depth_label = scan_depth_label(depth);
    payload
        .queued_runs
        .iter()
        .any(|run| run.depth == depth_label)
}

fn payload_has_any_scan(payload: &CertificationPayload) -> bool {
    payload_has_run_depth(payload, CertificationScanDepth::Deep)
        || payload_has_run_depth(payload, CertificationScanDepth::MarketFit)
}

fn needs_market_fit(context: &ControlContext, payload: &CertificationPayload) -> bool {
    if payload.market_fit_attempted {
        return false;
    }
    let Some(run) = context.latest_run.as_ref() else {
        return false;
    };
    let health = context
        .latest_health
        .as_ref()
        .map(|value| value.health_score);
    let request = serde_json::from_value::<GridOptimizeApiRequest>(run.request.clone()).ok();
    let market_slots = request
        .as_ref()
        .map(|request| {
            request
                .symbols
                .len()
                .saturating_mul(request.timeframes.len())
        })
        .unwrap_or_default();
    if market_slots > 0
        && market_slots < MARKET_FIT_MIN_MARKET_SLOTS
        && (!latest_exact_run_completed(context.latest_run.as_ref())
            || health.unwrap_or_default() < MARKET_FIT_STRONG_HEALTH_SCORE)
    {
        return true;
    }
    matches!(
        context.decision.state.as_str(),
        "blocked" | "watchlist" | "needs_health_scan" | "needs_optimization"
    ) || matches!(
        context.decision.action.as_str(),
        "verify_exact" | "rescan" | "optimize"
    ) || health.is_some_and(|value| value < MARKET_FIT_MIN_HEALTH_SCORE)
}

fn certification_payload(job: &StrategyCertificationJobRecord) -> CertificationPayload {
    serde_json::from_value(job.payload.clone()).unwrap_or_default()
}

fn is_terminal_job(status: &str) -> bool {
    matches!(status, "completed" | "blocked" | "failed" | "canceled")
}

fn optimizer_run_progress_detail(run: &OptimizerRunRecord) -> String {
    format!(
        "{} / processed {} of {} configs",
        run.name.as_deref().unwrap_or("optimizer run"),
        run.processed_configs.unwrap_or_default(),
        run.total_configs.unwrap_or_default()
    )
}

async fn update_job(
    state: &AppState,
    job: StrategyCertificationJobRecord,
    status: &str,
    stage: &str,
    stage_label: &str,
    message: impl Into<String>,
    detail: Option<String>,
    progress: f64,
    stage_progress: Option<f64>,
    current_optimizer_run_id: Option<Uuid>,
    compile_job_id: Option<String>,
    payload: Option<Value>,
    error: Option<String>,
    finished: bool,
) -> Result<StrategyCertificationJobRecord, (StatusCode, Json<ErrorResponse>)> {
    let repo = StrategyCertificationJobRepository::new(state.db().pool().clone());
    let updated = repo
        .update(
            job.id,
            StrategyCertificationJobUpdate {
                status: status.to_string(),
                stage: stage.to_string(),
                stage_label: stage_label.to_string(),
                message: message.into(),
                detail,
                progress,
                stage_progress,
                current_optimizer_run_id,
                compile_job_id,
                payload: payload.unwrap_or(job.payload),
                error,
                finished,
            },
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    append_job_event(state, &updated).await?;
    if finished {
        ensure_passport_artifact(
            state,
            updated.user_id,
            &updated.script_id.to_string(),
            &updated,
        )
        .await?;
    }
    Ok(updated)
}

async fn certification_response(
    state: &AppState,
    user_id: Uuid,
    script_id: &str,
    job: StrategyCertificationJobRecord,
) -> Result<Json<StrategyCertificationResponse>, (StatusCode, Json<ErrorResponse>)> {
    let context = load_control_context(state, user_id, script_id).await?;
    let snapshot = snapshot_from_context(context);
    let artifact = artifact_for_job(state, job.id).await?;
    let events = events_for_job(state, user_id, job.id).await?;
    Ok(Json(StrategyCertificationResponse {
        job: job_summary(job),
        events,
        snapshot,
        artifact,
    }))
}

async fn ensure_passport_artifact(
    state: &AppState,
    user_id: Uuid,
    script_id: &str,
    job: &StrategyCertificationJobRecord,
) -> Result<Option<StrategyPassportArtifactRecord>, (StatusCode, Json<ErrorResponse>)> {
    let repo = StrategyPassportArtifactRepository::new(state.db().pool().clone());
    if let Some(existing) = repo
        .for_certification_job(job.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
    {
        append_artifact_event(state, job, &existing).await?;
        return Ok(Some(existing));
    }

    let context = load_control_context(state, user_id, script_id).await?;
    let snapshot = snapshot_from_context(context);
    let evidence = &snapshot.passport.evidence;
    let artifact = NewStrategyPassportArtifact {
        user_id,
        script_id: job.script_id,
        certification_job_id: job.id,
        artifact_key: evidence.artifact_key.clone(),
        readiness_state: snapshot.passport.readiness_state.clone(),
        trust_score: snapshot.passport.trust_score,
        risk_level: snapshot.passport.risk_level.clone(),
        code_checksum: evidence.code_checksum.clone(),
        grid_hash: evidence.grid_hash.clone(),
        market_slots: evidence.market_slots.min(i32::MAX as usize) as i32,
        coverage_score: evidence.coverage_score,
        confidence_score: evidence.confidence_score,
        evidence: serde_json::to_value(evidence)
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        passport: serde_json::to_value(&snapshot.passport)
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        snapshot: serde_json::to_value(&snapshot)
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
    };
    let record = repo
        .create_for_job(artifact)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    append_artifact_event(state, job, &record).await?;
    Ok(Some(record))
}

async fn artifact_for_job(
    state: &AppState,
    job_id: Uuid,
) -> Result<Option<StrategyPassportArtifactSummary>, (StatusCode, Json<ErrorResponse>)> {
    let repo = StrategyPassportArtifactRepository::new(state.db().pool().clone());
    repo.for_certification_job(job_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))
        .map(|record| record.map(|record| artifact_summary(&record)))
}

async fn events_for_job(
    state: &AppState,
    user_id: Uuid,
    job_id: Uuid,
) -> Result<Vec<StrategyCertificationEventSummary>, (StatusCode, Json<ErrorResponse>)> {
    let repo = StrategyCertificationEventRepository::new(state.db().pool().clone());
    repo.list_for_job(user_id, job_id, 200)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))
        .map(|records| records.into_iter().map(event_summary).collect())
}

async fn append_job_event(
    state: &AppState,
    job: &StrategyCertificationJobRecord,
) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    append_certification_event(
        state,
        NewStrategyCertificationEvent {
            user_id: job.user_id,
            script_id: job.script_id,
            certification_job_id: job.id,
            event_type: job_event_type(job.status.as_str()).to_string(),
            status: job.status.clone(),
            stage: job.stage.clone(),
            stage_label: job.stage_label.clone(),
            message: job.message.clone(),
            detail: job.detail.clone(),
            progress: job.progress,
            stage_progress: job.stage_progress,
            optimizer_run_id: job.current_optimizer_run_id,
            compile_job_id: job.compile_job_id.clone(),
            payload: json!({}),
        },
    )
    .await
}

async fn append_artifact_event(
    state: &AppState,
    job: &StrategyCertificationJobRecord,
    artifact: &StrategyPassportArtifactRecord,
) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    append_certification_event(
        state,
        NewStrategyCertificationEvent {
            user_id: job.user_id,
            script_id: job.script_id,
            certification_job_id: job.id,
            event_type: "artifact".to_string(),
            status: job.status.clone(),
            stage: "passport_artifact".to_string(),
            stage_label: "Passport artifact".to_string(),
            message: "Saved certification passport artifact.".to_string(),
            detail: Some(format!(
                "{} / trust {}% / {} slots",
                artifact.artifact_key,
                (artifact.trust_score * 100.0).round(),
                artifact.market_slots
            )),
            progress: 1.0,
            stage_progress: Some(1.0),
            optimizer_run_id: job.current_optimizer_run_id,
            compile_job_id: job.compile_job_id.clone(),
            payload: json!({
                "artifact_id": artifact.id,
                "artifact_key": artifact.artifact_key,
                "readiness_state": artifact.readiness_state,
                "trust_score": artifact.trust_score,
                "risk_level": artifact.risk_level,
                "market_slots": artifact.market_slots,
            }),
        },
    )
    .await
}

async fn append_certification_event(
    state: &AppState,
    event: NewStrategyCertificationEvent,
) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    let repo = StrategyCertificationEventRepository::new(state.db().pool().clone());
    repo.append_if_changed(event)
        .await
        .map(|_| ())
        .map_err(|e| error_response(ApiError::internal(e.to_string())))
}

fn job_event_type(status: &str) -> &'static str {
    match status {
        "queued" => "queued",
        "completed" | "blocked" | "failed" | "canceled" => "terminal",
        _ => "progress",
    }
}

fn event_summary(record: StrategyCertificationEventRecord) -> StrategyCertificationEventSummary {
    StrategyCertificationEventSummary {
        id: record.id.to_string(),
        certification_job_id: record.certification_job_id.to_string(),
        event_type: record.event_type,
        status: record.status,
        stage: record.stage,
        stage_label: record.stage_label,
        message: record.message,
        detail: record.detail,
        progress: record.progress,
        stage_progress: record.stage_progress,
        optimizer_run_id: record.optimizer_run_id.map(|value| value.to_string()),
        compile_job_id: record.compile_job_id,
        created_at: record.created_at.timestamp_millis(),
    }
}

fn job_summary(job: StrategyCertificationJobRecord) -> StrategyCertificationJobSummary {
    StrategyCertificationJobSummary {
        id: job.id.to_string(),
        script_id: job.script_id.to_string(),
        status: job.status,
        stage: job.stage,
        stage_label: job.stage_label,
        message: job.message,
        detail: job.detail,
        progress: job.progress,
        stage_progress: job.stage_progress,
        current_optimizer_run_id: job.current_optimizer_run_id.map(|value| value.to_string()),
        compile_job_id: job.compile_job_id,
        error: job.error,
        created_at: job.created_at.timestamp_millis(),
        updated_at: job.updated_at.timestamp_millis(),
        finished_at: job.finished_at.map(|value| value.timestamp_millis()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn certification_payload_tracks_queued_scan_depths() {
        let payload = CertificationPayload {
            force_rescan: false,
            market_fit_attempted: false,
            exact_attempted: false,
            queued_runs: vec![CertificationQueuedRun {
                run_id: "run-1".to_string(),
                depth: "deep".to_string(),
            }],
        };

        assert!(payload_has_run_depth(
            &payload,
            CertificationScanDepth::Deep
        ));
        assert!(!payload_has_run_depth(
            &payload,
            CertificationScanDepth::MarketFit
        ));
        assert!(payload_has_any_scan(&payload));
    }

    #[test]
    fn forced_rescan_stays_pending_until_deep_scan_is_queued() {
        let mut payload = CertificationPayload {
            force_rescan: true,
            market_fit_attempted: false,
            exact_attempted: false,
            queued_runs: Vec::new(),
        };

        assert!(!payload_has_run_depth(
            &payload,
            CertificationScanDepth::Deep
        ));
        payload.queued_runs.push(CertificationQueuedRun {
            run_id: "run-2".to_string(),
            depth: "deep".to_string(),
        });
        assert!(payload_has_run_depth(
            &payload,
            CertificationScanDepth::Deep
        ));
    }
}
