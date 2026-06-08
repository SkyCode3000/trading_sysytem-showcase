use super::*;
use crate::api_models::gpu::OptimizerAdaptiveDiagnostics;
use crate::repositories::optimizer_health_repo::OptimizerHealthRepository;

pub(crate) async fn enqueue_schedule_run(
    state: &AppState,
    user_id: Uuid,
    schedule_id: Uuid,
    name: &str,
    request: &GridOptimizeApiRequest,
) -> Result<Uuid, ApiError> {
    let mut resolved_request =
        materialize_schedule_request(request, Utc::now()).map_err(ApiError::invalid_request)?;
    hydrate_cpu_adaptive_profile(state, user_id, schedule_id, &mut resolved_request).await;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let request_json =
        serde_json::to_value(&resolved_request).map_err(|e| ApiError::internal(e.to_string()))?;
    let record = repo
        .create_run(
            user_id,
            Some(name),
            "scheduled",
            Some(schedule_id),
            &request_json,
            None,
        )
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;
    if let Err(err) = state
        .optimizer_queue()
        .enqueue(record.id, user_id, resolved_request)
        .await
    {
        let _ = repo.delete_run(user_id, record.id).await;
        return Err(ApiError::internal(err.to_string()));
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
            schedule_id: record.schedule_id.map(|value| value.to_string()),
            status: record.status.clone(),
            stage: None,
            stage_progress: None,
            stage_current: None,
            stage_total: None,
            message: None,
            processed_configs: record.processed_configs,
            total_configs: record.total_configs,
            progress: record.progress,
            queue_position,
            eta_ms: None,
            execution_time_ms: record.execution_time_ms,
            queued_at: Some(record.queued_at.timestamp_millis()),
            started_at: record.started_at.map(|value| value.timestamp_millis()),
            finished_at: record.finished_at.map(|value| value.timestamp_millis()),
            error: record.error.clone(),
            partial_results: None,
        },
    ));

    Ok(record.id)
}

async fn hydrate_cpu_adaptive_profile(
    state: &AppState,
    user_id: Uuid,
    schedule_id: Uuid,
    request: &mut GridOptimizeApiRequest,
) {
    if request.execution_mode.trim() != "cpu_adaptive" || request.adaptive_profile.is_some() {
        return;
    }

    let repo = OptimizerHealthRepository::new(state.db().pool().clone());
    let snapshot = match repo.latest_for_schedule(user_id, schedule_id).await {
        Ok(Some(value)) => value,
        Ok(None) => return,
        Err(error) => {
            tracing::warn!(
                schedule_id = %schedule_id,
                "Failed to load adaptive profile seed for scheduled optimizer run: {}",
                error
            );
            return;
        }
    };

    let Some(adaptive_diagnostics) = snapshot.adaptive_diagnostics else {
        return;
    };
    let Ok(diagnostics) =
        serde_json::from_value::<OptimizerAdaptiveDiagnostics>(adaptive_diagnostics)
    else {
        return;
    };
    if diagnostics.sort_by != request.sort_by {
        return;
    }
    let Some(profile) = diagnostics.profile.and_then(|profile| profile.generated) else {
        return;
    };

    request.adaptive_profile = Some(profile);
}

pub(crate) async fn process_due_optimizer_schedules(state: &AppState) {
    let due_schedules = match state
        .optimizer_schedule_repo()
        .list_due(Utc::now(), 32)
        .await
    {
        Ok(value) => value,
        Err(error) => {
            tracing::warn!("Failed to list due optimizer schedules: {}", error);
            return;
        }
    };

    for schedule in due_schedules {
        let cadence: OptimizerScheduleCadence = match serde_json::from_value(
            schedule.cadence.clone(),
        ) {
            Ok(value) => value,
            Err(error) => {
                tracing::warn!(schedule_id = %schedule.id, "Invalid optimizer schedule cadence: {}", error);
                let _ = state
                    .optimizer_schedule_repo()
                    .mark_failed(
                        schedule.id,
                        schedule.next_run_at,
                        None,
                        &format!("Invalid schedule cadence: {error}"),
                    )
                    .await;
                continue;
            }
        };
        let request: GridOptimizeApiRequest = match serde_json::from_value(schedule.request.clone())
        {
            Ok(value) => value,
            Err(error) => {
                tracing::warn!(schedule_id = %schedule.id, "Invalid optimizer schedule request: {}", error);
                let next_run_at =
                    compute_next_schedule_run_at(&cadence, &schedule.timezone, Utc::now()).ok();
                let _ = state
                    .optimizer_schedule_repo()
                    .mark_failed(
                        schedule.id,
                        schedule.next_run_at,
                        next_run_at,
                        &format!("Invalid schedule request: {error}"),
                    )
                    .await;
                continue;
            }
        };

        let scheduled_for = schedule.next_run_at.unwrap_or_else(Utc::now);
        let next_run_at = match compute_next_schedule_run_at(
            &cadence,
            &schedule.timezone,
            scheduled_for,
        ) {
            Ok(value) => Some(value),
            Err(error) => {
                tracing::warn!(schedule_id = %schedule.id, "Failed to compute next optimizer schedule run: {}", error);
                let _ = state
                    .optimizer_schedule_repo()
                    .mark_failed(schedule.id, schedule.next_run_at, None, &error)
                    .await;
                continue;
            }
        };

        match enqueue_schedule_run(
            state,
            schedule.user_id,
            schedule.id,
            &schedule.name,
            &request,
        )
        .await
        {
            Ok(_) => {
                let _ = state
                    .optimizer_schedule_repo()
                    .mark_triggered(schedule.id, schedule.next_run_at, Utc::now(), next_run_at)
                    .await;
            }
            Err(error) => {
                tracing::warn!(
                    schedule_id = %schedule.id,
                    error = %error.message,
                    "Failed to enqueue scheduled optimizer run"
                );
                let _ = state
                    .optimizer_schedule_repo()
                    .mark_failed(
                        schedule.id,
                        schedule.next_run_at,
                        next_run_at,
                        &error.message,
                    )
                    .await;
            }
        }
    }
}
