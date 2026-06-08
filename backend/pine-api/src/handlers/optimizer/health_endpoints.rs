use super::*;
use crate::api_models::gpu::OptimizerStrategyHealthDiagnostics;
use crate::repositories::bot_repo::BotRepository;
use crate::repositories::optimizer_health_policy_repo::{
    OptimizerHealthPolicyActionRecord, OptimizerHealthPolicyRecord,
    OptimizerHealthPolicyRepository, UpsertOptimizerHealthPolicy,
};
use crate::repositories::optimizer_health_repo::{
    OptimizerHealthRepository, OptimizerHealthSnapshotRecord,
};
use crate::services::query::optional_trimmed;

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

pub async fn optimizer_health_policies(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<OptimizerHealthPoliciesResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = OptimizerHealthPolicyRepository::new(state.db().pool().clone());
    let policies = repo
        .list_for_user(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .into_iter()
        .map(policy_summary)
        .collect();
    let actions = repo
        .list_recent_actions(auth.id, 80)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .into_iter()
        .map(action_summary)
        .collect();

    Ok(Json(OptimizerHealthPoliciesResponse { policies, actions }))
}

pub async fn optimizer_health_policy_upsert(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<UpsertOptimizerHealthPolicyRequest>,
) -> Result<Json<OptimizerHealthPolicySummary>, (StatusCode, Json<ErrorResponse>)> {
    let schedule_id = parse_uuid(&body.schedule_id, "schedule_id")?;
    let schedule = state
        .optimizer_schedule_repo()
        .get_owned(auth.id, schedule_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| not_found("Optimizer schedule not found"))?;

    let bot_id = match body
        .bot_id
        .as_deref()
        .and_then(|value| optional_trimmed(Some(value)))
    {
        Some(value) => {
            let id = parse_uuid(value, "bot_id")?;
            let bot_repo = BotRepository::new(state.db().pool().clone());
            let bot = bot_repo
                .get(id)
                .await
                .map_err(|e| error_response(ApiError::internal(e.to_string())))?
                .ok_or_else(|| not_found("Bot not found"))?;
            if bot.owner_id != auth.id {
                return Err(error_response_with_code(
                    StatusCode::FORBIDDEN,
                    ErrorCode::ApiInvalidRequest,
                    "Forbidden".to_string(),
                    ErrorMetadata::default(),
                ));
            }
            Some(id)
        }
        None => None,
    };

    let action_mode = normalize_action_mode(&body.action_mode)?;
    let start_threshold = clamp_score(body.start_threshold.unwrap_or(0.76));
    let stop_threshold = clamp_score(body.stop_threshold.unwrap_or(0.45));
    if stop_threshold > start_threshold {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "stop_threshold must be less than or equal to start_threshold".to_string(),
            ErrorMetadata::default(),
        ));
    }

    let policy_repo = OptimizerHealthPolicyRepository::new(state.db().pool().clone());
    let policy = policy_repo
        .upsert(UpsertOptimizerHealthPolicy {
            user_id: auth.id,
            schedule_id: schedule.id,
            bot_id,
            enabled: body.enabled,
            pre_start_verification: action_mode == "auto_control",
            action_mode,
            start_threshold,
            stop_threshold,
            max_degradation: clamp_score(body.max_degradation.unwrap_or(0.25)),
            cooldown_minutes: body.cooldown_minutes.unwrap_or(60).clamp(0, 24 * 60),
            close_position_on_disable: body.close_position_on_disable,
            min_verification_score_ratio: clamp_score(
                body.min_verification_score_ratio.unwrap_or(0.90),
            ),
            min_verification_trades: body.min_verification_trades.unwrap_or(1).clamp(0, 100_000),
            min_regime_score: clamp_score(body.min_regime_score.unwrap_or(0.55)),
        })
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(policy_summary(policy)))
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
        regime_score: record.regime_score,
        regime_label: record.regime_label,
        regime_confidence: record.regime_confidence,
        best_result,
        health,
        adaptive_diagnostics,
        request_summary,
        reasons,
        created_at: record.created_at.timestamp_millis(),
    }
}

fn policy_summary(record: OptimizerHealthPolicyRecord) -> OptimizerHealthPolicySummary {
    OptimizerHealthPolicySummary {
        id: record.id.to_string(),
        schedule_id: record.schedule_id.to_string(),
        bot_id: record.bot_id.map(|value| value.to_string()),
        enabled: record.enabled,
        action_mode: record.action_mode,
        start_threshold: record.start_threshold,
        stop_threshold: record.stop_threshold,
        max_degradation: record.max_degradation,
        cooldown_minutes: record.cooldown_minutes,
        close_position_on_disable: record.close_position_on_disable,
        pre_start_verification: record.pre_start_verification,
        min_verification_score_ratio: record.min_verification_score_ratio,
        min_verification_trades: record.min_verification_trades,
        min_regime_score: record.min_regime_score,
        last_action: record.last_action,
        last_action_at: record.last_action_at.map(|value| value.timestamp_millis()),
        last_error: record.last_error,
        created_at: record.created_at.timestamp_millis(),
        updated_at: record.updated_at.timestamp_millis(),
    }
}

fn action_summary(record: OptimizerHealthPolicyActionRecord) -> OptimizerHealthPolicyActionSummary {
    OptimizerHealthPolicyActionSummary {
        id: record.id.to_string(),
        policy_id: record.policy_id.to_string(),
        snapshot_id: record.snapshot_id.map(|value| value.to_string()),
        schedule_id: record.schedule_id.map(|value| value.to_string()),
        bot_id: record.bot_id.map(|value| value.to_string()),
        action_mode: record.action_mode,
        action: record.action,
        applied: record.applied,
        reason: record.reason,
        error: record.error,
        created_at: record.created_at.timestamp_millis(),
    }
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

fn normalize_action_mode(value: &str) -> Result<String, (StatusCode, Json<ErrorResponse>)> {
    let normalized = value.trim().to_ascii_lowercase();
    match normalized.as_str() {
        "observe" | "notify" | "auto_control" => Ok(normalized),
        _ => Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "action_mode must be observe, notify, or auto_control".to_string(),
            ErrorMetadata::default(),
        )),
    }
}

fn clamp_score(value: f64) -> f64 {
    if value.is_finite() {
        value.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

fn not_found(message: &str) -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::NOT_FOUND,
        ErrorCode::ApiInvalidRequest,
        message.to_string(),
        ErrorMetadata::default(),
    )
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
