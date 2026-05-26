use serde_json::{json, Value};
use uuid::Uuid;

use crate::data::{normalize_binance_symbol, SymbolMarketStat};
use crate::error::ApiError;
use crate::services::ops::{self as ops_service, OpsExecuteRequest, OpsExecuteResponse};
use crate::state::AppState;

use super::buttons::response_buttons;
use super::helpers::{command_request_id, is_uuid, str_value};
use super::render_static_command;
use super::renderers::{
    render_strategy_explain_result, render_strategy_market_result,
    render_strategy_optimizer_result, render_strategy_params_result,
};
use super::strategy_chart::execute_strategy_chart_command;
use super::types::TelegramControlCommandPreview;

pub(super) async fn execute_strategy_params_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    script_id: Option<String>,
    symbol: Option<String>,
    timeframe: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = valid_script_id(script_id) else {
        return Ok(missing_strategy_command("params"));
    };
    let mut preview = execute_strategy_chart_command(
        state,
        user_id,
        update_id,
        message_id,
        Some(script_id),
        symbol,
        timeframe,
    )
    .await?;
    let Some(ops) = preview.ops.clone() else {
        return Ok(preview);
    };
    preview.command = "params".to_string();
    preview.capability_id = Some("strategy.status".to_string());
    preview.reply_text = render_strategy_params_result(
        &ops,
        preview.params.get("symbol").and_then(Value::as_str),
        preview.params.get("timeframe").and_then(Value::as_str),
    );
    preview.buttons = response_buttons("params", &preview.params, &ops);
    Ok(preview)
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
