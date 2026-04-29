//! Health policy decision engine and bot-control bridge.

use chrono::{Duration as ChronoDuration, Utc};
use serde_json::json;
use uuid::Uuid;

use crate::events::{AppEvent, AppEventPayload};
use crate::repositories::bot_repo::BotRepository;
use crate::repositories::optimizer_health_policy_repo::{
    NewOptimizerHealthPolicyAction, OptimizerHealthPolicyRecord, OptimizerHealthPolicyRepository,
};
use crate::repositories::optimizer_health_repo::OptimizerHealthSnapshotRecord;
use crate::state::AppState;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HealthPolicyAction {
    Hold,
    StartBot,
    StopBot,
}

impl HealthPolicyAction {
    fn as_str(self) -> &'static str {
        match self {
            Self::Hold => "hold",
            Self::StartBot => "start_bot",
            Self::StopBot => "stop_bot",
        }
    }
}

pub async fn apply_optimizer_health_policy(
    state: &AppState,
    snapshot: &OptimizerHealthSnapshotRecord,
) -> anyhow::Result<Option<HealthPolicyAction>> {
    let Some(schedule_id) = snapshot.schedule_id else {
        return Ok(None);
    };
    let repo = OptimizerHealthPolicyRepository::new(state.db().pool().clone());
    let Some(policy) = repo.get_for_schedule(snapshot.user_id, schedule_id).await? else {
        return Ok(None);
    };
    if !policy.enabled {
        return Ok(None);
    }

    let (action, reason) = decide_policy_action(&policy, snapshot);
    let mut applied = false;
    let mut error: Option<String> = None;

    if cooldown_blocks(&policy, action) {
        let cooldown_reason = format!(
            "cooldown active after previous action {}; holding for {} minutes",
            policy.last_action.as_deref().unwrap_or("unknown"),
            policy.cooldown_minutes
        );
        repo.record_action(NewOptimizerHealthPolicyAction {
            policy_id: policy.id,
            snapshot_id: Some(snapshot.id),
            user_id: snapshot.user_id,
            schedule_id: snapshot.schedule_id,
            bot_id: policy.bot_id,
            action_mode: policy.action_mode.clone(),
            action: "hold".to_string(),
            applied: false,
            reason: cooldown_reason,
            error: None,
        })
        .await?;
        return Ok(Some(HealthPolicyAction::Hold));
    }

    if policy.action_mode == "auto_control" {
        match execute_bot_action(state, &policy, action).await {
            Ok(value) => applied = value,
            Err(err) => error = Some(err.to_string()),
        }
    }

    let action_name = if policy.action_mode == "auto_control" {
        action.as_str().to_string()
    } else {
        format!("would_{}", action.as_str())
    };
    repo.record_action(NewOptimizerHealthPolicyAction {
        policy_id: policy.id,
        snapshot_id: Some(snapshot.id),
        user_id: snapshot.user_id,
        schedule_id: snapshot.schedule_id,
        bot_id: policy.bot_id,
        action_mode: policy.action_mode.clone(),
        action: action_name,
        applied,
        reason,
        error,
    })
    .await?;

    Ok(Some(action))
}

pub fn decide_policy_action(
    policy: &OptimizerHealthPolicyRecord,
    snapshot: &OptimizerHealthSnapshotRecord,
) -> (HealthPolicyAction, String) {
    let state = snapshot.monitor_state.as_str();
    if state == "disabled"
        || snapshot.health_score <= policy.stop_threshold
        || snapshot.degradation_penalty >= policy.max_degradation
    {
        return (
            HealthPolicyAction::StopBot,
            format!(
                "health state={}, score={:.3}, degradation={:.3}; stop threshold={:.3}, max degradation={:.3}",
                snapshot.monitor_state,
                snapshot.health_score,
                snapshot.degradation_penalty,
                policy.stop_threshold,
                policy.max_degradation
            ),
        );
    }

    if state == "enabled"
        && snapshot.health_score >= policy.start_threshold
        && snapshot.degradation_penalty < policy.max_degradation
    {
        return (
            HealthPolicyAction::StartBot,
            format!(
                "health recovered: score={:.3}, degradation={:.3}; start threshold={:.3}",
                snapshot.health_score, snapshot.degradation_penalty, policy.start_threshold
            ),
        );
    }

    (
        HealthPolicyAction::Hold,
        format!(
            "health state={} is not actionable: score={:.3}, degradation={:.3}",
            snapshot.monitor_state, snapshot.health_score, snapshot.degradation_penalty
        ),
    )
}

fn cooldown_blocks(policy: &OptimizerHealthPolicyRecord, action: HealthPolicyAction) -> bool {
    if action == HealthPolicyAction::Hold || policy.cooldown_minutes <= 0 {
        return false;
    }
    let Some(last_action_at) = policy.last_action_at else {
        return false;
    };
    let Some(last_action) = policy.last_action.as_deref() else {
        return false;
    };
    if last_action == "hold" || last_action == format!("would_{}", action.as_str()) {
        return false;
    }
    Utc::now() - last_action_at < ChronoDuration::minutes(policy.cooldown_minutes as i64)
}

async fn execute_bot_action(
    state: &AppState,
    policy: &OptimizerHealthPolicyRecord,
    action: HealthPolicyAction,
) -> anyhow::Result<bool> {
    let Some(bot_id) = policy.bot_id else {
        return Ok(false);
    };
    let repo = BotRepository::new(state.db().pool().clone());
    let Some(bot) = repo.get(bot_id).await? else {
        return Ok(false);
    };
    if bot.owner_id != policy.user_id {
        anyhow::bail!("Health policy bot ownership mismatch");
    }

    match action {
        HealthPolicyAction::Hold => Ok(false),
        HealthPolicyAction::StartBot => {
            if matches!(bot.status.as_str(), "running" | "starting") {
                return Ok(false);
            }
            repo.update_status(bot_id, policy.user_id, "starting")
                .await?;
            state
                .bot_manager()
                .start_bot(state.clone(), bot_id, policy.user_id)
                .await?;
            emit_bot_update(state, policy.user_id, bot_id, "starting");
            repo.insert_log(
                bot_id,
                None,
                "info",
                "Health policy started bot",
                json!({
                    "policy_id": policy.id,
                    "action_mode": policy.action_mode,
                }),
            )
            .await?;
            Ok(true)
        }
        HealthPolicyAction::StopBot => {
            if policy.close_position_on_disable
                && state.bot_manager().can_accept_commands(bot_id).await
            {
                if let Err(err) = state.bot_manager().close_position(bot_id).await {
                    tracing::warn!(
                        bot_id = %bot_id,
                        policy_id = %policy.id,
                        "Health policy failed to close bot position before stop: {}",
                        err
                    );
                }
            }
            if !matches!(bot.status.as_str(), "running" | "starting" | "error")
                && !state.bot_manager().is_running(bot_id).await
            {
                return Ok(false);
            }
            repo.update_status(bot_id, policy.user_id, "stopping")
                .await?;
            state.bot_manager().stop_bot(bot_id).await;
            repo.update_status(bot_id, policy.user_id, "stopped")
                .await?;
            repo.insert_log(
                bot_id,
                None,
                "warn",
                "Health policy stopped bot",
                json!({
                    "policy_id": policy.id,
                    "action_mode": policy.action_mode,
                }),
            )
            .await?;
            emit_bot_update(state, policy.user_id, bot_id, "stopped");
            Ok(true)
        }
    }
}

fn emit_bot_update(state: &AppState, user_id: Uuid, bot_id: Uuid, status: &str) {
    state.emit_event(AppEvent::new(
        user_id,
        AppEventPayload::BotUpdate {
            bot_id: bot_id.to_string(),
            status: status.to_string(),
            stats: json!({}),
            updated_at: Utc::now().timestamp_millis(),
        },
    ));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn policy() -> OptimizerHealthPolicyRecord {
        OptimizerHealthPolicyRecord {
            id: Uuid::nil(),
            user_id: Uuid::nil(),
            schedule_id: Uuid::nil(),
            bot_id: Some(Uuid::nil()),
            enabled: true,
            action_mode: "auto_control".to_string(),
            start_threshold: 0.76,
            stop_threshold: 0.45,
            max_degradation: 0.25,
            cooldown_minutes: 60,
            close_position_on_disable: false,
            last_action: None,
            last_action_at: None,
            last_error: None,
            created_at: Utc::now(),
            updated_at: Utc::now(),
        }
    }

    fn snapshot(state: &str, score: f64, degradation: f64) -> OptimizerHealthSnapshotRecord {
        OptimizerHealthSnapshotRecord {
            id: Uuid::nil(),
            user_id: Uuid::nil(),
            run_id: None,
            schedule_id: Some(Uuid::nil()),
            strategy_key: "script:test".to_string(),
            scope_key: "scope:test".to_string(),
            script_id: None,
            name: None,
            symbols: vec!["BTCUSDT".to_string()],
            timeframes: vec!["1h".to_string()],
            execution_mode: "cpu_adaptive".to_string(),
            sort_by: "return".to_string(),
            top_k: 12,
            health_score: score,
            raw_health_state: state.to_string(),
            monitor_state: state.to_string(),
            previous_monitor_state: None,
            state_changed: false,
            transition_reason: None,
            short_health: None,
            mid_health: None,
            long_health: None,
            weighted_window_score: None,
            stability_ratio: None,
            degradation_penalty: degradation,
            fragility_penalty: 0.0,
            confidence_score: 0.8,
            performance_score: 0.8,
            stability_score: 0.8,
            execution_score: None,
            best_result: None,
            health: json!({}),
            adaptive_diagnostics: None,
            request_summary: json!({}),
            created_at: Utc::now(),
        }
    }

    #[test]
    fn policy_starts_only_on_enabled_and_threshold() {
        let (action, _) = decide_policy_action(&policy(), &snapshot("enabled", 0.80, 0.05));
        assert_eq!(action, HealthPolicyAction::StartBot);
    }

    #[test]
    fn policy_stops_on_disabled_health() {
        let (action, _) = decide_policy_action(&policy(), &snapshot("disabled", 0.60, 0.05));
        assert_eq!(action, HealthPolicyAction::StopBot);
    }

    #[test]
    fn policy_stops_on_degradation_even_if_score_is_high() {
        let (action, _) = decide_policy_action(&policy(), &snapshot("reduced", 0.70, 0.30));
        assert_eq!(action, HealthPolicyAction::StopBot);
    }

    #[test]
    fn policy_holds_watchlist() {
        let (action, _) = decide_policy_action(&policy(), &snapshot("watchlist", 0.62, 0.10));
        assert_eq!(action, HealthPolicyAction::Hold);
    }
}
