use super::*;
use axum::{http::StatusCode, Json};
use pine_ir::{ErrorCode, ErrorMetadata};
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;
use tracing::warn;

use crate::optimizer_health::record_optimizer_health_snapshot;
use crate::optimizer_health_policy::apply_optimizer_health_policy;
use crate::repositories::optimizer_health_repo::OptimizerHealthRepository;

const OPTIMIZER_WORKER_CHILD_ENV: &str = "PINE_OPTIMIZER_WORKER_CHILD";
const OPTIMIZER_ISOLATE_ENV: &str = "PINE_OPTIMIZER_ISOLATE";
const OPTIMIZER_WORKER_TIMEOUT_SECS_ENV: &str = "PINE_OPTIMIZER_WORKER_TIMEOUT_SECS";
const DEFAULT_OPTIMIZER_WORKER_TIMEOUT_SECS: u64 = 1800;
pub(super) const OPTIMIZER_WORKER_PROGRESS_PREFIX: &str = "__PINE_OPTIMIZER_PROGRESS__";

impl OptimizerQueue {
    pub(crate) fn start(&self, state: AppState, mut receiver: mpsc::Receiver<OptimizerJob>) {
        let queue = self.clone();
        tokio::spawn(async move {
            let repo = OptimizerRepository::new(state.db().pool().clone());
            while let Some(job) = receiver.recv().await {
                {
                    let mut pending = queue.pending_order.lock().await;
                    pending.retain(|value| *value != job.run_id);
                }
                {
                    let mut active = queue.active_run.lock().await;
                    *active = Some(job.run_id);
                }
                let cancel_flag = {
                    let map = queue.cancel_flags.lock().await;
                    map.get(&job.run_id).cloned()
                };
                let cancel_flag = cancel_flag.unwrap_or_else(|| Arc::new(AtomicBool::new(false)));
                let existing_run = repo.get_run(job.user_id, job.run_id).await.ok().flatten();
                if existing_run.is_none() {
                    queue.forget(job.run_id).await;
                    continue;
                }
                let trigger_source = existing_run
                    .as_ref()
                    .map(|run| run.trigger_source.clone())
                    .unwrap_or_else(|| "manual".to_string());
                let schedule_id = existing_run.as_ref().and_then(|run| run.schedule_id);
                let resume = load_resume_state(&repo, job.user_id, job.run_id, None).await;
                if !should_run_optimizer_in_worker() && !runtime_safety::inline_optimizer_allowed()
                {
                    let finished_at = Utc::now();
                    let message = runtime_safety::inline_runtime_disabled_message(
                        "Optimizer Pine execution",
                        runtime_safety::ALLOW_INLINE_OPTIMIZER_ENV,
                    );
                    let _ = repo
                        .update_status(
                            job.run_id,
                            "failed",
                            None,
                            Some(finished_at),
                            Some(&message),
                        )
                        .await;
                    state.emit_event(AppEvent::new(
                        job.user_id,
                        AppEventPayload::OptimizerUpdate {
                            run_id: job.run_id.to_string(),
                            trigger_source: Some(trigger_source.clone()),
                            schedule_id: schedule_id.map(|value| value.to_string()),
                            status: "failed".to_string(),
                            stage: None,
                            stage_progress: None,
                            stage_current: None,
                            stage_total: None,
                            message: None,
                            processed_configs: None,
                            total_configs: None,
                            progress: None,
                            queue_position: None,
                            eta_ms: None,
                            execution_time_ms: None,
                            queued_at: None,
                            started_at: None,
                            finished_at: Some(finished_at.timestamp_millis()),
                            error: Some(message),
                            partial_results: None,
                        },
                    ));
                    queue.forget(job.run_id).await;
                    continue;
                }
                if cancel_flag.load(Ordering::Relaxed) {
                    let _ = repo
                        .update_status(job.run_id, "canceled", None, Some(Utc::now()), None)
                        .await;
                    state.emit_event(AppEvent::new(
                        job.user_id,
                        AppEventPayload::OptimizerUpdate {
                            run_id: job.run_id.to_string(),
                            trigger_source: Some(trigger_source.clone()),
                            schedule_id: schedule_id.map(|value| value.to_string()),
                            status: "canceled".to_string(),
                            stage: None,
                            stage_progress: None,
                            stage_current: None,
                            stage_total: None,
                            message: None,
                            processed_configs: None,
                            total_configs: None,
                            progress: None,
                            queue_position: None,
                            eta_ms: None,
                            execution_time_ms: None,
                            queued_at: None,
                            started_at: None,
                            finished_at: Some(Utc::now().timestamp_millis()),
                            error: None,
                            partial_results: None,
                        },
                    ));
                    queue.forget(job.run_id).await;
                    continue;
                }

                let started_at = Utc::now();
                let avg_completed_ms = repo
                    .average_completed_execution_ms(job.user_id, 20)
                    .await
                    .ok()
                    .flatten();
                let _ = repo
                    .update_status(job.run_id, "running", Some(started_at), None, None)
                    .await;
                state.emit_event(AppEvent::new(
                    job.user_id,
                    AppEventPayload::OptimizerUpdate {
                        run_id: job.run_id.to_string(),
                        trigger_source: Some(trigger_source.clone()),
                        schedule_id: schedule_id.map(|value| value.to_string()),
                        status: "running".to_string(),
                        stage: Some(if resume.is_some() {
                            "resuming".to_string()
                        } else {
                            "compiling_script".to_string()
                        }),
                        stage_progress: None,
                        stage_current: None,
                        stage_total: None,
                        message: Some(if resume.is_some() {
                            "Restoring checkpointed optimizer run".to_string()
                        } else {
                            "Preparing strategy and optimizer pipeline".to_string()
                        }),
                        processed_configs: Some(
                            resume
                                .as_ref()
                                .map(|value| value.processed as i64)
                                .unwrap_or(0),
                        ),
                        total_configs: None,
                        progress: existing_run
                            .as_ref()
                            .and_then(|record| record.progress)
                            .or(Some(0.0)),
                        queue_position: None,
                        eta_ms: avg_completed_ms,
                        execution_time_ms: None,
                        queued_at: None,
                        started_at: Some(started_at.timestamp_millis()),
                        finished_at: None,
                        error: None,
                        partial_results: resume
                            .as_ref()
                            .and_then(|value| {
                                (!value.partial_results.is_empty())
                                    .then(|| serde_json::to_value(&value.partial_results).ok())
                            })
                            .flatten(),
                    },
                ));

                let (progress_tx, mut progress_rx) =
                    mpsc::channel::<ProgressUpdate>(PROGRESS_CHANNEL_CAPACITY);
                let state_clone = state.clone();
                let repo_clone = OptimizerRepository::new(state.db().pool().clone());
                let user_id = job.user_id;
                let run_id = job.run_id;
                let progress_trigger_source = trigger_source.clone();
                let progress_schedule_id = schedule_id;

                let progress_task = tokio::spawn(async move {
                    let mut pending: Option<ProgressUpdate> = None;
                    let mut last_event_emit_at = Instant::now() - PROGRESS_EVENT_EMIT_INTERVAL;
                    let mut last_persist_at = Instant::now() - PROGRESS_PERSIST_INTERVAL;
                    let mut flush_tick = tokio::time::interval(PROGRESS_EVENT_EMIT_INTERVAL);
                    flush_tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
                    loop {
                        tokio::select! {
                            update = progress_rx.recv() => {
                                let Some(update) = update else {
                                    break;
                                };
                                let is_terminal = update.total > 0 && update.processed >= update.total;
                                pending = Some(update);
                                let should_emit_event = is_terminal
                                    || last_event_emit_at.elapsed() >= PROGRESS_EVENT_EMIT_INTERVAL;
                                let should_persist =
                                    is_terminal || last_persist_at.elapsed() >= PROGRESS_PERSIST_INTERVAL;
                                if should_emit_event || should_persist {
                                    if let Some(latest) = pending.as_ref() {
                                        if should_emit_event {
                                            emit_progress(
                                                &state_clone,
                                                run_id,
                                                user_id,
                                                &progress_trigger_source,
                                                progress_schedule_id,
                                                &started_at,
                                                latest,
                                            );
                                            last_event_emit_at = Instant::now();
                                        }
                                        if should_persist {
                                            persist_progress(&repo_clone, run_id, latest).await;
                                            last_persist_at = Instant::now();
                                        }
                                        if is_terminal {
                                            pending = None;
                                        }
                                    }
                                }
                            }
                            _ = flush_tick.tick() => {
                                let should_emit_event =
                                    last_event_emit_at.elapsed() >= PROGRESS_EVENT_EMIT_INTERVAL;
                                let should_persist =
                                    last_persist_at.elapsed() >= PROGRESS_PERSIST_INTERVAL;
                                if should_emit_event || should_persist {
                                    if let Some(latest) = pending.as_ref() {
                                        if should_emit_event {
                                            emit_progress(
                                                &state_clone,
                                                run_id,
                                                user_id,
                                                &progress_trigger_source,
                                                progress_schedule_id,
                                                &started_at,
                                                latest,
                                            );
                                            last_event_emit_at = Instant::now();
                                        }
                                        if should_persist {
                                            persist_progress(&repo_clone, run_id, latest).await;
                                            last_persist_at = Instant::now();
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if let Some(latest) = pending.take() {
                        emit_progress(
                            &state_clone,
                            run_id,
                            user_id,
                            &progress_trigger_source,
                            progress_schedule_id,
                            &started_at,
                            &latest,
                        );
                        persist_progress(&repo_clone, run_id, &latest).await;
                    }
                });

                let hooks = GridOptimizeHooks {
                    progress_tx: Some(progress_tx),
                    cancel_flag: Some(cancel_flag.clone()),
                    resume,
                };

                let result = if should_run_optimizer_in_worker() {
                    let resume = hooks.resume.clone();
                    let worker_progress_tx = hooks.progress_tx.clone();
                    drop(hooks);
                    run_optimizer_job_in_worker(
                        &job.request,
                        resume,
                        cancel_flag.clone(),
                        worker_progress_tx,
                    )
                    .await
                } else {
                    run_grid_optimize_with_hooks(&state, &job.request, Some(hooks)).await
                };

                let _ = progress_task.await;

                let finished_at = Utc::now();
                if cancel_flag.load(Ordering::Relaxed) {
                    let _ = repo
                        .update_status(job.run_id, "canceled", None, Some(finished_at), None)
                        .await;
                    state.emit_event(AppEvent::new(
                        job.user_id,
                        AppEventPayload::OptimizerUpdate {
                            run_id: job.run_id.to_string(),
                            trigger_source: Some(trigger_source.clone()),
                            schedule_id: schedule_id.map(|value| value.to_string()),
                            status: "canceled".to_string(),
                            stage: None,
                            stage_progress: None,
                            stage_current: None,
                            stage_total: None,
                            message: None,
                            processed_configs: None,
                            total_configs: None,
                            progress: None,
                            queue_position: None,
                            eta_ms: None,
                            execution_time_ms: None,
                            queued_at: None,
                            started_at: None,
                            finished_at: Some(finished_at.timestamp_millis()),
                            error: None,
                            partial_results: None,
                        },
                    ));
                } else {
                    match result {
                        Ok(response) => {
                            let processed_configs =
                                response.evaluated_configs.unwrap_or(response.total_configs) as i64;
                            let progress_total_configs =
                                if response.search_exhaustive == Some(false) {
                                    processed_configs.max(1)
                                } else {
                                    response.total_configs as i64
                                };
                            let result_json = serde_json::to_value(&response)
                                .unwrap_or_else(|_| serde_json::json!({}));
                            let _ = repo
                                .complete_run(
                                    job.run_id,
                                    &result_json,
                                    processed_configs,
                                    progress_total_configs,
                                    response.execution_time_ms as i64,
                                )
                                .await;
                            let health_repo =
                                OptimizerHealthRepository::new(state.db().pool().clone());
                            match record_optimizer_health_snapshot(
                                &health_repo,
                                job.user_id,
                                job.run_id,
                                schedule_id,
                                existing_run.as_ref().and_then(|run| run.name.as_deref()),
                                &job.request,
                                &response,
                            )
                            .await
                            {
                                Ok(Some(snapshot)) => {
                                    if let Err(err) = apply_optimizer_health_policy(
                                        &state,
                                        &snapshot,
                                        Some(&job.request),
                                    )
                                    .await
                                    {
                                        warn!(
                                            "Failed to apply optimizer health policy for run {}: {}",
                                            job.run_id, err
                                        );
                                    }
                                }
                                Ok(None) => {}
                                Err(err) => {
                                    warn!(
                                        "Failed to persist optimizer health snapshot for run {}: {}",
                                        job.run_id, err
                                    );
                                }
                            }
                            state.emit_event(AppEvent::new(
                                job.user_id,
                                AppEventPayload::OptimizerUpdate {
                                    run_id: job.run_id.to_string(),
                                    trigger_source: Some(trigger_source.clone()),
                                    schedule_id: schedule_id.map(|value| value.to_string()),
                                    status: "completed".to_string(),
                                    stage: None,
                                    stage_progress: None,
                                    stage_current: None,
                                    stage_total: None,
                                    message: None,
                                    processed_configs: Some(processed_configs),
                                    total_configs: Some(progress_total_configs),
                                    progress: Some(1.0),
                                    queue_position: None,
                                    eta_ms: None,
                                    execution_time_ms: Some(response.execution_time_ms as i64),
                                    queued_at: None,
                                    started_at: None,
                                    finished_at: Some(finished_at.timestamp_millis()),
                                    error: None,
                                    partial_results: Some(
                                        serde_json::to_value(&response.results)
                                            .unwrap_or(serde_json::Value::Null),
                                    )
                                    .filter(|value| !value.is_null()),
                                },
                            ));
                        }
                        Err((status, error)) => {
                            let message = error.0.message.clone();
                            let _ = repo
                                .update_status(
                                    job.run_id,
                                    "failed",
                                    None,
                                    Some(finished_at),
                                    Some(&message),
                                )
                                .await;
                            state.emit_event(AppEvent::new(
                                job.user_id,
                                AppEventPayload::OptimizerUpdate {
                                    run_id: job.run_id.to_string(),
                                    trigger_source: Some(trigger_source.clone()),
                                    schedule_id: schedule_id.map(|value| value.to_string()),
                                    status: "failed".to_string(),
                                    stage: None,
                                    stage_progress: None,
                                    stage_current: None,
                                    stage_total: None,
                                    message: None,
                                    processed_configs: None,
                                    total_configs: None,
                                    progress: None,
                                    queue_position: None,
                                    eta_ms: None,
                                    execution_time_ms: None,
                                    queued_at: None,
                                    started_at: None,
                                    finished_at: Some(finished_at.timestamp_millis()),
                                    error: Some(format!("{}: {}", status, message)),
                                    partial_results: None,
                                },
                            ));
                        }
                    }
                }
                queue.forget(job.run_id).await;
            }
        });
    }
}

fn should_run_optimizer_in_worker() -> bool {
    if std::env::var_os(OPTIMIZER_WORKER_CHILD_ENV).is_some() {
        return false;
    }
    matches!(
        std::env::var(OPTIMIZER_ISOLATE_ENV)
            .ok()
            .as_deref()
            .map(str::trim)
            .map(str::to_ascii_lowercase),
        Some(value) if matches!(value.as_str(), "1" | "true" | "yes" | "on")
    )
}

async fn run_optimizer_job_in_worker(
    request: &GridOptimizeApiRequest,
    resume: Option<GridOptimizeResumeState>,
    cancel_flag: Arc<AtomicBool>,
    progress_tx: Option<mpsc::Sender<ProgressUpdate>>,
) -> Result<GridOptimizeApiResponse, (StatusCode, Json<crate::handlers::ErrorResponse>)> {
    let input = OptimizerWorkerInput {
        request: request.clone(),
        resume,
    };
    let payload = serde_json::to_vec(&input).map_err(|error| {
        crate::handlers::error_response(crate::error::ApiError::internal(format!(
            "serialize optimizer worker input: {error}"
        )))
    })?;
    let current_exe = std::env::current_exe().map_err(|error| {
        crate::handlers::error_response(crate::error::ApiError::internal(format!(
            "resolve optimizer worker executable: {error}"
        )))
    })?;

    let mut child = Command::new(current_exe)
        .arg("--optimizer-worker")
        .env(OPTIMIZER_WORKER_CHILD_ENV, "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|error| {
            crate::handlers::error_response(crate::error::ApiError::internal(format!(
                "spawn optimizer worker: {error}"
            )))
        })?;

    let stderr = child.stderr.take().ok_or_else(|| {
        crate::handlers::error_response(crate::error::ApiError::internal(
            "optimizer worker stderr unavailable",
        ))
    })?;
    let stderr_task = tokio::spawn(collect_optimizer_worker_stderr(stderr, progress_tx));

    let mut stdin = child.stdin.take().ok_or_else(|| {
        crate::handlers::error_response(crate::error::ApiError::internal(
            "optimizer worker stdin unavailable",
        ))
    })?;
    stdin.write_all(&payload).await.map_err(|error| {
        crate::handlers::error_response(crate::error::ApiError::internal(format!(
            "write optimizer worker input: {error}"
        )))
    })?;
    drop(stdin);

    let timeout_secs = std::env::var(OPTIMIZER_WORKER_TIMEOUT_SECS_ENV)
        .ok()
        .and_then(|value| value.parse::<u64>().ok())
        .filter(|value| *value > 0)
        .unwrap_or(DEFAULT_OPTIMIZER_WORKER_TIMEOUT_SECS);
    let wait = child.wait_with_output();
    let mut cancel_poll = tokio::time::interval(Duration::from_millis(100));
    cancel_poll.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    let output = tokio::select! {
        output = tokio::time::timeout(Duration::from_secs(timeout_secs), wait) => {
            output
                .map_err(|_| optimizer_worker_error(StatusCode::REQUEST_TIMEOUT, "Optimizer worker timed out"))?
                .map_err(|error| optimizer_worker_error(StatusCode::INTERNAL_SERVER_ERROR, format!("wait for optimizer worker: {error}")))?
        }
        _ = async {
            loop {
                cancel_poll.tick().await;
                if cancel_flag.load(Ordering::Relaxed) {
                    break;
                }
            }
        } => {
            return Err(optimizer_worker_error(StatusCode::CONFLICT, "Optimization cancelled"));
        }
    };
    let stderr = stderr_task
        .await
        .unwrap_or_else(|error| format!("optimizer worker stderr reader failed: {error}"));

    if !output.status.success() {
        return Err(optimizer_worker_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            format!(
                "Optimizer worker crashed or exited with status {}. {}",
                output.status,
                trim_text(&stderr)
            ),
        ));
    }

    let envelope: OptimizerWorkerOutput =
        serde_json::from_slice(&output.stdout).map_err(|error| {
            optimizer_worker_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                format!(
                    "decode optimizer worker response: {error}. stdout='{}' stderr='{}'",
                    trim_process_text(&output.stdout),
                    trim_text(&stderr)
                ),
            )
        })?;
    match envelope {
        OptimizerWorkerOutput::Ok { response } => Ok(response),
        OptimizerWorkerOutput::Err {
            status_code,
            message,
        } => {
            let status =
                StatusCode::from_u16(status_code).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
            Err(optimizer_worker_error(status, message))
        }
    }
}

async fn collect_optimizer_worker_stderr(
    stderr: tokio::process::ChildStderr,
    progress_tx: Option<mpsc::Sender<ProgressUpdate>>,
) -> String {
    let mut reader = BufReader::new(stderr).lines();
    let mut passthrough = String::new();
    while let Ok(Some(line)) = reader.next_line().await {
        if let Some(update) = parse_optimizer_worker_progress_line(&line) {
            if let Some(tx) = progress_tx.as_ref() {
                let _ = tx.send(update).await;
            }
            continue;
        }
        passthrough.push_str(&line);
        passthrough.push('\n');
    }
    passthrough
}

fn parse_optimizer_worker_progress_line(line: &str) -> Option<ProgressUpdate> {
    let payload = line.strip_prefix(OPTIMIZER_WORKER_PROGRESS_PREFIX)?;
    serde_json::from_str(payload).ok()
}

fn optimizer_worker_error(
    status: StatusCode,
    message: impl Into<String>,
) -> (StatusCode, Json<crate::handlers::ErrorResponse>) {
    crate::handlers::error_response_with_code(
        status,
        if status == StatusCode::BAD_REQUEST {
            ErrorCode::ApiInvalidRequest
        } else {
            ErrorCode::ApiExecution
        },
        message.into(),
        ErrorMetadata::default(),
    )
}

fn trim_process_text(bytes: &[u8]) -> String {
    let text = String::from_utf8_lossy(bytes);
    trim_text(&text)
}

fn trim_text(text: &str) -> String {
    let trimmed = text.trim();
    const LIMIT: usize = 1200;
    if trimmed.chars().count() <= LIMIT {
        trimmed.to_string()
    } else {
        format!("{}...", trimmed.chars().take(LIMIT).collect::<String>())
    }
}

#[cfg(test)]
mod worker_tests {
    use super::*;

    #[test]
    fn parses_prefixed_optimizer_worker_progress_line() {
        let update = ProgressUpdate {
            processed: 128,
            total: 512,
            partial_results: None,
            stage: Some("gpu_scanning".to_string()),
            stage_progress: Some(0.25),
            stage_current: Some(1),
            stage_total: Some(4),
            message: Some("GPU fast batch 1 / 4".to_string()),
        };
        let line = format!(
            "{}{}",
            OPTIMIZER_WORKER_PROGRESS_PREFIX,
            serde_json::to_string(&update).expect("progress update should serialize")
        );

        let parsed = parse_optimizer_worker_progress_line(&line)
            .expect("prefixed progress line should parse");

        assert_eq!(parsed.processed, 128);
        assert_eq!(parsed.total, 512);
        assert_eq!(parsed.stage.as_deref(), Some("gpu_scanning"));
        assert_eq!(parsed.stage_progress, Some(0.25));
    }

    #[test]
    fn ignores_regular_optimizer_worker_stderr_line() {
        assert!(parse_optimizer_worker_progress_line("ordinary log line").is_none());
    }
}
