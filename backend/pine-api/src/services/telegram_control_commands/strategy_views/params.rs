use chrono::{Duration, Utc};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::state::AppState;

use super::super::buttons::response_buttons;
use super::super::market_preferences::save_strategy_input_overrides;
use super::super::render_static_command;
use super::super::renderers::{
    render_strategy_param_edit_result, render_strategy_param_options_result,
    render_strategy_params_result,
};
use super::super::strategy_chart::execute_strategy_chart_command;
use super::super::types::{ParamAdjustDirection, TelegramControlCommandPreview};
use super::common::{
    load_param_context, load_strategy_status, missing_strategy_command, valid_script_id,
};
use super::input_schema::attach_strategy_input_schema;
use super::inputs::{
    adjust_input_overrides, select_input_override, set_exact_input_override,
    toggle_bool_input_override,
};

const PENDING_INPUT_TTL_MINUTES: i64 = 5;

pub(in crate::services::telegram_control_commands) async fn execute_strategy_params_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    script_id: Option<String>,
    symbol: Option<String>,
    timeframe: Option<String>,
    input_overrides: Option<Value>,
    bot_create: bool,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = valid_script_id(script_id) else {
        return Ok(missing_strategy_command("params"));
    };
    if let Some(overrides) = input_overrides.as_ref().filter(|value| value.is_object()) {
        save_strategy_input_overrides(state, user_id, chat_id, &script_id, overrides).await?;
    }
    let mut preview = execute_strategy_chart_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(script_id),
        symbol,
        timeframe,
        input_overrides,
    )
    .await?;
    let Some(ops) = preview.ops.clone() else {
        return Ok(preview);
    };
    attach_strategy_input_schema(state, &mut preview).await;
    if bot_create {
        preview.params["bot_create"] = json!(true);
    }
    preview.command = if bot_create {
        "bot_create_params".to_string()
    } else {
        "params".to_string()
    };
    preview.capability_id = Some("strategy.status".to_string());
    preview.reply_text = render_strategy_params_result(
        &ops,
        preview.params.get("symbol").and_then(Value::as_str),
        preview.params.get("timeframe").and_then(Value::as_str),
        preview.params.get("input_overrides"),
        preview.params.get("input_schema"),
        preview.params.get("backtest_summary"),
    );
    preview.buttons = response_buttons(&preview.command, &preview.params, &ops);
    Ok(preview)
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_param_adjust_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    param_index: usize,
    direction: ParamAdjustDirection,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let ctx = load_param_context(state, user_id, chat_id).await?;
    let ops = load_strategy_status(
        state,
        user_id,
        update_id,
        message_id,
        "params_adjust",
        ctx.script_id.clone(),
    )
    .await?;
    let input_overrides = adjust_input_overrides(
        &ops.result,
        ctx.input_overrides.as_ref(),
        ctx.input_schema.as_ref(),
        param_index,
        direction,
    );
    execute_strategy_params_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(ctx.script_id),
        ctx.symbol,
        ctx.timeframe,
        input_overrides,
        ctx.bot_create,
    )
    .await
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_param_toggle_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    param_index: usize,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let ctx = load_param_context(state, user_id, chat_id).await?;
    let ops = load_strategy_status(
        state,
        user_id,
        update_id,
        message_id,
        "params_toggle",
        ctx.script_id.clone(),
    )
    .await?;
    let input_overrides = toggle_bool_input_override(
        &ops.result,
        ctx.input_overrides.as_ref(),
        ctx.input_schema.as_ref(),
        param_index,
    );
    execute_strategy_params_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(ctx.script_id),
        ctx.symbol,
        ctx.timeframe,
        input_overrides,
        ctx.bot_create,
    )
    .await
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_param_edit_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    param_index: usize,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let ctx = load_param_context(state, user_id, chat_id).await?;
    let mut preview = execute_strategy_params_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(ctx.script_id),
        ctx.symbol,
        ctx.timeframe,
        ctx.input_overrides,
        ctx.bot_create,
    )
    .await?;
    let Some(ops) = preview.ops.clone() else {
        return Ok(preview);
    };
    preview.command = "params_edit".to_string();
    preview.params["param_index"] = json!(param_index);
    preview.params["pending_input"] = json!({
        "kind": "strategy_param_exact",
        "param_index": param_index,
        "expires_at": (Utc::now() + Duration::minutes(PENDING_INPUT_TTL_MINUTES)).to_rfc3339(),
    });
    preview.reply_text = render_strategy_param_edit_result(
        &ops,
        preview.params.get("symbol").and_then(Value::as_str),
        preview.params.get("timeframe").and_then(Value::as_str),
        preview.params.get("input_overrides"),
        preview.params.get("input_schema"),
        param_index,
    );
    preview.buttons.clear();
    preview.photo = None;
    Ok(preview)
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_param_options_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    param_index: usize,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let ctx = load_param_context(state, user_id, chat_id).await?;
    let mut preview = execute_strategy_params_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(ctx.script_id),
        ctx.symbol,
        ctx.timeframe,
        ctx.input_overrides,
        ctx.bot_create,
    )
    .await?;
    let Some(ops) = preview.ops.clone() else {
        return Ok(preview);
    };
    preview.command = "params_options".to_string();
    preview.params["param_index"] = json!(param_index);
    preview.reply_text = render_strategy_param_options_result(
        &ops,
        preview.params.get("symbol").and_then(Value::as_str),
        preview.params.get("timeframe").and_then(Value::as_str),
        preview.params.get("input_overrides"),
        preview.params.get("input_schema"),
        param_index,
    );
    preview.buttons = response_buttons("params_options", &preview.params, &ops);
    Ok(preview)
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_param_select_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    param_index: usize,
    option_index: usize,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let ctx = load_param_context(state, user_id, chat_id).await?;
    let ops = load_strategy_status(
        state,
        user_id,
        update_id,
        message_id,
        "params_select",
        ctx.script_id.clone(),
    )
    .await?;
    let input_overrides = select_input_override(
        &ops.result,
        ctx.input_overrides.as_ref(),
        ctx.input_schema.as_ref(),
        param_index,
        option_index,
    );
    execute_strategy_params_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(ctx.script_id),
        ctx.symbol,
        ctx.timeframe,
        input_overrides,
        ctx.bot_create,
    )
    .await
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_param_set_exact_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    param_index: usize,
    value: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let ctx = load_param_context(state, user_id, chat_id).await?;
    let ops = load_strategy_status(
        state,
        user_id,
        update_id,
        message_id,
        "params_exact",
        ctx.script_id.clone(),
    )
    .await?;
    let input_overrides = match set_exact_input_override(
        &ops.result,
        ctx.input_overrides.as_ref(),
        ctx.input_schema.as_ref(),
        param_index,
        value,
    ) {
        Ok(input_overrides) => input_overrides,
        Err(message) => {
            return Ok(render_static_command(
                "params",
                "invalid_params",
                Some("strategy.status"),
                json!({ "param_index": param_index }),
                message,
            ));
        }
    };
    execute_strategy_params_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(ctx.script_id),
        ctx.symbol,
        ctx.timeframe,
        input_overrides,
        ctx.bot_create,
    )
    .await
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_param_reset_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let ctx = load_param_context(state, user_id, chat_id).await?;
    let input_overrides = json!({});
    save_strategy_input_overrides(state, user_id, chat_id, &ctx.script_id, &input_overrides)
        .await?;
    execute_strategy_params_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(ctx.script_id),
        ctx.symbol,
        ctx.timeframe,
        Some(input_overrides),
        ctx.bot_create,
    )
    .await
}
