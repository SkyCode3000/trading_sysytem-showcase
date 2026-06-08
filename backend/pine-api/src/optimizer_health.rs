//! Strategy health snapshot building and monitor-state hysteresis.

use serde_json::json;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::api_models::gpu::{
    GridOptimizeApiRequest, GridOptimizeApiResponse, OptimizerStrategyHealthState,
};
use crate::repositories::optimizer_health_repo::{
    NewOptimizerHealthSnapshot, OptimizerHealthRepository, OptimizerHealthSnapshotRecord,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HealthMonitorDecision {
    pub state: String,
    pub state_changed: bool,
    pub transition_reason: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum MonitorState {
    Disabled,
    Watchlist,
    Reduced,
    Enabled,
}

impl MonitorState {
    fn as_str(self) -> &'static str {
        match self {
            Self::Enabled => "enabled",
            Self::Reduced => "reduced",
            Self::Watchlist => "watchlist",
            Self::Disabled => "disabled",
        }
    }

    fn rank(self) -> i8 {
        match self {
            Self::Disabled => 0,
            Self::Watchlist => 1,
            Self::Reduced => 2,
            Self::Enabled => 3,
        }
    }

    fn parse(value: &str) -> Option<Self> {
        match value {
            "enabled" => Some(Self::Enabled),
            "reduced" => Some(Self::Reduced),
            "watchlist" => Some(Self::Watchlist),
            "disabled" => Some(Self::Disabled),
            _ => None,
        }
    }
}

pub async fn record_optimizer_health_snapshot(
    repo: &OptimizerHealthRepository,
    user_id: Uuid,
    run_id: Uuid,
    schedule_id: Option<Uuid>,
    run_name: Option<&str>,
    request: &GridOptimizeApiRequest,
    response: &GridOptimizeApiResponse,
) -> Result<Option<OptimizerHealthSnapshotRecord>, sqlx::Error> {
    let diagnostics = match response.adaptive_diagnostics.as_ref() {
        Some(value) => value,
        None => return Ok(None),
    };
    let health = match diagnostics.health.as_ref() {
        Some(value) => value,
        None => return Ok(None),
    };

    let strategy_key = build_strategy_key(request);
    let scope_key = build_scope_key(&strategy_key, request);
    let previous = repo.latest_for_scope(user_id, &scope_key).await?;
    let previous_monitor_state = previous.map(|snapshot| snapshot.monitor_state);
    let raw_health_state = health_state_label(health.state).to_string();
    let decision = resolve_health_monitor_state(
        previous_monitor_state.as_deref(),
        &raw_health_state,
        health.score,
        health.degradation_penalty,
        health.fragility_penalty,
    );
    let windows = health.windows.as_ref();
    let health_json = serde_json::to_value(health).unwrap_or_else(|_| json!({}));
    let adaptive_diagnostics = serde_json::to_value(diagnostics).ok();
    let best_result = response
        .results
        .first()
        .and_then(|value| serde_json::to_value(value).ok());

    let snapshot = NewOptimizerHealthSnapshot {
        user_id,
        run_id: Some(run_id),
        schedule_id,
        strategy_key,
        scope_key,
        script_id: request.script_id.as_ref().and_then(|value| {
            let trimmed = value.trim();
            (!trimmed.is_empty()).then(|| trimmed.to_string())
        }),
        name: run_name.map(str::to_string),
        symbols: request.symbols.clone(),
        timeframes: request.timeframes.clone(),
        execution_mode: request.execution_mode.clone(),
        sort_by: request.sort_by.clone(),
        top_k: request.top_k.min(i32::MAX as usize) as i32,
        health_score: health.score,
        raw_health_state,
        monitor_state: decision.state,
        previous_monitor_state,
        state_changed: decision.state_changed,
        transition_reason: Some(decision.transition_reason),
        short_health: windows.and_then(|value| value.short.as_ref().map(|item| item.health_score)),
        mid_health: windows.and_then(|value| value.mid.as_ref().map(|item| item.health_score)),
        long_health: windows.and_then(|value| value.long.as_ref().map(|item| item.health_score)),
        weighted_window_score: windows.map(|value| value.weighted_score),
        stability_ratio: windows.and_then(|value| value.stability_ratio),
        degradation_penalty: health.degradation_penalty,
        fragility_penalty: health.fragility_penalty,
        confidence_score: health.confidence_score,
        performance_score: health.performance_score,
        stability_score: health.stability_score,
        execution_score: health.execution_score,
        regime_score: health.regime_score,
        regime_label: health.regime_label.clone(),
        regime_confidence: health.regime_confidence,
        best_result,
        health: health_json,
        adaptive_diagnostics,
        request_summary: json!({
            "symbols": &request.symbols,
            "timeframes": &request.timeframes,
            "range": &request.range,
            "lookback": &request.lookback,
            "execution_mode": &request.execution_mode,
            "sort_by": &request.sort_by,
            "top_k": request.top_k,
            "param_count": request.param_overrides.len(),
        }),
    };

    repo.insert(snapshot).await.map(Some)
}

pub fn resolve_health_monitor_state(
    previous_monitor_state: Option<&str>,
    raw_health_state: &str,
    score: f64,
    degradation_penalty: f64,
    fragility_penalty: f64,
) -> HealthMonitorDecision {
    let raw = MonitorState::parse(raw_health_state).unwrap_or(MonitorState::Watchlist);
    let previous = previous_monitor_state.and_then(MonitorState::parse);
    let (candidate, candidate_reason) =
        candidate_monitor_state(raw, score, degradation_penalty, fragility_penalty);
    let selected = match previous {
        None => candidate,
        Some(prev) if candidate.rank() > prev.rank() => {
            if upgrade_allowed(
                candidate,
                raw,
                score,
                degradation_penalty,
                fragility_penalty,
            ) {
                candidate
            } else {
                prev
            }
        }
        Some(prev) if candidate.rank() < prev.rank() => {
            if downgrade_allowed(
                candidate,
                raw,
                score,
                degradation_penalty,
                fragility_penalty,
            ) {
                candidate
            } else {
                prev
            }
        }
        Some(_) => candidate,
    };
    let selected_label = selected.as_str();
    let previous_label = previous_monitor_state.filter(|value| !value.is_empty());
    let state_changed = previous_label
        .map(|value| value != selected_label)
        .unwrap_or(false);
    let transition_reason = match previous_label {
        None => {
            format!("initial health snapshot classified as {selected_label}: {candidate_reason}")
        }
        Some(prev) if prev == selected_label && selected != candidate => {
            if candidate.rank() > selected.rank() {
                format!("held {selected_label}: waiting for stronger recovery before upgrade")
            } else {
                format!("held {selected_label}: hysteresis dampened a marginal downgrade")
            }
        }
        Some(prev) if prev == selected_label => {
            format!("held {selected_label}: {candidate_reason}")
        }
        Some(prev) => format!("moved {prev} -> {selected_label}: {candidate_reason}"),
    };

    HealthMonitorDecision {
        state: selected_label.to_string(),
        state_changed,
        transition_reason,
    }
}

fn candidate_monitor_state(
    raw: MonitorState,
    score: f64,
    degradation_penalty: f64,
    fragility_penalty: f64,
) -> (MonitorState, &'static str) {
    if raw == MonitorState::Disabled || score < 0.42 || degradation_penalty >= 0.28 {
        return (
            MonitorState::Disabled,
            "critical health or degradation signal",
        );
    }
    if score < 0.55
        || degradation_penalty >= 0.20
        || fragility_penalty >= 0.28
        || raw == MonitorState::Watchlist
    {
        return (MonitorState::Watchlist, "health requires active monitoring");
    }
    if score < 0.72
        || degradation_penalty >= 0.12
        || fragility_penalty >= 0.20
        || raw == MonitorState::Reduced
    {
        return (
            MonitorState::Reduced,
            "health is usable with reduced confidence",
        );
    }
    (
        MonitorState::Enabled,
        "health is stable across current windows",
    )
}

fn upgrade_allowed(
    candidate: MonitorState,
    raw: MonitorState,
    score: f64,
    degradation_penalty: f64,
    fragility_penalty: f64,
) -> bool {
    match candidate {
        MonitorState::Enabled => {
            raw == MonitorState::Enabled
                && score >= 0.76
                && degradation_penalty <= 0.10
                && fragility_penalty <= 0.18
        }
        MonitorState::Reduced => score >= 0.62 && degradation_penalty <= 0.16,
        MonitorState::Watchlist => score >= 0.50 && degradation_penalty <= 0.24,
        MonitorState::Disabled => true,
    }
}

fn downgrade_allowed(
    candidate: MonitorState,
    raw: MonitorState,
    score: f64,
    degradation_penalty: f64,
    fragility_penalty: f64,
) -> bool {
    raw == MonitorState::Disabled
        || candidate == MonitorState::Disabled
        || score < 0.66
        || degradation_penalty >= 0.16
        || fragility_penalty >= 0.24
}

fn build_strategy_key(request: &GridOptimizeApiRequest) -> String {
    if let Some(script_id) = request.script_id.as_ref().and_then(|value| {
        let trimmed = value.trim();
        (!trimmed.is_empty()).then_some(trimmed)
    }) {
        return format!("script:{script_id}");
    }

    let mut hasher = Sha256::new();
    hash_str(&mut hasher, "code", &request.code);
    format!("code:{}", digest_prefix(hasher))
}

fn build_scope_key(strategy_key: &str, request: &GridOptimizeApiRequest) -> String {
    let mut symbols = request.symbols.clone();
    let mut timeframes = request.timeframes.clone();
    symbols.sort();
    timeframes.sort();

    let mut hasher = Sha256::new();
    hash_str(&mut hasher, "strategy_key", strategy_key);
    hash_str(&mut hasher, "execution_mode", &request.execution_mode);
    hash_str(&mut hasher, "sort_by", &request.sort_by);
    for symbol in symbols {
        hash_str(&mut hasher, "symbol", &symbol);
    }
    for timeframe in timeframes {
        hash_str(&mut hasher, "timeframe", &timeframe);
    }

    format!("scope:{}", digest_prefix(hasher))
}

fn hash_str(hasher: &mut Sha256, label: &str, value: &str) {
    hasher.update(label.as_bytes());
    hasher.update(b"\0");
    hasher.update(value.as_bytes());
    hasher.update(b"\0");
}

fn digest_prefix(hasher: Sha256) -> String {
    let hash = hasher.finalize();
    hex::encode(&hash[..16])
}

fn health_state_label(state: OptimizerStrategyHealthState) -> &'static str {
    match state {
        OptimizerStrategyHealthState::Enabled => "enabled",
        OptimizerStrategyHealthState::Reduced => "reduced",
        OptimizerStrategyHealthState::Watchlist => "watchlist",
        OptimizerStrategyHealthState::Disabled => "disabled",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn monitor_classifies_strong_initial_health_as_enabled() {
        let decision = resolve_health_monitor_state(None, "enabled", 0.82, 0.04, 0.08);

        assert_eq!(decision.state, "enabled");
        assert!(!decision.state_changed);
    }

    #[test]
    fn monitor_dampens_marginal_downgrade_from_enabled() {
        let decision = resolve_health_monitor_state(Some("enabled"), "reduced", 0.69, 0.13, 0.18);

        assert_eq!(decision.state, "enabled");
        assert!(!decision.state_changed);
        assert!(decision.transition_reason.contains("dampened"));
    }

    #[test]
    fn monitor_downgrades_on_severe_degradation() {
        let decision = resolve_health_monitor_state(Some("enabled"), "watchlist", 0.48, 0.30, 0.18);

        assert_eq!(decision.state, "disabled");
        assert!(decision.state_changed);
    }

    #[test]
    fn monitor_recovers_from_disabled_gradually() {
        let decision = resolve_health_monitor_state(Some("disabled"), "enabled", 0.70, 0.08, 0.10);

        assert_eq!(decision.state, "reduced");
        assert!(decision.state_changed);
    }

    #[test]
    fn monitor_allows_confirmed_recovery_from_disabled() {
        let decision = resolve_health_monitor_state(Some("disabled"), "enabled", 0.82, 0.05, 0.10);

        assert_eq!(decision.state, "enabled");
        assert!(decision.state_changed);
    }
}
