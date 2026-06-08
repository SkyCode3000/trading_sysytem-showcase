use axum::{http::StatusCode, Json};
use chrono::{DateTime, Utc};
use pine_ir::{ErrorCode, ErrorMetadata};
use std::collections::HashSet;
use uuid::Uuid;

use super::decision::{
    build_control_decision, first_enabled_policy, is_running_bot, DecisionInput,
};
use super::passport::{build_strategy_passport, latest_exact_run_completed};
use super::types::*;
use crate::api_models::gpu::{GridOptimizeApiRequest, GridResultApi};
use crate::compile_jobs::{ScriptCompileArtifact, ScriptCompileStatus};
use crate::error::ApiError;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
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
use crate::repositories::strategy_control_action_repo::{
    StrategyControlActionRecord, StrategyControlActionRepository,
};
use crate::services::query::optional_trimmed;
use crate::state::AppState;

pub(super) struct ControlContext {
    pub script_uuid: Uuid,
    pub script: ScriptWithCode,
    pub compile_status: ScriptCompileStatus,
    pub latest_run: Option<OptimizerRunRecord>,
    pub latest_health: Option<OptimizerHealthSnapshotRecord>,
    pub schedules: Vec<OptimizerScheduleRecord>,
    pub policies: Vec<OptimizerHealthPolicyRecord>,
    pub bots: Vec<BotRecord>,
    pub actions: Vec<StrategyControlActionRecord>,
    pub decision: StrategyControlDecision,
}

pub(super) async fn load_control_context(
    state: &AppState,
    user_id: Uuid,
    script_id: &str,
) -> Result<ControlContext, (StatusCode, Json<ErrorResponse>)> {
    let script_uuid = parse_uuid(script_id, "script_id")?;
    let script = state
        .script_repo()
        .get(script_uuid)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| not_found(&format!("Script {script_id} not found")))?;
    if !script.script.is_public && script.script.owner_id != user_id {
        return Err(not_found(&format!("Script {script_id} not found")));
    }

    let compile_status = state
        .compile_jobs()
        .get(script_uuid)
        .await
        .unwrap_or_else(|| script_compile_status_or_default(&script));
    let compile_status = persisted_completed_compile_status(state, &script, compile_status)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let optimizer_repo = OptimizerRepository::new(state.db().pool().clone());
    let latest_run = optimizer_repo
        .latest_for_script(user_id, script_uuid)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let health_repo = OptimizerHealthRepository::new(state.db().pool().clone());
    let latest_health = health_repo
        .latest_for_script(user_id, script_uuid)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let schedules = state
        .optimizer_schedule_repo()
        .list_for_script(user_id, script_uuid)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let has_opportunity_radar = schedules
        .iter()
        .any(|schedule| schedule.name.starts_with("Opportunity radar"));
    let schedule_ids = schedules
        .iter()
        .map(|schedule| schedule.id)
        .collect::<HashSet<_>>();

    let policy_repo = OptimizerHealthPolicyRepository::new(state.db().pool().clone());
    let policies = policy_repo
        .list_for_user(user_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .into_iter()
        .filter(|policy| schedule_ids.contains(&policy.schedule_id))
        .collect::<Vec<_>>();

    let bot_repo = BotRepository::new(state.db().pool().clone());
    let bots = bot_repo
        .list_owned_by_script(user_id, script_uuid)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let action_repo = StrategyControlActionRepository::new(state.db().pool().clone());
    let actions = action_repo
        .list_recent_for_script(user_id, script_uuid, 6)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let exact_verified = latest_exact_run_completed(latest_run.as_ref());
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
        has_opportunity_radar,
        exact_verified,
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

    Ok(ControlContext {
        script_uuid,
        script,
        compile_status,
        latest_run,
        latest_health,
        schedules,
        policies,
        bots,
        actions,
        decision,
    })
}

async fn persisted_completed_compile_status(
    state: &AppState,
    script: &ScriptWithCode,
    fallback: ScriptCompileStatus,
) -> Result<ScriptCompileStatus, sqlx::Error> {
    if fallback.status == "completed" {
        return Ok(fallback);
    }
    let record = sqlx::query_as::<_, PersistedCompileStatusRow>(
        r#"
        SELECT
            last_job_id,
            last_ir_id,
            last_ir_hash,
            last_started_at,
            last_finished_at,
            last_status_updated_at,
            last_message,
            cpu_gpu_exact_parity_status,
            cpu_gpu_fast_parity_status
        FROM script_engine_status
        WHERE script_id = $1
          AND last_version = $2
          AND last_status = 'completed'
        LIMIT 1
        "#,
    )
    .bind(script.script.id)
    .bind(script.version)
    .fetch_optional(state.db().pool())
    .await?;

    let Some(record) = record else {
        return Ok(fallback);
    };
    let updated_at = record
        .last_status_updated_at
        .unwrap_or_else(Utc::now)
        .timestamp_millis();
    let cuda_ready = record.cpu_gpu_exact_parity_status.as_deref() == Some("matched");
    let cuda_fast_ready = record.cpu_gpu_fast_parity_status.as_deref() == Some("matched");
    Ok(ScriptCompileStatus {
        job_id: record.last_job_id.unwrap_or_default(),
        script_id: script.script.id.to_string(),
        script_name: script.script.name.clone(),
        version: script.version,
        status: "completed".to_string(),
        stage: "persisted_engine_status".to_string(),
        progress: Some(1.0),
        message: record
            .last_message
            .or_else(|| Some("Compile completed in persisted engine status.".to_string())),
        ir_id: record.last_ir_id,
        ir_hash: record.last_ir_hash,
        cuda_ready,
        cuda_fast_ready,
        cuda_supported: Some(cuda_ready || cuda_fast_ready),
        cuda_reason: (!cuda_ready).then(|| "CUDA exact parity is not matched yet.".to_string()),
        cuda_fast_reason: (!cuda_fast_ready)
            .then(|| "CUDA fast parity is not matched yet.".to_string()),
        artifacts: Vec::<ScriptCompileArtifact>::new(),
        created_at: record
            .last_started_at
            .map(|value| value.timestamp_millis())
            .unwrap_or(updated_at),
        updated_at,
        started_at: record.last_started_at.map(|value| value.timestamp_millis()),
        finished_at: record
            .last_finished_at
            .map(|value| value.timestamp_millis()),
        error: None,
    })
}

#[derive(Debug, sqlx::FromRow)]
struct PersistedCompileStatusRow {
    last_job_id: Option<String>,
    last_ir_id: Option<String>,
    last_ir_hash: Option<String>,
    last_started_at: Option<DateTime<Utc>>,
    last_finished_at: Option<DateTime<Utc>>,
    last_status_updated_at: Option<DateTime<Utc>>,
    last_message: Option<String>,
    cpu_gpu_exact_parity_status: Option<String>,
    cpu_gpu_fast_parity_status: Option<String>,
}

pub(super) fn snapshot_from_context(context: ControlContext) -> StrategyControlSnapshot {
    let passport = build_strategy_passport(&context);
    let opportunity_radar = opportunity_radar_summary(&context);
    StrategyControlSnapshot {
        script: script_summary(&context.script),
        passport,
        compile: compile_summary(&context.compile_status),
        latest_optimizer_run: context.latest_run.map(run_summary),
        latest_health: context.latest_health.map(health_summary),
        opportunity_radar,
        schedules: context
            .schedules
            .into_iter()
            .map(schedule_summary)
            .collect(),
        policies: context.policies.into_iter().map(policy_summary).collect(),
        bots: context.bots.into_iter().map(bot_summary).collect(),
        actions: context.actions.into_iter().map(action_summary).collect(),
        decision: context.decision,
        updated_at: Utc::now().timestamp_millis(),
    }
}

pub(super) fn action_summary(record: StrategyControlActionRecord) -> StrategyControlActionSummary {
    StrategyControlActionSummary {
        id: record.id.to_string(),
        action: record.action,
        requested_action: record.requested_action,
        outcome: record.outcome,
        applied: record.applied,
        reason: record.reason,
        error: record.error,
        decision_state: record.decision_state,
        decision_action: record.decision_action,
        bot_id: record.bot_id.map(|value| value.to_string()),
        optimizer_run_id: record.optimizer_run_id.map(|value| value.to_string()),
        schedule_id: record.schedule_id.map(|value| value.to_string()),
        compile_job_id: record.compile_job_id,
        created_at: record.created_at.timestamp_millis(),
    }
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

fn opportunity_radar_summary(context: &ControlContext) -> StrategyOpportunityRadarSummary {
    let radar_schedule = context
        .schedules
        .iter()
        .find(|schedule| schedule.name.starts_with("Opportunity radar"));
    let Some(schedule) = radar_schedule else {
        return StrategyOpportunityRadarSummary {
            enabled: false,
            status: "missing".to_string(),
            label: "Radar not enabled".to_string(),
            detail: "Enable radar to run recurring CPU Adaptive market-fit scans.".to_string(),
            best_opportunity: None,
            schedule_id: None,
            run_id: None,
            next_run_at: None,
            last_run_at: None,
            last_error: None,
            action_mode: None,
            start_threshold: None,
            stop_threshold: None,
            requires_exact_verification: false,
            last_action: None,
            last_action_at: None,
        };
    };

    let policy = context
        .policies
        .iter()
        .find(|policy| policy.schedule_id == schedule.id);
    let active_radar_run = context.latest_run.as_ref().filter(|run| {
        run.schedule_id == Some(schedule.id)
            && matches!(run.status.as_str(), "queued" | "running" | "canceling")
    });
    let latest_radar_health = context
        .latest_health
        .as_ref()
        .filter(|health| health.schedule_id == Some(schedule.id));

    let (status, label, detail) = if let Some(run) = active_radar_run {
        (
            "running",
            "Radar running",
            format!("CPU Adaptive scan is {}.", run.status),
        )
    } else if let Some(error) = schedule.last_error.as_ref() {
        (
            "error",
            "Radar needs attention",
            format!("Last scheduled radar scan failed: {error}"),
        )
    } else if !schedule.enabled {
        (
            "paused",
            "Radar paused",
            "Recurring market-fit scans are paused.".to_string(),
        )
    } else if latest_radar_health.is_some() {
        (
            "observing",
            "Radar observing",
            "Latest market-fit health came from the opportunity radar.".to_string(),
        )
    } else {
        (
            "scheduled",
            "Radar scheduled",
            "Recurring CPU Adaptive market-fit scans are enabled.".to_string(),
        )
    };

    StrategyOpportunityRadarSummary {
        enabled: schedule.enabled,
        status: status.to_string(),
        label: label.to_string(),
        detail,
        best_opportunity: latest_radar_health.and_then(radar_best_opportunity_summary),
        schedule_id: Some(schedule.id.to_string()),
        run_id: active_radar_run.map(|run| run.id.to_string()),
        next_run_at: schedule.next_run_at.map(|value| value.timestamp_millis()),
        last_run_at: schedule.last_run_at.map(|value| value.timestamp_millis()),
        last_error: schedule.last_error.clone(),
        action_mode: policy.map(|value| value.action_mode.clone()),
        start_threshold: policy.map(|value| value.start_threshold),
        stop_threshold: policy.map(|value| value.stop_threshold),
        requires_exact_verification: policy
            .map(|value| value.pre_start_verification)
            .unwrap_or(false),
        last_action: policy.and_then(|value| value.last_action.clone()),
        last_action_at: policy
            .and_then(|value| value.last_action_at.map(|time| time.timestamp_millis())),
    }
}

fn radar_best_opportunity_summary(
    health: &OptimizerHealthSnapshotRecord,
) -> Option<StrategyRadarOpportunitySummary> {
    let best_result = health.best_result.as_ref()?;
    let result = serde_json::from_value::<GridResultApi>(best_result.clone()).ok()?;
    let score_metric = normalized_radar_score_metric(&health.sort_by);
    let score = radar_result_score(&result, &score_metric);
    Some(StrategyRadarOpportunitySummary {
        symbol: result.symbol,
        timeframe: result.timeframe,
        score: finite_or_zero(score),
        score_metric,
        health_score: finite_or_zero(health.health_score),
        monitor_state: health.monitor_state.clone(),
        total_return_pct: finite_or_zero(result.total_return_pct),
        net_profit: finite_or_zero(result.net_profit),
        num_trades: result.num_trades,
        win_rate: finite_or_zero(result.win_rate),
        max_drawdown_pct: finite_or_zero(result.max_drawdown_pct),
        sharpe_ratio: finite_or_zero(result.sharpe_ratio),
        profit_factor: finite_or_zero(result.profit_factor),
        inputs: radar_input_summaries(&result.inputs, 8),
    })
}

fn normalized_radar_score_metric(sort_by: &str) -> String {
    let Some(sort_by) = optional_trimmed(Some(sort_by)) else {
        return "total_return".to_string();
    };
    match sort_by {
        "sharpe" | "profit_factor" | "win_rate" | "min_drawdown" | "total_return"
        | "total_return_pct" => sort_by.to_string(),
        _ => "total_return".to_string(),
    }
}

fn radar_result_score(result: &GridResultApi, sort_by: &str) -> f64 {
    match sort_by {
        "sharpe" => result.sharpe_ratio,
        "profit_factor" => result.profit_factor,
        "win_rate" => result.win_rate,
        "min_drawdown" => -result.max_drawdown_pct,
        _ => result.total_return_pct,
    }
}

fn radar_input_summaries(
    inputs: &serde_json::Value,
    limit: usize,
) -> Vec<StrategyRadarOpportunityInputSummary> {
    let Some(object) = inputs.as_object() else {
        return Vec::new();
    };
    let mut pairs = object.iter().collect::<Vec<_>>();
    pairs.sort_by(|(lhs, _), (rhs, _)| lhs.cmp(rhs));
    pairs
        .into_iter()
        .take(limit)
        .map(|(id, value)| StrategyRadarOpportunityInputSummary {
            id: id.clone(),
            value: compact_json_value(value),
        })
        .collect()
}

fn compact_json_value(value: &serde_json::Value) -> String {
    let text = match value {
        serde_json::Value::String(value) => value.clone(),
        serde_json::Value::Number(value) => value.to_string(),
        serde_json::Value::Bool(value) => value.to_string(),
        serde_json::Value::Null => "null".to_string(),
        _ => value.to_string(),
    };
    const MAX_VALUE_CHARS: usize = 44;
    if text.chars().count() <= MAX_VALUE_CHARS {
        return text;
    }
    let mut compact = text.chars().take(MAX_VALUE_CHARS - 3).collect::<String>();
    compact.push_str("...");
    compact
}

fn finite_or_zero(value: f64) -> f64 {
    if value.is_finite() {
        value
    } else {
        0.0
    }
}

fn schedule_summary(record: OptimizerScheduleRecord) -> StrategyControlScheduleSummary {
    let is_opportunity_radar = record.name.starts_with("Opportunity radar");
    StrategyControlScheduleSummary {
        id: record.id.to_string(),
        name: record.name,
        enabled: record.enabled,
        next_run_at: record.next_run_at.map(|value| value.timestamp_millis()),
        last_run_at: record.last_run_at.map(|value| value.timestamp_millis()),
        last_error: record.last_error,
        is_opportunity_radar,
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
        pre_start_verification: record.pre_start_verification,
        min_verification_score_ratio: record.min_verification_score_ratio,
        min_verification_trades: record.min_verification_trades,
        min_regime_score: Some(record.min_regime_score),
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

pub(super) fn parse_uuid(
    value: &str,
    label: &str,
) -> Result<Uuid, (StatusCode, Json<ErrorResponse>)> {
    Uuid::parse_str(value).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid {label}"),
            ErrorMetadata::default(),
        )
    })
}

pub(super) fn invalid_request(message: &str) -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::BAD_REQUEST,
        ErrorCode::ApiInvalidRequest,
        message.to_string(),
        ErrorMetadata::default(),
    )
}

fn not_found(message: &str) -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::NOT_FOUND,
        ErrorCode::ApiInvalidRequest,
        message.to_string(),
        ErrorMetadata::default(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn result() -> GridResultApi {
        GridResultApi {
            symbol: "BTCUSDT".to_string(),
            timeframe: "1h".to_string(),
            inputs: json!({
                "slow": 34,
                "fast": 8,
                "label": "trend-following profile with a deliberately long value"
            }),
            net_profit: 120.0,
            total_return_pct: 18.5,
            num_trades: 42,
            win_rate: 0.61,
            max_drawdown_pct: 7.2,
            sharpe_ratio: 1.84,
            profit_factor: 2.1,
        }
    }

    #[test]
    fn radar_result_score_uses_selected_metric() {
        let result = result();

        assert_eq!(normalized_radar_score_metric(""), "total_return");
        assert_eq!(normalized_radar_score_metric("sharpe"), "sharpe");
        assert_eq!(radar_result_score(&result, "sharpe"), 1.84);
        assert_eq!(radar_result_score(&result, "profit_factor"), 2.1);
        assert_eq!(radar_result_score(&result, "win_rate"), 0.61);
        assert_eq!(radar_result_score(&result, "min_drawdown"), -7.2);
        assert_eq!(radar_result_score(&result, "total_return"), 18.5);
    }

    #[test]
    fn radar_input_summaries_are_sorted_and_compact() {
        let summaries = radar_input_summaries(&result().inputs, 2);

        assert_eq!(summaries.len(), 2);
        assert_eq!(summaries[0].id, "fast");
        assert_eq!(summaries[0].value, "8");
        assert_eq!(summaries[1].id, "label");
        assert!(summaries[1].value.ends_with("..."));
        assert!(summaries[1].value.len() <= 44);
    }
}
