//! Progress persistence and event emission for optimizer queue runs.

use super::*;

fn estimate_eta_ms(processed: i64, total: i64, started_at: &chrono::DateTime<Utc>) -> Option<i64> {
    if processed <= 0 || total <= processed {
        return None;
    }
    let elapsed_ms = (Utc::now() - *started_at).num_milliseconds().max(1);
    let remaining = total - processed;
    Some(((elapsed_ms as f64) * (remaining as f64) / (processed as f64)).round() as i64)
}

pub(super) async fn persist_progress(
    repo: &OptimizerRepository,
    run_id: Uuid,
    update: &ProgressUpdate,
) {
    if update.total == 0 {
        return;
    }
    let processed = update.processed as i64;
    let total = update.total as i64;
    let _ = repo.update_progress(run_id, processed, Some(total)).await;
    if let Some(partial_results) = update.partial_results.as_ref() {
        let checkpoint =
            GridOptimizeCheckpoint::new(update.processed, update.total, partial_results.clone());
        if let Ok(checkpoint_json) = serde_json::to_value(&checkpoint) {
            let _ = repo
                .update_checkpoint(run_id, &checkpoint_json, processed, Some(total))
                .await;
        }
    }
}

pub(super) fn emit_progress(
    state: &AppState,
    run_id: Uuid,
    user_id: Uuid,
    trigger_source: &str,
    schedule_id: Option<Uuid>,
    started_at: &chrono::DateTime<Utc>,
    update: &ProgressUpdate,
) {
    let processed = update.processed as i64;
    let total = update.total as i64;
    let progress = if total > 0 {
        Some(processed as f64 / total as f64)
    } else {
        None
    };
    let partial_results = update
        .partial_results
        .clone()
        .map(|r| serde_json::to_value(r).unwrap_or(serde_json::Value::Null));
    let eta_ms = estimate_eta_ms(processed, total, started_at);
    state.emit_event(AppEvent::new(
        user_id,
        AppEventPayload::OptimizerUpdate {
            run_id: run_id.to_string(),
            trigger_source: Some(trigger_source.to_string()),
            schedule_id: schedule_id.map(|value| value.to_string()),
            status: "running".to_string(),
            stage: update.stage.clone(),
            stage_progress: update.stage_progress,
            stage_current: update.stage_current.map(|value| value as i64),
            stage_total: update.stage_total.map(|value| value as i64),
            message: update.message.clone(),
            processed_configs: Some(processed),
            total_configs: Some(total),
            progress,
            queue_position: None,
            eta_ms,
            execution_time_ms: None,
            queued_at: None,
            started_at: None,
            finished_at: None,
            error: None,
            partial_results: partial_results.filter(|v| !v.is_null()),
        },
    ));
}
