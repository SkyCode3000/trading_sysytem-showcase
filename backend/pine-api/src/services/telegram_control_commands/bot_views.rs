use std::time::Duration;

use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use tokio::time::sleep;
use uuid::Uuid;

use crate::delivery::DeliveryPhoto;
use crate::error::ApiError;
use crate::repositories::bot_repo::{BotFillRecord, BotOrderRecord, BotRepository};
use crate::services::chart_snapshots;
use crate::services::ops::{self as ops_service, OpsExecuteRequest, OpsExecuteResponse};
use crate::services::telegram_control::ui_preferences::{
    load_ui_preferences, ui_preferences_payload,
};
use crate::state::AppState;

use super::buttons::response_buttons;
use super::formatting::{attach_telegram_ui, TELEGRAM_UI_KEY};
use super::helpers::{command_request_id, is_uuid, str_value};
use super::renderers::{
    render_bot_details_result, render_bot_params_result, render_bot_trades_result,
    strategy_list_params,
};
use super::strategy_chart::{
    cache_chart_theme_preview, chart_range_label, render_strategy_visual_chart,
};
use super::strategy_views::{
    execute_strategy_params_command, load_param_context, load_strategy_input_schema,
};
use super::types::TelegramControlCommandPreview;

const BOT_CHART_BAR_LIMIT: u32 = 260;
const BOT_CONTEXT_ORDER_LIMIT: i64 = 300;
const BOT_CONTEXT_FILL_LIMIT: i64 = 300;

#[derive(Debug, Clone)]
pub(super) struct BotActionNotice {
    pub(super) ok: bool,
    pub(super) message: String,
}

pub(super) async fn execute_bot_chart_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    bot_id: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    execute_bot_details_command(state, user_id, update_id, chat_id, message_id, bot_id).await
}

pub(super) async fn execute_bot_details_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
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
    let context = load_bot_context(state, user_id, update_id, chat_id, message_id, &bot_id).await?;
    bot_main_preview(state, user_id, chat_id, context, None).await
}

pub(super) async fn execute_bot_details_command_with_notice(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    bot_id: Option<String>,
    notice: Option<BotActionNotice>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(bot_id) = bot_id.filter(|value| is_uuid(value)) else {
        return Ok(static_bot_command(
            "bot_details",
            "missing_params",
            "Command 'bot_details' needs a bot_id.",
        ));
    };
    let context = load_bot_context(state, user_id, update_id, chat_id, message_id, &bot_id).await?;
    bot_main_preview(state, user_id, chat_id, context, notice).await
}

pub(super) async fn execute_bot_params_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    bot_id: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(bot_id) = bot_id.filter(|value| is_uuid(value)) else {
        return Ok(static_bot_command(
            "bot_params",
            "missing_params",
            "Command 'bot_params' needs a bot_id.",
        ));
    };
    let context = load_bot_context(state, user_id, update_id, chat_id, message_id, &bot_id).await?;
    let params = bot_params(&context, None, None);
    Ok(TelegramControlCommandPreview {
        command: "bot_params".to_string(),
        status: context.ops.status.clone(),
        capability_id: Some("bot.status".to_string()),
        reply_text: render_bot_params_result(&context.ops, &params),
        buttons: response_buttons("bot_params", &params, &context.ops),
        params,
        photo: None,
        ops: Some(context.ops),
    })
}

pub(super) async fn execute_bot_trades_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    bot_id: Option<String>,
    page: i64,
    page_size: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(bot_id) = bot_id.filter(|value| is_uuid(value)) else {
        return Ok(static_bot_command(
            "bot_trades",
            "missing_params",
            "Command 'bot_trades' needs a bot_id.",
        ));
    };
    let context = load_bot_context(state, user_id, update_id, chat_id, message_id, &bot_id).await?;
    let page_size = page_size.clamp(1, 20) as usize;
    let total_pages = (context.total_fills as usize).div_ceil(page_size).max(1) as i64;
    let page = page.max(0).min(total_pages - 1);
    let bot_uuid = Uuid::parse_str(&bot_id)
        .map_err(|error| ApiError::invalid_request(format!("Invalid bot_id: {error}")))?;
    let since = bot_live_boundary(&context.ops.result["bot"]);
    let repo = BotRepository::new(state.db().pool().clone());
    let page_fills = repo
        .list_bot_fills_page(bot_uuid, page_size as i64, page * page_size as i64, since)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let order_ids = fill_order_ids(&page_fills);
    let mut page_orders = context.orders.clone();
    page_orders.extend(
        repo.list_bot_orders_by_order_ids(bot_uuid, &order_ids)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?,
    );
    let fills = bot_fills_json(&page_orders, &page_fills);
    let params = bot_params(&context, Some(page), Some(total_pages));
    Ok(TelegramControlCommandPreview {
        command: "bot_trades".to_string(),
        status: context.ops.status.clone(),
        capability_id: Some("bot.status".to_string()),
        reply_text: render_bot_trades_result(
            &context.ops,
            &fills,
            page,
            page_size,
            context.total_fills,
        ),
        buttons: response_buttons("bot_trades", &params, &context.ops),
        params,
        photo: None,
        ops: Some(context.ops),
    })
}

pub(super) async fn execute_bot_create_strategy_list_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    limit: i64,
    offset: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let params = strategy_list_params(limit, offset, None);
    let ops = ops_service::execute(
        state,
        user_id,
        OpsExecuteRequest {
            capability_id: "strategy.list".to_string(),
            surface: Some("telegram".to_string()),
            request_id: Some(command_request_id(
                update_id,
                message_id,
                "bot_create_strategies",
            )),
            confirmation_token: None,
            confirmation_chat_id: None,
            params: params.clone(),
        },
    )
    .await?;
    Ok(TelegramControlCommandPreview {
        command: "bot_create_strategies".to_string(),
        status: ops.status.clone(),
        capability_id: Some("strategy.list".to_string()),
        reply_text: render_bot_create_strategy_list(&ops, offset),
        buttons: response_buttons("bot_create_strategies", &params, &ops),
        params,
        photo: None,
        ops: Some(ops),
    })
}

pub(super) async fn execute_bot_create_params_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    script_id: Option<String>,
    symbol: Option<String>,
    timeframe: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    execute_strategy_params_command(
        state, user_id, update_id, chat_id, message_id, script_id, symbol, timeframe, None, true,
    )
    .await
}

pub(super) async fn execute_bot_create_submit_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let context = load_param_context(state, user_id, chat_id).await?;
    let script_uuid = Uuid::parse_str(&context.script_id)
        .map_err(|error| ApiError::invalid_request(format!("Invalid script_id: {error}")))?;
    let script = state
        .script_repo()
        .get(script_uuid)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Strategy not found."))?;
    if script.script.owner_id != user_id {
        return Err(ApiError::not_found("Strategy not found."));
    }
    let symbol = context.symbol.unwrap_or_else(|| "BTCUSDT".to_string());
    let timeframe = context.timeframe.unwrap_or_else(|| "1m".to_string());
    let inputs = bot_create_inputs(
        context.input_schema.as_ref(),
        context.input_overrides.as_ref(),
    );
    let repo = BotRepository::new(state.db().pool().clone());
    let bot = repo
        .create(
            user_id,
            Some(script_uuid),
            &symbol,
            &timeframe,
            "strategy",
            json!({
                "created_by": "telegram_control",
                "draft_type": "paper",
                "source": "telegram",
                "script_name": script.script.name,
                "inputs": inputs,
                "history_limit": 500,
            }),
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    repo.update_status(bot.id, user_id, "starting")
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    state
        .notification_service()
        .suppress_next_bot_status(user_id, bot.id, "running")
        .await;
    let notice = match state
        .bot_manager()
        .start_bot(state.clone(), bot.id, user_id)
        .await
    {
        Ok(()) => {
            let bot =
                wait_for_created_bot_status(&repo, user_id, bot.id, &["running", "error"]).await?;
            if bot.status == "running" {
                BotActionNotice {
                    ok: true,
                    message: "Bot created successfully.".to_string(),
                }
            } else {
                BotActionNotice {
                    ok: false,
                    message: "Bot was created, but start failed.".to_string(),
                }
            }
        }
        Err(error) => {
            let _ = repo.update_status(bot.id, user_id, "error").await;
            BotActionNotice {
                ok: false,
                message: format!("Bot was created, but start failed: {error}"),
            }
        }
    };
    execute_bot_details_command_with_notice(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(bot.id.to_string()),
        Some(notice),
    )
    .await
}

struct BotViewContext {
    ops: OpsExecuteResponse,
    orders: Vec<BotOrderRecord>,
    fills: Vec<BotFillRecord>,
    total_fills: i64,
    strategy_name: Option<String>,
    input_schema: Option<Value>,
}

async fn load_bot_context(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    bot_id: &str,
) -> Result<BotViewContext, ApiError> {
    let mut ops = ops_service::execute(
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
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    attach_telegram_ui(&mut ops.result, ui_preferences_payload(&preferences));
    let bot_uuid = Uuid::parse_str(bot_id)
        .map_err(|error| ApiError::invalid_request(format!("Invalid bot_id: {error}")))?;
    let since = bot_live_boundary(&ops.result["bot"]);
    let repo = BotRepository::new(state.db().pool().clone());
    let orders = repo
        .list_bot_orders(bot_uuid, BOT_CONTEXT_ORDER_LIMIT, since, None)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let fills = repo
        .list_bot_fills(bot_uuid, BOT_CONTEXT_FILL_LIMIT, since, None)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let total_fills = repo
        .count_bot_fills(bot_uuid, since)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let (strategy_name, input_schema) =
        load_bot_strategy_info(state, user_id, &ops.result["bot"]).await?;
    Ok(BotViewContext {
        ops,
        orders,
        fills,
        total_fills,
        strategy_name,
        input_schema,
    })
}

fn bot_params(context: &BotViewContext, page: Option<i64>, total_pages: Option<i64>) -> Value {
    let bot = &context.ops.result["bot"];
    let mut params = json!({
        "bot_id": str_value(bot.get("id")),
        "script_id": str_value(bot.get("script_id")),
        "bot_status": str_value(bot.get("status")),
        "bot_mode": str_value(bot.get("mode")),
        "orders_count": context.orders.len(),
        "fills_count": context.total_fills,
    });
    if let Some(strategy_name) = context.strategy_name.as_deref() {
        params["strategy_name"] = Value::String(strategy_name.to_string());
    }
    if let Some(input_schema) = context.input_schema.as_ref() {
        params["input_schema"] = input_schema.clone();
    }
    if let Some(inputs) = bot_input_overrides(bot) {
        params["input_overrides"] = inputs.clone();
    }
    if let Some(telegram_ui) = context.ops.result.get(TELEGRAM_UI_KEY) {
        params[TELEGRAM_UI_KEY] = telegram_ui.clone();
    }
    if let Some(page) = page {
        params["page"] = json!(page);
    }
    if let Some(total_pages) = total_pages {
        params["total_pages"] = json!(total_pages);
    }
    params
}

async fn load_bot_strategy_info(
    state: &AppState,
    user_id: Uuid,
    bot: &Value,
) -> Result<(Option<String>, Option<Value>), ApiError> {
    let script_id = str_value(bot.get("script_id")).filter(|value| is_uuid(value));
    let config_name = str_value(bot.pointer("/config/script_name"))
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned);
    let Some(script_id) = script_id else {
        return Ok((config_name, None));
    };
    let script_uuid = Uuid::parse_str(script_id)
        .map_err(|error| ApiError::invalid_request(format!("Invalid script_id: {error}")))?;
    let script = state
        .script_repo()
        .get(script_uuid)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let (strategy_name, input_schema) = match script {
        Some(script) if script.script.owner_id == user_id => (
            Some(script.script.name),
            load_strategy_input_schema(state, script_uuid).await,
        ),
        _ => (config_name, None),
    };
    Ok((strategy_name, input_schema))
}

async fn bot_main_preview(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    context: BotViewContext,
    notice: Option<BotActionNotice>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let (photo, range_label, render_error) =
        render_bot_main_photo(state, user_id, chat_id, &context).await;
    let params = bot_params(&context, None, None);
    Ok(TelegramControlCommandPreview {
        command: "bot_details".to_string(),
        status: context.ops.status.clone(),
        capability_id: Some("bot.status".to_string()),
        reply_text: render_bot_details_result(
            &context.ops,
            &params,
            context.orders.len(),
            context.total_fills,
            range_label.as_deref(),
            render_error.as_deref(),
            notice
                .as_ref()
                .map(|notice| (notice.ok, notice.message.as_str())),
        ),
        buttons: response_buttons("bot_details", &params, &context.ops),
        params,
        photo,
        ops: Some(context.ops),
    })
}

async fn render_bot_main_photo(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    context: &BotViewContext,
) -> (Option<DeliveryPhoto>, Option<String>, Option<String>) {
    let bot = &context.ops.result["bot"];
    let symbol = str_value(bot.get("symbol")).unwrap_or("-");
    let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
    let bars = match state
        .data_provider()
        .get_ohlcv(symbol, timeframe, None, None, Some(BOT_CHART_BAR_LIMIT))
        .await
    {
        Ok(bars) if !bars.is_empty() => bars,
        Ok(_) => return (None, None, Some("No OHLCV bars were returned.".to_string())),
        Err(error) => return (None, None, Some(error.to_string())),
    };
    let range_label = chart_range_label(&bars);
    let chart_theme = match load_ui_preferences(state, user_id, chat_id).await {
        Ok(preferences) => preferences.chart_theme,
        Err(error) => return (None, range_label, Some(error.message)),
    };
    let overlays = bot_overlays(bot, &context.orders, &context.fills, &bars);
    let mut render_note = None;
    let rendered = match str_value(bot.get("script_id")).filter(|value| is_uuid(value)) {
        Some(script_id) => match render_strategy_visual_chart(
            state,
            user_id,
            script_id,
            symbol,
            timeframe,
            &bars,
            &context.ops.result,
            bot_input_overrides(bot).cloned(),
            None,
            Some(overlays.clone()),
            chart_theme,
        )
        .await
        {
            Ok(rendered) => Ok(rendered.bytes_base64),
            Err(error) => {
                render_note = Some(format!("Strategy layer unavailable: {}", error.message));
                chart_snapshots::render_market_bot_chart_base64_with_theme(
                    symbol,
                    timeframe,
                    &bars,
                    overlays,
                    chart_theme.render_theme_id(),
                )
                .await
                .map_err(ApiError::from)
            }
        },
        None => chart_snapshots::render_market_bot_chart_base64_with_theme(
            symbol,
            timeframe,
            &bars,
            overlays,
            chart_theme.render_theme_id(),
        )
        .await
        .map_err(ApiError::from),
    };
    match rendered {
        Ok(bytes_base64) => {
            cache_chart_theme_preview(state, user_id, chat_id, chart_theme, &bytes_base64).await;
            (
                Some(DeliveryPhoto {
                    bytes_base64,
                    filename: format!(
                        "stratix-bot-{}-{}.png",
                        symbol.to_ascii_lowercase(),
                        timeframe.to_ascii_lowercase()
                    ),
                }),
                range_label,
                render_note,
            )
        }
        Err(error) => (None, range_label, Some(error.message)),
    }
}

fn bot_input_overrides(bot: &Value) -> Option<&Value> {
    bot.pointer("/config/inputs").filter(|value| {
        !value.is_null() && !value.as_object().is_some_and(|values| values.is_empty())
    })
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

fn bot_overlays(
    bot: &Value,
    orders: &[BotOrderRecord],
    fills: &[BotFillRecord],
    bars: &[pine_runtime::interpreter::Bar],
) -> Value {
    json!({
        "bot_session_divider_time": align_bot_boundary_time(bars, bot_live_boundary_ms(bot)),
        "bot_trade_markers": bot_trade_markers(orders, fills),
        "bot_order_levels": bot_order_levels(bot, orders),
    })
}

fn align_bot_boundary_time(
    bars: &[pine_runtime::interpreter::Bar],
    boundary_time: Option<i64>,
) -> Option<i64> {
    let boundary_time = boundary_time?;
    let first = bars.first()?;
    if boundary_time <= first.time {
        return Some(first.time);
    }
    let mut selected = None;
    for bar in bars {
        if bar.time > boundary_time {
            break;
        }
        selected = Some(bar.time);
    }
    selected.or_else(|| bars.last().map(|bar| bar.time))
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

fn fill_order_ids(fills: &[BotFillRecord]) -> Vec<String> {
    let mut order_ids = Vec::new();
    for fill in fills {
        let Some(order_id) = fill.order_id.as_deref() else {
            continue;
        };
        if !order_ids.iter().any(|existing| existing == order_id) {
            order_ids.push(order_id.to_string());
        }
    }
    order_ids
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

fn render_bot_create_strategy_list(response: &OpsExecuteResponse, offset: i64) -> String {
    let strategies = response
        .result
        .get("strategies")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if strategies.is_empty() {
        return "No strategies found. Import or create a strategy first.".to_string();
    }
    let page_size = response
        .result
        .get("page_size")
        .and_then(Value::as_u64)
        .unwrap_or(10)
        .clamp(1, 25) as usize;
    let mut lines = vec![
        "<b>Create paper bot</b>".to_string(),
        "Choose a strategy. The next screen lets you tune parameters before creation.".to_string(),
        String::new(),
    ];
    for (index, strategy) in strategies.iter().take(page_size).enumerate() {
        let number = offset + index as i64 + 1;
        let name = str_value(strategy.get("name")).unwrap_or("Strategy");
        lines.push(format!(
            "{}. {}",
            number,
            super::renderers::html_escape(
                &crate::services::telegram_control_commands::helpers::truncate_text(name, 64)
            )
        ));
    }
    lines.join("\n")
}

fn bot_create_inputs(input_schema: Option<&Value>, input_overrides: Option<&Value>) -> Value {
    let mut inputs = serde_json::Map::new();
    if let Some(schema) = input_schema.and_then(Value::as_array) {
        for input in schema {
            let Some(id) = str_value(input.get("id")) else {
                continue;
            };
            if let Some(default) = input.get("default").filter(|value| !value.is_null()) {
                inputs.insert(id.to_string(), default.clone());
            }
        }
    }
    if let Some(overrides) = input_overrides.and_then(Value::as_object) {
        for (id, value) in overrides {
            if !value.is_null() {
                inputs.insert(id.clone(), value.clone());
            }
        }
    }
    Value::Object(inputs)
}

async fn wait_for_created_bot_status(
    repo: &BotRepository,
    user_id: Uuid,
    bot_id: Uuid,
    expected: &[&str],
) -> Result<crate::repositories::bot_repo::BotRecord, ApiError> {
    let mut bot = load_created_bot(repo, user_id, bot_id).await?;
    for _ in 0..20 {
        if expected.iter().any(|status| bot.status == *status) {
            return Ok(bot);
        }
        sleep(Duration::from_millis(150)).await;
        bot = load_created_bot(repo, user_id, bot_id).await?;
    }
    Ok(bot)
}

async fn load_created_bot(
    repo: &BotRepository,
    user_id: Uuid,
    bot_id: Uuid,
) -> Result<crate::repositories::bot_repo::BotRecord, ApiError> {
    let Some(bot) = repo
        .get(bot_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Err(ApiError::not_found("Bot not found."));
    };
    if bot.owner_id != user_id {
        return Err(ApiError::not_found("Bot not found."));
    }
    Ok(bot)
}
