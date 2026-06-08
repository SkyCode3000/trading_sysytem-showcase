use super::context::ControlContext;
use super::decision::is_running_bot;
pub(super) use super::passport_evidence::latest_exact_run_completed;
use super::passport_evidence::{
    build_passport_evidence, latest_exact_run_active, stable_value_hash, READY_MIN_CONFIDENCE,
    READY_MIN_MARKET_SLOTS,
};
use super::types::{
    StrategyPassportEvidenceSummary, StrategyPassportMetricsSummary, StrategyPassportStageSummary,
    StrategyPassportSummary,
};
use crate::api_models::gpu::GridOptimizeApiRequest;
use crate::repositories::optimizer_health_repo::OptimizerHealthSnapshotRecord;

pub(super) fn build_strategy_passport(context: &ControlContext) -> StrategyPassportSummary {
    let exact_verified = latest_exact_run_completed(context.latest_run.as_ref());
    let running_bots = context
        .bots
        .iter()
        .filter(|bot| is_running_bot(bot))
        .count();
    let linked_bots = context.bots.len();
    let evidence = build_passport_evidence(context, exact_verified);
    let trust_score = passport_trust_score(
        context,
        &evidence,
        exact_verified,
        linked_bots,
        running_bots,
    );
    let risk_level = passport_risk_level(context, trust_score, exact_verified);
    let readiness_state = passport_readiness_state(context, &evidence, exact_verified);
    let readiness_label = readiness_label(&readiness_state);
    let next_action = context.decision.action.clone();
    let next_action_label = action_label(&next_action);

    StrategyPassportSummary {
        key: passport_key(context),
        readiness_state,
        readiness_label,
        trust_score,
        risk_level,
        next_action,
        next_action_label,
        reason: context.decision.reason.clone(),
        blockers: context.decision.blockers.clone(),
        warnings: passport_warnings(context, &evidence, exact_verified),
        stages: passport_stages(context, exact_verified, linked_bots, running_bots),
        metrics: StrategyPassportMetricsSummary {
            historical_health_score: context
                .latest_health
                .as_ref()
                .map(|health| health.health_score),
            forward_health_score: None,
            regime_match_score: context
                .latest_health
                .as_ref()
                .and_then(|health| health.regime_score),
            drift_score: None,
            exact_verified,
            linked_bots,
            running_bots,
        },
        evidence,
    }
}

fn passport_key(context: &ControlContext) -> String {
    let (symbol, timeframe) = passport_scope(context);
    let params_hash = context
        .latest_health
        .as_ref()
        .and_then(params_hash_from_health)
        .unwrap_or_else(|| "params-pending".to_string());
    format!(
        "{}:{}:{}:{}:{}",
        context.script_uuid, context.script.version, symbol, timeframe, params_hash
    )
}

fn passport_scope(context: &ControlContext) -> (String, String) {
    if let Some(health) = context.latest_health.as_ref() {
        let symbol = health
            .symbols
            .first()
            .cloned()
            .unwrap_or_else(|| "symbol-pending".to_string());
        let timeframe = health
            .timeframes
            .first()
            .cloned()
            .unwrap_or_else(|| "timeframe-pending".to_string());
        return (symbol, timeframe);
    }

    context
        .latest_run
        .as_ref()
        .and_then(|run| serde_json::from_value::<GridOptimizeApiRequest>(run.request.clone()).ok())
        .and_then(|request| {
            Some((
                request.symbols.first()?.clone(),
                request.timeframes.first()?.clone(),
            ))
        })
        .unwrap_or_else(|| {
            (
                "symbol-pending".to_string(),
                "timeframe-pending".to_string(),
            )
        })
}

fn params_hash_from_health(health: &OptimizerHealthSnapshotRecord) -> Option<String> {
    let inputs = health.best_result.as_ref()?.get("inputs")?;
    Some(format!("p{}", stable_value_hash(inputs)))
}

fn passport_trust_score(
    context: &ControlContext,
    evidence: &StrategyPassportEvidenceSummary,
    exact_verified: bool,
    linked_bots: usize,
    running_bots: usize,
) -> f64 {
    let mut score = 0.10;
    if context.compile_status.status == "completed" {
        score += 0.20;
    }
    if matches!(
        context.latest_run.as_ref().map(|run| run.status.as_str()),
        Some("completed")
    ) {
        score += 0.15;
    }
    if let Some(health) = context.latest_health.as_ref() {
        score += (health.health_score.clamp(0.0, 1.0) * 0.30)
            + (health.confidence_score.clamp(0.0, 1.0) * 0.05);
        if matches!(health.monitor_state.as_str(), "enabled" | "reduced") {
            score += 0.05;
        }
        if health.regime_score.unwrap_or(0.0) >= 0.55 {
            score += 0.05;
        }
    }
    if exact_verified {
        score += 0.05;
    }
    if linked_bots > 0 {
        score += 0.03;
    }
    if running_bots > 0 {
        score += 0.02;
    }
    if context.decision.state == "blocked" || context.decision.state == "stop_required" {
        score = score.min(0.44);
    }
    if evidence.stale {
        score = score.min(0.42);
    }
    if evidence.market_slots > 0 && evidence.market_slots < READY_MIN_MARKET_SLOTS {
        score = score.min(0.64);
    }
    if evidence.confidence_score.unwrap_or(1.0) < 0.45 {
        score = score.min(0.56);
    }
    score.clamp(0.0, 0.95)
}

fn passport_risk_level(context: &ControlContext, trust_score: f64, exact_verified: bool) -> String {
    let health_state = context
        .latest_health
        .as_ref()
        .map(|health| health.monitor_state.as_str());
    if context.decision.state == "blocked"
        || context.decision.state == "stop_required"
        || health_state == Some("disabled")
    {
        return "high".to_string();
    }
    if trust_score >= 0.75
        && exact_verified
        && context
            .latest_health
            .as_ref()
            .and_then(|health| health.regime_score)
            .unwrap_or(0.0)
            >= 0.55
    {
        return "low".to_string();
    }
    if trust_score >= 0.55 {
        "medium".to_string()
    } else {
        "high".to_string()
    }
}

fn passport_readiness_state(
    context: &ControlContext,
    evidence: &StrategyPassportEvidenceSummary,
    exact_verified: bool,
) -> String {
    match context.decision.state.as_str() {
        "needs_compile" => "needs_compile",
        "preparing" => "preparing",
        "needs_optimization" if context.decision.action == "enable_radar" => "needs_radar",
        "needs_optimization" => "needs_scan",
        "optimizing" => "scan_running",
        "needs_health_scan" if context.decision.action == "enable_radar" => "needs_radar",
        "needs_health_scan" => "needs_health",
        "stop_required" => "stop_required",
        "blocked" => "blocked",
        "watchlist" if context.decision.action == "verify_exact" && !exact_verified => {
            "needs_verification"
        }
        "watchlist" => "watchlist",
        "running" => "running",
        "ready" if evidence.stale => "stale",
        "ready" if evidence.market_slots < READY_MIN_MARKET_SLOTS => "needs_market_fit",
        "ready" if evidence.confidence_score.unwrap_or(0.0) < READY_MIN_CONFIDENCE => "watchlist",
        "ready" if !exact_verified => "needs_verification",
        "ready" if context.bots.is_empty() => "ready_to_connect",
        "ready" => "ready_for_paper",
        _ => "watching",
    }
    .to_string()
}

fn readiness_label(state: &str) -> String {
    match state {
        "needs_compile" => "Needs compile",
        "preparing" => "Preparing",
        "needs_radar" => "Needs radar",
        "needs_scan" => "Needs scan",
        "scan_running" => "Scan running",
        "needs_health" => "Needs health",
        "needs_verification" => "Needs exact check",
        "needs_market_fit" => "Needs market fit",
        "stale" => "Stale passport",
        "watchlist" => "Watchlist",
        "ready_to_connect" => "Ready to connect",
        "ready_for_paper" => "Ready for paper",
        "running" => "Running",
        "stop_required" => "Stop required",
        "blocked" => "Blocked",
        _ => "Watching",
    }
    .to_string()
}

fn action_label(action: &str) -> String {
    match action {
        "compile" => "Compile",
        "optimize" => "Run scan",
        "enable_radar" => "Enable radar",
        "rescan" => "Rescan",
        "verify_exact" => "Verify exact",
        "create_bot" => "Create bot",
        "start_bot" => "Start paper",
        "stop_bot" => "Stop bot",
        "monitor" => "Monitor",
        "wait" => "Wait",
        _ => "Review",
    }
    .to_string()
}

fn passport_warnings(
    context: &ControlContext,
    evidence: &StrategyPassportEvidenceSummary,
    exact_verified: bool,
) -> Vec<String> {
    let mut warnings = context.decision.warnings.clone();
    if context.latest_health.is_some() && !exact_verified {
        warnings.push(
            "Exact CPU verification is not the latest completed certification/control run."
                .to_string(),
        );
    }
    if evidence.market_slots > 0 && evidence.market_slots < READY_MIN_MARKET_SLOTS {
        warnings.push(format!(
            "Market evidence is narrow: {} slots; Ready requires at least {}.",
            evidence.market_slots, READY_MIN_MARKET_SLOTS
        ));
    }
    if evidence.confidence_score.unwrap_or(1.0) < READY_MIN_CONFIDENCE {
        warnings.push(format!(
            "Confidence is below Ready target: {}%.",
            (evidence.confidence_score.unwrap_or(0.0) * 100.0).round()
        ));
    }
    warnings.extend(evidence.stale_reasons.iter().cloned());
    warnings.push(
        "Forward shadow data is not collected yet; live readiness remains locked.".to_string(),
    );
    warnings
}

fn passport_stages(
    context: &ControlContext,
    exact_verified: bool,
    linked_bots: usize,
    running_bots: usize,
) -> Vec<StrategyPassportStageSummary> {
    vec![
        stage(
            "imported",
            "Imported",
            "passed",
            "Saved strategy version is available.",
        ),
        compile_stage(context),
        scan_stage(context),
        health_stage(context),
        stage(
            "forward",
            "Forward",
            "pending",
            "Forward Shadow Twin is the next gate for unseen data.",
        ),
        exact_stage(context, exact_verified),
        bot_stage(context, linked_bots, running_bots),
        stage(
            "live",
            "Live",
            "locked",
            "Live stays locked until forward, exact, paper, and risk gates pass.",
        ),
    ]
}

fn compile_stage(context: &ControlContext) -> StrategyPassportStageSummary {
    match context.compile_status.status.as_str() {
        "completed" => stage(
            "compiled",
            "Compiled",
            "passed",
            "Engine artifacts are ready.",
        ),
        "failed" => stage("compiled", "Compiled", "blocked", "Compile failed."),
        "queued" | "running" | "pending" => {
            stage("compiled", "Compiled", "current", "Compile is in progress.")
        }
        _ => stage("compiled", "Compiled", "current", "Compile is required."),
    }
}

fn scan_stage(context: &ControlContext) -> StrategyPassportStageSummary {
    match context.latest_run.as_ref().map(|run| run.status.as_str()) {
        Some("completed") => stage("scanned", "Scanned", "passed", "Scan is complete."),
        Some("queued" | "running" | "canceling") => {
            stage("scanned", "Scanned", "current", "Scan is running.")
        }
        Some("failed" | "canceled") => stage(
            "scanned",
            "Scanned",
            "blocked",
            "Latest scan did not complete.",
        ),
        Some(_) => stage("scanned", "Scanned", "current", "Scan needs review."),
        None => stage(
            "scanned",
            "Scanned",
            "pending",
            "Run CPU Adaptive or CPU Exact.",
        ),
    }
}

fn health_stage(context: &ControlContext) -> StrategyPassportStageSummary {
    match context
        .latest_health
        .as_ref()
        .map(|health| health.monitor_state.as_str())
    {
        Some("enabled") => stage("health", "Health", "passed", "Health is acceptable."),
        Some("reduced" | "watchlist") => {
            stage("health", "Health", "current", "Health needs more evidence.")
        }
        Some("disabled") => stage("health", "Health", "blocked", "Health is disabled."),
        Some(_) => stage("health", "Health", "current", "Health needs review."),
        None => stage(
            "health",
            "Health",
            "pending",
            "Health diagnostics are missing.",
        ),
    }
}

fn exact_stage(context: &ControlContext, exact_verified: bool) -> StrategyPassportStageSummary {
    if exact_verified {
        return stage(
            "exact",
            "Exact",
            "passed",
            "Latest narrow CPU Exact check completed.",
        );
    }
    if latest_exact_run_active(context.latest_run.as_ref())
        || context.decision.action == "verify_exact"
    {
        return stage(
            "exact",
            "Exact",
            "current",
            "Exact verification is the current gate.",
        );
    }
    stage(
        "exact",
        "Exact",
        "pending",
        "Narrow CPU Exact verification is not confirmed.",
    )
}

fn bot_stage(
    context: &ControlContext,
    linked_bots: usize,
    running_bots: usize,
) -> StrategyPassportStageSummary {
    if running_bots > 0 {
        return stage("paper", "Paper", "running", "A linked bot is running.");
    }
    if linked_bots > 0 {
        return stage("paper", "Paper", "passed", "A linked bot is ready.");
    }
    if matches!(context.decision.action.as_str(), "create_bot" | "start_bot") {
        return stage("paper", "Paper", "current", "Paper bot can be connected.");
    }
    stage("paper", "Paper", "pending", "No linked paper bot yet.")
}

fn stage(id: &str, label: &str, status: &str, detail: &str) -> StrategyPassportStageSummary {
    StrategyPassportStageSummary {
        id: id.to_string(),
        label: label.to_string(),
        status: status.to_string(),
        detail: detail.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn readiness_label_keeps_safe_route_plain() {
        assert_eq!(readiness_label("ready_for_paper"), "Ready for paper");
        assert_eq!(readiness_label("needs_radar"), "Needs radar");
        assert_eq!(readiness_label("needs_market_fit"), "Needs market fit");
        assert_eq!(readiness_label("stale"), "Stale passport");
        assert_eq!(readiness_label("stop_required"), "Stop required");
        assert_eq!(readiness_label("watchlist"), "Watchlist");
    }

    #[test]
    fn action_label_names_radar_plainly() {
        assert_eq!(action_label("enable_radar"), "Enable radar");
    }
}
