use chrono::Utc;
use serde_json::json;
use uuid::Uuid;

use super::types::ActionExecution;
use crate::events::{AppEvent, AppEventPayload};
use crate::handlers::control::context::ControlContext;
use crate::handlers::control::decision::is_running_bot;
use crate::handlers::gpu::GridOptimizeApiRequest;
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

    let Some((symbol, timeframe)) = default_bot_scope(context) else {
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
            &symbol,
            &timeframe,
            "strategy",
            json!({
                "created_by": "strategy_control",
                "script_name": context.script.script.name,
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

fn default_bot_scope(context: &ControlContext) -> Option<(String, String)> {
    if let Some(health) = context.latest_health.as_ref() {
        if let (Some(symbol), Some(timeframe)) = (health.symbols.first(), health.timeframes.first())
        {
            return Some((symbol.clone(), timeframe.clone()));
        }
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
