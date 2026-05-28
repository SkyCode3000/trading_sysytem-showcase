use super::*;

pub async fn optimizer_delete(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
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

    let is_terminal = matches!(run.status.as_str(), "completed" | "failed" | "canceled");
    if is_terminal {
        state.optimizer_queue().forget(run_id).await;
    }
    let is_active = state.optimizer_queue().active_run_id().await == Some(run_id);
    let is_pending = state
        .optimizer_queue()
        .queue_position(run_id)
        .await
        .is_some();
    if is_active || is_pending {
        return Err(error_response_with_code(
            StatusCode::CONFLICT,
            ErrorCode::ApiInvalidRequest,
            "Active runs must be canceled before deletion".to_string(),
            ErrorMetadata::default(),
        ));
    }

    let deleted = repo
        .delete_run(auth.id, run_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    if deleted {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            "Run not found".to_string(),
            ErrorMetadata::default(),
        ))
    }
}

pub async fn optimizer_cancel(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<OptimizeRunSummary>, (StatusCode, Json<ErrorResponse>)> {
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
    let status = run.status.as_str();
    let average_completed_ms = repo
        .average_completed_execution_ms(auth.id, 20)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let active_run_id = state.optimizer_queue().active_run_id().await;
    let active_run = match active_run_id {
        Some(active_run_id) => repo
            .get_run(auth.id, active_run_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        None => None,
    };
    let timing = build_run_timing(&state, &run, average_completed_ms, active_run.as_ref()).await;
    if status == "completed" || status == "failed" || status == "canceled" {
        return Ok(Json(OptimizeRunSummary {
            id: run.id.to_string(),
            name: run.name,
            trigger_source: run.trigger_source,
            schedule_id: run.schedule_id.map(|value| value.to_string()),
            status: run.status,
            request_summary: summarize_request(&run.request),
            result_summary: summarize_result(&run.result),
            error: run.error,
            queue_position: timing.queue_position,
            eta_ms: timing.eta_ms,
            total_configs: run.total_configs,
            processed_configs: run.processed_configs,
            progress: run.progress,
            execution_time_ms: run.execution_time_ms,
            created_at: run.created_at.timestamp_millis(),
            queued_at: run.queued_at.timestamp_millis(),
            started_at: run.started_at.map(|value| value.timestamp_millis()),
            finished_at: run.finished_at.map(|value| value.timestamp_millis()),
        }));
    }

    let live_known = active_run_id == Some(run_id)
        || state
            .optimizer_queue()
            .queue_position(run_id)
            .await
            .is_some();
    if !live_known {
        let finished_at = Utc::now();
        repo.update_status(run_id, "canceled", None, Some(finished_at), None)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        state.optimizer_queue().forget(run_id).await;
        state.emit_event(AppEvent::new(
            auth.id,
            AppEventPayload::OptimizerUpdate {
                run_id: run_id.to_string(),
                trigger_source: Some(run.trigger_source.clone()),
                schedule_id: run.schedule_id.map(|value| value.to_string()),
                status: "canceled".to_string(),
                stage: None,
                stage_progress: None,
                stage_current: None,
                stage_total: None,
                message: Some(
                    "Canceled. No live optimizer worker remained for this run.".to_string(),
                ),
                processed_configs: run.processed_configs,
                total_configs: run.total_configs,
                progress: run.progress,
                queue_position: None,
                eta_ms: None,
                execution_time_ms: run.execution_time_ms,
                queued_at: Some(run.queued_at.timestamp_millis()),
                started_at: run.started_at.map(|value| value.timestamp_millis()),
                finished_at: Some(finished_at.timestamp_millis()),
                error: None,
                partial_results: None,
            },
        ));
        record_optimizer_activity(
            &state,
            auth.id,
            "optimizer.scan.cancel_requested",
            run_id,
            "/v1/optimizer/runs/:id/cancel",
            optimizer_cancel_metadata(run_id, status, &run.request),
        )
        .await;

        return Ok(Json(OptimizeRunSummary {
            id: run.id.to_string(),
            name: run.name,
            trigger_source: run.trigger_source,
            schedule_id: run.schedule_id.map(|value| value.to_string()),
            status: "canceled".to_string(),
            request_summary: summarize_request(&run.request),
            result_summary: summarize_result(&run.result),
            error: None,
            queue_position: None,
            eta_ms: None,
            total_configs: run.total_configs,
            processed_configs: run.processed_configs,
            progress: run.progress,
            execution_time_ms: run.execution_time_ms,
            created_at: run.created_at.timestamp_millis(),
            queued_at: run.queued_at.timestamp_millis(),
            started_at: run.started_at.map(|value| value.timestamp_millis()),
            finished_at: Some(finished_at.timestamp_millis()),
        }));
    }

    let new_status = if status == "queued" {
        "canceled"
    } else {
        "canceling"
    };
    let finished_at = (new_status == "canceled").then_some(Utc::now());
    repo.update_status(run_id, new_status, None, finished_at, None)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state.optimizer_queue().cancel(run_id).await;
    let updated_timing = OptimizeRunTiming {
        queue_position: None,
        eta_ms: if new_status == "canceling" {
            estimate_running_eta_ms(
                run.started_at,
                run.processed_configs,
                run.total_configs,
                average_completed_ms,
            )
        } else {
            None
        },
    };
    state.emit_event(AppEvent::new(
        auth.id,
        AppEventPayload::OptimizerUpdate {
            run_id: run_id.to_string(),
            trigger_source: Some(run.trigger_source.clone()),
            schedule_id: run.schedule_id.map(|value| value.to_string()),
            status: new_status.to_string(),
            stage: None,
            stage_progress: None,
            stage_current: None,
            stage_total: None,
            message: (new_status == "canceling").then_some(
                "Cancel requested. Waiting for the current data fetch or GPU batch to finish."
                    .to_string(),
            ),
            processed_configs: run.processed_configs,
            total_configs: run.total_configs,
            progress: run.progress,
            queue_position: updated_timing.queue_position,
            eta_ms: updated_timing.eta_ms,
            execution_time_ms: run.execution_time_ms,
            queued_at: Some(run.queued_at.timestamp_millis()),
            started_at: run.started_at.map(|value| value.timestamp_millis()),
            finished_at: finished_at.map(|value| value.timestamp_millis()),
            error: None,
            partial_results: None,
        },
    ));
    record_optimizer_activity(
        &state,
        auth.id,
        "optimizer.scan.cancel_requested",
        run_id,
        "/v1/optimizer/runs/:id/cancel",
        optimizer_cancel_metadata(run_id, status, &run.request),
    )
    .await;

    Ok(Json(OptimizeRunSummary {
        id: run.id.to_string(),
        name: run.name,
        trigger_source: run.trigger_source,
        schedule_id: run.schedule_id.map(|value| value.to_string()),
        status: new_status.to_string(),
        request_summary: summarize_request(&run.request),
        result_summary: summarize_result(&run.result),
        error: run.error,
        queue_position: updated_timing.queue_position,
        eta_ms: updated_timing.eta_ms,
        total_configs: run.total_configs,
        processed_configs: run.processed_configs,
        progress: run.progress,
        execution_time_ms: run.execution_time_ms,
        created_at: run.created_at.timestamp_millis(),
        queued_at: run.queued_at.timestamp_millis(),
        started_at: run.started_at.map(|value| value.timestamp_millis()),
        finished_at: finished_at.map(|value| value.timestamp_millis()),
    }))
}
