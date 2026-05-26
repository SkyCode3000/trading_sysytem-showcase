use serde_json::{json, Value};
use uuid::Uuid;

use crate::data::{normalize_binance_symbol, SymbolMarketStat};
use crate::error::ApiError;
use crate::repositories::telegram_control_context_repo::TelegramControlContextRepository;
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
use super::types::{ParamAdjustDirection, TelegramControlCommandPreview};

pub(super) async fn execute_strategy_params_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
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
    preview.command = "params".to_string();
    preview.capability_id = Some("strategy.status".to_string());
    preview.reply_text = render_strategy_params_result(
        &ops,
        preview.params.get("symbol").and_then(Value::as_str),
        preview.params.get("timeframe").and_then(Value::as_str),
        preview.params.get("input_overrides"),
    );
    preview.buttons = response_buttons("params", &preview.params, &ops);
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
    let context = TelegramControlContextRepository::new(state.db().pool().clone())
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let Some(context) = context else {
        return Ok(missing_strategy_command("params"));
    };
    let params = context
        .last_result_summary
        .get("params")
        .and_then(Value::as_object);
    let context_script_id = context.last_strategy_id.map(|id| id.to_string());
    let script_id = params
        .and_then(|value| value.get("script_id"))
        .and_then(|value| str_value(Some(value)))
        .or(context_script_id.as_deref())
        .map(ToOwned::to_owned);
    let symbol = params
        .and_then(|value| value.get("symbol"))
        .and_then(|value| str_value(Some(value)))
        .map(ToOwned::to_owned);
    let timeframe = params
        .and_then(|value| value.get("timeframe"))
        .and_then(|value| str_value(Some(value)))
        .map(ToOwned::to_owned);
    let existing_overrides = params
        .and_then(|value| value.get("input_overrides"))
        .cloned();
    let Some(script_id) = valid_script_id(script_id) else {
        return Ok(missing_strategy_command("params"));
    };

    let ops = load_strategy_status(
        state,
        user_id,
        update_id,
        message_id,
        "params_adjust",
        script_id.clone(),
    )
    .await?;
    let input_overrides = adjust_input_overrides(
        &ops.result,
        existing_overrides.as_ref(),
        param_index,
        direction,
    );
    execute_strategy_params_command(
        state,
        user_id,
        update_id,
        message_id,
        Some(script_id),
        symbol,
        timeframe,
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

fn adjust_input_overrides(
    result: &Value,
    existing: Option<&Value>,
    param_index: usize,
    direction: ParamAdjustDirection,
) -> Option<Value> {
    let grid = result
        .pointer("/passport/evidence/parameter_grid")
        .and_then(Value::as_array)?;
    let param = grid.get(param_index)?;
    let id = str_value(param.get("id"))?;
    let mut inputs = current_input_map(result, existing);
    let current = inputs.get(id);
    let adjusted = adjusted_input_value(param, current, direction)?;
    inputs.insert(id.to_string(), adjusted);
    Some(Value::Object(inputs))
}

fn current_input_map(result: &Value, existing: Option<&Value>) -> serde_json::Map<String, Value> {
    if let Some(object) = existing.and_then(Value::as_object) {
        return object.clone();
    }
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
    inputs
}

fn adjusted_input_value(
    param: &Value,
    current: Option<&Value>,
    direction: ParamAdjustDirection,
) -> Option<Value> {
    let kind = str_value(param.get("kind")).unwrap_or("");
    if matches!(kind, "bool" | "boolean") {
        return Some(Value::Bool(
            !current.and_then(Value::as_bool).unwrap_or(false),
        ));
    }

    let current = current
        .and_then(Value::as_f64)
        .or_else(|| param.get("default").and_then(Value::as_f64))
        .or_else(|| param.get("min").and_then(Value::as_f64))
        .unwrap_or_default();
    let min = param.get("min").and_then(Value::as_f64);
    let max = param.get("max").and_then(Value::as_f64);
    let step = param
        .get("step")
        .and_then(Value::as_f64)
        .filter(|value| *value > 0.0)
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
    if matches!(kind, "integer" | "int") {
        Some(json!(next.round() as i64))
    } else {
        serde_json::Number::from_f64(next).map(Value::Number)
    }
}
