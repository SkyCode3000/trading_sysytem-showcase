use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{future::Future, pin::Pin};
use uuid::Uuid;

use crate::error::ApiError;
use crate::handlers::{
    execute_strategy_control_action, load_strategy_control_snapshot, HandlerError,
    StrategyControlActionRequest,
};
use crate::ops::{capability_catalog, OpsCapability};
use crate::repositories::bot_repo::{BotRecord, BotRepository};
use crate::repositories::ops_confirmation_repo::{
    CreateOpsConfirmationParams, OpsConfirmationRecord, OpsConfirmationRepository,
};
use crate::repositories::ops_execution_repo::{
    CompleteOpsExecutionParams, CreateOpsExecutionParams, OpsExecutionRecord,
    OpsExecutionRepository,
};
use crate::repositories::script_repo::SavedScriptSummary;
use crate::repositories::strategy_certification_job_repo::{
    StrategyCertificationJobRecord, StrategyCertificationJobRepository,
};
use crate::services::delivery_audit::{self, DeliveryEventsQuery};
use crate::state::AppState;

type OpsExecutorFuture<'a> = Pin<Box<dyn Future<Output = Result<Value, ApiError>> + Send + 'a>>;
type OpsExecutorFn = for<'a> fn(&'a AppState, Uuid, &'a Value) -> OpsExecutorFuture<'a>;

#[derive(Clone, Copy)]
struct OpsExecutor {
    capability_id: &'static str,
    execute: OpsExecutorFn,
}

const EXECUTORS: &[OpsExecutor] = &[
    OpsExecutor {
        capability_id: "strategy.compile",
        execute: strategy_compile_executor,
    },
    OpsExecutor {
        capability_id: "strategy.status",
        execute: strategy_status_executor,
    },
    OpsExecutor {
        capability_id: "strategy.list",
        execute: strategy_list_executor,
    },
    OpsExecutor {
        capability_id: "scan.status",
        execute: scan_status_executor,
    },
    OpsExecutor {
        capability_id: "workspace.stats",
        execute: workspace_stats_executor,
    },
    OpsExecutor {
        capability_id: "ops.jobs",
        execute: ops_jobs_executor,
    },
    OpsExecutor {
        capability_id: "ops.job_status",
        execute: ops_job_status_executor,
    },
    OpsExecutor {
        capability_id: "telegram.help",
        execute: telegram_help_executor,
    },
    OpsExecutor {
        capability_id: "telegram.session",
        execute: telegram_session_executor,
    },
    OpsExecutor {
        capability_id: "optimizer.run",
        execute: optimizer_run_executor,
    },
    OpsExecutor {
        capability_id: "optimizer.verify_exact",
        execute: optimizer_verify_exact_executor,
    },
    OpsExecutor {
        capability_id: "bot.list",
        execute: bot_list_executor,
    },
    OpsExecutor {
        capability_id: "bot.status",
        execute: bot_status_executor,
    },
    OpsExecutor {
        capability_id: "bot.start",
        execute: bot_start_executor,
    },
    OpsExecutor {
        capability_id: "bot.stop",
        execute: bot_stop_executor,
    },
    OpsExecutor {
        capability_id: "delivery.latest_events",
        execute: delivery_latest_events_executor,
    },
];

#[derive(Debug, Serialize)]
pub struct OpsCapabilitiesResponse {
    pub capabilities: Vec<OpsCapability>,
}

#[derive(Debug, Deserialize)]
pub struct OpsExecuteRequest {
    pub capability_id: String,
    pub surface: Option<String>,
    pub request_id: Option<String>,
    pub confirmation_token: Option<String>,
    #[serde(default)]
    pub params: Value,
}

#[derive(Debug, Serialize)]
pub struct OpsExecuteResponse {
    pub execution_id: String,
    pub capability_id: String,
    pub status: String,
    pub result: Value,
}

pub async fn list_capabilities() -> OpsCapabilitiesResponse {
    OpsCapabilitiesResponse {
        capabilities: capability_catalog(),
    }
}

pub async fn execute(
    state: &AppState,
    user_id: Uuid,
    request: OpsExecuteRequest,
) -> Result<OpsExecuteResponse, ApiError> {
    let capability = capability_catalog()
        .into_iter()
        .find(|item| item.id == request.capability_id)
        .ok_or_else(|| ApiError::not_found("Ops capability not found"))?;

    if !capability.implemented {
        return Err(ApiError::invalid_request(format!(
            "Ops capability '{}' is not implemented yet.",
            capability.id
        )));
    }

    let surface = request
        .surface
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("api");
    ensure_surface_allowed(&capability, surface)?;

    let request_id = request
        .request_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let params_preview = preview_value(&request.params);
    let repo = OpsExecutionRepository::new(state.db().pool().clone());

    if capability.requires_confirmation {
        let Some(request_id) = request_id else {
            return Err(ApiError::invalid_request(format!(
                "Ops capability '{}' requires request_id for confirmation.",
                capability.id
            )));
        };
        let confirmation = ensure_confirmed(
            state,
            user_id,
            &capability,
            surface,
            request_id,
            request.confirmation_token.as_deref(),
            &params_preview,
        )
        .await?;
        if let Some(response) = confirmation {
            return Ok(response);
        }
    }

    if let Some(request_id) = request_id {
        if let Some(existing) = repo
            .find_by_request_id(user_id, request_id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
        {
            return response_from_existing_execution(&capability, surface, existing);
        }
    }

    let record = repo
        .create_started(CreateOpsExecutionParams {
            user_id,
            capability_id: capability.id,
            capability_kind: capability.kind.as_str(),
            surface,
            risk_level: capability.risk.as_str(),
            request_id,
            params_preview: &params_preview,
        })
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let result = match executor_for(capability.id) {
        Some(executor) => (executor.execute)(state, user_id, &request.params)
            .await
            .map_err(|error| error.message),
        None => Err(format!(
            "Ops capability '{}' has no executor registered.",
            capability.id
        )),
    };

    match result {
        Ok(result) => {
            let result_preview = preview_value(&result);
            let completed = repo
                .complete(CompleteOpsExecutionParams {
                    id: record.id,
                    status: "succeeded",
                    result: Some(&result),
                    result_preview: Some(&result_preview),
                    error_message: None,
                })
                .await
                .map_err(|error| ApiError::internal(error.to_string()))?;
            Ok(OpsExecuteResponse {
                execution_id: completed.id.to_string(),
                capability_id: capability.id.to_string(),
                status: completed.status,
                result,
            })
        }
        Err(message) => {
            let _ = repo
                .complete(CompleteOpsExecutionParams {
                    id: record.id,
                    status: "failed",
                    result: None,
                    result_preview: None,
                    error_message: Some(&message),
                })
                .await;
            Err(ApiError::execution_error(message))
        }
    }
}

async fn ensure_confirmed(
    state: &AppState,
    user_id: Uuid,
    capability: &OpsCapability,
    surface: &str,
    request_id: &str,
    confirmation_token: Option<&str>,
    params_preview: &Value,
) -> Result<Option<OpsExecuteResponse>, ApiError> {
    const CONFIRMATION_TTL_MINUTES: i64 = 10;

    let repo = OpsConfirmationRepository::new(state.db().pool().clone());
    if let Some(token) = confirmation_token
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        let Some(_record) = repo
            .consume_pending(user_id, capability.id, surface, request_id, token)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
        else {
            return Err(ApiError::invalid_request(
                "Confirmation token is invalid, expired, or already consumed.",
            ));
        };
        return Ok(None);
    }

    repo.expire_pending_by_request_id(user_id, request_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let record = match repo
        .find_pending_by_request_id(user_id, request_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    {
        Some(record) => record,
        None => {
            let token = Uuid::new_v4().to_string();
            repo.create_pending(CreateOpsConfirmationParams {
                user_id,
                capability_id: capability.id,
                surface,
                request_id,
                token: &token,
                params_preview,
                ttl_minutes: CONFIRMATION_TTL_MINUTES,
            })
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
        }
    };
    confirmation_response(capability, surface, record).map(Some)
}

fn confirmation_response(
    capability: &OpsCapability,
    surface: &str,
    record: OpsConfirmationRecord,
) -> Result<OpsExecuteResponse, ApiError> {
    if record.capability_id != capability.id {
        return Err(ApiError::invalid_request(format!(
            "Ops request_id is already awaiting confirmation for capability '{}'.",
            record.capability_id
        )));
    }
    if record.surface != surface {
        return Err(ApiError::invalid_request(format!(
            "Ops request_id is already awaiting confirmation on surface '{}'.",
            record.surface
        )));
    }

    Ok(OpsExecuteResponse {
        execution_id: record.id.to_string(),
        capability_id: capability.id.to_string(),
        status: "confirmation_required".to_string(),
        result: json!({
            "confirmation_token": record.token,
            "expires_at": record.expires_at.timestamp_millis(),
            "risk_level": capability.risk.as_str(),
            "surface": record.surface,
            "request_id": record.request_id,
            "message": format!("Confirm '{}' to execute this operation.", capability.id),
        }),
    })
}

fn response_from_existing_execution(
    capability: &OpsCapability,
    surface: &str,
    record: OpsExecutionRecord,
) -> Result<OpsExecuteResponse, ApiError> {
    if record.capability_id != capability.id {
        return Err(ApiError::invalid_request(format!(
            "Ops request_id was already used for capability '{}'.",
            record.capability_id
        )));
    }
    if record.surface != surface {
        return Err(ApiError::invalid_request(format!(
            "Ops request_id was already used on surface '{}'.",
            record.surface
        )));
    }

    match record.status.as_str() {
        "succeeded" => Ok(OpsExecuteResponse {
            execution_id: record.id.to_string(),
            capability_id: record.capability_id,
            status: record.status,
            result: record
                .result
                .or(record.result_preview)
                .unwrap_or(Value::Null),
        }),
        "failed" => Err(ApiError::execution_error(
            record
                .error_message
                .unwrap_or_else(|| "Previous ops execution failed.".to_string()),
        )),
        _ => Err(ApiError::invalid_request(format!(
            "Ops request_id is already in progress with status '{}'.",
            record.status
        ))),
    }
}

fn strategy_compile_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_control_command(
        state, user_id, params, "compile",
    ))
}

fn executor_for(capability_id: &str) -> Option<OpsExecutor> {
    EXECUTORS
        .iter()
        .copied()
        .find(|executor| executor.capability_id == capability_id)
}

fn strategy_status_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_status(state, user_id, params))
}

fn strategy_list_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_list(state, user_id, params))
}

fn scan_status_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_scan_status(state, user_id, params))
}

fn workspace_stats_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_workspace_stats(state, user_id, params))
}

fn ops_jobs_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_ops_jobs(state, user_id, params))
}

fn ops_job_status_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_ops_job_status(state, user_id, params))
}

fn telegram_help_executor<'a>(
    _state: &'a AppState,
    _user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(async move { execute_telegram_help(params) })
}

fn telegram_session_executor<'a>(
    _state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(async move { execute_telegram_session(user_id, params) })
}

fn optimizer_run_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_control_command(
        state, user_id, params, "optimize",
    ))
}

fn optimizer_verify_exact_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_control_command(
        state,
        user_id,
        params,
        "verify_exact",
    ))
}

fn bot_list_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_bot_list(state, user_id, params))
}

fn bot_status_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_bot_status(state, user_id, params))
}

fn bot_start_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_control_command(
        state,
        user_id,
        params,
        "start_bot",
    ))
}

fn bot_stop_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_control_command(
        state, user_id, params, "stop_bot",
    ))
}

fn delivery_latest_events_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_delivery_latest_events(state, user_id, params))
}

async fn execute_strategy_status(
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

async fn execute_strategy_list(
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

async fn execute_scan_status(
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

async fn execute_workspace_stats(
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

async fn execute_ops_jobs(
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

async fn execute_ops_job_status(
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

fn execute_telegram_help(params: &Value) -> Result<Value, ApiError> {
    let commands = params
        .get("commands")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    Ok(json!({ "commands": commands }))
}

fn execute_telegram_session(user_id: Uuid, params: &Value) -> Result<Value, ApiError> {
    Ok(json!({
        "stratix_user_id": user_id.to_string(),
        "chat_id": optional_param(params, "chat_id"),
        "chat_type": optional_param(params, "chat_type"),
        "telegram_user_id": params.get("telegram_user_id").and_then(Value::as_i64),
        "telegram_username": optional_param(params, "telegram_username"),
    }))
}

async fn execute_strategy_control_command(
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

async fn execute_bot_list(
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

async fn execute_bot_status(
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

async fn execute_delivery_latest_events(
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

fn bot_json(
    bot: BotRecord,
    latest_run: Option<crate::repositories::bot_repo::BotRunRecord>,
    first_run_started_at: Option<chrono::DateTime<chrono::Utc>>,
) -> Value {
    json!({
        "id": bot.id.to_string(),
        "script_id": bot.script_id.map(|id| id.to_string()),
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

fn strategy_summary_json(strategy: SavedScriptSummary) -> Value {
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

fn compact_passport_json(passport: &Value) -> Value {
    json!({
        "readiness_state": passport.get("readiness_state").and_then(Value::as_str),
        "readiness_label": passport.get("readiness_label").and_then(Value::as_str),
        "risk_level": passport.get("risk_level").and_then(Value::as_str),
        "next_action": passport.get("next_action").and_then(Value::as_str),
        "next_action_label": passport.get("next_action_label").and_then(Value::as_str),
        "reason": passport.get("reason").and_then(Value::as_str),
    })
}

fn certification_job_json(job: StrategyCertificationJobRecord) -> Value {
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

fn ops_execution_json(record: OpsExecutionRecord) -> Value {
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

fn ensure_surface_allowed(capability: &OpsCapability, surface: &str) -> Result<(), ApiError> {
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

fn optional_param(params: &Value, key: &str) -> Option<String> {
    params
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

fn required_string_param(params: &Value, key: &str) -> Result<String, ApiError> {
    optional_param(params, key)
        .ok_or_else(|| ApiError::invalid_request(format!("{key} is required.")))
}

fn required_uuid_param(params: &Value, key: &str) -> Result<Uuid, ApiError> {
    let value = required_string_param(params, key)?;
    Uuid::parse_str(&value).map_err(|_| ApiError::invalid_request(format!("{key} must be a UUID.")))
}

fn handler_error_to_api_error((status, axum::Json(error)): HandlerError) -> ApiError {
    ApiError::new(
        status,
        pine_ir::ErrorCode::ApiInvalidRequest,
        error.message,
        pine_ir::ErrorMetadata::default(),
    )
}

fn preview_value(value: &Value) -> Value {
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

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::{Duration, Utc};
    use serde_json::json;
    use std::collections::HashSet;

    #[test]
    fn implemented_capabilities_have_registered_executors() {
        let executor_ids = EXECUTORS
            .iter()
            .map(|executor| executor.capability_id)
            .collect::<HashSet<_>>();

        for capability in capability_catalog()
            .into_iter()
            .filter(|capability| capability.implemented)
        {
            assert!(
                executor_ids.contains(capability.id),
                "implemented ops capability has no executor: {}",
                capability.id
            );
        }
    }

    #[test]
    fn registered_executors_have_capabilities() {
        let capability_ids = capability_catalog()
            .into_iter()
            .map(|capability| capability.id)
            .collect::<HashSet<_>>();

        for executor in EXECUTORS {
            assert!(
                capability_ids.contains(executor.capability_id),
                "ops executor has no catalog capability: {}",
                executor.capability_id
            );
        }
    }

    #[test]
    fn existing_success_reuses_full_result() {
        let capability = capability_catalog()
            .into_iter()
            .find(|capability| capability.id == "bot.list")
            .expect("bot.list capability");
        let response = response_from_existing_execution(
            &capability,
            "api",
            execution_record("succeeded", Some(json!({"bots": [{"id": "bot-1"}]})), None),
        )
        .expect("existing succeeded execution should be reusable");

        assert_eq!(response.execution_id, Uuid::nil().to_string());
        assert_eq!(response.capability_id, "bot.list");
        assert_eq!(response.status, "succeeded");
        assert_eq!(response.result, json!({"bots": [{"id": "bot-1"}]}));
    }

    #[test]
    fn confirmation_response_exposes_token_without_executing() {
        let capability = capability_catalog()
            .into_iter()
            .find(|capability| capability.id == "bot.start")
            .expect("bot.start capability");
        let expires_at = Utc::now() + Duration::minutes(10);
        let response = confirmation_response(
            &capability,
            "telegram",
            confirmation_record("bot.start", "telegram", expires_at),
        )
        .expect("confirmation response");

        assert_eq!(response.status, "confirmation_required");
        assert_eq!(response.capability_id, "bot.start");
        assert_eq!(response.result["confirmation_token"], "token-1");
        assert_eq!(response.result["request_id"], "request-1");
        assert_eq!(response.result["surface"], "telegram");
        assert_eq!(
            response.result["expires_at"],
            json!(expires_at.timestamp_millis())
        );
    }

    fn execution_record(
        status: &str,
        result: Option<Value>,
        error_message: Option<String>,
    ) -> OpsExecutionRecord {
        let now = Utc::now();
        OpsExecutionRecord {
            id: Uuid::nil(),
            user_id: Uuid::nil(),
            capability_id: "bot.list".to_string(),
            capability_kind: "query".to_string(),
            surface: "api".to_string(),
            risk_level: "read_only".to_string(),
            request_id: Some("request-1".to_string()),
            status: status.to_string(),
            params_preview: json!({}),
            result,
            result_preview: Some(json!({"preview": true})),
            error_message,
            created_at: now,
            updated_at: now,
            finished_at: Some(now),
        }
    }

    fn confirmation_record(
        capability_id: &str,
        surface: &str,
        expires_at: chrono::DateTime<Utc>,
    ) -> OpsConfirmationRecord {
        let now = Utc::now();
        OpsConfirmationRecord {
            id: Uuid::nil(),
            user_id: Uuid::nil(),
            capability_id: capability_id.to_string(),
            surface: surface.to_string(),
            request_id: "request-1".to_string(),
            token: "token-1".to_string(),
            params_preview: json!({}),
            status: "pending".to_string(),
            expires_at,
            consumed_at: None,
            created_at: now,
            updated_at: now,
        }
    }
}
