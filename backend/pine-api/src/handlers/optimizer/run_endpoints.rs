use super::*;

pub async fn optimizer_run(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<OptimizeRunRequest>,
) -> Result<Json<OptimizeRunResponse>, (StatusCode, Json<ErrorResponse>)> {
    let request_json = serde_json::to_value(&req.request)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let record = repo
        .create_run(
            auth.id,
            req.name.as_deref(),
            "manual",
            None,
            &request_json,
            None,
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state
        .optimizer_queue()
        .enqueue(record.id, auth.id, req.request.clone())
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    record_optimizer_activity(
        &state,
        auth.id,
        "optimizer.scan.started",
        record.id,
        "/v1/optimizer/run",
        optimizer_scan_metadata(
            record.id,
            req.name.as_deref(),
            "manual",
            &req.request,
            None,
            false,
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
            processed_configs: record.processed_configs,
            total_configs: record.total_configs,
            progress: record.progress,
            queue_position: timing.queue_position,
            eta_ms: timing.eta_ms,
            execution_time_ms: record.execution_time_ms,
            queued_at: Some(record.queued_at.timestamp_millis()),
            started_at: record.started_at.map(|value| value.timestamp_millis()),
            finished_at: record.finished_at.map(|value| value.timestamp_millis()),
            error: record.error.clone(),
            partial_results: None,
        },
    ));

    Ok(Json(OptimizeRunResponse {
        run_id: record.id.to_string(),
        status: record.status,
        queued_at: record.queued_at.timestamp_millis(),
    }))
}
