use serde_json::json;
use uuid::Uuid;

use super::types::ActionExecution;
use crate::api_models::gpu::{
    GridOptimizeApiRequest, GridResultApi, OptimizerAdaptiveQualityPolicy, ParamRangeOverride,
};
use crate::events::{AppEvent, AppEventPayload};
use crate::handlers::control::context::ControlContext;
use crate::handlers::enqueue_schedule_run;
use crate::repositories::optimizer_repo::OptimizerRepository;
use crate::repositories::optimizer_schedule_repo::OptimizerScheduleRecord;
use crate::state::AppState;

pub(super) async fn execute_rescan(
    state: &AppState,
    user_id: Uuid,
    context: &ControlContext,
    action: &str,
) -> ActionExecution {
    if matches!(
        context.latest_run.as_ref().map(|run| run.status.as_str()),
        Some("queued" | "running" | "canceling")
    ) {
        return ActionExecution::rejected(
            action,
            "An optimizer run is already active for this strategy.",
        );
    }

    if let Some(schedule) = preferred_schedule(&context.schedules) {
        let request =
            match serde_json::from_value::<GridOptimizeApiRequest>(schedule.request.clone()) {
                Ok(value) => value,
                Err(error) => {
                    return ActionExecution::failed(
                        action,
                        "The linked optimizer schedule has an invalid request.",
                        error.to_string(),
                    )
                }
            };
        return match enqueue_schedule_run(state, user_id, schedule.id, &schedule.name, &request)
            .await
        {
            Ok(run_id) => {
                let mut execution =
                    ActionExecution::accepted(action, "Queued optimizer schedule rescan.");
                execution.optimizer_run_id = Some(run_id);
                execution.schedule_id = Some(schedule.id);
                execution.metadata = json!({
                    "source": "schedule",
                    "schedule_name": schedule.name,
                });
                execution
            }
            Err(error) => ActionExecution::failed(
                action,
                "Failed to queue optimizer schedule rescan.",
                error.message,
            ),
        };
    }

    let Some(run) = context.latest_run.as_ref() else {
        return ActionExecution::rejected(
            action,
            "Open Scan and define a parameter grid before the control plane can rescan it.",
        );
    };
    let request = match serde_json::from_value::<GridOptimizeApiRequest>(run.request.clone()) {
        Ok(value) => value,
        Err(error) => {
            return ActionExecution::failed(
                action,
                "The latest optimizer run has an invalid request.",
                error.to_string(),
            )
        }
    };
    let name = format!("Control rescan: {}", context.script.script.name);
    enqueue_control_optimizer_run(
        state,
        user_id,
        Some(&name),
        &request,
        json!({"source": "latest_run"}),
    )
    .await
    .map(|run_id| {
        let mut execution =
            ActionExecution::accepted(action, "Queued optimizer rescan from latest run.");
        execution.optimizer_run_id = Some(run_id);
        execution
    })
    .unwrap_or_else(|error| {
        ActionExecution::failed(action, "Failed to queue optimizer rescan.", error)
    })
}

pub(super) async fn execute_verify_exact(
    state: &AppState,
    user_id: Uuid,
    context: &ControlContext,
) -> ActionExecution {
    if matches!(
        context.latest_run.as_ref().map(|run| run.status.as_str()),
        Some("queued" | "running" | "canceling")
    ) {
        return ActionExecution::rejected(
            "verify_exact",
            "Wait for the active optimizer run before exact verification.",
        );
    }

    let Some(run) = context.latest_run.as_ref() else {
        return ActionExecution::rejected(
            "verify_exact",
            "Run CPU Adaptive or CPU Exact before exact verification can be narrowed safely.",
        );
    };
    let source_request = match serde_json::from_value::<GridOptimizeApiRequest>(run.request.clone())
    {
        Ok(value) => value,
        Err(error) => {
            return ActionExecution::failed(
                "verify_exact",
                "The latest optimizer run has an invalid request.",
                error.to_string(),
            )
        }
    };
    let Some(health) = context.latest_health.as_ref() else {
        return ActionExecution::rejected(
            "verify_exact",
            "A health snapshot with a best candidate is required for narrow exact verification.",
        );
    };
    let Some(best_result) = health.best_result.as_ref() else {
        return ActionExecution::rejected(
            "verify_exact",
            "The latest health snapshot has no best candidate to verify.",
        );
    };
    let best_result = match serde_json::from_value::<GridResultApi>(best_result.clone()) {
        Ok(value) => value,
        Err(error) => {
            return ActionExecution::failed(
                "verify_exact",
                "The latest health best candidate is invalid.",
                error.to_string(),
            )
        }
    };
    let request = build_exact_verification_request(&source_request, &best_result);
    let name = format!("Control exact verify: {}", context.script.script.name);
    enqueue_control_optimizer_run(
        state,
        user_id,
        Some(&name),
        &request,
        json!({
            "source": "health_best_result",
            "health_snapshot_id": health.id,
            "source_run_id": run.id,
        }),
    )
    .await
    .map(|run_id| {
        let mut execution =
            ActionExecution::accepted("verify_exact", "Queued narrow CPU Exact verification.");
        execution.optimizer_run_id = Some(run_id);
        execution.metadata = json!({
            "health_snapshot_id": health.id,
            "source_run_id": run.id,
        });
        execution
    })
    .unwrap_or_else(|error| {
        ActionExecution::failed("verify_exact", "Failed to queue exact verification.", error)
    })
}

async fn enqueue_control_optimizer_run(
    state: &AppState,
    user_id: Uuid,
    name: Option<&str>,
    request: &GridOptimizeApiRequest,
    metadata: serde_json::Value,
) -> Result<Uuid, String> {
    let request_json = serde_json::to_value(request).map_err(|error| error.to_string())?;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let record = repo
        .create_run(user_id, name, "control", None, &request_json, None)
        .await
        .map_err(|error| error.to_string())?;
    if let Err(error) = state
        .optimizer_queue()
        .enqueue(record.id, user_id, request.clone())
        .await
    {
        let _ = repo.delete_run(user_id, record.id).await;
        return Err(error.to_string());
    }
    let queue_position = state
        .optimizer_queue()
        .queue_position(record.id)
        .await
        .map(|value| value as i64);
    state.emit_event(AppEvent::new(
        user_id,
        AppEventPayload::OptimizerUpdate {
            run_id: record.id.to_string(),
            trigger_source: Some(record.trigger_source.clone()),
            schedule_id: record.schedule_id.map(|value| value.to_string()),
            status: record.status.clone(),
            stage: None,
            stage_progress: None,
            stage_current: None,
            stage_total: None,
            message: metadata
                .get("message")
                .and_then(|value| value.as_str())
                .map(str::to_string),
            processed_configs: record.processed_configs,
            total_configs: record.total_configs,
            progress: record.progress,
            queue_position,
            eta_ms: None,
            execution_time_ms: record.execution_time_ms,
            queued_at: Some(record.queued_at.timestamp_millis()),
            started_at: record.started_at.map(|value| value.timestamp_millis()),
            finished_at: record.finished_at.map(|value| value.timestamp_millis()),
            error: record.error.clone(),
            partial_results: None,
        },
    ));
    Ok(record.id)
}

fn build_exact_verification_request(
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

fn preferred_schedule(schedules: &[OptimizerScheduleRecord]) -> Option<&OptimizerScheduleRecord> {
    schedules
        .iter()
        .find(|schedule| schedule.enabled)
        .or_else(|| schedules.first())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn source_request() -> GridOptimizeApiRequest {
        GridOptimizeApiRequest {
            script_id: Some(Uuid::new_v4().to_string()),
            code: "strategy('x')".to_string(),
            symbols: vec!["BTCUSDT".to_string()],
            timeframes: vec!["1h".to_string()],
            range: None,
            lookback: None,
            param_overrides: HashMap::new(),
            top_k: 12,
            sort_by: "return".to_string(),
            execution_mode: "cpu_adaptive".to_string(),
            adaptive_max_evals: Some(320),
            adaptive_scout_evals: Some(96),
            adaptive_seed: Some(42),
            adaptive_quality: OptimizerAdaptiveQualityPolicy::Auto,
            adaptive_profile: None,
        }
    }

    #[test]
    fn exact_verification_request_is_cpu_and_single_candidate() {
        let best = GridResultApi {
            symbol: "BTCUSDT".to_string(),
            timeframe: "1h".to_string(),
            inputs: json!({"input_0": 21, "input_1": true}),
            net_profit: 10.0,
            total_return_pct: 10.0,
            num_trades: 5,
            win_rate: 60.0,
            max_drawdown_pct: 2.0,
            sharpe_ratio: 1.5,
            profit_factor: 1.8,
        };

        let request = build_exact_verification_request(&source_request(), &best);

        assert_eq!(request.execution_mode, "cpu");
        assert_eq!(request.top_k, 1);
        assert_eq!(
            request.adaptive_quality,
            OptimizerAdaptiveQualityPolicy::Off
        );
        assert!(request.adaptive_max_evals.is_none());
        assert!(matches!(
            request.param_overrides.get("input_0"),
            Some(ParamRangeOverride::Select { options }) if options == &vec![json!(21)]
        ));
        assert!(matches!(
            request.param_overrides.get("input_1"),
            Some(ParamRangeOverride::Select { options }) if options == &vec![json!(true)]
        ));
    }

    #[test]
    fn exact_verification_allows_fixed_inputless_candidate() {
        let best = GridResultApi {
            symbol: "BTCUSDT".to_string(),
            timeframe: "1h".to_string(),
            inputs: json!({}),
            net_profit: 10.0,
            total_return_pct: 10.0,
            num_trades: 5,
            win_rate: 60.0,
            max_drawdown_pct: 2.0,
            sharpe_ratio: 1.5,
            profit_factor: 1.8,
        };

        let request = build_exact_verification_request(&source_request(), &best);

        assert_eq!(request.execution_mode, "cpu");
        assert_eq!(request.top_k, 1);
        assert!(request.param_overrides.is_empty());
    }
}
