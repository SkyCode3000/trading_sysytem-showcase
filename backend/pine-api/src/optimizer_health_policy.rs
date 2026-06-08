//! Health policy decision engine and bot-control bridge.

use chrono::{Duration as ChronoDuration, Utc};
use serde_json::json;
use uuid::Uuid;

use crate::api_models::gpu::{
    GridOptimizeApiRequest, GridResultApi, OptimizerAdaptiveQualityPolicy, ParamRangeOverride,
};
use crate::events::{AppEvent, AppEventPayload};
use crate::handlers::run_grid_optimize;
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
    source_request: Option<&GridOptimizeApiRequest>,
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

    let mut action_name = if policy.action_mode == "auto_control" {
        action.as_str().to_string()
    } else {
        format!("would_{}", action.as_str())
    };
    let mut reason = reason;

    if policy.action_mode == "auto_control"
        && action == HealthPolicyAction::StartBot
        && policy.pre_start_verification
    {
        match run_pre_start_verification(state, &policy, snapshot, source_request).await {
            Ok(verification) if verification.passed => {
                reason = format!("{reason}; {}", verification.reason);
            }
            Ok(verification) => {
                action_name = "verification_failed".to_string();
                reason = verification.reason;
                repo.record_action(NewOptimizerHealthPolicyAction {
                    policy_id: policy.id,
                    snapshot_id: Some(snapshot.id),
                    user_id: snapshot.user_id,
                    schedule_id: snapshot.schedule_id,
                    bot_id: policy.bot_id,
                    action_mode: policy.action_mode.clone(),
                    action: action_name,
                    applied: false,
                    reason,
                    error: None,
                })
                .await?;
                return Ok(Some(HealthPolicyAction::Hold));
            }
            Err(err) => {
                action_name = "verification_error".to_string();
                reason = "pre-start exact verification failed before bot start".to_string();
                repo.record_action(NewOptimizerHealthPolicyAction {
                    policy_id: policy.id,
                    snapshot_id: Some(snapshot.id),
                    user_id: snapshot.user_id,
                    schedule_id: snapshot.schedule_id,
                    bot_id: policy.bot_id,
                    action_mode: policy.action_mode.clone(),
                    action: action_name,
                    applied: false,
                    reason,
                    error: Some(err.to_string()),
                })
                .await?;
                return Ok(Some(HealthPolicyAction::Hold));
            }
        }
    }

    if policy.action_mode == "auto_control" {
        match execute_bot_action(state, &policy, action).await {
            Ok(value) => applied = value,
            Err(err) => error = Some(err.to_string()),
        }
    }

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

#[derive(Debug, Clone)]
struct PreStartVerification {
    passed: bool,
    reason: String,
}

async fn run_pre_start_verification(
    state: &AppState,
    policy: &OptimizerHealthPolicyRecord,
    snapshot: &OptimizerHealthSnapshotRecord,
    source_request: Option<&GridOptimizeApiRequest>,
) -> anyhow::Result<PreStartVerification> {
    let source_request =
        source_request.ok_or_else(|| anyhow::anyhow!("source optimizer request is unavailable"))?;
    let best_result = snapshot
        .best_result
        .as_ref()
        .ok_or_else(|| anyhow::anyhow!("snapshot best result is unavailable"))?;
    let best_result: GridResultApi = serde_json::from_value(best_result.clone())?;
    let verification_request = build_pre_start_verification_request(source_request, &best_result);
    let response = run_grid_optimize(state, &verification_request)
        .await
        .map_err(|(status, error)| anyhow::anyhow!("{}: {}", status.as_u16(), error.0.message))?;
    let verified_best = response
        .results
        .first()
        .ok_or_else(|| anyhow::anyhow!("exact verification returned no result"))?;
    let adaptive_score = optimizer_score(&best_result, &source_request.sort_by);
    let verified_score = optimizer_score(verified_best, &source_request.sort_by);
    let score_ratio = optimizer_score_ratio(verified_score, adaptive_score);
    let trades_ok = verified_best.num_trades as i32 >= policy.min_verification_trades;
    let score_ok = score_ratio >= policy.min_verification_score_ratio;
    let passed = trades_ok && score_ok;
    let reason = if passed {
        format!(
            "pre-start exact verification passed: score ratio {:.3}, trades {}",
            score_ratio, verified_best.num_trades
        )
    } else {
        format!(
            "pre-start exact verification blocked start: score ratio {:.3} < {:.3} or trades {} < {}",
            score_ratio,
            policy.min_verification_score_ratio,
            verified_best.num_trades,
            policy.min_verification_trades
        )
    };
    Ok(PreStartVerification { passed, reason })
}

fn build_pre_start_verification_request(
    source_request: &GridOptimizeApiRequest,
    best_result: &GridResultApi,
) -> GridOptimizeApiRequest {
    let mut request = source_request.clone();
    request.execution_mode = "cpu".to_string();
    request.adaptive_quality = OptimizerAdaptiveQualityPolicy::Off;
    request.adaptive_profile = None;
    request.adaptive_max_evals = None;
    request.adaptive_scout_evals = None;
    request.adaptive_seed = None;
    request.top_k = 1;

    let mut param_overrides = request.param_overrides.clone();
    if let Some(inputs) = best_result.inputs.as_object() {
        for (key, value) in inputs {
            param_overrides.insert(
                key.clone(),
                ParamRangeOverride::Select {
                    options: vec![value.clone()],
                },
            );
        }
    }
    request.param_overrides = param_overrides;
    request
}

pub fn decide_policy_action(
    policy: &OptimizerHealthPolicyRecord,
    snapshot: &OptimizerHealthSnapshotRecord,
) -> (HealthPolicyAction, String) {
    let state = snapshot.monitor_state.as_str();
    if let Some(regime_score) = snapshot.regime_score {
        let stop_regime_score = (policy.min_regime_score * 0.85).clamp(0.0, 1.0);
        if regime_score < stop_regime_score {
            return (
                HealthPolicyAction::StopBot,
                format!(
                    "regime mismatch: label={}, score={:.3} < stop gate {:.3}",
                    snapshot.regime_label.as_deref().unwrap_or("unknown"),
                    regime_score,
                    stop_regime_score
                ),
            );
        }
    }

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
        let Some(regime_score) = snapshot.regime_score else {
            return (
                HealthPolicyAction::Hold,
                "health is start-ready, but regime fit is unavailable".to_string(),
            );
        };
        if regime_score < policy.min_regime_score {
            return (
                HealthPolicyAction::Hold,
                format!(
                    "health is start-ready, but regime fit {} is {:.3} < {:.3}",
                    snapshot.regime_label.as_deref().unwrap_or("unknown"),
                    regime_score,
                    policy.min_regime_score
                ),
            );
        }
        return (
            HealthPolicyAction::StartBot,
            format!(
                "health recovered: score={:.3}, degradation={:.3}, regime={:.3}; start threshold={:.3}",
                snapshot.health_score,
                snapshot.degradation_penalty,
                regime_score,
                policy.start_threshold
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

fn optimizer_score(result: &GridResultApi, sort_by: &str) -> f64 {
    match sort_by {
        "sharpe" => result.sharpe_ratio,
        "profit_factor" => result.profit_factor,
        "win_rate" => result.win_rate,
        "min_drawdown" => -result.max_drawdown_pct,
        _ => result.total_return_pct,
    }
}

fn optimizer_score_ratio(score: f64, reference_score: f64) -> f64 {
    if !score.is_finite() || !reference_score.is_finite() {
        return 0.0;
    }
    if reference_score.abs() < f64::EPSILON {
        return if score >= reference_score { 1.0 } else { 0.0 };
    }
    if reference_score <= 0.0 {
        return if score >= reference_score { 1.0 } else { 0.0 };
    }
    (score / reference_score).clamp(0.0, 2.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::{AppConfig, DatabaseConfig};
    use crate::db::Database;
    use crate::repositories::bot_repo::BotRepository;
    use crate::repositories::optimizer_health_policy_repo::OptimizerHealthPolicyRepository;
    use crate::repositories::optimizer_health_repo::{
        NewOptimizerHealthSnapshot, OptimizerHealthRepository,
    };
    use crate::repositories::optimizer_schedule_repo::OptimizerScheduleRepository;
    use crate::repositories::script_repo::{ScriptRepository, ScriptSaveRequest};
    use crate::repositories::user_repo::UserRepository;
    use crate::state::AppStateInitOptions;

    async fn connect_test_database() -> Option<Database> {
        let config = DatabaseConfig::from_env();
        match Database::connect(&config).await {
            Ok(db) => Some(db),
            Err(error) => {
                eprintln!("Skipping health policy DB test: {error}");
                None
            }
        }
    }

    async fn create_test_user(database: &Database, label: &str) -> Uuid {
        let repo = UserRepository::new(database.pool().clone());
        let suffix = Uuid::new_v4();
        let email = format!("health-policy-{label}-{suffix}@example.test");
        repo.create_user(
            &email,
            Some(&email),
            "test-password-hash",
            Some("Health Policy Test"),
        )
        .await
        .expect("test user should be created")
        .id
    }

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
            pre_start_verification: true,
            min_verification_score_ratio: 0.90,
            min_verification_trades: 1,
            min_regime_score: 0.55,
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
            regime_score: Some(0.70),
            regime_label: Some("trend_up".to_string()),
            regime_confidence: Some(0.75),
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

    #[test]
    fn policy_blocks_start_when_regime_is_unknown() {
        let mut snapshot = snapshot("enabled", 0.80, 0.05);
        snapshot.regime_score = None;
        let (action, reason) = decide_policy_action(&policy(), &snapshot);
        assert_eq!(action, HealthPolicyAction::Hold);
        assert!(reason.contains("regime fit is unavailable"));
    }

    #[test]
    fn policy_blocks_start_when_regime_score_is_low() {
        let mut snapshot = snapshot("enabled", 0.80, 0.05);
        snapshot.regime_score = Some(0.50);
        let (action, reason) = decide_policy_action(&policy(), &snapshot);
        assert_eq!(action, HealthPolicyAction::Hold);
        assert!(reason.contains("regime fit"));
    }

    #[test]
    fn policy_stops_when_regime_score_collapses() {
        let mut snapshot = snapshot("enabled", 0.80, 0.05);
        snapshot.regime_score = Some(0.30);
        let (action, reason) = decide_policy_action(&policy(), &snapshot);
        assert_eq!(action, HealthPolicyAction::StopBot);
        assert!(reason.contains("regime mismatch"));
    }

    #[test]
    fn verification_request_narrows_grid_to_best_inputs_and_cpu_exact() {
        let source_request: GridOptimizeApiRequest = serde_json::from_value(json!({
            "code": "strategy('verify')\nfast = input.int(1, 'Fast', minval = 1, maxval = 3)",
            "symbols": ["BTCUSDT"],
            "timeframes": ["1h"],
            "param_overrides": {
                "input_0": { "min": 1.0, "max": 3.0, "step": 1.0 }
            },
            "top_k": 12,
            "sort_by": "return",
            "execution_mode": "cpu_adaptive",
            "adaptive_quality": "auto"
        }))
        .expect("request should deserialize");
        let best = GridResultApi {
            symbol: "BTCUSDT".to_string(),
            timeframe: "1h".to_string(),
            inputs: json!({"input_0": 2.0}),
            net_profit: 10.0,
            total_return_pct: 10.0,
            num_trades: 4,
            win_rate: 50.0,
            max_drawdown_pct: 3.0,
            sharpe_ratio: 1.2,
            profit_factor: 1.5,
        };

        let request = build_pre_start_verification_request(&source_request, &best);

        assert_eq!(request.execution_mode, "cpu");
        assert_eq!(request.top_k, 1);
        assert_eq!(
            request.adaptive_quality,
            OptimizerAdaptiveQualityPolicy::Off
        );
        match request.param_overrides.get("input_0") {
            Some(ParamRangeOverride::Select { options }) => assert_eq!(options, &vec![json!(2.0)]),
            _ => panic!("best input should become a single-option exact override"),
        }
    }

    #[test]
    fn verification_score_ratio_handles_non_positive_references() {
        assert_eq!(optimizer_score_ratio(-1.0, -2.0), 1.0);
        assert_eq!(optimizer_score_ratio(-3.0, -2.0), 0.0);
        assert_eq!(optimizer_score_ratio(0.0, 0.0), 1.0);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn policy_auto_control_stops_linked_bot_on_disabled_snapshot() {
        let Some(database) = connect_test_database().await else {
            return;
        };

        let mut config = AppConfig::default();
        config.database = DatabaseConfig::from_env();
        config.cache.cleanup_interval_secs = 0;
        config.cache.exchange_info_ttl_secs = 0;
        config.cache.ohlcv_ttl_secs = 0;
        config.cache.ticks_ttl_secs = 0;
        config.partition.maintenance_interval_secs = 0;
        let state = crate::state::AppState::new_with_options(
            &config,
            AppStateInitOptions {
                start_optimizer_scheduler: false,
                ..AppStateInitOptions::collector_service()
            },
        )
        .await
        .expect("app state should initialize for health policy test");

        let user_id = create_test_user(&database, "stop").await;
        let script_id = Uuid::new_v4();
        let script_repo = ScriptRepository::new(state.db().pool().clone());
        script_repo
            .save(ScriptSaveRequest {
                id: script_id,
                owner_id: user_id,
                name: "health policy stop test".to_string(),
                kind: "strategy".to_string(),
                is_public: false,
                code: "strategy('health policy stop test')".to_string(),
                inputs_schema: json!([]),
            })
            .await
            .expect("script should save");

        let request_json = json!({
            "script_id": script_id.to_string(),
            "code": "strategy('health policy stop test')",
            "symbols": ["HPSTOP"],
            "timeframes": ["1h"],
            "top_k": 1,
            "sort_by": "return",
            "execution_mode": "cpu_adaptive",
            "adaptive_quality": "auto"
        });
        let schedule_repo = OptimizerScheduleRepository::new(state.db().pool().clone());
        let schedule = schedule_repo
            .create(
                user_id,
                script_id,
                "health policy stop schedule",
                true,
                "UTC",
                &json!({"type": "interval", "every_minutes": 60}),
                &request_json,
                None,
            )
            .await
            .expect("schedule should save");

        let bot_repo = BotRepository::new(state.db().pool().clone());
        let bot = bot_repo
            .create(
                user_id,
                Some(script_id),
                "HPSTOP",
                "1h",
                "strategy",
                json!({}),
            )
            .await
            .expect("bot should save");
        bot_repo
            .update_status(bot.id, user_id, "running")
            .await
            .expect("bot should become running");

        let policy_repo = OptimizerHealthPolicyRepository::new(state.db().pool().clone());
        let policy = policy_repo
            .upsert(
                crate::repositories::optimizer_health_policy_repo::UpsertOptimizerHealthPolicy {
                    user_id,
                    schedule_id: schedule.id,
                    bot_id: Some(bot.id),
                    enabled: true,
                    action_mode: "auto_control".to_string(),
                    start_threshold: 0.76,
                    stop_threshold: 0.45,
                    max_degradation: 0.25,
                    cooldown_minutes: 0,
                    close_position_on_disable: false,
                    pre_start_verification: true,
                    min_verification_score_ratio: 0.90,
                    min_verification_trades: 1,
                    min_regime_score: 0.55,
                },
            )
            .await
            .expect("policy should save");

        let health_repo = OptimizerHealthRepository::new(state.db().pool().clone());
        let snapshot = health_repo
            .insert(NewOptimizerHealthSnapshot {
                user_id,
                run_id: None,
                schedule_id: Some(schedule.id),
                strategy_key: format!("script:{script_id}"),
                scope_key: "scope:health-policy-stop".to_string(),
                script_id: Some(script_id.to_string()),
                name: Some("health policy stop snapshot".to_string()),
                symbols: vec!["HPSTOP".to_string()],
                timeframes: vec!["1h".to_string()],
                execution_mode: "cpu_adaptive".to_string(),
                sort_by: "return".to_string(),
                top_k: 1,
                health_score: 0.20,
                raw_health_state: "disabled".to_string(),
                monitor_state: "disabled".to_string(),
                previous_monitor_state: Some("enabled".to_string()),
                state_changed: true,
                transition_reason: Some("test disabled snapshot".to_string()),
                short_health: Some(0.20),
                mid_health: Some(0.25),
                long_health: Some(0.30),
                weighted_window_score: Some(0.25),
                stability_ratio: Some(0.50),
                degradation_penalty: 0.35,
                fragility_penalty: 0.10,
                confidence_score: 0.80,
                performance_score: 0.20,
                stability_score: 0.20,
                execution_score: Some(0.80),
                regime_score: Some(0.70),
                regime_label: Some("trend_up".to_string()),
                regime_confidence: Some(0.70),
                best_result: None,
                health: json!({"reasons": ["disabled by test"]}),
                adaptive_diagnostics: None,
                request_summary: json!({}),
            })
            .await
            .expect("snapshot should save");

        let action = apply_optimizer_health_policy(&state, &snapshot, None)
            .await
            .expect("policy should apply");

        assert_eq!(action, Some(HealthPolicyAction::StopBot));
        let stopped_bot = bot_repo
            .get(bot.id)
            .await
            .expect("bot should load")
            .expect("bot should exist");
        assert_eq!(stopped_bot.status, "stopped");
        let actions = policy_repo
            .list_recent_actions_for_policy(user_id, policy.id, 1)
            .await
            .expect("actions should load");
        let recorded = actions.first().expect("action should be recorded");
        assert_eq!(recorded.action, "stop_bot");
        assert!(recorded.applied);
        assert_eq!(recorded.bot_id, Some(bot.id));
    }
}
