use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::state::AppState;

use super::super::renderers::{
    render_strategy_explain_result, render_strategy_market_result, render_strategy_optimizer_result,
};
use super::super::types::TelegramControlCommandPreview;
use super::common::{
    load_market_stat, load_strategy_status, missing_strategy_command, script_id_from_ops,
    select_symbol, select_timeframe, strategy_view_preview, valid_script_id,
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

pub(in crate::services::telegram_control_commands) async fn execute_strategy_market_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    script_id: Option<String>,
    symbol: Option<String>,
    timeframe: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = valid_script_id(script_id) else {
        return Ok(missing_strategy_command("market"));
    };
    let ops =
        load_strategy_status(state, user_id, update_id, message_id, "market", script_id).await?;
    let selected_symbol = select_symbol(&ops.result, symbol);
    let selected_timeframe = select_timeframe(&ops.result, timeframe);
    let market_stat = match selected_symbol.as_deref() {
        Some(symbol) => load_market_stat(state, symbol).await.ok().flatten(),
        None => None,
    };
    let mut params = json!({ "script_id": script_id_from_ops(&ops) });
    if let Some(symbol) = selected_symbol.as_deref() {
        params["symbol"] = Value::String(symbol.to_string());
    }
    if let Some(timeframe) = selected_timeframe.as_deref() {
        params["timeframe"] = Value::String(timeframe.to_string());
    }
    strategy_view_preview(
        "market",
        &ops,
        params,
        render_strategy_market_result(
            &ops,
            selected_symbol.as_deref(),
            selected_timeframe.as_deref(),
            market_stat.as_ref(),
        ),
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
