use super::types::StrategyControlDecision;
use crate::repositories::bot_repo::BotRecord;
use crate::repositories::optimizer_health_policy_repo::OptimizerHealthPolicyRecord;

#[derive(Debug, Clone)]
pub(super) struct DecisionInput<'a> {
    pub compile_status: &'a str,
    pub optimizer_status: Option<&'a str>,
    pub health_state: Option<&'a str>,
    pub health_score: Option<f64>,
    pub degradation_penalty: Option<f64>,
    pub has_health: bool,
    pub has_run: bool,
    pub has_bot: bool,
    pub has_running_bot: bool,
    pub has_enabled_policy: bool,
    pub has_opportunity_radar: bool,
    pub exact_verified: bool,
    pub start_threshold: f64,
    pub stop_threshold: f64,
    pub max_degradation: f64,
}

pub(super) fn build_control_decision(input: DecisionInput<'_>) -> StrategyControlDecision {
    if input.compile_status == "failed" {
        return decision(
            "blocked",
            "compile",
            "Compile failed",
            "Fix the saved script compile error before optimization or bot control.",
            vec!["Saved compile pipeline is failing.".to_string()],
            Vec::new(),
        );
    }

    if matches!(input.compile_status, "queued" | "running" | "pending") {
        return decision(
            "preparing",
            "wait",
            "Compile in progress",
            "The strategy is still preparing engine artifacts.",
            Vec::new(),
            Vec::new(),
        );
    }

    if input.compile_status != "completed" {
        return decision(
            "needs_compile",
            "compile",
            "Compile needed",
            "Run the saved compile pipeline before treating this strategy as controllable.",
            Vec::new(),
            Vec::new(),
        );
    }

    if matches!(
        input.optimizer_status,
        Some("queued" | "running" | "canceling")
    ) {
        return decision(
            "optimizing",
            "wait",
            "Scan running",
            "Wait for the active scan before changing bot state.",
            Vec::new(),
            Vec::new(),
        );
    }

    if !input.has_run {
        return decision(
            "needs_optimization",
            if input.has_opportunity_radar {
                "rescan"
            } else {
                "enable_radar"
            },
            if input.has_opportunity_radar {
                "Radar scan needed"
            } else {
                "Radar needed"
            },
            if input.has_opportunity_radar {
                "Run the opportunity radar to find a verified parameter and market region."
            } else {
                "Enable the opportunity radar to scan markets and parameters automatically."
            },
            Vec::new(),
            Vec::new(),
        );
    }

    if matches!(input.optimizer_status, Some("failed" | "canceled")) {
        return decision(
            "watchlist",
            "rescan",
            "Latest scan incomplete",
            "The latest scan did not complete, so refresh the control snapshot before bot actions.",
            Vec::new(),
            vec!["Latest scan run did not complete.".to_string()],
        );
    }

    if !input.has_health {
        return decision(
            "needs_health_scan",
            if input.has_opportunity_radar {
                "rescan"
            } else {
                "enable_radar"
            },
            if input.has_opportunity_radar {
                "Health scan needed"
            } else {
                "Radar needed"
            },
            if input.has_opportunity_radar {
                "Run a health-aware optimizer pass so the control plane can judge stability."
            } else {
                "Enable the opportunity radar to run recurring CPU adaptive health scans."
            },
            Vec::new(),
            Vec::new(),
        );
    }

    let health_state = input.health_state.unwrap_or("unknown");
    let health_score = input.health_score.unwrap_or(0.0);
    let degradation = input.degradation_penalty.unwrap_or(0.0);
    let should_stop = health_state == "disabled"
        || health_score <= input.stop_threshold
        || degradation > input.max_degradation;

    if input.has_running_bot && should_stop {
        return decision(
            "stop_required",
            "stop_bot",
            "Stop bot",
            "Health degraded below the policy stop boundary while a linked bot is running.",
            Vec::new(),
            vec![format_score_warning("Health", health_score)],
        );
    }

    if should_stop {
        if input.exact_verified {
            return decision(
                "blocked",
                "rescan",
                "Blocked by health",
                "Health remains below the control boundary after exact verification.",
                vec![format_score_warning("Health", health_score)],
                Vec::new(),
            );
        }
        return decision(
            "blocked",
            "verify_exact",
            "Blocked by health",
            "Do not start a bot until exact verification or a fresh scan recovers health.",
            vec![format_score_warning("Health", health_score)],
            Vec::new(),
        );
    }

    if matches!(health_state, "watchlist" | "reduced") {
        if input.exact_verified {
            return decision(
                "watchlist",
                "rescan",
                "Watchlist",
                "Health is usable for investigation, but not strong enough for automatic control.",
                Vec::new(),
                vec![format_score_warning("Health", health_score)],
            );
        }
        return decision(
            "watchlist",
            "verify_exact",
            "Verify exact",
            "Health is usable for investigation, but not strong enough for automatic control.",
            Vec::new(),
            vec![format_score_warning("Health", health_score)],
        );
    }

    if health_score < input.start_threshold {
        return decision(
            "watchlist",
            "rescan",
            "Below start threshold",
            "Health is above the stop boundary but below the configured start threshold.",
            Vec::new(),
            vec![format_score_warning("Health", health_score)],
        );
    }

    if input.has_running_bot {
        return decision(
            "running",
            "monitor",
            "Monitor",
            "A bot is running and the latest health snapshot is acceptable.",
            Vec::new(),
            Vec::new(),
        );
    }

    if !input.exact_verified {
        return decision(
            "ready",
            "verify_exact",
            "Verify exact",
            "Health is acceptable; verify the radar candidate exactly before creating or starting a paper bot.",
            Vec::new(),
            policy_warning(input.has_enabled_policy),
        );
    }

    if input.has_bot {
        return decision(
            "ready",
            "start_bot",
            "Ready to start",
            "Health is acceptable and a bot exists for this strategy.",
            Vec::new(),
            policy_warning(input.has_enabled_policy),
        );
    }

    decision(
        "ready",
        "create_bot",
        "Ready to connect",
        "Health is acceptable; create a bot or link a policy before automation.",
        Vec::new(),
        policy_warning(input.has_enabled_policy),
    )
}

pub(super) fn first_enabled_policy(
    policies: &[OptimizerHealthPolicyRecord],
) -> Option<&OptimizerHealthPolicyRecord> {
    policies.iter().find(|policy| policy.enabled)
}

pub(super) fn is_running_bot(bot: &BotRecord) -> bool {
    matches!(bot.status.as_str(), "starting" | "running")
}

fn decision(
    state: &str,
    action: &str,
    label: &str,
    reason: &str,
    blockers: Vec<String>,
    warnings: Vec<String>,
) -> StrategyControlDecision {
    StrategyControlDecision {
        state: state.to_string(),
        action: action.to_string(),
        label: label.to_string(),
        reason: reason.to_string(),
        blockers,
        warnings,
    }
}

fn policy_warning(has_enabled_policy: bool) -> Vec<String> {
    if has_enabled_policy {
        Vec::new()
    } else {
        vec!["No enabled health policy is linked to this strategy.".to_string()]
    }
}

fn format_score_warning(label: &str, score: f64) -> String {
    format!("{label} score is {:.2}.", score)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input() -> DecisionInput<'static> {
        DecisionInput {
            compile_status: "completed",
            optimizer_status: Some("completed"),
            health_state: Some("enabled"),
            health_score: Some(0.82),
            degradation_penalty: Some(0.05),
            has_health: true,
            has_run: true,
            has_bot: true,
            has_running_bot: false,
            has_enabled_policy: true,
            has_opportunity_radar: true,
            exact_verified: true,
            start_threshold: 0.76,
            stop_threshold: 0.45,
            max_degradation: 0.25,
        }
    }

    #[test]
    fn decision_blocks_before_optimizer_run() {
        let mut signal = input();
        signal.has_run = false;
        signal.optimizer_status = None;

        let decision = build_control_decision(signal);

        assert_eq!(decision.state, "needs_optimization");
        assert_eq!(decision.action, "rescan");
    }

    #[test]
    fn decision_enables_radar_before_first_scan_when_missing() {
        let mut signal = input();
        signal.has_run = false;
        signal.optimizer_status = None;
        signal.has_opportunity_radar = false;

        let decision = build_control_decision(signal);

        assert_eq!(decision.state, "needs_optimization");
        assert_eq!(decision.action, "enable_radar");
        assert_eq!(decision.label, "Radar needed");
    }

    #[test]
    fn decision_stops_running_bot_on_disabled_health() {
        let mut signal = input();
        signal.health_state = Some("disabled");
        signal.health_score = Some(0.31);
        signal.has_running_bot = true;

        let decision = build_control_decision(signal);

        assert_eq!(decision.state, "stop_required");
        assert_eq!(decision.action, "stop_bot");
    }

    #[test]
    fn decision_verifies_blocked_health_before_exact_check() {
        let mut signal = input();
        signal.health_state = Some("disabled");
        signal.health_score = Some(0.31);
        signal.exact_verified = false;

        let decision = build_control_decision(signal);

        assert_eq!(decision.state, "blocked");
        assert_eq!(decision.action, "verify_exact");
    }

    #[test]
    fn decision_does_not_repeat_exact_when_blocked_health_is_verified() {
        let mut signal = input();
        signal.health_state = Some("disabled");
        signal.health_score = Some(0.31);
        signal.exact_verified = true;

        let decision = build_control_decision(signal);

        assert_eq!(decision.state, "blocked");
        assert_eq!(decision.action, "rescan");
        assert_eq!(decision.label, "Blocked by health");
    }

    #[test]
    fn decision_rescans_after_failed_latest_optimizer_run() {
        let mut signal = input();
        signal.optimizer_status = Some("failed");

        let decision = build_control_decision(signal);

        assert_eq!(decision.state, "watchlist");
        assert_eq!(decision.action, "rescan");
    }

    #[test]
    fn decision_verifies_reduced_health_before_exact_check() {
        let mut signal = input();
        signal.health_state = Some("reduced");
        signal.health_score = Some(0.68);
        signal.exact_verified = false;

        let decision = build_control_decision(signal);

        assert_eq!(decision.state, "watchlist");
        assert_eq!(decision.action, "verify_exact");
    }

    #[test]
    fn decision_does_not_repeat_exact_when_reduced_health_is_verified() {
        let mut signal = input();
        signal.health_state = Some("reduced");
        signal.health_score = Some(0.68);
        signal.exact_verified = true;

        let decision = build_control_decision(signal);

        assert_eq!(decision.state, "watchlist");
        assert_eq!(decision.action, "rescan");
        assert_eq!(decision.label, "Watchlist");
    }

    #[test]
    fn decision_is_ready_when_health_is_above_start_threshold() {
        let decision = build_control_decision(input());

        assert_eq!(decision.state, "ready");
        assert_eq!(decision.action, "start_bot");
    }

    #[test]
    fn decision_verifies_healthy_candidate_before_bot_creation() {
        let mut signal = input();
        signal.exact_verified = false;
        signal.has_bot = false;

        let decision = build_control_decision(signal);

        assert_eq!(decision.state, "ready");
        assert_eq!(decision.action, "verify_exact");
        assert_eq!(decision.label, "Verify exact");
    }
}
