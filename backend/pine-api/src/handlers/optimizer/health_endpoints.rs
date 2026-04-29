use super::*;
use crate::handlers::OptimizerStrategyHealthDiagnostics;
use crate::repositories::optimizer_health_repo::{
    OptimizerHealthRepository, OptimizerHealthSnapshotRecord,
};

pub async fn optimizer_health_snapshots(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<OptimizerHealthSnapshotsQuery>,
) -> Result<Json<OptimizerHealthSnapshotsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = OptimizerHealthRepository::new(state.db().pool().clone());
    let snapshots = repo
        .list_latest(auth.id, query.limit.unwrap_or(80))
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .into_iter()
        .map(snapshot_summary)
        .collect();

    Ok(Json(OptimizerHealthSnapshotsResponse { snapshots }))
}

fn snapshot_summary(record: OptimizerHealthSnapshotRecord) -> OptimizerHealthSnapshotSummary {
    let health = serde_json::from_value(record.health.clone()).ok();
    let adaptive_diagnostics = record
        .adaptive_diagnostics
        .clone()
        .and_then(|value| serde_json::from_value(value).ok());
    let best_result = record
        .best_result
        .clone()
        .and_then(|value| serde_json::from_value(value).ok());
    let request_summary = serde_json::from_value(record.request_summary.clone()).ok();
    let reasons = health
        .as_ref()
        .map(|value: &OptimizerStrategyHealthDiagnostics| value.reasons.clone())
        .unwrap_or_else(|| extract_reasons(&record.health));

    OptimizerHealthSnapshotSummary {
        id: record.id.to_string(),
        run_id: record.run_id.map(|value| value.to_string()),
        schedule_id: record.schedule_id.map(|value| value.to_string()),
        strategy_key: record.strategy_key,
        scope_key: record.scope_key,
        script_id: record.script_id,
        name: record.name,
        symbols: record.symbols,
        timeframes: record.timeframes,
        execution_mode: record.execution_mode,
        sort_by: record.sort_by,
        top_k: record.top_k,
        health_score: record.health_score,
        raw_health_state: record.raw_health_state,
        monitor_state: record.monitor_state,
        previous_monitor_state: record.previous_monitor_state,
        state_changed: record.state_changed,
        transition_reason: record.transition_reason,
        short_health: record.short_health,
        mid_health: record.mid_health,
        long_health: record.long_health,
        weighted_window_score: record.weighted_window_score,
        stability_ratio: record.stability_ratio,
        degradation_penalty: record.degradation_penalty,
        fragility_penalty: record.fragility_penalty,
        confidence_score: record.confidence_score,
        performance_score: record.performance_score,
        stability_score: record.stability_score,
        execution_score: record.execution_score,
        best_result,
        health,
        adaptive_diagnostics,
        request_summary,
        reasons,
        created_at: record.created_at.timestamp_millis(),
    }
}

fn extract_reasons(value: &serde_json::Value) -> Vec<String> {
    value
        .get("reasons")
        .and_then(|value| value.as_array())
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default()
}
