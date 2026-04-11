use super::*;

pub async fn optimizer_list(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<OptimizeRunsQuery>,
) -> Result<Json<OptimizeRunsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let limit = query.limit.unwrap_or(50);
    let runs = repo
        .list_runs(auth.id, limit)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let average_completed_ms = repo
        .average_completed_execution_ms(auth.id, 20)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let active_run = match state.optimizer_queue().active_run_id().await {
        Some(active_run_id) => repo
            .get_run(auth.id, active_run_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        None => None,
    };
    let mut summaries = Vec::with_capacity(runs.len());
    for run in runs {
        let timing =
            build_run_timing(&state, &run, average_completed_ms, active_run.as_ref()).await;
        let request_summary = summarize_request(&run.request);
        let result_summary = summarize_result(&run.result);
        summaries.push(OptimizeRunSummary {
            id: run.id.to_string(),
            name: run.name,
            trigger_source: run.trigger_source,
            schedule_id: run.schedule_id.map(|value| value.to_string()),
            status: run.status,
            request_summary,
            result_summary,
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
        });
    }

    Ok(Json(OptimizeRunsResponse { runs: summaries }))
}

pub async fn optimizer_get(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<OptimizeRunDetailResponse>, (StatusCode, Json<ErrorResponse>)> {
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
    let checkpoint = run
        .result
        .as_ref()
        .and_then(grid_optimize_checkpoint_from_value);
    let average_completed_ms = repo
        .average_completed_execution_ms(auth.id, 20)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let active_run = match state.optimizer_queue().active_run_id().await {
        Some(active_run_id) => repo
            .get_run(auth.id, active_run_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        None => None,
    };
    let timing = build_run_timing(&state, &run, average_completed_ms, active_run.as_ref()).await;
    let request_summary = summarize_request(&run.request);
    let result = if run.status == "completed" {
        run.result.as_ref().and_then(|value| {
            serde_json::from_value(value.clone())
                .map_err(|e| tracing::warn!("Failed to deserialize optimizer result: {}", e))
                .ok()
        })
    } else {
        None
    };
    let result_summary = summarize_result(&run.result);
    let partial_results = checkpoint.map(|value| value.partial_results);

    Ok(Json(OptimizeRunDetailResponse {
        id: run.id.to_string(),
        name: run.name,
        trigger_source: run.trigger_source,
        schedule_id: run.schedule_id.map(|value| value.to_string()),
        status: run.status,
        request: run.request,
        request_summary,
        result,
        result_summary,
        partial_results,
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
        error: run.error,
    }))
}
