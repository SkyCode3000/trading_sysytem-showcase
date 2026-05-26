use serde_json::{json, Value};
use uuid::Uuid;

use crate::data::normalize_binance_symbol;
use crate::delivery::DeliveryPhoto;
use crate::error::ApiError;
use crate::services::chart_snapshots;
use crate::services::ops::{self as ops_service, OpsExecuteRequest};
use crate::state::AppState;

use super::buttons::response_buttons;
use super::helpers::{command_request_id, is_uuid, str_value};
use super::renderers::render_strategy_chart_result;
use super::types::TelegramControlCommandPreview;

const CHART_BAR_LIMIT: u32 = 180;

pub(super) async fn execute_strategy_chart_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    script_id: Option<String>,
    symbol: Option<String>,
    timeframe: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = script_id.filter(|value| is_uuid(value)) else {
        return Ok(static_chart_command(
            "missing_params",
            json!({}),
            "Command 'chart' needs a strategy script_id. Use: /chart <script_id> [symbol] [timeframe]",
        ));
    };

    let ops = ops_service::execute(
        state,
        user_id,
        OpsExecuteRequest {
            capability_id: "strategy.status".to_string(),
            surface: Some("telegram".to_string()),
            request_id: Some(command_request_id(update_id, message_id, "chart")),
            confirmation_token: None,
            confirmation_chat_id: None,
            params: json!({ "script_id": script_id }),
        },
    )
    .await?;

    let selected = resolve_strategy_chart_market(&ops.result, symbol, timeframe);
    let mut params = json!({ "script_id": selected.script_id });
    if let Some(symbol) = selected.symbol.as_deref() {
        params["symbol"] = Value::String(symbol.to_string());
    }
    if let Some(timeframe) = selected.timeframe.as_deref() {
        params["timeframe"] = Value::String(timeframe.to_string());
    }

    let mut bars_count = 0usize;
    let mut render_error = None;
    let mut photo = None;
    if let (Some(symbol), Some(timeframe)) =
        (selected.symbol.as_deref(), selected.timeframe.as_deref())
    {
        match state
            .data_provider()
            .get_ohlcv(symbol, timeframe, None, None, Some(CHART_BAR_LIMIT))
            .await
        {
            Ok(bars) if !bars.is_empty() => {
                bars_count = bars.len();
                match chart_snapshots::render_market_chart_base64(symbol, timeframe, &bars).await {
                    Ok(bytes_base64) => {
                        photo = Some(DeliveryPhoto {
                            bytes_base64,
                            filename: format!(
                                "stratix-chart-{}-{}.png",
                                symbol.to_ascii_lowercase(),
                                timeframe.to_ascii_lowercase()
                            ),
                        });
                    }
                    Err(error) => {
                        render_error = Some(error.message);
                    }
                }
            }
            Ok(_) => {
                render_error = Some("No OHLCV bars were returned for this market.".to_string());
            }
            Err(error) => {
                render_error = Some(error.to_string());
            }
        }
    }

    let reply_text = render_strategy_chart_result(
        &ops,
        selected.symbol.as_deref(),
        selected.timeframe.as_deref(),
        bars_count,
        render_error.as_deref(),
    );
    let buttons = response_buttons("chart", &params, &ops);
    Ok(TelegramControlCommandPreview {
        command: "chart".to_string(),
        status: ops.status.clone(),
        capability_id: Some("strategy.status".to_string()),
        params,
        reply_text,
        buttons,
        photo,
        ops: Some(ops),
    })
}

#[derive(Debug)]
struct StrategyChartMarketSelection {
    script_id: String,
    symbol: Option<String>,
    timeframe: Option<String>,
}

fn resolve_strategy_chart_market(
    result: &Value,
    requested_symbol: Option<String>,
    requested_timeframe: Option<String>,
) -> StrategyChartMarketSelection {
    let script_id = result
        .get("script")
        .and_then(|value| str_value(value.get("id")))
        .unwrap_or("-")
        .to_string();
    let symbols = strategy_chart_symbols(result);
    let timeframes = strategy_chart_timeframes(result);
    let symbol = requested_symbol
        .map(|value| normalize_binance_symbol(&value))
        .filter(|value| !value.is_empty())
        .or_else(|| symbols.first().cloned());
    let timeframe = requested_timeframe
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .or_else(|| timeframes.first().cloned());

    StrategyChartMarketSelection {
        script_id,
        symbol,
        timeframe,
    }
}

fn strategy_chart_symbols(result: &Value) -> Vec<String> {
    let mut values = Vec::new();
    push_string_array(
        &mut values,
        result.pointer("/passport/evidence/symbols"),
        normalize_binance_symbol,
    );
    push_string_array(
        &mut values,
        result.pointer("/latest_optimizer_run/request/symbols"),
        normalize_binance_symbol,
    );
    if let Some(symbol) = result
        .pointer("/opportunity_radar/best_opportunity/symbol")
        .and_then(Value::as_str)
        .map(normalize_binance_symbol)
        .filter(|value| !value.is_empty())
    {
        values.push(symbol);
    }
    if let Some(bots) = result.get("bots").and_then(Value::as_array) {
        for bot in bots {
            if let Some(symbol) = str_value(bot.get("symbol"))
                .map(normalize_binance_symbol)
                .filter(|value| !value.is_empty())
            {
                values.push(symbol);
            }
        }
    }
    dedupe_keep_order(values)
}

fn strategy_chart_timeframes(result: &Value) -> Vec<String> {
    let mut values = Vec::new();
    push_string_array(
        &mut values,
        result.pointer("/passport/evidence/timeframes"),
        |value| value.trim().to_string(),
    );
    push_string_array(
        &mut values,
        result.pointer("/latest_optimizer_run/request/timeframes"),
        |value| value.trim().to_string(),
    );
    if let Some(timeframe) = result
        .pointer("/opportunity_radar/best_opportunity/timeframe")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        values.push(timeframe.to_string());
    }
    if let Some(bots) = result.get("bots").and_then(Value::as_array) {
        for bot in bots {
            if let Some(timeframe) = str_value(bot.get("timeframe"))
                .map(str::trim)
                .filter(|value| !value.is_empty())
            {
                values.push(timeframe.to_string());
            }
        }
    }
    dedupe_keep_order(values)
}

fn push_string_array<F>(target: &mut Vec<String>, value: Option<&Value>, normalize: F)
where
    F: Fn(&str) -> String,
{
    if let Some(items) = value.and_then(Value::as_array) {
        target.extend(
            items
                .iter()
                .filter_map(Value::as_str)
                .map(normalize)
                .filter(|value| !value.is_empty()),
        );
    }
}

fn dedupe_keep_order(values: Vec<String>) -> Vec<String> {
    let mut result = Vec::new();
    for value in values {
        if !result.iter().any(|item| item == &value) {
            result.push(value);
        }
    }
    result
}

fn static_chart_command(
    status: impl Into<String>,
    params: Value,
    reply_text: impl Into<String>,
) -> TelegramControlCommandPreview {
    TelegramControlCommandPreview {
        command: "chart".to_string(),
        status: status.into(),
        capability_id: Some("strategy.status".to_string()),
        params,
        reply_text: reply_text.into(),
        buttons: Vec::new(),
        photo: None,
        ops: None,
    }
}
