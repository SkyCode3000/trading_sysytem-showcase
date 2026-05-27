use serde_json::{json, Value};
use uuid::Uuid;

use crate::data::{normalize_binance_symbol, SymbolMarketStat};
use crate::error::ApiError;
use crate::repositories::telegram_control_context_repo::TelegramControlContextRepository;
use crate::services::ops::{self as ops_service, OpsExecuteRequest, OpsExecuteResponse};
use crate::state::AppState;

use crate::runtime_provider::supported_timeframes_list;

use super::buttons::{chart_symbols_for_params, chart_timeframes_for_params, response_buttons};
use super::helpers::{command_request_id, is_uuid, merged_strategy_params, str_value};
use super::render_static_command;
use super::renderers::{
    render_strategy_chart_market_pairs_settings_result, render_strategy_chart_market_result,
    render_strategy_chart_market_settings_result,
    render_strategy_chart_market_timeframes_settings_result, render_strategy_explain_result,
    render_strategy_market_result, render_strategy_optimizer_result,
    render_strategy_param_edit_result, render_strategy_param_options_result,
    render_strategy_params_result,
};
use super::strategy_chart::execute_strategy_chart_command;
use super::types::{ParamAdjustDirection, TelegramControlCommandPreview};

pub(super) async fn execute_strategy_params_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    script_id: Option<String>,
    symbol: Option<String>,
    timeframe: Option<String>,
    input_overrides: Option<Value>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = valid_script_id(script_id) else {
        return Ok(missing_strategy_command("params"));
    };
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
    preview.command = "params".to_string();
    preview.capability_id = Some("strategy.status".to_string());
    preview.reply_text = render_strategy_params_result(
        &ops,
        preview.params.get("symbol").and_then(Value::as_str),
        preview.params.get("timeframe").and_then(Value::as_str),
        preview.params.get("input_overrides"),
        preview.params.get("input_schema"),
        preview.params.get("backtest_summary"),
    );
    preview.buttons = response_buttons("params", &preview.params, &ops);
    Ok(preview)
}

pub(super) async fn execute_strategy_chart_market_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    script_id: Option<String>,
    symbol: Option<String>,
    timeframe: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = valid_script_id(script_id) else {
        return Ok(missing_strategy_command("chart_market"));
    };
    let ops = load_strategy_status(
        state,
        user_id,
        update_id,
        message_id,
        "chart_market",
        script_id,
    )
    .await?;
    let selected_symbol = select_symbol(&ops.result, symbol);
    let selected_timeframe = select_timeframe(&ops.result, timeframe);
    let mut params = json!({ "script_id": script_id_from_ops(&ops) });
    if let Some(symbol) = selected_symbol.as_deref() {
        params["symbol"] = Value::String(symbol.to_string());
    }
    if let Some(timeframe) = selected_timeframe.as_deref() {
        params["timeframe"] = Value::String(timeframe.to_string());
    }
    apply_market_settings_from_context(state, user_id, chat_id, &mut params).await?;
    strategy_view_preview(
        "chart_market",
        &ops,
        params,
        render_strategy_chart_market_result(
            &ops,
            selected_symbol.as_deref(),
            selected_timeframe.as_deref(),
        ),
    )
}

pub(super) async fn execute_strategy_market_settings_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let ctx = load_param_context(state, user_id, chat_id).await?;
    let mut preview = execute_strategy_chart_market_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(ctx.script_id),
        ctx.symbol,
        ctx.timeframe,
    )
    .await?;
    let Some(ops) = preview.ops.as_ref() else {
        return Ok(preview);
    };
    ensure_market_settings_lists(&mut preview.params, ops);
    preview.command = "chart_market_settings".to_string();
    preview.reply_text = render_strategy_chart_market_settings_result(ops, &preview.params);
    preview.buttons = response_buttons("chart_market_settings", &preview.params, ops);
    Ok(preview)
}

pub(super) async fn execute_strategy_market_symbol_add_prompt_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut preview =
        execute_strategy_market_settings_command(state, user_id, update_id, chat_id, message_id)
            .await?;
    preview.command = "chart_market_edit".to_string();
    preview.params["pending_input"] = json!({ "kind": "strategy_market_symbol_add" });
    preview.reply_text = "Send one pair to add, for example: BTCUSDT".to_string();
    if let Some(ops) = preview.ops.as_ref() {
        preview.buttons = response_buttons("chart_market_pairs", &preview.params, ops);
    }
    Ok(preview)
}

pub(super) async fn execute_strategy_market_symbol_add_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    value: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut preview =
        execute_strategy_market_settings_command(state, user_id, update_id, chat_id, message_id)
            .await?;
    let symbol = normalize_binance_symbol(value);
    if symbol.is_empty() {
        preview.command = "chart_market_edit".to_string();
        preview.status = "invalid_params".to_string();
        preview.params["pending_input"] = json!({ "kind": "strategy_market_symbol_add" });
        preview.reply_text = "Send a non-empty pair, for example: BTCUSDT".to_string();
        return Ok(preview);
    }
    let available = state
        .data_provider()
        .get_symbols()
        .await
        .map_err(ApiError::from)?;
    if !available.iter().any(|candidate| candidate == &symbol) {
        preview.command = "chart_market_edit".to_string();
        preview.status = "invalid_params".to_string();
        preview.params["pending_input"] = json!({ "kind": "strategy_market_symbol_add" });
        let candidates = symbol_candidates(&available, &symbol, 5);
        preview.reply_text = if candidates.is_empty() {
            format!("Pair {symbol} was not found. Send another pair.")
        } else {
            format!(
                "Pair {symbol} was not found.\nClosest: {}\n\nSend another pair.",
                candidates.join(", ")
            )
        };
        return Ok(preview);
    }
    let mut symbols = string_array_from_params(&preview.params, "market_symbols");
    if !symbols.iter().any(|candidate| candidate == &symbol) {
        symbols.push(symbol);
    }
    preview.params["market_symbols"] = json!(symbols);
    if let Some(ops) = preview.ops.as_ref() {
        preview.command = "chart_market_pairs".to_string();
        preview.reply_text =
            render_strategy_chart_market_pairs_settings_result(ops, &preview.params);
        preview.buttons = response_buttons("chart_market_pairs", &preview.params, ops);
    }
    Ok(preview)
}

pub(super) async fn execute_strategy_market_symbol_remove_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    symbol: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut preview =
        execute_strategy_market_settings_command(state, user_id, update_id, chat_id, message_id)
            .await?;
    let symbol = normalize_binance_symbol(symbol);
    let symbols = string_array_from_params(&preview.params, "market_symbols")
        .into_iter()
        .filter(|candidate| candidate != &symbol)
        .collect::<Vec<_>>();
    preview.params["market_symbols"] = json!(symbols);
    if let Some(ops) = preview.ops.as_ref() {
        preview.command = "chart_market_pairs".to_string();
        preview.reply_text =
            render_strategy_chart_market_pairs_settings_result(ops, &preview.params);
        preview.buttons = response_buttons("chart_market_pairs", &preview.params, ops);
    }
    Ok(preview)
}

pub(super) async fn execute_strategy_market_timeframe_toggle_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    timeframe: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut preview =
        execute_strategy_market_settings_command(state, user_id, update_id, chat_id, message_id)
            .await?;
    let supported = supported_timeframes_list();
    if !supported.iter().any(|candidate| candidate == timeframe) {
        preview.status = "invalid_params".to_string();
        preview.reply_text = "Unsupported timeframe.".to_string();
        return Ok(preview);
    }
    let mut timeframes = string_array_from_params(&preview.params, "market_timeframes");
    if timeframes.iter().any(|candidate| candidate == timeframe) {
        if timeframes.len() > 1 {
            timeframes.retain(|candidate| candidate != timeframe);
        }
    } else {
        timeframes.push(timeframe.to_string());
        timeframes.sort_by_key(|value| {
            supported
                .iter()
                .position(|candidate| candidate == value)
                .unwrap_or(usize::MAX)
        });
    }
    preview.params["market_timeframes"] = json!(timeframes);
    if let Some(ops) = preview.ops.as_ref() {
        preview.command = "chart_market_timeframes".to_string();
        preview.reply_text =
            render_strategy_chart_market_timeframes_settings_result(ops, &preview.params);
        preview.buttons = response_buttons("chart_market_timeframes", &preview.params, ops);
    }
    Ok(preview)
}

pub(super) async fn execute_strategy_market_list_edit_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    list: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut preview =
        execute_strategy_market_settings_command(state, user_id, update_id, chat_id, message_id)
            .await?;
    if let Some(ops) = preview.ops.as_ref() {
        if list == "timeframes" {
            preview.command = "chart_market_timeframes".to_string();
            preview.reply_text =
                render_strategy_chart_market_timeframes_settings_result(ops, &preview.params);
            preview.buttons = response_buttons("chart_market_timeframes", &preview.params, ops);
        } else {
            preview.command = "chart_market_pairs".to_string();
            preview.reply_text =
                render_strategy_chart_market_pairs_settings_result(ops, &preview.params);
            preview.buttons = response_buttons("chart_market_pairs", &preview.params, ops);
        }
    }
    Ok(preview)
}

pub(super) async fn execute_strategy_market_list_set_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    list: &str,
    value: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut preview =
        execute_strategy_market_settings_command(state, user_id, update_id, chat_id, message_id)
            .await?;
    let items = parse_market_list(list, value);
    if items.is_empty() {
        preview.command = "chart_market_edit".to_string();
        preview.status = "invalid_params".to_string();
        preview.reply_text = "Send at least one value separated by commas.".to_string();
        return Ok(preview);
    }
    let key = if list == "timeframes" {
        "market_timeframes"
    } else {
        "market_symbols"
    };
    preview.params[key] = json!(items);
    if let Some(ops) = preview.ops.as_ref() {
        if list == "timeframes" {
            preview.command = "chart_market_timeframes".to_string();
            preview.reply_text =
                render_strategy_chart_market_timeframes_settings_result(ops, &preview.params);
            preview.buttons = response_buttons("chart_market_timeframes", &preview.params, ops);
        } else {
            preview.command = "chart_market_pairs".to_string();
            preview.reply_text =
                render_strategy_chart_market_pairs_settings_result(ops, &preview.params);
            preview.buttons = response_buttons("chart_market_pairs", &preview.params, ops);
        }
    }
    Ok(preview)
}

pub(super) async fn execute_strategy_market_list_reset_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    list: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut preview =
        execute_strategy_market_settings_command(state, user_id, update_id, chat_id, message_id)
            .await?;
    let key = if list == "timeframes" {
        "market_timeframes"
    } else {
        "market_symbols"
    };
    preview.params[key] = json!([]);
    if let Some(ops) = preview.ops.as_ref() {
        if list == "timeframes" {
            preview.command = "chart_market_timeframes".to_string();
            preview.reply_text =
                render_strategy_chart_market_timeframes_settings_result(ops, &preview.params);
            preview.buttons = response_buttons("chart_market_timeframes", &preview.params, ops);
        } else {
            preview.command = "chart_market_pairs".to_string();
            preview.reply_text =
                render_strategy_chart_market_pairs_settings_result(ops, &preview.params);
            preview.buttons = response_buttons("chart_market_pairs", &preview.params, ops);
        }
    }
    Ok(preview)
}

pub(super) async fn execute_strategy_param_adjust_command(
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
    )
    .await
}

pub(super) async fn execute_strategy_param_toggle_command(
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
    )
    .await
}

pub(super) async fn execute_strategy_param_edit_command(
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
    });
    preview.reply_text = render_strategy_param_edit_result(
        &ops,
        preview.params.get("symbol").and_then(Value::as_str),
        preview.params.get("timeframe").and_then(Value::as_str),
        preview.params.get("input_overrides"),
        preview.params.get("input_schema"),
        param_index,
    );
    preview.buttons = response_buttons("params", &preview.params, &ops);
    Ok(preview)
}

pub(super) async fn execute_strategy_param_options_command(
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

pub(super) async fn execute_strategy_param_select_command(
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
    )
    .await
}

pub(super) async fn execute_strategy_param_set_exact_command(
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
    )
    .await
}

pub(super) async fn execute_strategy_optimizer_command(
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

pub(super) async fn execute_strategy_market_command(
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

pub(super) async fn execute_strategy_explain_command(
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

async fn load_strategy_status(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    command: &str,
    script_id: String,
) -> Result<OpsExecuteResponse, ApiError> {
    ops_service::execute(
        state,
        user_id,
        OpsExecuteRequest {
            capability_id: "strategy.status".to_string(),
            surface: Some("telegram".to_string()),
            request_id: Some(command_request_id(update_id, message_id, command)),
            confirmation_token: None,
            confirmation_chat_id: None,
            params: json!({ "script_id": script_id }),
        },
    )
    .await
}

fn valid_script_id(script_id: Option<String>) -> Option<String> {
    script_id.filter(|value| is_uuid(value))
}

fn missing_strategy_command(command: &str) -> TelegramControlCommandPreview {
    render_static_command(
        command,
        "missing_params",
        Some("strategy.status"),
        json!({}),
        format!("Command /{command} needs a strategy id. Open /strategies first, then use the buttons under a strategy card."),
    )
}

fn strategy_view_preview(
    command: &str,
    ops: &OpsExecuteResponse,
    params: Value,
    reply_text: String,
) -> Result<TelegramControlCommandPreview, ApiError> {
    Ok(TelegramControlCommandPreview {
        command: command.to_string(),
        status: ops.status.clone(),
        capability_id: Some("strategy.status".to_string()),
        params: params.clone(),
        reply_text,
        buttons: response_buttons(command, &params, ops),
        photo: None,
        ops: Some(ops.clone()),
    })
}

async fn load_market_stat(
    state: &AppState,
    symbol: &str,
) -> Result<Option<SymbolMarketStat>, ApiError> {
    let symbol = normalize_binance_symbol(symbol);
    let stats = state
        .data_provider()
        .get_symbol_market_stats()
        .await
        .map_err(ApiError::from)?;
    Ok(stats.into_iter().find(|item| item.symbol == symbol))
}

fn script_id_from_ops(ops: &OpsExecuteResponse) -> String {
    ops.result
        .get("script")
        .and_then(|value| str_value(value.get("id")))
        .unwrap_or("-")
        .to_string()
}

fn select_symbol(result: &Value, requested: Option<String>) -> Option<String> {
    requested
        .map(|value| normalize_binance_symbol(&value))
        .filter(|value| !value.is_empty())
        .or_else(|| {
            first_string(result.pointer("/passport/evidence/symbols")).map(normalize_binance_symbol)
        })
        .or_else(|| {
            first_string(result.pointer("/latest_optimizer_run/request/symbols"))
                .map(normalize_binance_symbol)
        })
        .or_else(|| {
            result
                .pointer("/opportunity_radar/best_opportunity/symbol")
                .and_then(Value::as_str)
                .map(normalize_binance_symbol)
        })
}

fn select_timeframe(result: &Value, requested: Option<String>) -> Option<String> {
    requested
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .or_else(|| {
            first_string(result.pointer("/passport/evidence/timeframes")).map(ToOwned::to_owned)
        })
        .or_else(|| {
            first_string(result.pointer("/latest_optimizer_run/request/timeframes"))
                .map(ToOwned::to_owned)
        })
        .or_else(|| {
            result
                .pointer("/opportunity_radar/best_opportunity/timeframe")
                .and_then(Value::as_str)
                .map(ToOwned::to_owned)
        })
}

fn first_string(value: Option<&Value>) -> Option<&str> {
    value?
        .as_array()?
        .iter()
        .filter_map(Value::as_str)
        .map(str::trim)
        .find(|value| !value.is_empty())
}

struct ParamContext {
    script_id: String,
    symbol: Option<String>,
    timeframe: Option<String>,
    input_overrides: Option<Value>,
    input_schema: Option<Value>,
}

async fn load_param_context(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<ParamContext, ApiError> {
    let context = TelegramControlContextRepository::new(state.db().pool().clone())
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::invalid_request("Open strategy params first."))?;
    let params = context
        .last_result_summary
        .get("params")
        .and_then(Value::as_object);
    let context_script_id = context.last_strategy_id.map(|id| id.to_string());
    let script_id = params
        .and_then(|value| value.get("script_id"))
        .and_then(|value| str_value(Some(value)))
        .or(context_script_id.as_deref())
        .map(ToOwned::to_owned)
        .filter(|value| is_uuid(value))
        .ok_or_else(|| ApiError::invalid_request("Open strategy params first."))?;
    let symbol = params
        .and_then(|value| value.get("symbol"))
        .and_then(|value| str_value(Some(value)))
        .map(ToOwned::to_owned);
    let timeframe = params
        .and_then(|value| value.get("timeframe"))
        .and_then(|value| str_value(Some(value)))
        .map(ToOwned::to_owned);
    let input_overrides = params
        .and_then(|value| value.get("input_overrides"))
        .cloned();
    let input_schema = params.and_then(|value| value.get("input_schema")).cloned();
    Ok(ParamContext {
        script_id,
        symbol,
        timeframe,
        input_overrides,
        input_schema,
    })
}

async fn apply_market_settings_from_context(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    params: &mut Value,
) -> Result<(), ApiError> {
    let context = TelegramControlContextRepository::new(state.db().pool().clone())
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let Some(context) = context else {
        return Ok(());
    };
    let stored_params = context
        .last_result_summary
        .get("params")
        .and_then(Value::as_object);
    for key in ["market_symbols", "market_timeframes"] {
        if params.get(key).is_some() {
            continue;
        }
        if let Some(value) = stored_params.and_then(|object| object.get(key)).cloned() {
            params[key] = value;
        }
    }
    Ok(())
}

fn parse_market_list(list: &str, value: &str) -> Vec<String> {
    let values = value
        .split([',', '\n', ';'])
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| {
            if list == "timeframes" {
                value.to_string()
            } else {
                normalize_binance_symbol(value)
            }
        })
        .filter(|value| !value.is_empty())
        .collect::<Vec<_>>();
    dedupe_strings(values)
}

fn ensure_market_settings_lists(params: &mut Value, response: &OpsExecuteResponse) {
    if params
        .get("market_symbols")
        .and_then(Value::as_array)
        .is_none_or(Vec::is_empty)
    {
        params["market_symbols"] = json!(chart_symbols_for_params(params, response)
            .into_iter()
            .take(12)
            .collect::<Vec<_>>());
    }
    if params
        .get("market_timeframes")
        .and_then(Value::as_array)
        .is_none_or(Vec::is_empty)
    {
        params["market_timeframes"] = json!(chart_timeframes_for_params(params, response));
    }
}

fn string_array_from_params(params: &Value, key: &str) -> Vec<String> {
    params
        .get(key)
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .filter_map(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
        .collect()
}

fn symbol_candidates(available: &[String], symbol: &str, limit: usize) -> Vec<String> {
    let mut values = available
        .iter()
        .filter(|candidate| candidate.starts_with(symbol) || candidate.contains(symbol))
        .take(limit)
        .cloned()
        .collect::<Vec<_>>();
    if values.is_empty() {
        let prefix = symbol.chars().take(3).collect::<String>();
        values = available
            .iter()
            .filter(|candidate| candidate.starts_with(&prefix))
            .take(limit)
            .cloned()
            .collect();
    }
    values
}

fn dedupe_strings(values: Vec<String>) -> Vec<String> {
    let mut result = Vec::new();
    for value in values {
        if !result.iter().any(|item| item == &value) {
            result.push(value);
        }
    }
    result
}

fn adjust_input_overrides(
    result: &Value,
    existing: Option<&Value>,
    input_schema: Option<&Value>,
    param_index: usize,
    direction: ParamAdjustDirection,
) -> Option<Value> {
    let params = merged_strategy_params(result, input_schema);
    let param = params.get(param_index)?;
    let id = str_value(param.get("id"))?;
    let mut inputs = current_input_map(result, existing, input_schema);
    let current = inputs.get(id);
    let adjusted = adjusted_input_value(param, schema_param(input_schema, id), current, direction)?;
    inputs.insert(id.to_string(), adjusted);
    Some(Value::Object(inputs))
}

fn toggle_bool_input_override(
    result: &Value,
    existing: Option<&Value>,
    input_schema: Option<&Value>,
    param_index: usize,
) -> Option<Value> {
    let params = merged_strategy_params(result, input_schema);
    let param = params.get(param_index)?;
    let id = str_value(param.get("id"))?;
    let schema = schema_param(input_schema, id);
    let kind = param_kind(param, schema);
    if !matches!(kind.as_str(), "bool" | "boolean") {
        return None;
    }
    let mut inputs = current_input_map(result, existing, input_schema);
    let current = inputs
        .get(id)
        .and_then(Value::as_bool)
        .or_else(|| param.get("default").and_then(Value::as_bool))
        .or_else(|| {
            schema
                .and_then(|value| value.get("default"))
                .and_then(Value::as_bool)
        })
        .unwrap_or(false);
    inputs.insert(id.to_string(), Value::Bool(!current));
    Some(Value::Object(inputs))
}

fn select_input_override(
    result: &Value,
    existing: Option<&Value>,
    input_schema: Option<&Value>,
    param_index: usize,
    option_index: usize,
) -> Option<Value> {
    let params = merged_strategy_params(result, input_schema);
    let param = params.get(param_index)?;
    let id = str_value(param.get("id"))?;
    let options = param_options(param, schema_param(input_schema, id))?;
    let option = options.get(option_index)?;
    let mut inputs = current_input_map(result, existing, input_schema);
    inputs.insert(id.to_string(), option_value(option));
    Some(Value::Object(inputs))
}

fn set_exact_input_override(
    result: &Value,
    existing: Option<&Value>,
    input_schema: Option<&Value>,
    param_index: usize,
    raw_value: &str,
) -> Result<Option<Value>, String> {
    let params = merged_strategy_params(result, input_schema);
    if params.is_empty() {
        return Err("No editable parameter grid is stored for this strategy yet.".to_string());
    }
    let param = params
        .get(param_index)
        .ok_or_else(|| "This parameter is unavailable. Open Params again.".to_string())?;
    let id = str_value(param.get("id"))
        .ok_or_else(|| "This parameter has no stable input id.".to_string())?;
    let value = parse_exact_input_value(param, schema_param(input_schema, id), raw_value)?;
    let mut inputs = current_input_map(result, existing, input_schema);
    inputs.insert(id.to_string(), value);
    Ok(Some(Value::Object(inputs)))
}

fn parse_exact_input_value(
    param: &Value,
    schema_param: Option<&Value>,
    raw_value: &str,
) -> Result<Value, String> {
    let raw_value = raw_value.trim();
    if raw_value.is_empty() {
        return Err("Send a non-empty value for this parameter.".to_string());
    }
    let kind = param_kind(param, schema_param);
    if let Some(options) = param_options(param, schema_param) {
        if !options.is_empty() {
            return parse_select_value(&options, raw_value);
        }
    }
    if matches!(kind.as_str(), "bool" | "boolean") {
        return parse_bool_value(raw_value);
    }
    if is_numeric_param(param, schema_param, &kind) {
        return parse_numeric_value(param, schema_param, &kind, raw_value);
    }
    Ok(json!(raw_value))
}

fn parse_select_value(options: &[Value], raw_value: &str) -> Result<Value, String> {
    for option in options {
        let label = option_label(option);
        if label.eq_ignore_ascii_case(raw_value) {
            return Ok(option_value(option));
        }
    }
    let choices = options
        .iter()
        .take(8)
        .map(option_label)
        .collect::<Vec<_>>()
        .join(", ");
    Err(format!("Choose one of the available values: {choices}"))
}

fn parse_bool_value(raw_value: &str) -> Result<Value, String> {
    match raw_value.to_ascii_lowercase().as_str() {
        "true" | "1" | "yes" | "y" | "on" => Ok(Value::Bool(true)),
        "false" | "0" | "no" | "n" | "off" => Ok(Value::Bool(false)),
        _ => Err("Send true/false, yes/no, on/off, or 1/0.".to_string()),
    }
}

fn is_numeric_param(param: &Value, schema_param: Option<&Value>, kind: &str) -> bool {
    matches!(kind, "numeric" | "number" | "float" | "integer" | "int")
        || param.get("min").and_then(Value::as_f64).is_some()
        || param.get("max").and_then(Value::as_f64).is_some()
        || param.get("step").and_then(Value::as_f64).is_some()
        || schema_param
            .and_then(|value| value.get("min"))
            .and_then(Value::as_f64)
            .is_some()
        || schema_param
            .and_then(|value| value.get("max"))
            .and_then(Value::as_f64)
            .is_some()
        || schema_param
            .and_then(|value| value.get("step"))
            .and_then(Value::as_f64)
            .is_some()
}

fn parse_numeric_value(
    param: &Value,
    schema_param: Option<&Value>,
    kind: &str,
    raw_value: &str,
) -> Result<Value, String> {
    let value = raw_value
        .replace(',', ".")
        .parse::<f64>()
        .map_err(|_| "Send a numeric value, for example 12.5.".to_string())?;
    if !value.is_finite() {
        return Err("Send a finite numeric value.".to_string());
    }
    if let Some(min) = param_bound(param, schema_param, "min") {
        if value < min {
            return Err(format!("Value is below the minimum: {min}."));
        }
    }
    if let Some(max) = param_bound(param, schema_param, "max") {
        if value > max {
            return Err(format!("Value is above the maximum: {max}."));
        }
    }
    if matches!(kind, "integer" | "int") {
        if value.fract().abs() > f64::EPSILON {
            return Err("Send an integer value for this parameter.".to_string());
        }
        return Ok(json!(value as i64));
    }
    serde_json::Number::from_f64(value)
        .map(Value::Number)
        .ok_or_else(|| "Send a valid numeric value.".to_string())
}

fn option_value(option: &Value) -> Value {
    match option {
        Value::String(value) => json!(value),
        Value::Object(object) => object
            .get("value")
            .cloned()
            .unwrap_or_else(|| option.clone()),
        _ => option.clone(),
    }
}

fn option_label(option: &Value) -> String {
    match option {
        Value::String(value) => value.clone(),
        Value::Number(value) => value.to_string(),
        Value::Bool(value) => value.to_string(),
        Value::Object(object) => object
            .get("label")
            .or_else(|| object.get("name"))
            .or_else(|| object.get("value"))
            .and_then(|value| str_value(Some(value)))
            .map(ToOwned::to_owned)
            .unwrap_or_else(|| option.to_string()),
        Value::Null => "-".to_string(),
        other => other.to_string(),
    }
}

fn current_input_map(
    result: &Value,
    existing: Option<&Value>,
    input_schema: Option<&Value>,
) -> serde_json::Map<String, Value> {
    let mut inputs = serde_json::Map::new();
    if let Some(best_inputs) = result
        .pointer("/opportunity_radar/best_opportunity/inputs")
        .and_then(Value::as_array)
    {
        for input in best_inputs {
            let Some(id) = str_value(input.get("id")) else {
                continue;
            };
            if let Some(value) = input.get("value").filter(|value| !value.is_null()) {
                inputs.insert(id.to_string(), value.clone());
            }
        }
    }
    if let Some(schema) = input_schema.and_then(Value::as_array) {
        for input in schema {
            let Some(id) = str_value(input.get("id")) else {
                continue;
            };
            if inputs.contains_key(id) {
                continue;
            }
            if let Some(default) = input.get("default").filter(|value| !value.is_null()) {
                inputs.insert(id.to_string(), default.clone());
            }
        }
    }
    if let Some(object) = existing.and_then(Value::as_object) {
        for (id, value) in object {
            if !value.is_null() {
                inputs.insert(id.clone(), value.clone());
            }
        }
    }
    inputs
}

fn adjusted_input_value(
    param: &Value,
    schema_param: Option<&Value>,
    current: Option<&Value>,
    direction: ParamAdjustDirection,
) -> Option<Value> {
    let kind = param_kind(param, schema_param);
    if matches!(kind.as_str(), "bool" | "boolean") {
        return Some(Value::Bool(match direction {
            ParamAdjustDirection::Decrease => false,
            ParamAdjustDirection::Increase => true,
        }));
    }
    if let Some(options) = param_options(param, schema_param).filter(|items| !items.is_empty()) {
        return adjusted_select_input_value(&options, current, direction);
    }

    let current = current
        .and_then(value_as_f64)
        .or_else(|| param.get("default").and_then(Value::as_f64))
        .or_else(|| {
            schema_param
                .and_then(|value| value.get("default"))
                .and_then(value_as_f64)
        })
        .or_else(|| param_bound(param, schema_param, "min"))
        .unwrap_or_default();
    let min = param_bound(param, schema_param, "min");
    let max = param_bound(param, schema_param, "max");
    let step = param
        .get("step")
        .and_then(Value::as_f64)
        .filter(|value| *value > 0.0)
        .or_else(|| {
            schema_param
                .and_then(|value| value.get("step"))
                .and_then(Value::as_f64)
                .filter(|value| *value > 0.0)
        })
        .or_else(|| {
            let points = param.get("points").and_then(Value::as_f64)?;
            let (Some(min), Some(max)) = (min, max) else {
                return None;
            };
            (points > 1.0).then_some((max - min).abs() / (points - 1.0))
        })
        .unwrap_or(1.0);
    let delta = match direction {
        ParamAdjustDirection::Decrease => -step,
        ParamAdjustDirection::Increase => step,
    };
    let mut next = current + delta;
    if let Some(min) = min {
        next = next.max(min);
    }
    if let Some(max) = max {
        next = next.min(max);
    }
    if matches!(kind.as_str(), "integer" | "int") {
        Some(json!(next.round() as i64))
    } else {
        next = round_to_step_precision(next, step);
        serde_json::Number::from_f64(next).map(Value::Number)
    }
}

fn adjusted_select_input_value(
    options: &[Value],
    current: Option<&Value>,
    direction: ParamAdjustDirection,
) -> Option<Value> {
    if options.is_empty() {
        return None;
    }
    let current_index = current
        .and_then(|value| {
            options
                .iter()
                .position(|option| input_values_match(value, &option_value(option)))
        })
        .unwrap_or_else(|| match direction {
            ParamAdjustDirection::Decrease => 0,
            ParamAdjustDirection::Increase => options.len().saturating_sub(1),
        });
    let next_index = match direction {
        ParamAdjustDirection::Decrease => current_index
            .checked_sub(1)
            .unwrap_or_else(|| options.len().saturating_sub(1)),
        ParamAdjustDirection::Increase => (current_index + 1) % options.len(),
    };
    options.get(next_index).map(option_value)
}

fn input_values_match(left: &Value, right: &Value) -> bool {
    left == right || option_label(left).eq_ignore_ascii_case(&option_label(right))
}

fn round_to_step_precision(value: f64, step: f64) -> f64 {
    if !value.is_finite() || !step.is_finite() || step <= 0.0 {
        return value;
    }
    let decimals = step_decimal_places(step).min(12);
    let factor = 10_f64.powi(decimals as i32);
    (value * factor).round() / factor
}

fn step_decimal_places(step: f64) -> u32 {
    let formatted = format!("{step:.12}");
    formatted
        .trim_end_matches('0')
        .split_once('.')
        .map(|(_, fraction)| fraction.len() as u32)
        .unwrap_or_default()
}

async fn attach_strategy_input_schema(
    state: &AppState,
    preview: &mut TelegramControlCommandPreview,
) {
    let Some(script_id) = preview.params.get("script_id").and_then(Value::as_str) else {
        return;
    };
    let Ok(script_uuid) = Uuid::parse_str(script_id) else {
        return;
    };

    if let Some(schema) = saved_strategy_input_schema(state, script_uuid).await {
        preview.params["input_schema"] = schema;
        return;
    }
    if let Some(schema) = cached_strategy_input_schema(state, script_uuid).await {
        preview.params["input_schema"] = schema;
    }
}

async fn saved_strategy_input_schema(state: &AppState, script_id: Uuid) -> Option<Value> {
    state
        .script_repo()
        .get_current_inputs_schema(script_id)
        .await
        .ok()
        .flatten()
        .and_then(normalize_input_schema)
}

async fn cached_strategy_input_schema(state: &AppState, script_id: Uuid) -> Option<Value> {
    let ir_id = if let Some(ir_id) = state
        .compile_jobs()
        .get(script_id)
        .await
        .and_then(|status| status.ir_id)
    {
        ir_id
    } else {
        latest_persisted_ir_id(state, script_id).await?
    };
    let program = state.get_ir(&ir_id).await?;
    let inputs = program
        .inputs
        .iter()
        .map(|input| {
            json!({
                "id": input.id,
                "title": input.title,
                "type": format!("{:?}", input.param_type).to_ascii_lowercase(),
                "input_kind": format!("{:?}", input.param_type).to_ascii_lowercase(),
                "default": input.default_value,
                "min": input.min,
                "max": input.max,
                "step": input.step,
                "options": input.options,
            })
        })
        .collect::<Vec<_>>();
    (!inputs.is_empty()).then(|| Value::Array(inputs))
}

async fn latest_persisted_ir_id(state: &AppState, script_id: Uuid) -> Option<String> {
    sqlx::query_scalar::<_, Option<String>>(
        r#"
        SELECT last_ir_id
        FROM script_engine_status
        WHERE script_id = $1
          AND last_status = 'completed'
          AND last_ir_id IS NOT NULL
        LIMIT 1
        "#,
    )
    .bind(script_id)
    .fetch_optional(state.db().pool())
    .await
    .ok()
    .flatten()
    .flatten()
}

fn normalize_input_schema(value: Value) -> Option<Value> {
    match value {
        Value::Array(items) if !items.is_empty() => Some(Value::Array(items)),
        Value::Object(mut object) => object
            .remove("inputs")
            .or_else(|| object.remove("inputs_schema"))
            .and_then(normalize_input_schema),
        _ => None,
    }
}

fn schema_param<'a>(input_schema: Option<&'a Value>, id: &str) -> Option<&'a Value> {
    input_schema
        .and_then(Value::as_array)?
        .iter()
        .find(|input| str_value(input.get("id")) == Some(id))
}

fn param_kind(param: &Value, schema_param: Option<&Value>) -> String {
    str_value(param.get("kind"))
        .or_else(|| schema_param.and_then(|value| str_value(value.get("input_kind"))))
        .or_else(|| schema_param.and_then(|value| str_value(value.get("type"))))
        .unwrap_or("")
        .to_ascii_lowercase()
}

fn param_bound(param: &Value, schema_param: Option<&Value>, key: &str) -> Option<f64> {
    param.get(key).and_then(Value::as_f64).or_else(|| {
        schema_param
            .and_then(|value| value.get(key))
            .and_then(Value::as_f64)
    })
}

fn param_options(param: &Value, schema_param: Option<&Value>) -> Option<Vec<Value>> {
    param
        .get("options")
        .and_then(Value::as_array)
        .filter(|items| !items.is_empty())
        .cloned()
        .or_else(|| {
            schema_param
                .and_then(|value| value.get("options"))
                .and_then(Value::as_array)
                .filter(|items| !items.is_empty())
                .cloned()
        })
}

fn value_as_f64(value: &Value) -> Option<f64> {
    value
        .as_f64()
        .or_else(|| value.as_str()?.trim().replace(',', ".").parse::<f64>().ok())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn select_adjustment_cycles_through_options() {
        let param = json!({
            "id": "bindingMode",
            "kind": "select",
            "options": ["low", "high", "open", "close", "hl2", "oc2", "ohlc4", "hlc3"]
        });
        let current = json!("hl2");
        assert_eq!(
            adjusted_input_value(&param, None, Some(&current), ParamAdjustDirection::Increase),
            Some(json!("oc2"))
        );
        assert_eq!(
            adjusted_input_value(&param, None, Some(&current), ParamAdjustDirection::Decrease),
            Some(json!("close"))
        );

        let first = json!("low");
        assert_eq!(
            adjusted_input_value(&param, None, Some(&first), ParamAdjustDirection::Decrease),
            Some(json!("hlc3"))
        );
        let last = json!("hlc3");
        assert_eq!(
            adjusted_input_value(&param, None, Some(&last), ParamAdjustDirection::Increase),
            Some(json!("low"))
        );
    }

    #[test]
    fn bool_toggle_flips_current_value() {
        let result = json!({
            "passport": {
                "evidence": {
                    "parameter_grid": []
                }
            }
        });
        let input_schema = json!([
            { "id": "isShort", "title": "Short Mode", "type": "bool", "input_kind": "bool", "default": false }
        ]);
        let first = toggle_bool_input_override(&result, None, Some(&input_schema), 0)
            .expect("toggle override");
        assert_eq!(first["isShort"], json!(true));

        let second = toggle_bool_input_override(&result, Some(&first), Some(&input_schema), 0)
            .expect("toggle override");
        assert_eq!(second["isShort"], json!(false));
    }

    #[test]
    fn numeric_adjustment_rounds_to_step_precision() {
        let param = json!({
            "id": "percentEnter",
            "kind": "float",
            "min": 0.0,
            "max": 25.0,
            "step": 0.1
        });
        let current = json!(1.2);
        assert_eq!(
            adjusted_input_value(&param, None, Some(&current), ParamAdjustDirection::Decrease),
            Some(json!(1.1))
        );
        assert_eq!(
            adjusted_input_value(&param, None, Some(&current), ParamAdjustDirection::Increase),
            Some(json!(1.3))
        );
    }
}
