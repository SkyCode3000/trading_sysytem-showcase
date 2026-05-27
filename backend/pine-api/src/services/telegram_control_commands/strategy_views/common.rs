use serde_json::{json, Value};
use uuid::Uuid;

use crate::data::{normalize_binance_symbol, SymbolMarketStat};
use crate::error::ApiError;
use crate::repositories::telegram_control_context_repo::TelegramControlContextRepository;
use crate::services::ops::{self as ops_service, OpsExecuteRequest, OpsExecuteResponse};
use crate::state::AppState;

use super::super::buttons::response_buttons;
use super::super::helpers::{command_request_id, is_uuid, str_value};
use super::super::render_static_command;
use super::super::types::TelegramControlCommandPreview;

pub(in crate::services::telegram_control_commands) struct ParamContext {
    pub script_id: String,
    pub symbol: Option<String>,
    pub timeframe: Option<String>,
    pub input_overrides: Option<Value>,
    pub input_schema: Option<Value>,
}

pub(in crate::services::telegram_control_commands) async fn load_strategy_status(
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

pub(in crate::services::telegram_control_commands) fn valid_script_id(
    script_id: Option<String>,
) -> Option<String> {
    script_id.filter(|value| is_uuid(value))
}

pub(in crate::services::telegram_control_commands) fn missing_strategy_command(
    command: &str,
) -> TelegramControlCommandPreview {
    render_static_command(
        command,
        "missing_params",
        Some("strategy.status"),
        json!({}),
        format!("Command /{command} needs a strategy id. Open /strategies first, then use the buttons under a strategy card."),
    )
}

pub(in crate::services::telegram_control_commands) fn strategy_view_preview(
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

pub(in crate::services::telegram_control_commands) async fn load_market_stat(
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

pub(in crate::services::telegram_control_commands) fn script_id_from_ops(
    ops: &OpsExecuteResponse,
) -> String {
    ops.result
        .get("script")
        .and_then(|value| str_value(value.get("id")))
        .unwrap_or("-")
        .to_string()
}

pub(in crate::services::telegram_control_commands) fn select_symbol(
    result: &Value,
    requested: Option<String>,
) -> Option<String> {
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

pub(in crate::services::telegram_control_commands) fn select_timeframe(
    result: &Value,
    requested: Option<String>,
) -> Option<String> {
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

pub(in crate::services::telegram_control_commands) async fn load_param_context(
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

pub(in crate::services::telegram_control_commands) async fn apply_market_settings_from_context(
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
