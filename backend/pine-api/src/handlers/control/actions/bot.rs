use chrono::Utc;
use serde_json::json;
use uuid::Uuid;

use super::types::ActionExecution;
use crate::api_models::gpu::{GridOptimizeApiRequest, GridResultApi};
use crate::events::{AppEvent, AppEventPayload};
use crate::handlers::control::context::ControlContext;
use crate::handlers::control::decision::is_running_bot;
use crate::repositories::bot_repo::{BotRecord, BotRepository};
use crate::state::AppState;

pub(super) async fn execute_create_bot(
    state: &AppState,
    user_id: Uuid,
    context: &ControlContext,
) -> ActionExecution {
    if !matches!(context.decision.action.as_str(), "create_bot" | "start_bot") {
        return ActionExecution::rejected(
            "create_bot",
            format!("Bot creation is blocked: {}", context.decision.reason),
        );
    }
    if let Some(existing) = context.bots.first() {
        let mut execution = ActionExecution::accepted("create_bot", "A linked bot already exists.");
        execution.outcome = "noop".to_string();
        execution.applied = false;
        execution.bot_id = Some(existing.id);
        return execution;
    }

    let Some(draft) = default_bot_draft(context) else {
        return ActionExecution::rejected(
            "create_bot",
            "No optimizer symbol/timeframe is available to create a bot safely.",
        );
    };
    let repo = BotRepository::new(state.db().pool().clone());
    match repo
        .create(
            user_id,
            Some(context.script_uuid),
            &draft.symbol,
            &draft.timeframe,
            "strategy",
            json!({
                "created_by": "strategy_control",
                "draft_type": "paper",
                "source": draft.source,
                "script_name": context.script.script.name,
                "inputs": draft.inputs,
                "health_snapshot_id": draft.health_snapshot_id,
                "optimizer_run_id": draft.optimizer_run_id,
                "exact_run_id": context.latest_run.as_ref().map(|run| run.id),
            }),
        )
        .await
    {
        Ok(bot) => {
            let mut execution =
                ActionExecution::accepted("create_bot", "Created linked strategy bot.");
            execution.bot_id = Some(bot.id);
            execution.metadata = json!({
                "symbol": bot.symbol,
                "timeframe": bot.timeframe,
                "source": draft.source,
            });
            execution
        }
        Err(error) => ActionExecution::failed(
            "create_bot",
            "Failed to create linked bot.",
            error.to_string(),
        ),
    }
}

pub(super) async fn execute_start_bot(
    state: &AppState,
    user_id: Uuid,
    context: &ControlContext,
    selected_bot_id: Option<Uuid>,
) -> ActionExecution {
    if context.decision.action != "start_bot" && context.decision.state != "running" {
        return ActionExecution::rejected(
            "start_bot",
            format!("Bot start is blocked: {}", context.decision.reason),
        );
    }
    let Some(bot) = select_bot(&context.bots, selected_bot_id, false) else {
        return ActionExecution::rejected("start_bot", "Create or link a bot before starting it.");
    };
    if is_running_bot(bot) {
        let mut execution = ActionExecution::accepted("start_bot", "Bot is already running.");
        execution.outcome = "noop".to_string();
        execution.applied = false;
        execution.bot_id = Some(bot.id);
        return execution;
    }

    let repo = BotRepository::new(state.db().pool().clone());
    if let Err(error) = repo.update_status(bot.id, user_id, "starting").await {
        return ActionExecution::failed(
            "start_bot",
            "Failed to mark bot as starting.",
            error.to_string(),
        );
    }
    match state
        .bot_manager()
        .start_bot(state.clone(), bot.id, user_id)
        .await
    {
        Ok(()) => {
            let _ = repo
                .insert_log(
                    bot.id,
                    None,
                    "info",
                    "Strategy control started bot",
                    json!({"script_id": context.script_uuid}),
                )
                .await;
            emit_bot_update(state, user_id, bot.id, "starting");
            let mut execution =
                ActionExecution::accepted("start_bot", "Started linked strategy bot.");
            execution.bot_id = Some(bot.id);
            execution
        }
        Err(error) => {
            let _ = repo.update_status(bot.id, user_id, "error").await;
            ActionExecution::failed(
                "start_bot",
                "Failed to start linked strategy bot.",
                error.to_string(),
            )
        }
    }
}

pub(super) async fn execute_stop_bot(
    state: &AppState,
    user_id: Uuid,
    context: &ControlContext,
    selected_bot_id: Option<Uuid>,
) -> ActionExecution {
    let Some(bot) = select_bot(&context.bots, selected_bot_id, true) else {
        return ActionExecution::rejected("stop_bot", "No linked running bot was found.");
    };
    if !is_running_bot(bot) && bot.status != "error" {
        let mut execution = ActionExecution::accepted("stop_bot", "Bot is already stopped.");
        execution.outcome = "noop".to_string();
        execution.applied = false;
        execution.bot_id = Some(bot.id);
        return execution;
    }

    let repo = BotRepository::new(state.db().pool().clone());
    if let Err(error) = repo.update_status(bot.id, user_id, "stopping").await {
        return ActionExecution::failed(
            "stop_bot",
            "Failed to mark bot as stopping.",
            error.to_string(),
        );
    }
    state.bot_manager().stop_bot(bot.id).await;
    match repo.update_status(bot.id, user_id, "stopped").await {
        Ok(()) => {
            let _ = repo
                .insert_log(
                    bot.id,
                    None,
                    "warn",
                    "Strategy control stopped bot",
                    json!({"script_id": context.script_uuid}),
                )
                .await;
            emit_bot_update(state, user_id, bot.id, "stopped");
            let mut execution =
                ActionExecution::accepted("stop_bot", "Stopped linked strategy bot.");
            execution.bot_id = Some(bot.id);
            execution
        }
        Err(error) => ActionExecution::failed(
            "stop_bot",
            "Failed to mark bot as stopped.",
            error.to_string(),
        ),
    }
}

#[derive(Debug, Clone)]
struct BotDraftScope {
    symbol: String,
    timeframe: String,
    inputs: serde_json::Value,
    source: &'static str,
    health_snapshot_id: Option<Uuid>,
    optimizer_run_id: Option<Uuid>,
}

fn default_bot_draft(context: &ControlContext) -> Option<BotDraftScope> {
    if let Some(health) = context.latest_health.as_ref() {
        if let Some(best_result) = health
            .best_result
            .as_ref()
            .and_then(|value| serde_json::from_value::<GridResultApi>(value.clone()).ok())
        {
            return Some(BotDraftScope {
                symbol: best_result.symbol,
                timeframe: best_result.timeframe,
                inputs: best_result.inputs,
                source: "health_best_result",
                health_snapshot_id: Some(health.id),
                optimizer_run_id: health.run_id,
            });
        }
        if let (Some(symbol), Some(timeframe)) = (health.symbols.first(), health.timeframes.first())
        {
            return Some(BotDraftScope {
                symbol: symbol.clone(),
                timeframe: timeframe.clone(),
                inputs: json!({}),
                source: "health_scope",
                health_snapshot_id: Some(health.id),
                optimizer_run_id: health.run_id,
            });
        }
    }
    context
        .latest_run
        .as_ref()
        .and_then(|run| serde_json::from_value::<GridOptimizeApiRequest>(run.request.clone()).ok())
        .and_then(|request| {
            Some(BotDraftScope {
                symbol: request.symbols.first()?.clone(),
                timeframe: request.timeframes.first()?.clone(),
                inputs: json!({}),
                source: "latest_run_request",
                health_snapshot_id: None,
                optimizer_run_id: context.latest_run.as_ref().map(|run| run.id),
            })
        })
}

fn select_bot(
    bots: &[BotRecord],
    selected_bot_id: Option<Uuid>,
    prefer_running: bool,
) -> Option<&BotRecord> {
    if let Some(bot_id) = selected_bot_id {
        return bots.iter().find(|bot| bot.id == bot_id);
    }
    if prefer_running {
        bots.iter().find(|bot| is_running_bot(bot))
    } else {
        bots.iter()
            .find(|bot| !is_running_bot(bot))
            .or_else(|| bots.first())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::compile_jobs::ScriptCompileStatus;
    use crate::handlers::control::types::StrategyControlDecision;
    use crate::repositories::optimizer_health_repo::OptimizerHealthSnapshotRecord;
    use crate::repositories::script_repo::{ScriptRecord, ScriptWithCode};
    use chrono::Utc;

    fn context_with_best_result() -> ControlContext {
        let script_id = Uuid::new_v4();
        let now = Utc::now();
        ControlContext {
            script_uuid: script_id,
            script: ScriptWithCode {
                script: ScriptRecord {
                    id: script_id,
                    owner_id: Uuid::new_v4(),
                    name: "Radar Bot".to_string(),
                    kind: "strategy".to_string(),
                    is_public: false,
                    current_version: 1,
                    created_at: now,
                    updated_at: now,
                },
                code: "strategy('x')".to_string(),
                version: 1,
            },
            compile_status: ScriptCompileStatus {
                job_id: "job".to_string(),
                script_id: script_id.to_string(),
                script_name: "Radar Bot".to_string(),
                version: 1,
                status: "completed".to_string(),
                stage: "done".to_string(),
                progress: Some(1.0),
                message: None,
                ir_id: None,
                ir_hash: None,
                error: None,
                cuda_ready: false,
                cuda_fast_ready: false,
                cuda_supported: Some(false),
                cuda_reason: None,
                cuda_fast_reason: None,
                artifacts: Vec::new(),
                created_at: now.timestamp_millis(),
                updated_at: now.timestamp_millis(),
                started_at: Some(now.timestamp_millis()),
                finished_at: Some(now.timestamp_millis()),
            },
            latest_run: None,
            latest_health: Some(OptimizerHealthSnapshotRecord {
                id: Uuid::new_v4(),
                user_id: Uuid::new_v4(),
                run_id: Some(Uuid::new_v4()),
                schedule_id: Some(Uuid::new_v4()),
                strategy_key: "script:test".to_string(),
                scope_key: "scope:test".to_string(),
                script_id: Some(script_id.to_string()),
                name: Some("health".to_string()),
                symbols: vec!["BTCUSDT".to_string()],
                timeframes: vec!["1h".to_string()],
                execution_mode: "cpu_adaptive".to_string(),
                sort_by: "sharpe".to_string(),
                top_k: 10,
                health_score: 0.82,
                raw_health_state: "enabled".to_string(),
                monitor_state: "enabled".to_string(),
                previous_monitor_state: None,
                state_changed: false,
                transition_reason: None,
                short_health: None,
                mid_health: None,
                long_health: None,
                weighted_window_score: None,
                stability_ratio: None,
                degradation_penalty: 0.0,
                fragility_penalty: 0.0,
                confidence_score: 0.9,
                performance_score: 0.8,
                stability_score: 0.8,
                execution_score: None,
                regime_score: None,
                regime_label: None,
                regime_confidence: None,
                best_result: Some(json!({
                    "symbol": "SOLUSDT",
                    "timeframe": "15m",
                    "inputs": { "fast": 8, "slow": 34 },
                    "net_profit": 120.0,
                    "total_return_pct": 18.5,
                    "num_trades": 42,
                    "win_rate": 0.61,
                    "max_drawdown_pct": 7.2,
                    "sharpe_ratio": 1.84,
                    "profit_factor": 2.1
                })),
                health: json!({}),
                adaptive_diagnostics: None,
                request_summary: json!({}),
                created_at: now,
            }),
            schedules: Vec::new(),
            policies: Vec::new(),
            bots: Vec::new(),
            actions: Vec::new(),
            decision: StrategyControlDecision {
                state: "ready".to_string(),
                action: "create_bot".to_string(),
                label: "Ready to connect".to_string(),
                reason: "ready".to_string(),
                blockers: Vec::new(),
                warnings: Vec::new(),
            },
        }
    }

    #[test]
    fn bot_draft_scope_prefers_health_best_result() {
        let context = context_with_best_result();

        let draft = default_bot_draft(&context).expect("draft scope");

        assert_eq!(draft.symbol, "SOLUSDT");
        assert_eq!(draft.timeframe, "15m");
        assert_eq!(draft.source, "health_best_result");
        assert_eq!(draft.inputs.get("fast"), Some(&json!(8)));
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
