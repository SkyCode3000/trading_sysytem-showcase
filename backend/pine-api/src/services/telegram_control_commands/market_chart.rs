use pine_runtime::interpreter::Bar;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::data::normalize_binance_symbol;
use crate::delivery::DeliveryPhoto;
use crate::error::ApiError;
use crate::services::chart_snapshots;
use crate::services::ops::{self as ops_service, OpsExecuteRequest};
use crate::services::query::optional_trimmed_owned;
use crate::services::telegram_control::ui_preferences::{
    load_ui_preferences, ui_preferences_payload,
};
use crate::state::AppState;

use super::buttons::response_buttons;
use super::formatting::{attach_telegram_ui, TELEGRAM_UI_KEY};
use super::helpers::command_request_id;
use super::market_preferences::load_market_settings_params;
use super::renderers::render_market_chart_result;
use super::strategy_chart::{cache_chart_theme_preview, current_market_snapshot};
use super::types::TelegramControlCommandPreview;

const DEFAULT_MARKET_SYMBOL: &str = "BTCUSDT";
const DEFAULT_MARKET_TIMEFRAME: &str = "1h";
const DEFAULT_MARKET_LIMIT: i64 = 500;

pub(super) async fn execute_market_chart_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    symbol: Option<String>,
    timeframe: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let telegram_ui = ui_preferences_payload(&preferences);
    let mut params = load_market_settings_params(state, user_id, chat_id).await?;
    let symbol = select_market_symbol(&params, symbol);
    let timeframe = select_market_timeframe(&params, timeframe);
    params["symbol"] = json!(symbol.clone());
    params["timeframe"] = json!(timeframe.clone());
    params["limit"] = json!(DEFAULT_MARKET_LIMIT);
    params[TELEGRAM_UI_KEY] = telegram_ui.clone();

    let mut ops = ops_service::execute(
        state,
        user_id,
        OpsExecuteRequest {
            capability_id: "chart.render_symbol".to_string(),
            surface: Some("telegram".to_string()),
            request_id: Some(command_request_id(update_id, message_id, "market_chart")),
            confirmation_token: None,
            confirmation_chat_id: Some(chat_id.to_string()),
            params: json!({
                "symbol": symbol,
                "timeframe": timeframe,
                "limit": DEFAULT_MARKET_LIMIT
            }),
        },
    )
    .await?;
    if let Some(current_market) = current_market_snapshot(state, &symbol).await {
        ops.result["current_market"] = current_market;
    }
    attach_telegram_ui(&mut ops.result, telegram_ui.clone());
    params[TELEGRAM_UI_KEY] = telegram_ui;

    let photo = market_chart_photo(state, user_id, chat_id, &ops.result).await;
    let reply_text = render_market_chart_result(&ops);
    let buttons = response_buttons("market_chart", &params, &ops);
    Ok(TelegramControlCommandPreview {
        command: "market_chart".to_string(),
        status: ops.status.clone(),
        capability_id: Some("chart.render_symbol".to_string()),
        params,
        reply_text,
        buttons,
        photo,
        ops: Some(ops),
    })
}

async fn market_chart_photo(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    result: &Value,
) -> Option<DeliveryPhoto> {
    let symbol = result
        .get("symbol")
        .and_then(Value::as_str)
        .unwrap_or(DEFAULT_MARKET_SYMBOL);
    let timeframe = result
        .get("timeframe")
        .and_then(Value::as_str)
        .unwrap_or(DEFAULT_MARKET_TIMEFRAME);
    let preferences = load_ui_preferences(state, user_id, chat_id).await.ok()?;
    let bars = bars_from_result(result);
    let bytes_base64 = if bars.is_empty() {
        let payload = result.pointer("/chart/payload")?.clone();
        chart_snapshots::render_chart_payload_base64(payload)
            .await
            .ok()?
    } else {
        chart_snapshots::render_market_chart_base64_with_theme(
            symbol,
            timeframe,
            &bars,
            preferences.chart_theme.render_theme_id(),
        )
        .await
        .ok()?
    };
    cache_chart_theme_preview(
        state,
        user_id,
        chat_id,
        preferences.chart_theme,
        &bytes_base64,
    )
    .await;
    Some(DeliveryPhoto {
        bytes_base64,
        filename: format!(
            "stratix-market-chart-{}-{}.png",
            symbol.to_ascii_lowercase(),
            timeframe.to_ascii_lowercase()
        ),
    })
}

fn bars_from_result(result: &Value) -> Vec<Bar> {
    result
        .pointer("/chart/payload/bars")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .filter_map(bar_from_value)
        .collect()
}

fn bar_from_value(value: &Value) -> Option<Bar> {
    Some(Bar {
        time: value.get("time")?.as_i64()?,
        open: value.get("open")?.as_f64()?,
        high: value.get("high")?.as_f64()?,
        low: value.get("low")?.as_f64()?,
        close: value.get("close")?.as_f64()?,
        close_time: value.get("close_time").and_then(Value::as_i64),
        volume: value.get("volume").and_then(Value::as_f64).unwrap_or(0.0),
    })
}

fn select_market_symbol(params: &Value, requested: Option<String>) -> String {
    requested
        .as_deref()
        .and_then(normalized_market_symbol)
        .or_else(|| {
            first_setting_value(params, "market_symbols")
                .as_deref()
                .and_then(normalized_market_symbol)
        })
        .unwrap_or_else(|| DEFAULT_MARKET_SYMBOL.to_string())
}

fn select_market_timeframe(params: &Value, requested: Option<String>) -> String {
    requested
        .as_deref()
        .and_then(|value| optional_trimmed_owned(Some(value)))
        .or_else(|| first_setting_value(params, "market_timeframes"))
        .unwrap_or_else(|| DEFAULT_MARKET_TIMEFRAME.to_string())
}

fn first_setting_value(params: &Value, key: &str) -> Option<String> {
    params
        .get(key)
        .and_then(Value::as_array)?
        .iter()
        .filter_map(Value::as_str)
        .find_map(|value| optional_trimmed_owned(Some(value)))
}

fn normalized_market_symbol(value: &str) -> Option<String> {
    let symbol = normalize_binance_symbol(value);
    (!symbol.is_empty()).then_some(symbol)
}
