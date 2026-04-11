use super::*;

pub(super) fn to_response(
    record: OptimizerScheduleRecord,
) -> Result<OptimizerScheduleResponse, (StatusCode, Json<ErrorResponse>)> {
    let cadence: OptimizerScheduleCadence = serde_json::from_value(record.cadence.clone())
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let request: GridOptimizeApiRequest = serde_json::from_value(record.request.clone())
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    Ok(OptimizerScheduleResponse {
        id: record.id.to_string(),
        strategy_id: record.strategy_id.to_string(),
        name: record.name,
        enabled: record.enabled,
        timezone: record.timezone,
        cadence,
        request_summary: summarize_request(&request),
        request,
        next_run_at: record.next_run_at.map(|value| value.timestamp_millis()),
        last_run_at: record.last_run_at.map(|value| value.timestamp_millis()),
        last_error: record.last_error,
        created_at: record.created_at.timestamp_millis(),
        updated_at: record.updated_at.timestamp_millis(),
    })
}
