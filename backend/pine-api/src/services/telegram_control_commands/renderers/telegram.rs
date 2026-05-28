use serde_json::{json, Value};
use uuid::Uuid;

use crate::services::ops::OpsExecuteResponse;
use crate::services::telegram_control::TelegramControlMessage;

use super::super::helpers::str_value;
use super::{html_bold, html_code, html_escape};

pub(in crate::services::telegram_control_commands) fn telegram_help_text() -> String {
    telegram_help_commands().join("\n")
}

pub(in crate::services::telegram_control_commands) fn telegram_help_commands() -> Vec<&'static str>
{
    vec![
        "Stratix Telegram Control",
        "",
        "Core",
        "/strategies [limit] [query] - saved strategies",
        "/status <script_id> - strategy health and decision",
        "/chart <script_id> [symbol] [tf] - rendered strategy market chart",
        "/params <script_id> - strategy parameters",
        "/optimizer <script_id> - latest optimizer scope/result",
        "/explain <script_id> - concise strategy explanation",
        "/bots [limit] - trading bots",
        "/stats - workspace summary",
        "/settings - Telegram display, chart and alert settings",
        "/notifications - alert delivery settings",
        "/ai_settings - AI routing preferences",
        "/voice - voice command settings",
        "/ai_history [limit] - recent Telegram AI requests",
        "",
        "Market",
        "/price <symbol> - price, bid/ask, 24h change",
        "/quote <symbol> - bid/ask and spread",
        "/ticker <symbol> - 24h range, volume, volatility",
        "/symbol_search <query> - find market symbols",
        "",
        "Ops",
        "/scan_status <script_id> - optimizer/certification status",
        "/scan_run <script_id> - request optimizer scan",
        "",
        "Safety",
        "/bot_start <script_id> [bot_id] - request bot start",
        "/bot_stop <script_id> [bot_id] - request bot stop",
        "/confirm <token> - execute confirmed action",
        "/clear or /new - clear chat context",
    ]
}

pub(in crate::services::telegram_control_commands) fn render_telegram_menu_text() -> String {
    vec![
        html_bold("Stratix"),
        "AI workspace for strategy charts, market context, bots and operational control."
            .to_string(),
        String::new(),
        "Use the buttons below for the main flow. Command reference is available in /help."
            .to_string(),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn telegram_session_params(
    user_id: Uuid,
    chat_id: &str,
    message: &TelegramControlMessage,
) -> Value {
    json!({
        "chat_id": chat_id,
        "chat_type": message.chat.kind,
        "telegram_user_id": message.from.as_ref().map(|user| user.id),
        "telegram_username": message.from.as_ref().and_then(|user| user.username.clone()),
        "stratix_user_id": user_id,
    })
}

pub(in crate::services::telegram_control_commands) fn render_telegram_help_result(
    response: &OpsExecuteResponse,
) -> String {
    let commands = response
        .result
        .get("commands")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if commands.is_empty() {
        return telegram_help_text();
    }
    commands
        .iter()
        .filter_map(Value::as_str)
        .collect::<Vec<_>>()
        .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_telegram_session_result(
    response: &OpsExecuteResponse,
) -> String {
    let result = &response.result;
    let user_id = str_value(result.get("stratix_user_id")).unwrap_or("-");
    let chat_id = str_value(result.get("chat_id")).unwrap_or("-");
    let chat_type = str_value(result.get("chat_type")).unwrap_or("-");
    let telegram_user = result
        .get("telegram_user_id")
        .and_then(Value::as_i64)
        .map(|id| {
            str_value(result.get("telegram_username"))
                .map(|username| format!("{id} (@{username})"))
                .unwrap_or_else(|| id.to_string())
        })
        .unwrap_or_else(|| "-".to_string());
    [
        html_bold("Session"),
        String::new(),
        format!("User: {}", html_escape(&telegram_user)),
        format!("Chat: {}", html_code(&format!("{chat_id} ({chat_type})"))),
        format!("Stratix: {}", html_code(user_id)),
    ]
    .join("\n")
}
