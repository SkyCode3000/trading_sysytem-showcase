use chrono::{Duration as ChronoDuration, Utc};
use serde_json::json;
use uuid::Uuid;

use super::types::ActionExecution;
use crate::api_models::gpu::{
    GridOptimizeApiRequest, OptimizerAdaptiveQualityPolicy, RelativeTimeRange,
    RelativeTimeRangeUnit,
};
use crate::handlers::control::certification_grid::{
    build_certification_scan_request, CertificationScanDepth,
};
use crate::handlers::control::context::ControlContext;
use crate::handlers::enqueue_schedule_run;
use crate::handlers::OptimizerScheduleCadence;
use crate::repositories::optimizer_health_policy_repo::{
    OptimizerHealthPolicyRepository, UpsertOptimizerHealthPolicy,
};
use crate::repositories::optimizer_schedule_repo::OptimizerScheduleRecord;
use crate::services::query::{
    optional_trimmed, optional_trimmed_ascii_lowercase, optional_trimmed_owned,
};
use crate::state::AppState;

const RADAR_NAME_PREFIX: &str = "Opportunity radar";
const DEFAULT_RADAR_INTERVAL_MINUTES: i64 = 60;
const DEFAULT_RADAR_LOOKBACK_DAYS: i64 = 180;
const DEFAULT_RADAR_MAX_EVALS: usize = 1_600;
const DEFAULT_RADAR_SCOUT_EVALS: usize = 360;
const DEFAULT_RADAR_TOP_K: usize = 30;
const DEFAULT_RADAR_SORT_BY: &str = "sharpe";
const DEFAULT_RADAR_START_THRESHOLD: f64 = 0.78;
const DEFAULT_RADAR_STOP_THRESHOLD: f64 = 0.45;
const DEFAULT_RADAR_MAX_DEGRADATION: f64 = 0.22;
const DEFAULT_RADAR_MIN_REGIME_SCORE: f64 = 0.60;
const DEFAULT_RADAR_VERIFICATION_RATIO: f64 = 0.90;
const DEFAULT_RADAR_VERIFICATION_TRADES: i32 = 2;
const DEFAULT_RADAR_COOLDOWN_MINUTES: i32 = 120;

pub(super) async fn execute_enable_radar(
    state: &AppState,
    user_id: Uuid,
    context: &ControlContext,
) -> ActionExecution {
    if matches!(
        context.latest_run.as_ref().map(|run| run.status.as_str()),
        Some("queued" | "running" | "canceling")
    ) {
        return ActionExecution::rejected(
            "enable_radar",
            "Wait for the active optimizer run before enabling the opportunity radar.",
        );
    }

    let plan = match build_certification_scan_request(
        state,
        user_id,
        context,
        CertificationScanDepth::MarketFit,
    )
    .await
    {
        Ok(value) => value,
        Err(error) => {
            return ActionExecution::failed(
                "enable_radar",
                "Failed to build the automatic market-fit radar plan.",
                error,
            )
        }
    };
    let mut request = plan.request;
    apply_opportunity_radar_defaults(&mut request);

    let interval_minutes = env_i64(
        "PINE_OPPORTUNITY_RADAR_INTERVAL_MINUTES",
        DEFAULT_RADAR_INTERVAL_MINUTES,
    )
    .clamp(15, 24 * 60);
    let timezone = std::env::var("PINE_OPPORTUNITY_RADAR_TIMEZONE")
        .ok()
        .and_then(|value| optional_trimmed_owned(Some(&value)))
        .unwrap_or_else(|| "UTC".to_string());
    let cadence = OptimizerScheduleCadence::Interval {
        every_minutes: interval_minutes,
    };
    let cadence_json = match serde_json::to_value(&cadence) {
        Ok(value) => value,
        Err(error) => {
            return ActionExecution::failed(
                "enable_radar",
                "Failed to serialize opportunity radar cadence.",
                error.to_string(),
            )
        }
    };
    let request_json = match serde_json::to_value(&request) {
        Ok(value) => value,
        Err(error) => {
            return ActionExecution::failed(
                "enable_radar",
                "Failed to serialize opportunity radar request.",
                error.to_string(),
            )
        }
    };
    let schedule_name = radar_schedule_name(&context.script.script.name);
    let next_run_at = Some(Utc::now() + ChronoDuration::minutes(interval_minutes));
    let schedule_repo = state.optimizer_schedule_repo();
    let existing_schedule = context
        .schedules
        .iter()
        .find(|schedule| is_radar_schedule(schedule));
    let schedule = match existing_schedule {
        Some(existing) => match schedule_repo
            .update(
                user_id,
                existing.id,
                context.script_uuid,
                &schedule_name,
                true,
                &timezone,
                &cadence_json,
                &request_json,
                next_run_at,
            )
            .await
        {
            Ok(Some(value)) => value,
            Ok(None) => {
                return ActionExecution::failed(
                    "enable_radar",
                    "Failed to update opportunity radar schedule.",
                    "Existing schedule disappeared before update.",
                )
            }
            Err(error) => {
                return ActionExecution::failed(
                    "enable_radar",
                    "Failed to update opportunity radar schedule.",
                    error.to_string(),
                )
            }
        },
        None => match schedule_repo
            .create(
                user_id,
                context.script_uuid,
                &schedule_name,
                true,
                &timezone,
                &cadence_json,
                &request_json,
                next_run_at,
            )
            .await
        {
            Ok(value) => value,
            Err(error) => {
                return ActionExecution::failed(
                    "enable_radar",
                    "Failed to create opportunity radar schedule.",
                    error.to_string(),
                )
            }
        },
    };

    let policy = match upsert_radar_policy(state, user_id, schedule.id).await {
        Ok(value) => value,
        Err(error) => {
            return ActionExecution::failed(
                "enable_radar",
                "Failed to create opportunity radar guard policy.",
                error,
            )
        }
    };

    let run_id =
        match enqueue_schedule_run(state, user_id, schedule.id, &schedule.name, &request).await {
            Ok(value) => Some(value),
            Err(error) => {
                return ActionExecution::failed(
                    "enable_radar",
                    "Opportunity radar was saved but the first scan could not be queued.",
                    error.message,
                )
            }
        };

    let mut execution = ActionExecution::accepted(
        "enable_radar",
        "Opportunity radar enabled: scheduled CPU adaptive market-fit scans with guarded exact verification before bot control.",
    );
    execution.schedule_id = Some(schedule.id);
    execution.optimizer_run_id = run_id;
    execution.metadata = json!({
        "schedule_name": schedule.name,
        "interval_minutes": interval_minutes,
        "timezone": timezone,
        "run_id": run_id,
        "policy_id": policy.id,
        "policy_mode": policy.action_mode,
        "grid_source": plan.grid_source,
        "grid_summary": plan.grid_summary,
        "input_configs": plan.input_configs,
        "param_count": plan.param_count,
        "symbols": request.symbols,
        "timeframes": request.timeframes,
        "sort_by": request.sort_by,
        "adaptive_max_evals": request.adaptive_max_evals,
        "adaptive_scout_evals": request.adaptive_scout_evals,
    });
    execution
}

pub(in crate::handlers::control) fn apply_opportunity_radar_defaults(
    request: &mut GridOptimizeApiRequest,
) {
    let lookback_days = env_i64(
        "PINE_OPPORTUNITY_RADAR_LOOKBACK_DAYS",
        DEFAULT_RADAR_LOOKBACK_DAYS,
    )
    .clamp(30, 365);
    let max_evals =
        env_usize("PINE_OPPORTUNITY_RADAR_MAX_EVALS", DEFAULT_RADAR_MAX_EVALS).clamp(240, 50_000);
    let scout_evals = env_usize(
        "PINE_OPPORTUNITY_RADAR_SCOUT_EVALS",
        DEFAULT_RADAR_SCOUT_EVALS,
    )
    .clamp(80, max_evals);

    request.lookback = Some(RelativeTimeRange {
        amount: lookback_days,
        unit: RelativeTimeRangeUnit::Day,
    });
    request.range = None;
    request.execution_mode = "cpu_adaptive".to_string();
    request.adaptive_quality = OptimizerAdaptiveQualityPolicy::Auto;
    request.adaptive_profile = None;
    request.adaptive_max_evals = Some(max_evals);
    request.adaptive_scout_evals = Some(scout_evals);
    request.adaptive_seed = None;
    request.top_k = env_usize("PINE_OPPORTUNITY_RADAR_TOP_K", DEFAULT_RADAR_TOP_K).clamp(5, 100);
    request.sort_by = radar_sort_by();
}

async fn upsert_radar_policy(
    state: &AppState,
    user_id: Uuid,
    schedule_id: Uuid,
) -> Result<crate::repositories::optimizer_health_policy_repo::OptimizerHealthPolicyRecord, String>
{
    let action_mode = radar_action_mode();
    let repo = OptimizerHealthPolicyRepository::new(state.db().pool().clone());
    repo.upsert(UpsertOptimizerHealthPolicy {
        user_id,
        schedule_id,
        bot_id: None,
        enabled: true,
        action_mode: action_mode.clone(),
        start_threshold: env_f64(
            "PINE_OPPORTUNITY_RADAR_START_THRESHOLD",
            DEFAULT_RADAR_START_THRESHOLD,
        )
        .clamp(0.0, 1.0),
        stop_threshold: env_f64(
            "PINE_OPPORTUNITY_RADAR_STOP_THRESHOLD",
            DEFAULT_RADAR_STOP_THRESHOLD,
        )
        .clamp(0.0, 1.0),
        max_degradation: env_f64(
            "PINE_OPPORTUNITY_RADAR_MAX_DEGRADATION",
            DEFAULT_RADAR_MAX_DEGRADATION,
        )
        .clamp(0.0, 1.0),
        cooldown_minutes: env_i64(
            "PINE_OPPORTUNITY_RADAR_COOLDOWN_MINUTES",
            DEFAULT_RADAR_COOLDOWN_MINUTES as i64,
        )
        .clamp(15, 24 * 60) as i32,
        close_position_on_disable: false,
        pre_start_verification: action_mode == "auto_control",
        min_verification_score_ratio: env_f64(
            "PINE_OPPORTUNITY_RADAR_VERIFICATION_RATIO",
            DEFAULT_RADAR_VERIFICATION_RATIO,
        )
        .clamp(0.0, 1.0),
        min_verification_trades: env_i64(
            "PINE_OPPORTUNITY_RADAR_VERIFICATION_TRADES",
            DEFAULT_RADAR_VERIFICATION_TRADES as i64,
        )
        .clamp(0, 100_000) as i32,
        min_regime_score: env_f64(
            "PINE_OPPORTUNITY_RADAR_MIN_REGIME_SCORE",
            DEFAULT_RADAR_MIN_REGIME_SCORE,
        )
        .clamp(0.0, 1.0),
    })
    .await
    .map_err(|error| error.to_string())
}

fn is_radar_schedule(schedule: &&OptimizerScheduleRecord) -> bool {
    schedule.name.starts_with(RADAR_NAME_PREFIX)
}

fn radar_schedule_name(script_name: &str) -> String {
    let trimmed = script_name.trim();
    if trimmed.is_empty() {
        format!("{RADAR_NAME_PREFIX}: strategy")
    } else {
        format!("{RADAR_NAME_PREFIX}: {trimmed}")
    }
}

fn radar_sort_by() -> String {
    let Some(value) = std::env::var("PINE_OPPORTUNITY_RADAR_SORT_BY")
        .ok()
        .and_then(|value| optional_trimmed_ascii_lowercase(Some(&value)))
    else {
        return DEFAULT_RADAR_SORT_BY.to_string();
    };
    match value.as_str() {
        "total_return" | "sharpe" | "profit_factor" | "win_rate" | "min_drawdown" => value,
        _ => DEFAULT_RADAR_SORT_BY.to_string(),
    }
}

fn radar_action_mode() -> String {
    match std::env::var("PINE_OPPORTUNITY_RADAR_ACTION_MODE")
        .ok()
        .and_then(|value| optional_trimmed_ascii_lowercase(Some(&value)))
        .as_deref()
    {
        Some("notify") => "notify".to_string(),
        Some("auto_control") => "auto_control".to_string(),
        _ => "observe".to_string(),
    }
}

fn env_i64(name: &str, default_value: i64) -> i64 {
    std::env::var(name)
        .ok()
        .and_then(|value| {
            optional_trimmed(Some(&value)).and_then(|value| value.parse::<i64>().ok())
        })
        .unwrap_or(default_value)
}

fn env_usize(name: &str, default_value: usize) -> usize {
    std::env::var(name)
        .ok()
        .and_then(|value| {
            optional_trimmed(Some(&value)).and_then(|value| value.parse::<usize>().ok())
        })
        .unwrap_or(default_value)
}

fn env_f64(name: &str, default_value: f64) -> f64 {
    std::env::var(name)
        .ok()
        .and_then(|value| {
            optional_trimmed(Some(&value)).and_then(|value| value.parse::<f64>().ok())
        })
        .filter(|value| value.is_finite())
        .unwrap_or(default_value)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn request() -> GridOptimizeApiRequest {
        GridOptimizeApiRequest {
            script_id: Some(Uuid::new_v4().to_string()),
            code: "strategy('x')".to_string(),
            symbols: vec!["BTCUSDT".to_string()],
            timeframes: vec!["1h".to_string()],
            range: None,
            lookback: None,
            param_overrides: HashMap::new(),
            top_k: 12,
            sort_by: "total_return".to_string(),
            execution_mode: "cpu".to_string(),
            adaptive_max_evals: None,
            adaptive_scout_evals: None,
            adaptive_seed: Some(7),
            adaptive_quality: OptimizerAdaptiveQualityPolicy::Off,
            adaptive_profile: None,
        }
    }

    #[test]
    fn radar_defaults_make_request_cpu_adaptive_and_bounded() {
        let mut request = request();

        apply_opportunity_radar_defaults(&mut request);

        assert_eq!(request.execution_mode, "cpu_adaptive");
        assert_eq!(
            request.adaptive_quality,
            OptimizerAdaptiveQualityPolicy::Auto
        );
        assert!(request.range.is_none());
        assert!(matches!(
            request.lookback,
            Some(RelativeTimeRange {
                amount: 30..=365,
                unit: RelativeTimeRangeUnit::Day
            })
        ));
        assert!(request.adaptive_max_evals.unwrap() >= 240);
        assert!(request.adaptive_scout_evals.unwrap() <= request.adaptive_max_evals.unwrap());
        assert_eq!(request.sort_by, DEFAULT_RADAR_SORT_BY);
        assert!(request.adaptive_seed.is_none());
    }

    #[test]
    fn radar_schedule_name_is_stable_prefix() {
        assert_eq!(
            radar_schedule_name(" Breakout "),
            "Opportunity radar: Breakout"
        );
        assert_eq!(radar_schedule_name(""), "Opportunity radar: strategy");
    }
}
