use serde_json::json;
use uuid::Uuid;

use crate::error::ApiError;
use crate::state::AppState;

use super::super::renderers::{render_strategy_explain_result, render_strategy_optimizer_result};
use super::super::types::TelegramControlCommandPreview;
use super::common::{
    load_strategy_status, missing_strategy_command, script_id_from_ops, strategy_view_preview,
    valid_script_id,
};

pub(in crate::services::telegram_control_commands) async fn execute_strategy_optimizer_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    script_id: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = valid_script_id(script_id) else {
        return Ok(missing_strategy_command("optimizer"));
    };
    let ops = load_strategy_status(
        state,
        user_id,
        update_id,
        message_id,
        "optimizer",
        script_id,
    )
    .await?;
    strategy_view_preview(
        "optimizer",
        &ops,
        json!({ "script_id": script_id_from_ops(&ops) }),
        render_strategy_optimizer_result(&ops),
    )
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_explain_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    script_id: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = valid_script_id(script_id) else {
        return Ok(missing_strategy_command("explain"));
    };
    let ops =
        load_strategy_status(state, user_id, update_id, message_id, "explain", script_id).await?;
    strategy_view_preview(
        "explain",
        &ops,
        json!({ "script_id": script_id_from_ops(&ops) }),
        render_strategy_explain_result(&ops),
    )
}
