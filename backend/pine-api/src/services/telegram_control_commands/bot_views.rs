use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::delivery::DeliveryPhoto;
use crate::error::ApiError;
use crate::repositories::bot_repo::{BotFillRecord, BotOrderRecord, BotRepository};
use crate::services::chart_snapshots;
use crate::services::ops::{self as ops_service, OpsExecuteRequest, OpsExecuteResponse};
use crate::state::AppState;

use super::buttons::response_buttons;
use super::helpers::{command_request_id, is_uuid, str_value};
use super::renderers::{
    render_bot_chart_result, render_bot_details_result, render_bot_trades_result,
};
use super::strategy_chart::{chart_range_label, render_strategy_visual_chart, CHART_BAR_LIMIT};
use super::types::TelegramControlCommandPreview;

const BOT_EXECUTION_HISTORY_LIMIT: i64 = 100_000;
const BOT_FILL_PAGE_SIZE: usize = 4;

pub(super) async fn execute_bot_chart_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    bot_id: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(bot_id) = bot_id.filter(|value| is_uuid(value)) else {
        return Ok(static_bot_command(
            "bot_chart",
            "missing_params",
            "Command 'bot_chart' needs a bot_id.",
        ));
    };
    let context = load_bot_context(state, user_id, update_id, message_id, &bot_id).await?;
    let bot = &context.ops.result["bot"];
    let symbol = str_value(bot.get("symbol")).unwrap_or("-");
    let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
    let overlays = bot_overlays(bot, &context.orders, &context.fills);

    let mut photo = None;
    let mut range_label = None;
    let mut render_error = None;
    match state
        .data_provider()
        .get_ohlcv(symbol, timeframe, None, None, Some(CHART_BAR_LIMIT))
        .await
    {
        Ok(bars) if !bars.is_empty() => {
            range_label = chart_range_label(&bars);
            let rendered = match str_value(bot.get("script_id")) {
                Some(script_id) if is_uuid(script_id) => {
                    let input_overrides = bot.pointer("/config/inputs").cloned();
                    render_strategy_visual_chart(
                        state,
                        user_id,
                        script_id,
                        symbol,
                        timeframe,
                        &bars,
                        &context.ops.result,
                        input_overrides,
                        Some(overlays.clone()),
                    )
                    .await
                }
                _ => chart_snapshots::render_market_bot_chart_base64(
                    symbol,
                    timeframe,
                    &bars,
                    overlays.clone(),
                )
                .await
                .map(|bytes_base64| super::strategy_chart::StrategyChartRender {
                    bytes_base64,
                    backtest_summary: None,
                    result: Value::Null,
                    script_metadata: json!({ "overlay": true }),
                }),
            };
            match rendered {
                Ok(rendered) => {
                    photo = Some(DeliveryPhoto {
                        bytes_base64: rendered.bytes_base64,
                        filename: format!(
                            "stratix-bot-{}-{}.png",
                            symbol.to_ascii_lowercase(),
                            timeframe.to_ascii_lowercase()
                        ),
                    });
                }
                Err(error) => {
                    render_error = Some(error.message);
                    if let Ok(bytes_base64) = chart_snapshots::render_market_bot_chart_base64(
                        symbol, timeframe, &bars, overlays,
                    )
                    .await
                    {
                        photo = Some(DeliveryPhoto {
                            bytes_base64,
                            filename: format!(
                                "stratix-bot-{}-{}.png",
                                symbol.to_ascii_lowercase(),
                                timeframe.to_ascii_lowercase()
                            ),
                        });
                    }
                }
            }
        }
        Ok(_) => {
            render_error = Some("No OHLCV bars were returned for this bot market.".to_string());
        }
        Err(error) => {
            render_error = Some(error.to_string());
        }
    }

    let params = bot_params(&context, None, None);
    Ok(TelegramControlCommandPreview {
        command: "bot_chart".to_string(),
        status: context.ops.status.clone(),
        capability_id: Some("bot.status".to_string()),
        reply_text: render_bot_chart_result(
            &context.ops,
            range_label.as_deref(),
            context.orders.len(),
            context.fills.len(),
            render_error.as_deref(),
        ),
        buttons: response_buttons("bot_chart", &params, &context.ops),
        params,
        photo,
        ops: Some(context.ops),
    })
}

pub(super) async fn execute_bot_details_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    bot_id: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(bot_id) = bot_id.filter(|value| is_uuid(value)) else {
        return Ok(static_bot_command(
            "bot_details",
            "missing_params",
            "Command 'bot_details' needs a bot_id.",
        ));
    };
    let context = load_bot_context(state, user_id, update_id, message_id, &bot_id).await?;
    let params = bot_params(&context, None, None);
    Ok(TelegramControlCommandPreview {
        command: "bot_details".to_string(),
        status: context.ops.status.clone(),
        capability_id: Some("bot.status".to_string()),
        reply_text: render_bot_details_result(
            &context.ops,
            context.orders.len(),
            context.fills.len(),
        ),
        buttons: response_buttons("bot_details", &params, &context.ops),
        params,
        photo: None,
        ops: Some(context.ops),
    })
}

pub(super) async fn execute_bot_trades_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    bot_id: Option<String>,
    page: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(bot_id) = bot_id.filter(|value| is_uuid(value)) else {
        return Ok(static_bot_command(
            "bot_trades",
            "missing_params",
            "Command 'bot_trades' needs a bot_id.",
        ));
    };
    let context = load_bot_context(state, user_id, update_id, message_id, &bot_id).await?;
    let fills = bot_fills_json(&context.orders, &context.fills);
    let total_pages = fills.len().div_ceil(BOT_FILL_PAGE_SIZE).max(1) as i64;
    let page = page.max(0).min(total_pages - 1);
    let params = bot_params(&context, Some(page), Some(total_pages));
    Ok(TelegramControlCommandPreview {
        command: "bot_trades".to_string(),
        status: context.ops.status.clone(),
        capability_id: Some("bot.status".to_string()),
        reply_text: render_bot_trades_result(&context.ops, &fills, page),
        buttons: response_buttons("bot_trades", &params, &context.ops),
        params,
        photo: None,
        ops: Some(context.ops),
    })
}

struct BotViewContext {
    ops: OpsExecuteResponse,
    orders: Vec<BotOrderRecord>,
    fills: Vec<BotFillRecord>,
}

async fn load_bot_context(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    bot_id: &str,
) -> Result<BotViewContext, ApiError> {
    let ops = ops_service::execute(
        state,
        user_id,
        OpsExecuteRequest {
            capability_id: "bot.status".to_string(),
            surface: Some("telegram".to_string()),
            request_id: Some(command_request_id(update_id, message_id, "bot_status")),
            confirmation_token: None,
            confirmation_chat_id: None,
            params: json!({ "bot_id": bot_id }),
        },
    )
    .await?;
    let bot_uuid = Uuid::parse_str(bot_id)
        .map_err(|error| ApiError::invalid_request(format!("Invalid bot_id: {error}")))?;
    let since = bot_live_boundary(&ops.result["bot"]);
    let repo = BotRepository::new(state.db().pool().clone());
    let orders = repo
        .list_bot_orders(bot_uuid, BOT_EXECUTION_HISTORY_LIMIT, since, None)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let fills = repo
        .list_bot_fills(bot_uuid, BOT_EXECUTION_HISTORY_LIMIT, since, None)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(BotViewContext { ops, orders, fills })
}

fn bot_params(context: &BotViewContext, page: Option<i64>, total_pages: Option<i64>) -> Value {
    let bot = &context.ops.result["bot"];
    let mut params = json!({
        "bot_id": str_value(bot.get("id")),
        "script_id": str_value(bot.get("script_id")),
        "orders_count": context.orders.len(),
        "fills_count": context.fills.len(),
    });
    if let Some(page) = page {
        params["page"] = json!(page);
    }
    if let Some(total_pages) = total_pages {
        params["total_pages"] = json!(total_pages);
    }
    params
}

fn bot_live_boundary(bot: &Value) -> Option<DateTime<Utc>> {
    [
        "first_run_started_at",
        "latest_run_started_at",
        "created_at",
    ]
    .into_iter()
    .filter_map(|key| bot.get(key).and_then(Value::as_i64))
    .find_map(DateTime::<Utc>::from_timestamp_millis)
}

fn bot_overlays(bot: &Value, orders: &[BotOrderRecord], fills: &[BotFillRecord]) -> Value {
    json!({
        "bot_session_divider_time": bot_live_boundary_ms(bot),
        "bot_trade_markers": bot_trade_markers(orders, fills),
        "bot_order_levels": bot_order_levels(bot, orders),
    })
}

fn bot_live_boundary_ms(bot: &Value) -> Option<i64> {
    [
        "first_run_started_at",
        "latest_run_started_at",
        "created_at",
    ]
    .into_iter()
    .find_map(|key| bot.get(key).and_then(Value::as_i64))
}

fn bot_trade_markers(orders: &[BotOrderRecord], fills: &[BotFillRecord]) -> Vec<Value> {
    let mut markers = bot_fills_json(orders, fills);
    markers.sort_by_key(|item| {
        item.get("timestamp")
            .and_then(Value::as_i64)
            .unwrap_or_default()
    });
    markers
        .into_iter()
        .map(|fill| {
            let side = str_value(fill.get("side")).unwrap_or("unknown");
            let price = fill.get("price").and_then(Value::as_f64).unwrap_or_default();
            json!({
                "id": str_value(fill.get("id")).unwrap_or(""),
                "time": fill.get("timestamp").and_then(Value::as_i64),
                "price": price,
                "side": side,
                "qty": fill.get("qty").and_then(Value::as_f64),
                "label": if side == "sell" { "BOT SELL" } else if side == "buy" { "BOT BUY" } else { "BOT FILL" },
            })
        })
        .collect()
}

fn bot_fills_json(orders: &[BotOrderRecord], fills: &[BotFillRecord]) -> Vec<Value> {
    fills
        .iter()
        .map(|fill| {
            let side = fill
                .order_id
                .as_deref()
                .and_then(|order_id| {
                    orders
                        .iter()
                        .find(|order| order.order_id.as_deref() == Some(order_id))
                })
                .map(|order| order.side.as_str())
                .unwrap_or("unknown");
            json!({
                "id": fill.id.to_string(),
                "order_id": fill.order_id,
                "side": side,
                "price": fill.price,
                "qty": fill.qty,
                "fee": fill.fee,
                "timestamp": fill.timestamp.timestamp_millis(),
            })
        })
        .collect()
}

fn bot_order_levels(bot: &Value, orders: &[BotOrderRecord]) -> Vec<Value> {
    let position_qty = bot
        .pointer("/latest_run/stats/position_qty")
        .and_then(Value::as_f64)
        .unwrap_or_default();
    let mut levels = Vec::new();
    for order in orders {
        if !is_active_order(&order.status) {
            continue;
        }
        let Some(order_id) = order.order_id.as_deref() else {
            continue;
        };
        push_order_level(
            &mut levels,
            order,
            order_id,
            "price",
            order.price,
            position_qty,
        );
        push_order_level(
            &mut levels,
            order,
            order_id,
            "stop_price",
            order.stop_price.or_else(|| {
                order
                    .order_type
                    .eq_ignore_ascii_case("stop")
                    .then_some(order.price)
                    .flatten()
            }),
            position_qty,
        );
    }
    levels
}

fn push_order_level(
    levels: &mut Vec<Value>,
    order: &BotOrderRecord,
    order_id: &str,
    value_kind: &str,
    price: Option<f64>,
    position_qty: f64,
) {
    let Some(price) = price.filter(|value| value.is_finite() && *value > 0.0) else {
        return;
    };
    let role = order_level_role(order, value_kind, position_qty);
    levels.push(json!({
        "id": format!("{order_id}:{value_kind}"),
        "orderId": order_id,
        "valueKind": value_kind,
        "price": price,
        "side": normalized_side(&order.side),
        "orderType": order.order_type,
        "status": order.status,
        "role": role,
        "label": order_level_label(role, &order.order_type),
        "editable": false,
    }));
}

fn is_active_order(status: &str) -> bool {
    matches!(normalize_status(status).as_str(), "new" | "partiallyfilled")
}

fn normalize_status(status: &str) -> String {
    status
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric())
        .collect::<String>()
        .to_ascii_lowercase()
}

fn normalized_side(side: &str) -> &'static str {
    match side.to_ascii_lowercase().as_str() {
        "buy" => "buy",
        "sell" => "sell",
        _ => "unknown",
    }
}

fn order_level_role(order: &BotOrderRecord, value_kind: &str, position_qty: f64) -> &'static str {
    let side = normalized_side(&order.side);
    let closing = (position_qty > 0.0 && side == "sell") || (position_qty < 0.0 && side == "buy");
    let order_type = order.order_type.to_ascii_lowercase();
    if value_kind == "stop_price" || order_type == "stop" {
        return if closing { "stop_loss" } else { "stop" };
    }
    if order_type.contains("limit") {
        return if closing { "take_profit" } else { "entry" };
    }
    if closing {
        "target"
    } else {
        "entry"
    }
}

fn order_level_label(role: &str, order_type: &str) -> String {
    match role {
        "stop_loss" => "SL".to_string(),
        "take_profit" => "TP".to_string(),
        "stop" => "Stop".to_string(),
        "entry" => "Entry".to_string(),
        "target" => "Target".to_string(),
        _ => order_type.to_ascii_uppercase(),
    }
}

fn static_bot_command(command: &str, status: &str, message: &str) -> TelegramControlCommandPreview {
    TelegramControlCommandPreview {
        command: command.to_string(),
        status: status.to_string(),
        capability_id: Some("bot.status".to_string()),
        params: json!({}),
        reply_text: message.to_string(),
        buttons: response_buttons(command, &json!({}), &empty_ops_response()),
        photo: None,
        ops: None,
    }
}

fn empty_ops_response() -> OpsExecuteResponse {
    OpsExecuteResponse {
        execution_id: String::new(),
        capability_id: "bot.status".to_string(),
        status: "missing_params".to_string(),
        result: json!({}),
    }
}
