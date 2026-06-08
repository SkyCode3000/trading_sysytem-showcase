use axum::{extract::State, http::StatusCode, Json};
use chrono::{Duration as ChronoDuration, Utc};
use serde_json::json;
use uuid::Uuid;

use super::context::{action_summary, load_control_context};
use super::types::{StrategyAutopilotDryRunScanResponse, StrategyAutopilotDryRunStatus};
use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, ErrorResponse};
use crate::repositories::bot_repo::BotRecord;
use crate::repositories::strategy_control_action_repo::{
    NewStrategyControlAction, StrategyControlActionRecord, StrategyControlActionRepository,
    StrategyControlCandidateRecord,
};
use crate::services::query::{optional_trimmed, optional_trimmed_ascii_lowercase};
use crate::state::AppState;

const DEFAULT_AUTOPILOT_INTERVAL_SECS: u64 = 60;
const DEFAULT_AUTOPILOT_COOLDOWN_MINUTES: i64 = 15;
const DEFAULT_AUTOPILOT_CANDIDATE_LIMIT: i64 = 128;

pub async fn autopilot_dry_run_status(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<StrategyAutopilotDryRunStatus>, (StatusCode, Json<ErrorResponse>)> {
    let repo = StrategyControlActionRepository::new(state.db().pool().clone());
    let candidates = repo
        .list_autopilot_candidates(Some(auth.id), DEFAULT_AUTOPILOT_CANDIDATE_LIMIT)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let recent_actions = repo
        .list_recent_for_user(auth.id, 24)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .into_iter()
        .filter(|action| action.outcome == "dry_run")
        .map(action_summary)
        .collect();

    Ok(Json(StrategyAutopilotDryRunStatus {
        enabled: autopilot_dry_run_enabled(),
        interval_secs: autopilot_dry_run_interval_secs(),
        cooldown_minutes: autopilot_dry_run_cooldown_minutes(),
        candidates_count: candidates.len(),
        recent_actions,
    }))
}

pub async fn autopilot_dry_run_scan(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<StrategyAutopilotDryRunScanResponse>, (StatusCode, Json<ErrorResponse>)> {
    process_autopilot_dry_run_once(&state, Some(auth.id))
        .await
        .map(Json)
        .map_err(error_response)
}

pub fn autopilot_dry_run_interval_secs() -> u64 {
    std::env::var("PINE_AUTOPILOT_DRY_RUN_INTERVAL_SECS")
        .ok()
        .and_then(|value| {
            optional_trimmed(Some(&value)).and_then(|value| value.parse::<u64>().ok())
        })
        .filter(|value| *value >= 10)
        .unwrap_or(DEFAULT_AUTOPILOT_INTERVAL_SECS)
}

pub fn autopilot_dry_run_enabled() -> bool {
    std::env::var("PINE_AUTOPILOT_DRY_RUN_ENABLED")
        .ok()
        .and_then(|value| optional_trimmed_ascii_lowercase(Some(&value)))
        .map(|value| !matches!(value.as_str(), "0" | "false" | "off" | "no"))
        .unwrap_or(true)
}

pub async fn process_autopilot_dry_run_once(
    state: &AppState,
    user_id: Option<Uuid>,
) -> Result<StrategyAutopilotDryRunScanResponse, ApiError> {
    let repo = StrategyControlActionRepository::new(state.db().pool().clone());
    let candidates = repo
        .list_autopilot_candidates(user_id, DEFAULT_AUTOPILOT_CANDIDATE_LIMIT)
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;
    process_candidates(state, &repo, candidates).await
}

async fn process_candidates(
    state: &AppState,
    repo: &StrategyControlActionRepository,
    candidates: Vec<StrategyControlCandidateRecord>,
) -> Result<StrategyAutopilotDryRunScanResponse, ApiError> {
    let mut response = StrategyAutopilotDryRunScanResponse {
        scanned: 0,
        recorded: 0,
        skipped: 0,
        failed: 0,
        actions: Vec::new(),
        errors: Vec::new(),
    };

    for candidate in candidates {
        response.scanned += 1;
        match process_candidate(state, repo, candidate).await {
            Ok(Some(action)) => {
                response.recorded += 1;
                response.actions.push(action_summary(action));
            }
            Ok(None) => {
                response.skipped += 1;
            }
            Err(error) => {
                response.failed += 1;
                response.errors.push(error);
            }
        }
    }

    Ok(response)
}

async fn process_candidate(
    state: &AppState,
    repo: &StrategyControlActionRepository,
    candidate: StrategyControlCandidateRecord,
) -> Result<Option<StrategyControlActionRecord>, String> {
    let context = load_control_context(state, candidate.user_id, &candidate.script_id.to_string())
        .await
        .map_err(|(status, body)| format!("{}: {}", status.as_u16(), body.0.message))?;
    let Some(action) = dry_run_action_name(&context.decision.action) else {
        return Ok(None);
    };

    let cooldown_since = Utc::now() - ChronoDuration::minutes(autopilot_dry_run_cooldown_minutes());
    let has_recent = repo
        .has_recent_dry_run(
            candidate.user_id,
            candidate.script_id,
            &context.decision.state,
            &context.decision.action,
            cooldown_since,
        )
        .await
        .map_err(|error| error.to_string())?;
    if has_recent {
        return Ok(None);
    }

    let bot_id = select_decision_bot_id(&context.bots, &context.decision.action);
    let schedule_id = context
        .latest_health
        .as_ref()
        .and_then(|health| health.schedule_id)
        .or_else(|| context.schedules.first().map(|schedule| schedule.id));
    let optimizer_run_id = context.latest_run.as_ref().map(|run| run.id);
    let compile_job_id = (!context.compile_status.job_id.trim().is_empty())
        .then(|| context.compile_status.job_id.clone());

    repo.record(NewStrategyControlAction {
        user_id: candidate.user_id,
        script_id: candidate.script_id,
        action: action.to_string(),
        requested_action: "autopilot_dry_run".to_string(),
        outcome: "dry_run".to_string(),
        applied: false,
        reason: format!(
            "Control observer suggested {}: {}",
            action.trim_start_matches("would_"),
            context.decision.reason
        ),
        error: None,
        decision_state: context.decision.state.clone(),
        decision_action: context.decision.action.clone(),
        bot_id,
        optimizer_run_id,
        schedule_id,
        compile_job_id,
        metadata: json!({
            "script_name": context.script.script.name,
            "decision_label": context.decision.label,
            "blockers": context.decision.blockers,
            "warnings": context.decision.warnings,
            "health_score": context.latest_health.as_ref().map(|health| health.health_score),
            "health_state": context.latest_health.as_ref().map(|health| health.monitor_state.as_str()),
            "latest_optimizer_status": context.latest_run.as_ref().map(|run| run.status.as_str()),
            "bots": context.bots.len(),
            "schedules": context.schedules.len(),
        }),
    })
    .await
    .map(Some)
    .map_err(|error| error.to_string())
}

fn dry_run_action_name(decision_action: &str) -> Option<&'static str> {
    match decision_action {
        "compile" => Some("would_compile"),
        "optimize" => Some("would_optimize"),
        "rescan" => Some("would_rescan"),
        "verify_exact" => Some("would_verify_exact"),
        "create_bot" => Some("would_create_bot"),
        "start_bot" => Some("would_start_bot"),
        "stop_bot" => Some("would_stop_bot"),
        _ => None,
    }
}

fn autopilot_dry_run_cooldown_minutes() -> i64 {
    std::env::var("PINE_AUTOPILOT_DRY_RUN_COOLDOWN_MINUTES")
        .ok()
        .and_then(|value| {
            optional_trimmed(Some(&value)).and_then(|value| value.parse::<i64>().ok())
        })
        .filter(|value| *value >= 1)
        .unwrap_or(DEFAULT_AUTOPILOT_COOLDOWN_MINUTES)
}

fn select_decision_bot_id(bots: &[BotRecord], decision_action: &str) -> Option<Uuid> {
    match decision_action {
        "stop_bot" => bots
            .iter()
            .find(|bot| matches!(bot.status.as_str(), "starting" | "running"))
            .or_else(|| bots.first())
            .map(|bot| bot.id),
        "start_bot" => bots
            .iter()
            .find(|bot| !matches!(bot.status.as_str(), "starting" | "running"))
            .or_else(|| bots.first())
            .map(|bot| bot.id),
        _ => bots.first().map(|bot| bot.id),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dry_run_names_only_actionable_control_decisions() {
        assert_eq!(dry_run_action_name("compile"), Some("would_compile"));
        assert_eq!(
            dry_run_action_name("verify_exact"),
            Some("would_verify_exact")
        );
        assert_eq!(dry_run_action_name("start_bot"), Some("would_start_bot"));
        assert_eq!(dry_run_action_name("monitor"), None);
        assert_eq!(dry_run_action_name("wait"), None);
    }
}
