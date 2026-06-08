use chrono::{Duration, Utc};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::data::normalize_binance_symbol;
use crate::error::ApiError;
use crate::repositories::telegram_control_context_repo::TelegramControlContextRepository;
use crate::runtime_provider::supported_timeframes_list;
use crate::services::query::optional_trimmed_owned;
use crate::services::telegram_control::ui_preferences::{
    load_ui_preferences, toggle_hints_preference, ui_preferences_payload,
};
use crate::state::AppState;

use super::super::buttons::{
    chart_symbols_for_params, chart_timeframes_for_params, response_buttons,
};
use super::super::execution_helpers::telegram_menu_photo;
use super::super::market_preferences::{
    apply_market_settings_from_storage, load_market_settings_params, save_market_settings,
};
use super::super::renderers::{
    render_strategy_chart_market_pairs_settings_result, render_strategy_chart_market_result,
    render_strategy_chart_market_settings_result,
    render_strategy_chart_market_timeframes_settings_result,
};
use super::super::types::{ParamAdjustDirection, TelegramControlCommandPreview};
use super::common::{
    load_strategy_status, missing_strategy_command, script_id_from_ops, select_symbol,
    select_timeframe, strategy_view_preview, valid_script_id,
};

const DEFAULT_MARKET_SYMBOLS: &[&str] = &[
    "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT",
];
const DEFAULT_MARKET_TIMEFRAMES: &[&str] = &["5m", "15m", "1h", "4h", "1d", "1w"];
const PENDING_INPUT_TTL_MINUTES: i64 = 5;

pub(in crate::services::telegram_control_commands) async fn execute_strategy_chart_market_command(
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
    apply_market_settings_from_storage(state, user_id, chat_id, &mut params).await?;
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

pub(in crate::services::telegram_control_commands) async fn execute_strategy_market_settings_command(
    state: &AppState,
    user_id: Uuid,
    _update_id: i64,
    chat_id: &str,
    _message_id: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut params = load_market_settings_params(state, user_id, chat_id).await?;
    let ui_preferences = load_ui_preferences(state, user_id, chat_id).await?;
    params["language"] = json!(ui_preferences.language.as_str());
    params[super::super::formatting::TELEGRAM_UI_KEY] = ui_preferences_payload(&ui_preferences);
    ensure_global_market_settings_lists(&mut params);
    Ok(settings_root_preview(params))
}

pub(in crate::services::telegram_control_commands) async fn execute_settings_hints_toggle_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut params = load_market_settings_params(state, user_id, chat_id).await?;
    let ui_preferences = toggle_hints_preference(state, user_id, chat_id).await?;
    params["language"] = json!(ui_preferences.language.as_str());
    params[super::super::formatting::TELEGRAM_UI_KEY] = ui_preferences_payload(&ui_preferences);
    ensure_global_market_settings_lists(&mut params);
    Ok(settings_root_preview(params))
}

fn settings_root_preview(params: Value) -> TelegramControlCommandPreview {
    let ops = settings_ops();
    TelegramControlCommandPreview {
        command: "chart_market_settings".to_string(),
        status: "succeeded".to_string(),
        capability_id: None,
        reply_text: render_strategy_chart_market_settings_result(&ops, &params),
        buttons: response_buttons("chart_market_settings", &params, &ops),
        params,
        photo: Some(telegram_menu_photo()),
        ops: None,
    }
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_market_symbol_add_prompt_command(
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
    preview.params["pending_input"] = pending_input("strategy_market_symbol_add");
    preview.reply_text =
        "Send one or more pairs separated by commas, for example: BTCUSDT, ETHUSDT".to_string();
    preview.buttons.clear();
    preview.photo = None;
    Ok(preview)
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_market_symbol_add_command(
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
    let requested = parse_market_list("symbols", value);
    if requested.is_empty() {
        preview.command = "chart_market_edit".to_string();
        preview.status = "invalid_params".to_string();
        preview.params["pending_input"] = pending_input("strategy_market_symbol_add");
        preview.reply_text =
            "Send at least one non-empty pair, for example: BTCUSDT, ETHUSDT".to_string();
        return Ok(preview);
    }
    let available = state
        .data_provider()
        .get_symbols()
        .await
        .map_err(ApiError::from)?;
    let missing = requested
        .iter()
        .filter(|symbol| !available.iter().any(|candidate| candidate == *symbol))
        .cloned()
        .collect::<Vec<_>>();
    if !missing.is_empty() {
        preview.command = "chart_market_edit".to_string();
        preview.status = "invalid_params".to_string();
        preview.params["pending_input"] = pending_input("strategy_market_symbol_add");
        let first_missing = missing.first().map(String::as_str).unwrap_or("");
        let candidates = symbol_candidates(&available, first_missing, 5);
        preview.reply_text = if candidates.is_empty() {
            format!(
                "Pair(s) {} were not found. Send another list.",
                missing.join(", ")
            )
        } else {
            format!(
                "Pair(s) {} were not found.\nClosest for {first_missing}: {}\n\nSend another list.",
                missing.join(", "),
                candidates.join(", ")
            )
        };
        return Ok(preview);
    }
    let mut symbols = string_array_from_params(&preview.params, "market_symbols");
    for symbol in requested {
        if !symbols.iter().any(|candidate| candidate == &symbol) {
            symbols.push(symbol);
        }
    }
    preview.params["market_symbols"] = json!(symbols);
    save_market_settings(state, user_id, chat_id, &preview.params).await?;
    render_market_list(&mut preview, "symbols");
    Ok(preview)
}

fn pending_input(kind: &str) -> Value {
    json!({
        "kind": kind,
        "expires_at": (Utc::now() + Duration::minutes(PENDING_INPUT_TTL_MINUTES)).to_rfc3339(),
    })
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_market_symbol_remove_command(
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
    save_market_settings(state, user_id, chat_id, &preview.params).await?;
    render_market_list(&mut preview, "symbols");
    Ok(preview)
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_market_symbol_select_command(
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
    let symbols = string_array_from_params(&preview.params, "market_symbols");
    let mut selected =
        market_context_array(state, user_id, chat_id, "market_symbols_selected").await?;
    if symbols.iter().any(|candidate| candidate == &symbol) {
        toggle_context_value(&mut selected, &symbol);
    }
    selected.retain(|value| symbols.iter().any(|symbol| symbol == value));
    preview.params["market_symbols_selected"] = json!(selected);
    render_market_list(&mut preview, "symbols");
    Ok(preview)
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_market_symbol_move_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    symbol: &str,
    direction: ParamAdjustDirection,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut preview =
        execute_strategy_market_settings_command(state, user_id, update_id, chat_id, message_id)
            .await?;
    let symbol = normalize_binance_symbol(symbol);
    let mut symbols = string_array_from_params(&preview.params, "market_symbols");
    if let Some(index) = symbols.iter().position(|candidate| candidate == &symbol) {
        match direction {
            ParamAdjustDirection::Decrease if index > 0 => symbols.swap(index, index - 1),
            ParamAdjustDirection::Increase if index + 1 < symbols.len() => {
                symbols.swap(index, index + 1)
            }
            _ => {}
        }
    }
    preview.params["market_symbols"] = json!(symbols);
    preview.params["market_symbols_selected"] =
        json!(market_context_array(state, user_id, chat_id, "market_symbols_selected").await?);
    save_market_settings(state, user_id, chat_id, &preview.params).await?;
    render_market_list(&mut preview, "symbols");
    Ok(preview)
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_market_symbol_delete_selected_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut preview =
        execute_strategy_market_settings_command(state, user_id, update_id, chat_id, message_id)
            .await?;
    let selected = market_context_array(state, user_id, chat_id, "market_symbols_selected").await?;
    if selected.is_empty() {
        render_market_list(&mut preview, "symbols");
        return Ok(preview);
    }
    let original = string_array_from_params(&preview.params, "market_symbols");
    let mut symbols = original
        .iter()
        .filter(|candidate| !selected.iter().any(|value| value == *candidate))
        .cloned()
        .collect::<Vec<_>>();
    if symbols.is_empty() {
        if let Some(first) = original.first() {
            symbols.push(first.clone());
        }
    }
    preview.params["market_symbols"] = json!(symbols);
    preview.params["market_symbols_selected"] = json!([]);
    save_market_settings(state, user_id, chat_id, &preview.params).await?;
    render_market_list(&mut preview, "symbols");
    Ok(preview)
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_market_timeframe_toggle_command(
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
    save_market_settings(state, user_id, chat_id, &preview.params).await?;
    render_market_list(&mut preview, "timeframes");
    Ok(preview)
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_market_list_edit_command(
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
    render_market_list(&mut preview, list);
    Ok(preview)
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_market_list_set_command(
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
    save_market_settings(state, user_id, chat_id, &preview.params).await?;
    render_market_list(&mut preview, list);
    Ok(preview)
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_market_list_reset_command(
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
    preview.params[key] = if list == "timeframes" {
        json!(default_market_timeframes())
    } else {
        json!(default_market_symbols())
    };
    save_market_settings(state, user_id, chat_id, &preview.params).await?;
    render_market_list(&mut preview, list);
    Ok(preview)
}

fn render_market_list(preview: &mut TelegramControlCommandPreview, list: &str) {
    ensure_global_market_settings_lists(&mut preview.params);
    let fallback_ops;
    let ops = if let Some(ops) = preview.ops.as_ref() {
        ops
    } else {
        fallback_ops = settings_ops();
        &fallback_ops
    };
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

fn parse_market_list(list: &str, value: &str) -> Vec<String> {
    let values = value
        .split([',', '\n', ';'])
        .filter_map(|value| {
            if list == "timeframes" {
                optional_trimmed_owned(Some(value))
            } else {
                let symbol = normalize_binance_symbol(value);
                (!symbol.is_empty()).then_some(symbol)
            }
        })
        .collect::<Vec<_>>();
    dedupe_strings(values)
}

fn ensure_market_settings_lists(
    params: &mut Value,
    response: &crate::services::ops::OpsExecuteResponse,
) {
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

fn ensure_global_market_settings_lists(params: &mut Value) {
    if params
        .get("market_symbols")
        .and_then(Value::as_array)
        .is_none_or(Vec::is_empty)
    {
        params["market_symbols"] = json!(default_market_symbols());
    }
    if params
        .get("market_timeframes")
        .and_then(Value::as_array)
        .is_none_or(Vec::is_empty)
    {
        params["market_timeframes"] = json!(default_market_timeframes());
    }
}

fn default_market_symbols() -> Vec<String> {
    DEFAULT_MARKET_SYMBOLS
        .iter()
        .map(|value| value.to_string())
        .collect()
}

fn default_market_timeframes() -> Vec<String> {
    DEFAULT_MARKET_TIMEFRAMES
        .iter()
        .map(|value| value.to_string())
        .collect()
}

fn string_array_from_params(params: &Value, key: &str) -> Vec<String> {
    params
        .get(key)
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .filter_map(Value::as_str)
        .filter_map(|value| optional_trimmed_owned(Some(value)))
        .collect()
}

async fn market_context_array(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
) -> Result<Vec<String>, ApiError> {
    let repo = TelegramControlContextRepository::new(state.db().pool().clone());
    let Some(context) = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Ok(Vec::new());
    };
    Ok(context
        .last_result_summary
        .pointer(&format!("/params/{key}"))
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .filter_map(Value::as_str)
        .map(ToOwned::to_owned)
        .collect())
}

fn toggle_context_value(values: &mut Vec<String>, value: &str) {
    let Some(value) = optional_trimmed_owned(Some(value)) else {
        return;
    };
    if let Some(index) = values.iter().position(|item| item == &value) {
        values.remove(index);
    } else {
        values.push(value);
    }
}

fn settings_ops() -> crate::services::ops::OpsExecuteResponse {
    crate::services::ops::OpsExecuteResponse {
        execution_id: String::new(),
        capability_id: "telegram.settings".to_string(),
        status: "succeeded".to_string(),
        result: json!({}),
    }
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
