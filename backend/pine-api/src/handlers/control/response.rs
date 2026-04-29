use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::Utc;
use pine_ir::{ErrorCode, ErrorMetadata};
use std::collections::HashSet;
use uuid::Uuid;

use super::decision::{
    build_control_decision, first_enabled_policy, is_running_bot, DecisionInput,
};
use super::types::*;
use crate::auth::AuthUser;
use crate::compile_jobs::ScriptCompileStatus;
use crate::error::ApiError;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::handlers::gpu::GridOptimizeApiRequest;
use crate::handlers::script::script_compile_status_or_default;
use crate::repositories::bot_repo::{BotRecord, BotRepository};
use crate::repositories::optimizer_health_policy_repo::{
    OptimizerHealthPolicyRecord, OptimizerHealthPolicyRepository,
};
use crate::repositories::optimizer_health_repo::{
    OptimizerHealthRepository, OptimizerHealthSnapshotRecord,
};
use crate::repositories::optimizer_repo::{OptimizerRepository, OptimizerRunRecord};
use crate::repositories::optimizer_schedule_repo::OptimizerScheduleRecord;
use crate::repositories::script_repo::ScriptWithCode;
use crate::state::AppState;

pub async fn strategy_control_status(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(script_id): Path<String>,
) -> Result<Json<StrategyControlSnapshot>, (StatusCode, Json<ErrorResponse>)> {
    let script_uuid = parse_uuid(&script_id, "script_id")?;
    let script = state
        .script_repo()
        .get(script_uuid)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| not_found(&format!("Script {script_id} not found")))?;
    if !script.script.is_public && script.script.owner_id != auth.id {
        return Err(not_found(&format!("Script {script_id} not found")));
    }

    let compile_status = state
        .compile_jobs()
        .get(script_uuid)
        .await
        .unwrap_or_else(|| script_compile_status_or_default(&script));

    let optimizer_repo = OptimizerRepository::new(state.db().pool().clone());
    let latest_run = optimizer_repo
        .latest_for_script(auth.id, script_uuid)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let health_repo = OptimizerHealthRepository::new(state.db().pool().clone());
    let latest_health = health_repo
        .latest_for_script(auth.id, script_uuid)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let schedules = state
        .optimizer_schedule_repo()
        .list_for_script(auth.id, script_uuid)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let schedule_ids = schedules
        .iter()
        .map(|schedule| schedule.id)
        .collect::<HashSet<_>>();

    let policy_repo = OptimizerHealthPolicyRepository::new(state.db().pool().clone());
    let policies = policy_repo
        .list_for_user(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .into_iter()
        .filter(|policy| schedule_ids.contains(&policy.schedule_id))
        .collect::<Vec<_>>();

    let bot_repo = BotRepository::new(state.db().pool().clone());
    let bots = bot_repo
        .list_owned_by_script(auth.id, script_uuid)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let decision = build_control_decision(DecisionInput {
        compile_status: &compile_status.status,
        optimizer_status: latest_run.as_ref().map(|run| run.status.as_str()),
        health_state: latest_health
            .as_ref()
            .map(|health| health.monitor_state.as_str()),
        health_score: latest_health.as_ref().map(|health| health.health_score),
        degradation_penalty: latest_health
            .as_ref()
            .map(|health| health.degradation_penalty),
        has_health: latest_health.is_some(),
        has_run: latest_run.is_some(),
        has_bot: !bots.is_empty(),
        has_running_bot: bots.iter().any(is_running_bot),
        has_enabled_policy: policies.iter().any(|policy| policy.enabled),
        start_threshold: first_enabled_policy(&policies)
            .map(|policy| policy.start_threshold)
            .unwrap_or(0.76),
        stop_threshold: first_enabled_policy(&policies)
            .map(|policy| policy.stop_threshold)
            .unwrap_or(0.45),
        max_degradation: first_enabled_policy(&policies)
            .map(|policy| policy.max_degradation)
            .unwrap_or(0.25),
    });

    Ok(Json(StrategyControlSnapshot {
        script: script_summary(&script),
        compile: compile_summary(&compile_status),
        latest_optimizer_run: latest_run.map(run_summary),
        latest_health: latest_health.map(health_summary),
        schedules: schedules.into_iter().map(schedule_summary).collect(),
        policies: policies.into_iter().map(policy_summary).collect(),
        bots: bots.into_iter().map(bot_summary).collect(),
        decision,
        updated_at: Utc::now().timestamp_millis(),
    }))
}

fn script_summary(script: &ScriptWithCode) -> StrategyControlScriptSummary {
    StrategyControlScriptSummary {
        id: script.script.id.to_string(),
        name: script.script.name.clone(),
        kind: script.script.kind.clone(),
        version: script.version,
        updated_at: script.script.updated_at.timestamp_millis(),
    }
}

fn compile_summary(status: &ScriptCompileStatus) -> StrategyControlCompileSummary {
    StrategyControlCompileSummary {
        status: status.status.clone(),
        stage: status.stage.clone(),
        message: status.message.clone(),
        error: status.error.clone(),
        cuda_ready: status.cuda_ready,
        cuda_fast_ready: status.cuda_fast_ready,
        updated_at: status.updated_at,
    }
}

fn run_summary(run: OptimizerRunRecord) -> StrategyControlOptimizerRunSummary {
    StrategyControlOptimizerRunSummary {
        id: run.id.to_string(),
        name: run.name,
        trigger_source: run.trigger_source,
        schedule_id: run.schedule_id.map(|value| value.to_string()),
        status: run.status,
        request: request_summary(&run.request),
        total_configs: run.total_configs,
        processed_configs: run.processed_configs,
        progress: run.progress,
        execution_time_ms: run.execution_time_ms,
        created_at: run.created_at.timestamp_millis(),
        started_at: run.started_at.map(|value| value.timestamp_millis()),
        finished_at: run.finished_at.map(|value| value.timestamp_millis()),
        error: run.error,
    }
}

fn request_summary(value: &serde_json::Value) -> Option<StrategyControlRequestSummary> {
    let parsed: GridOptimizeApiRequest = serde_json::from_value(value.clone()).ok()?;
    Some(StrategyControlRequestSummary {
        symbols: parsed.symbols,
        timeframes: parsed.timeframes,
        execution_mode: parsed.execution_mode,
        sort_by: parsed.sort_by,
        top_k: parsed.top_k,
        param_count: parsed.param_overrides.len(),
    })
}

fn health_summary(record: OptimizerHealthSnapshotRecord) -> StrategyControlHealthSummary {
    StrategyControlHealthSummary {
        id: record.id.to_string(),
        run_id: record.run_id.map(|value| value.to_string()),
        schedule_id: record.schedule_id.map(|value| value.to_string()),
        monitor_state: record.monitor_state,
        raw_health_state: record.raw_health_state,
        health_score: record.health_score,
        short_health: record.short_health,
        mid_health: record.mid_health,
        long_health: record.long_health,
        stability_ratio: record.stability_ratio,
        degradation_penalty: record.degradation_penalty,
        fragility_penalty: record.fragility_penalty,
        confidence_score: record.confidence_score,
        performance_score: record.performance_score,
        stability_score: record.stability_score,
        execution_score: record.execution_score,
        regime_score: record.regime_score,
        regime_label: record.regime_label,
        regime_confidence: record.regime_confidence,
        reasons: extract_reasons(&record.health),
        created_at: record.created_at.timestamp_millis(),
    }
}

fn schedule_summary(record: OptimizerScheduleRecord) -> StrategyControlScheduleSummary {
    StrategyControlScheduleSummary {
        id: record.id.to_string(),
        name: record.name,
        enabled: record.enabled,
        next_run_at: record.next_run_at.map(|value| value.timestamp_millis()),
        last_run_at: record.last_run_at.map(|value| value.timestamp_millis()),
        last_error: record.last_error,
        updated_at: record.updated_at.timestamp_millis(),
    }
}

fn policy_summary(record: OptimizerHealthPolicyRecord) -> StrategyControlPolicySummary {
    StrategyControlPolicySummary {
        id: record.id.to_string(),
        schedule_id: record.schedule_id.to_string(),
        bot_id: record.bot_id.map(|value| value.to_string()),
        enabled: record.enabled,
        action_mode: record.action_mode,
        start_threshold: record.start_threshold,
        stop_threshold: record.stop_threshold,
        max_degradation: record.max_degradation,
        last_action: record.last_action,
        last_action_at: record.last_action_at.map(|value| value.timestamp_millis()),
        last_error: record.last_error,
    }
}

fn bot_summary(record: BotRecord) -> StrategyControlBotSummary {
    StrategyControlBotSummary {
        id: record.id.to_string(),
        status: record.status,
        symbol: record.symbol,
        timeframe: record.timeframe,
        mode: record.mode,
        updated_at: record.updated_at.timestamp_millis(),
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

fn parse_uuid(value: &str, label: &str) -> Result<Uuid, (StatusCode, Json<ErrorResponse>)> {
    Uuid::parse_str(value).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid {label}"),
            ErrorMetadata::default(),
        )
    })
}

fn not_found(message: &str) -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::NOT_FOUND,
        ErrorCode::ApiInvalidRequest,
        message.to_string(),
        ErrorMetadata::default(),
    )
}
