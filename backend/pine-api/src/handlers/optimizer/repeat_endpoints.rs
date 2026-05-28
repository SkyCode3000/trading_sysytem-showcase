use super::*;

pub async fn optimizer_repeat(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(body): Json<OptimizeRepeatRequest>,
) -> Result<Json<OptimizeRunResponse>, (StatusCode, Json<ErrorResponse>)> {
    let run_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Invalid run id".to_string(),
            ErrorMetadata::default(),
        )
    })?;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let run = repo
        .get_run(auth.id, run_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                "Run not found".to_string(),
                ErrorMetadata::default(),
            )
        })?;

    let run_request = run.request.clone();
    let run_name = run.name.clone();
    let request: GridOptimizeApiRequest = serde_json::from_value(run_request.clone())
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let resume_checkpoint = repeat_resume_checkpoint(&run, body.resume_from_checkpoint);
    let name = body
        .name
        .as_deref()
        .map(|value| value.to_string())
        .or_else(|| run_name.map(|value| format!("Repeat of {}", value)))
        .or_else(|| Some(format!("Repeat of {}", run_id)));

    let record = repo
        .create_run(
            auth.id,
            name.as_deref(),
            "manual",
            None,
            &run_request,
            resume_checkpoint
                .as_ref()
                .map(|checkpoint| checkpoint.total_configs as i64)
                .or(run.total_configs),
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    if let Some(checkpoint) = resume_checkpoint.as_ref() {
        let checkpoint_json = serde_json::to_value(checkpoint)
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        repo.update_checkpoint(
            record.id,
            &checkpoint_json,
            checkpoint.processed_configs as i64,
            Some(checkpoint.total_configs as i64),
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    }
    state
        .optimizer_queue()
        .enqueue(record.id, auth.id, request.clone())
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    record_optimizer_activity(
        &state,
        auth.id,
        "optimizer.scan.repeated",
        record.id,
        "/v1/optimizer/runs/:id/repeat",
        optimizer_scan_metadata(
            record.id,
            name.as_deref(),
            "manual",
            &request,
            Some(run_id),
            resume_checkpoint.is_some(),
        ),
    )
    .await;
    let average_completed_ms = repo
        .average_completed_execution_ms(auth.id, 20)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let active_run = match state.optimizer_queue().active_run_id().await {
        Some(active_run_id) if active_run_id != record.id => repo
            .get_run(auth.id, active_run_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        _ => None,
    };
    let timing = build_run_timing(&state, &record, average_completed_ms, active_run.as_ref()).await;
    state.emit_event(AppEvent::new(
        auth.id,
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
            processed_configs: resume_checkpoint
                .as_ref()
                .map(|checkpoint| checkpoint.processed_configs as i64)
                .or(record.processed_configs),
            total_configs: resume_checkpoint
                .as_ref()
                .map(|checkpoint| checkpoint.total_configs as i64)
                .or(record.total_configs),
            progress: resume_checkpoint
                .as_ref()
                .and_then(|checkpoint| {
                    (checkpoint.total_configs > 0).then_some(
                        checkpoint.processed_configs as f64 / checkpoint.total_configs as f64,
                    )
                })
                .or(record.progress),
            queue_position: timing.queue_position,
            eta_ms: timing.eta_ms,
            execution_time_ms: record.execution_time_ms,
            queued_at: Some(record.queued_at.timestamp_millis()),
            started_at: record.started_at.map(|value| value.timestamp_millis()),
            finished_at: record.finished_at.map(|value| value.timestamp_millis()),
            error: record.error.clone(),
            partial_results: resume_checkpoint
                .as_ref()
                .and_then(|checkpoint| serde_json::to_value(&checkpoint.partial_results).ok()),
        },
    ));

    Ok(Json(OptimizeRunResponse {
        run_id: record.id.to_string(),
        status: record.status,
        queued_at: record.queued_at.timestamp_millis(),
    }))
}
