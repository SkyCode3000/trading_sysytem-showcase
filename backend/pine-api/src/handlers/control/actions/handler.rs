use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};

use super::bot::{execute_create_bot, execute_start_bot, execute_stop_bot};
use super::compile::execute_compile;
use super::optimizer::{execute_rescan, execute_verify_exact};
use super::radar::execute_enable_radar;
use super::types::ActionExecution;
use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, ErrorResponse};
use crate::handlers::control::context::{
    action_summary, invalid_request, load_control_context, parse_uuid, snapshot_from_context,
};
use crate::handlers::control::types::{
    StrategyControlActionRequest, StrategyControlActionResponse,
};
use crate::repositories::strategy_control_action_repo::{
    NewStrategyControlAction, StrategyControlActionRepository,
};
use crate::services::query::{optional_trimmed, optional_trimmed_ascii_lowercase};
use crate::state::AppState;

pub async fn strategy_control_action(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(script_id): Path<String>,
    Json(body): Json<StrategyControlActionRequest>,
) -> Result<Json<StrategyControlActionResponse>, (StatusCode, Json<ErrorResponse>)> {
    execute_strategy_control_action(&state, auth.id, &script_id, body)
        .await
        .map(Json)
}

pub async fn execute_strategy_control_action(
    state: &AppState,
    user_id: uuid::Uuid,
    script_id: &str,
    body: StrategyControlActionRequest,
) -> Result<StrategyControlActionResponse, (StatusCode, Json<ErrorResponse>)> {
    let context = load_control_context(state, user_id, script_id).await?;
    let requested_action = optional_trimmed_ascii_lowercase(Some(
        body.action.as_deref().unwrap_or(&context.decision.action),
    ))
    .ok_or_else(|| invalid_request("Control action is required"))?;

    let selected_bot_id = match body
        .bot_id
        .as_deref()
        .and_then(|value| optional_trimmed(Some(value)))
    {
        Some(value) => Some(parse_uuid(value, "bot_id")?),
        None => None,
    };

    let execution = match requested_action.as_str() {
        "compile" => execute_compile(state, user_id, &context).await,
        "optimize" | "rescan" => execute_rescan(state, user_id, &context, &requested_action).await,
        "enable_radar" => execute_enable_radar(state, user_id, &context).await,
        "verify_exact" => execute_verify_exact(state, user_id, &context).await,
        "create_bot" => execute_create_bot(state, user_id, &context).await,
        "start_bot" => execute_start_bot(state, user_id, &context, selected_bot_id).await,
        "stop_bot" => execute_stop_bot(state, user_id, &context, selected_bot_id).await,
        "wait" | "monitor" => ActionExecution::rejected(
            &requested_action,
            "This control state is informational; no backend action is needed.",
        ),
        _ => return Err(invalid_request("Unsupported strategy control action")),
    };

    let action_repo = StrategyControlActionRepository::new(state.db().pool().clone());
    let record = action_repo
        .record(NewStrategyControlAction {
            user_id,
            script_id: context.script_uuid,
            action: execution.action,
            requested_action,
            outcome: execution.outcome,
            applied: execution.applied,
            reason: execution.reason,
            error: execution.error,
            decision_state: context.decision.state,
            decision_action: context.decision.action,
            bot_id: execution.bot_id,
            optimizer_run_id: execution.optimizer_run_id,
            schedule_id: execution.schedule_id,
            compile_job_id: execution.compile_job_id,
            metadata: execution.metadata,
        })
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let next_context = load_control_context(state, user_id, script_id).await?;
    Ok(StrategyControlActionResponse {
        action: action_summary(record),
        snapshot: snapshot_from_context(next_context),
    })
}
