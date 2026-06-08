//! Optimizer run timing, summaries, and repeat-resume helpers.

use super::*;
use crate::api_models::gpu::{GridOptimizeApiRequest, GridOptimizeApiResponse};
use crate::handlers::gpu::{grid_optimize_checkpoint_from_value, GridOptimizeCheckpoint};

#[derive(Debug, Clone, Copy)]
pub(super) struct OptimizeRunTiming {
    pub(super) queue_position: Option<i64>,
    pub(super) eta_ms: Option<i64>,
}

pub(super) fn estimate_running_eta_ms(
    started_at: Option<chrono::DateTime<Utc>>,
    processed_configs: Option<i64>,
    total_configs: Option<i64>,
    fallback_ms: Option<i64>,
) -> Option<i64> {
    let started_at = started_at?;
    let processed = processed_configs?;
    let total = total_configs?;
    if processed > 0 && total > processed {
        let elapsed_ms = (Utc::now() - started_at).num_milliseconds().max(1);
        let remaining = total - processed;
        return Some(
            ((elapsed_ms as f64) * (remaining as f64) / (processed as f64)).round() as i64,
        );
    }
    fallback_ms
}

pub(super) async fn build_run_timing(
    state: &AppState,
    run: &crate::repositories::optimizer_repo::OptimizerRunRecord,
    average_completed_ms: Option<i64>,
    active_run: Option<&crate::repositories::optimizer_repo::OptimizerRunRecord>,
) -> OptimizeRunTiming {
    match run.status.as_str() {
        "running" | "canceling" => OptimizeRunTiming {
            queue_position: None,
            eta_ms: estimate_running_eta_ms(
                run.started_at,
                run.processed_configs,
                run.total_configs,
                average_completed_ms,
            ),
        },
        "queued" => {
            let queue_position = state
                .optimizer_queue()
                .queue_position(run.id)
                .await
                .map(|value| value as i64);
            let pending_before = queue_position.unwrap_or(1).saturating_sub(1);
            let active_remaining = active_run.and_then(|active| {
                estimate_running_eta_ms(
                    active.started_at,
                    active.processed_configs,
                    active.total_configs,
                    average_completed_ms,
                )
            });
            let eta_ms = if pending_before == 0 && active_remaining.is_none() {
                Some(0)
            } else {
                match (active_remaining, average_completed_ms) {
                    (Some(active_eta), Some(avg)) => {
                        Some(active_eta + avg.saturating_mul(pending_before))
                    }
                    (Some(active_eta), None) if pending_before == 0 => Some(active_eta),
                    (None, Some(avg)) => Some(avg.saturating_mul(pending_before)),
                    _ => None,
                }
            };
            OptimizeRunTiming {
                queue_position,
                eta_ms,
            }
        }
        _ => OptimizeRunTiming {
            queue_position: None,
            eta_ms: None,
        },
    }
}

pub(super) fn summarize_request(request: &serde_json::Value) -> Option<OptimizeRunRequestSummary> {
    let parsed: GridOptimizeApiRequest = serde_json::from_value(request.clone()).ok()?;
    Some(OptimizeRunRequestSummary {
        symbols: parsed.symbols,
        timeframes: parsed.timeframes,
        range: parsed.range,
        lookback: parsed.lookback,
        execution_mode: parsed.execution_mode,
        sort_by: parsed.sort_by,
        top_k: parsed.top_k,
        param_count: parsed.param_overrides.len(),
    })
}

pub(super) fn summarize_result(
    result: &Option<serde_json::Value>,
) -> Option<OptimizeRunResultSummary> {
    let parsed: GridOptimizeApiResponse = serde_json::from_value(result.clone()?).ok()?;
    let best = parsed.results.first();
    Some(OptimizeRunResultSummary {
        symbol: best.map(|item| item.symbol.clone()),
        timeframe: best.map(|item| item.timeframe.clone()),
        net_profit: best.map(|item| item.net_profit),
        total_return_pct: best.map(|item| item.total_return_pct),
        win_rate: best.map(|item| item.win_rate),
        max_drawdown_pct: best.map(|item| item.max_drawdown_pct),
        engine_attempted: parsed.engine_attempted,
        engine_used: parsed.engine_used,
        engine_fallback_reason: parsed.engine_fallback_reason,
        optimizer_planner_tier: parsed.optimizer_planner_tier,
        specialized_engine: parsed.specialized_engine,
    })
}

pub(super) fn repeat_resume_checkpoint(
    run: &crate::repositories::optimizer_repo::OptimizerRunRecord,
    resume_from_checkpoint: Option<bool>,
) -> Option<GridOptimizeCheckpoint> {
    let checkpoint = run
        .result
        .as_ref()
        .and_then(grid_optimize_checkpoint_from_value)?;
    let should_resume = resume_from_checkpoint.unwrap_or(matches!(
        run.status.as_str(),
        "failed" | "canceled" | "canceling"
    ));
    should_resume.then_some(checkpoint)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn summarize_result_preserves_optimizer_engine_metadata() {
        let result = serde_json::json!({
            "total_configs": 12,
            "execution_time_ms": 42,
            "input_schema": [],
            "engine_attempted": "native_codegen_optimizer",
            "engine_used": "native_codegen_optimizer",
            "engine_fallback_reason": "native optimizer metadata missing",
            "optimizer_planner_tier": "native_exact",
            "specialized_engine": "native_codegen",
            "results": [{
                "symbol": "BTCUSDT",
                "timeframe": "1h",
                "inputs": {"fast": 5, "slow": 20},
                "net_profit": 100.0,
                "total_return_pct": 10.0,
                "num_trades": 4,
                "win_rate": 0.75,
                "max_drawdown_pct": 5.0,
                "sharpe_ratio": 1.2,
                "profit_factor": 1.8
            }]
        });

        let summary = summarize_result(&Some(result)).expect("summary should deserialize");

        assert_eq!(summary.symbol.as_deref(), Some("BTCUSDT"));
        assert_eq!(
            summary.engine_attempted.as_deref(),
            Some("native_codegen_optimizer")
        );
        assert_eq!(
            summary.engine_used.as_deref(),
            Some("native_codegen_optimizer")
        );
        assert_eq!(
            summary.optimizer_planner_tier.as_deref(),
            Some("native_exact")
        );
        assert_eq!(
            summary.specialized_engine.as_deref(),
            Some("native_codegen")
        );
    }

    #[test]
    fn repeat_resume_checkpoint_defaults_to_canceled_runs() {
        let run = crate::repositories::optimizer_repo::OptimizerRunRecord {
            id: Uuid::nil(),
            user_id: Uuid::nil(),
            name: Some("resume me".to_string()),
            trigger_source: "manual".to_string(),
            schedule_id: None,
            status: "canceled".to_string(),
            request: serde_json::json!({}),
            result: Some(serde_json::json!({
                "kind": "optimizer_checkpoint",
                "processed": 32,
                "total": 64,
                "partial_results": []
            })),
            total_configs: Some(64),
            execution_time_ms: None,
            created_at: Utc::now(),
            queued_at: Utc::now(),
            started_at: None,
            finished_at: None,
            updated_at: Utc::now(),
            processed_configs: Some(32),
            progress: Some(0.5),
            error: None,
        };

        let checkpoint =
            repeat_resume_checkpoint(&run, None).expect("canceled run should resume by default");
        assert_eq!(checkpoint.processed_configs, 32);
        assert_eq!(checkpoint.total_configs, 64);
    }

    #[test]
    fn repeat_resume_checkpoint_skips_completed_runs_without_override() {
        let run = crate::repositories::optimizer_repo::OptimizerRunRecord {
            id: Uuid::nil(),
            user_id: Uuid::nil(),
            name: Some("done".to_string()),
            trigger_source: "manual".to_string(),
            schedule_id: None,
            status: "completed".to_string(),
            request: serde_json::json!({}),
            result: Some(serde_json::json!({
                "kind": "optimizer_checkpoint",
                "processed": 64,
                "total": 64,
                "partial_results": []
            })),
            total_configs: Some(64),
            execution_time_ms: Some(10),
            created_at: Utc::now(),
            queued_at: Utc::now(),
            started_at: None,
            finished_at: None,
            updated_at: Utc::now(),
            processed_configs: Some(64),
            progress: Some(1.0),
            error: None,
        };

        assert!(repeat_resume_checkpoint(&run, None).is_none());
        assert!(repeat_resume_checkpoint(&run, Some(true)).is_some());
    }
}
