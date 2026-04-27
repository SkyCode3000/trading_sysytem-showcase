use super::*;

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
                if !runtime_safety::inline_optimizer_allowed() {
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
                    while let Some(update) = progress_rx.recv().await {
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

                let result = run_grid_optimize_with_hooks(&state, &job.request, Some(hooks)).await;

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
                            let result_json = serde_json::to_value(&response)
                                .unwrap_or_else(|_| serde_json::json!({}));
                            let _ = repo
                                .complete_run(
                                    job.run_id,
                                    &result_json,
                                    response.total_configs as i64,
                                    response.execution_time_ms as i64,
                                )
                                .await;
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
                                    processed_configs: Some(response.total_configs as i64),
                                    total_configs: Some(response.total_configs as i64),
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
