use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::handlers::HandlerError;
use crate::ops::OpsCapability;
use crate::repositories::bot_repo::BotRecord;
use crate::repositories::ops_execution_repo::OpsExecutionRecord;
use crate::repositories::script_repo::SavedScriptSummary;
use crate::repositories::strategy_certification_job_repo::StrategyCertificationJobRecord;
use crate::services::query::optional_trimmed_owned;

pub(super) fn bot_json(
    bot: BotRecord,
    latest_run: Option<crate::repositories::bot_repo::BotRunRecord>,
    first_run_started_at: Option<chrono::DateTime<chrono::Utc>>,
    strategy_name: Option<String>,
) -> Value {
    json!({
        "id": bot.id.to_string(),
        "script_id": bot.script_id.map(|id| id.to_string()),
        "strategy_name": strategy_name,
        "status": bot.status,
        "symbol": bot.symbol,
        "timeframe": bot.timeframe,
        "mode": bot.mode,
        "config": bot.config,
        "created_at": bot.created_at.timestamp_millis(),
        "updated_at": bot.updated_at.timestamp_millis(),
        "latest_run": latest_run.as_ref().map(|run| json!({
            "id": run.id.to_string(),
            "status": run.status,
            "started_at": run.started_at.timestamp_millis(),
            "stopped_at": run.stopped_at.map(|value| value.timestamp_millis()),
            "reason": run.reason,
            "stats": run.stats,
        })),
        "latest_run_started_at": latest_run.as_ref().map(|run| run.started_at.timestamp_millis()),
        "first_run_started_at": first_run_started_at.map(|value| value.timestamp_millis()),
    })
}

pub(super) fn strategy_summary_json(strategy: SavedScriptSummary) -> Value {
    json!({
        "id": strategy.script.id.to_string(),
        "name": strategy.script.name,
        "kind": strategy.script.kind,
        "is_public": strategy.script.is_public,
        "version": strategy.version,
        "created_at": strategy.script.created_at.timestamp_millis(),
        "updated_at": strategy.script.updated_at.timestamp_millis(),
    })
}

pub(super) fn compact_passport_json(passport: &Value) -> Value {
    json!({
        "readiness_state": passport.get("readiness_state").and_then(Value::as_str),
        "readiness_label": passport.get("readiness_label").and_then(Value::as_str),
        "risk_level": passport.get("risk_level").and_then(Value::as_str),
        "next_action": passport.get("next_action").and_then(Value::as_str),
        "next_action_label": passport.get("next_action_label").and_then(Value::as_str),
        "reason": passport.get("reason").and_then(Value::as_str),
    })
}

pub(super) fn certification_job_json(job: StrategyCertificationJobRecord) -> Value {
    json!({
        "id": job.id.to_string(),
        "script_id": job.script_id.to_string(),
        "status": job.status,
        "stage": job.stage,
        "stage_label": job.stage_label,
        "message": job.message,
        "detail": job.detail,
        "progress": job.progress,
        "stage_progress": job.stage_progress,
        "current_optimizer_run_id": job.current_optimizer_run_id.map(|value| value.to_string()),
        "compile_job_id": job.compile_job_id,
        "error": job.error,
        "created_at": job.created_at.timestamp_millis(),
        "updated_at": job.updated_at.timestamp_millis(),
        "finished_at": job.finished_at.map(|value| value.timestamp_millis()),
    })
}

pub(super) fn ops_execution_json(record: OpsExecutionRecord) -> Value {
    json!({
        "id": record.id.to_string(),
        "capability_id": record.capability_id,
        "capability_kind": record.capability_kind,
        "surface": record.surface,
        "risk_level": record.risk_level,
        "request_id": record.request_id,
        "status": record.status,
        "params_preview": record.params_preview,
        "result_preview": record.result_preview.or(record.result),
        "error_message": record.error_message,
        "created_at": record.created_at.timestamp_millis(),
        "updated_at": record.updated_at.timestamp_millis(),
        "finished_at": record.finished_at.map(|value| value.timestamp_millis()),
    })
}

pub(super) fn ensure_surface_allowed(
    capability: &OpsCapability,
    surface: &str,
) -> Result<(), ApiError> {
    if capability
        .surfaces
        .iter()
        .any(|allowed| allowed.as_str() == surface)
    {
        return Ok(());
    }
    Err(ApiError::invalid_request(format!(
        "Surface '{}' is not allowed for capability '{}'.",
        surface, capability.id
    )))
}

pub(super) fn optional_param(params: &Value, key: &str) -> Option<String> {
    params
        .get(key)
        .and_then(Value::as_str)
        .and_then(|value| optional_trimmed_owned(Some(value)))
}

pub(super) fn required_string_param(params: &Value, key: &str) -> Result<String, ApiError> {
    optional_param(params, key)
        .ok_or_else(|| ApiError::invalid_request(format!("{key} is required.")))
}

pub(super) fn required_uuid_param(params: &Value, key: &str) -> Result<Uuid, ApiError> {
    let value = required_string_param(params, key)?;
    Uuid::parse_str(&value).map_err(|_| ApiError::invalid_request(format!("{key} must be a UUID.")))
}

pub(super) fn handler_error_to_api_error((status, axum::Json(error)): HandlerError) -> ApiError {
    ApiError::new(
        status,
        pine_ir::ErrorCode::ApiInvalidRequest,
        error.message,
        pine_ir::ErrorMetadata::default(),
    )
}

pub(super) fn preview_value(value: &Value) -> Value {
    const MAX_CHARS: usize = 2000;
    let text = value.to_string();
    if text.chars().count() <= MAX_CHARS {
        return value.clone();
    }
    let preview: String = text.chars().take(MAX_CHARS).collect();
    json!({
        "truncated": true,
        "preview": format!("{preview}..."),
    })
}
