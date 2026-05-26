use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::handlers::{
    execute_strategy_control_action, load_strategy_control_snapshot, StrategyControlActionRequest,
};
use crate::repositories::bot_repo::BotRepository;
use crate::repositories::ops_execution_repo::OpsExecutionRepository;
use crate::repositories::strategy_certification_job_repo::StrategyCertificationJobRepository;
use crate::services::delivery_audit::{self, DeliveryEventsQuery};
use crate::state::AppState;

use super::helpers::{
    bot_json, certification_job_json, compact_passport_json, handler_error_to_api_error,
    ops_execution_json, optional_param, required_string_param, required_uuid_param,
    strategy_summary_json,
};

pub(super) async fn execute_strategy_status(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let script_id = params
        .get("script_id")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| ApiError::invalid_request("script_id is required."))?;

    load_strategy_control_snapshot(state, user_id, script_id)
        .await
        .map_err(|(_status, axum::Json(error))| ApiError::invalid_request(error.message))
        .and_then(|snapshot| {
            serde_json::to_value(snapshot)
                .map_err(|error| ApiError::internal(format!("Failed to serialize status: {error}")))
        })
}

pub(super) async fn execute_strategy_list(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let limit = params
        .get("limit")
        .and_then(Value::as_i64)
        .unwrap_or(10)
        .clamp(1, 50);
    let offset = params
        .get("offset")
        .and_then(Value::as_i64)
        .unwrap_or(0)
        .max(0);
    let query = optional_param(params, "query");

    let strategies = state
        .script_repo()
        .list_owned_summaries_windowed(
            user_id,
            query.as_deref(),
            Some("strategy"),
            false,
            limit,
            offset,
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let items = strategies
        .into_iter()
        .map(strategy_summary_json)
        .collect::<Vec<_>>();

    Ok(json!({
        "strategies": items,
        "limit": limit,
        "offset": offset,
        "query": query,
        "scope": "owned",
    }))
}

pub(super) async fn execute_scan_status(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let script_id = required_uuid_param(params, "script_id")?;
    let snapshot = load_strategy_control_snapshot(state, user_id, &script_id.to_string())
        .await
        .map_err(|(_status, axum::Json(error))| ApiError::invalid_request(error.message))?;
    let snapshot = serde_json::to_value(snapshot)
        .map_err(|error| ApiError::internal(format!("Failed to serialize scan status: {error}")))?;

    let certification_job = StrategyCertificationJobRepository::new(state.db().pool().clone())
        .latest_for_script(user_id, script_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(certification_job_json);

    Ok(json!({
        "script": snapshot.get("script").cloned().unwrap_or(Value::Null),
        "latest_optimizer_run": snapshot.get("latest_optimizer_run").cloned().unwrap_or(Value::Null),
        "latest_health": snapshot.get("latest_health").cloned().unwrap_or(Value::Null),
        "passport": snapshot.get("passport").map(compact_passport_json).unwrap_or(Value::Null),
        "certification_job": certification_job,
        "updated_at": snapshot.get("updated_at").cloned().unwrap_or(Value::Null),
    }))
}

pub(super) async fn execute_workspace_stats(
    state: &AppState,
    user_id: Uuid,
    _params: &Value,
) -> Result<Value, ApiError> {
    let pool = state.db().pool();
    let strategies: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM scripts WHERE owner_id = $1 AND deleted_at IS NULL AND kind = 'strategy'",
    )
    .bind(user_id)
    .fetch_one(pool)
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;
    let bots_total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM bots WHERE owner_id = $1")
        .bind(user_id)
        .fetch_one(pool)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let bots_running: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM bots WHERE owner_id = $1 AND status = 'running'")
            .bind(user_id)
            .fetch_one(pool)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
    let recent_ops: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM ops_executions WHERE user_id = $1 AND created_at > now() - interval '24 hours'",
    )
    .bind(user_id)
    .fetch_one(pool)
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(json!({
        "strategies": strategies,
        "bots_total": bots_total,
        "bots_running": bots_running,
        "recent_ops_24h": recent_ops,
    }))
}

pub(super) async fn execute_ops_jobs(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let limit = params
        .get("limit")
        .and_then(Value::as_i64)
        .unwrap_or(10)
        .clamp(1, 50);
    let surface = optional_param(params, "surface");
    let repo = OpsExecutionRepository::new(state.db().pool().clone());
    let jobs = repo
        .list_recent(user_id, limit, surface.as_deref())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .map(ops_execution_json)
        .collect::<Vec<_>>();

    Ok(json!({
        "jobs": jobs,
        "limit": limit,
        "surface": surface,
    }))
}

pub(super) async fn execute_ops_job_status(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let job_id = required_uuid_param(params, "job_id")?;
    let repo = OpsExecutionRepository::new(state.db().pool().clone());
    let Some(job) = repo
        .get_owned(user_id, job_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Err(ApiError::not_found("Ops job not found."));
    };

    Ok(json!({
        "job": ops_execution_json(job),
    }))
}

pub(super) fn execute_telegram_help(params: &Value) -> Result<Value, ApiError> {
    let commands = params
        .get("commands")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    Ok(json!({ "commands": commands }))
}

pub(super) fn execute_telegram_session(user_id: Uuid, params: &Value) -> Result<Value, ApiError> {
    Ok(json!({
        "stratix_user_id": user_id.to_string(),
        "chat_id": optional_param(params, "chat_id"),
        "chat_type": optional_param(params, "chat_type"),
        "telegram_user_id": params.get("telegram_user_id").and_then(Value::as_i64),
        "telegram_username": optional_param(params, "telegram_username"),
    }))
}

pub(super) async fn execute_strategy_control_command(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
    action: &str,
) -> Result<Value, ApiError> {
    let script_id = required_string_param(params, "script_id")?;
    let bot_id = optional_param(params, "bot_id");
    let response = execute_strategy_control_action(
        state,
        user_id,
        &script_id,
        StrategyControlActionRequest {
            action: Some(action.to_string()),
            bot_id,
        },
    )
    .await
    .map_err(handler_error_to_api_error)?;

    serde_json::to_value(response)
        .map_err(|error| ApiError::internal(format!("Failed to serialize action: {error}")))
}

pub(super) async fn execute_bot_list(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let limit = params
        .get("limit")
        .and_then(Value::as_i64)
        .unwrap_or(50)
        .clamp(1, 200) as usize;
    let status = optional_param(params, "status");
    let symbol = optional_param(params, "symbol").map(|value| value.to_uppercase());

    let repo = BotRepository::new(state.db().pool().clone());
    let mut bots = repo
        .list_owned(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if let Some(status) = status.as_deref() {
        bots.retain(|bot| bot.status == status);
    }
    if let Some(symbol) = symbol.as_deref() {
        bots.retain(|bot| bot.symbol.to_uppercase() == symbol);
    }
    bots.truncate(limit);

    let mut items = Vec::with_capacity(bots.len());
    for bot in bots {
        let latest_run = repo
            .latest_run(bot.id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
        let first_run_started_at = repo
            .first_run_started_at(bot.id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
        items.push(bot_json(bot, latest_run, first_run_started_at));
    }

    Ok(json!({
        "bots": items,
    }))
}

pub(super) async fn execute_bot_status(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let bot_id = required_uuid_param(params, "bot_id")?;
    let repo = BotRepository::new(state.db().pool().clone());
    let Some(bot) = repo
        .get(bot_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Err(ApiError::not_found("Bot not found."));
    };
    if bot.owner_id != user_id {
        return Err(ApiError::not_found("Bot not found."));
    }

    let latest_run = repo
        .latest_run(bot.id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let first_run_started_at = repo
        .first_run_started_at(bot.id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(json!({
        "bot": bot_json(bot, latest_run, first_run_started_at),
    }))
}

pub(super) async fn execute_delivery_latest_events(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let limit = params
        .get("limit")
        .and_then(Value::as_i64)
        .unwrap_or(25)
        .clamp(1, 100);
    let channel = optional_param(params, "channel");
    let status = optional_param(params, "status");
    let source_kind = optional_param(params, "source_kind");
    let source_id = optional_param(params, "source_id");

    let response = delivery_audit::list_events(
        state,
        user_id,
        DeliveryEventsQuery {
            limit: Some(limit),
            channel,
            status,
            source_kind,
            source_id,
        },
    )
    .await
    .map_err(|error| ApiError::internal(error.message))?;

    serde_json::to_value(response).map_err(|error| {
        ApiError::internal(format!("Failed to serialize delivery events: {error}"))
    })
}

pub(super) async fn execute_system_ai_usage(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let lookback_hours = params
        .get("lookback_hours")
        .or_else(|| params.get("hours"))
        .and_then(Value::as_i64)
        .unwrap_or(24)
        .clamp(1, 24 * 90);
    let summary = state
        .ai_gateway_run_repo()
        .usage_summary_for_user(user_id, lookback_hours)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    serde_json::to_value(summary)
        .map_err(|error| ApiError::internal(format!("Failed to serialize AI usage: {error}")))
}
