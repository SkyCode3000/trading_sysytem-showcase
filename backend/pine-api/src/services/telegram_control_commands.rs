use serde::Serialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::services::ops::{self as ops_service, OpsExecuteRequest, OpsExecuteResponse};
use crate::services::telegram_control::TelegramControlMessage;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct TelegramControlCommandPreview {
    pub command: String,
    pub status: String,
    pub capability_id: Option<String>,
    pub params: Value,
    pub reply_text: String,
    pub ops: Option<OpsExecuteResponse>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum TelegramParsedCommand {
    Help,
    Start,
    WhoAmI,
    ClearContext,
    Bots {
        limit: i64,
    },
    DeliveryEvents {
        limit: i64,
    },
    ProposedWrite {
        command: String,
        capability_id: &'static str,
    },
    Unsupported {
        command: String,
    },
}

pub(crate) async fn execute_telegram_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message: &TelegramControlMessage,
    command: TelegramParsedCommand,
) -> Result<TelegramControlCommandPreview, ApiError> {
    match command {
        TelegramParsedCommand::Help => Ok(render_static_command(
            "help",
            "rendered",
            None,
            json!({}),
            telegram_help_text(),
        )),
        TelegramParsedCommand::Start => Ok(render_static_command(
            "start",
            "rendered",
            None,
            json!({}),
            "Telegram Control is connected. Use /help to see available commands.".to_string(),
        )),
        TelegramParsedCommand::WhoAmI => Ok(render_static_command(
            "whoami",
            "rendered",
            None,
            json!({
                "chat_id": chat_id,
                "chat_type": message.chat.kind,
                "telegram_user_id": message.from.as_ref().map(|user| user.id),
                "telegram_username": message.from.as_ref().and_then(|user| user.username.clone()),
                "stratix_user_id": user_id,
            }),
            render_whoami(user_id, chat_id, message),
        )),
        TelegramParsedCommand::ClearContext => Ok(render_static_command(
            "clear",
            "not_implemented",
            None,
            json!({}),
            "Context reset is planned, but no Telegram conversation context is stored yet."
                .to_string(),
        )),
        TelegramParsedCommand::Bots { limit } => {
            execute_read_only_command(
                state,
                user_id,
                "bots",
                "bot.list",
                json!({ "limit": limit }),
                command_request_id(update_id, message.message_id, "bots"),
                render_bots_result,
            )
            .await
        }
        TelegramParsedCommand::DeliveryEvents { limit } => {
            execute_read_only_command(
                state,
                user_id,
                "events",
                "delivery.latest_events",
                json!({ "limit": limit, "channel": "telegram" }),
                command_request_id(update_id, message.message_id, "events"),
                render_delivery_events_result,
            )
            .await
        }
        TelegramParsedCommand::ProposedWrite {
            command,
            capability_id,
        } => Ok(render_static_command(
            &command,
            "confirmation_required",
            Some(capability_id),
            json!({}),
            format!(
                "Command '{command}' can change system state. Confirmation cards are not enabled in this Telegram stage yet, so nothing was executed."
            ),
        )),
        TelegramParsedCommand::Unsupported { command } => Ok(render_static_command(
            &command,
            "unsupported",
            None,
            json!({}),
            format!("Unknown Telegram command '{command}'. Use /help for available commands."),
        )),
    }
}

async fn execute_read_only_command(
    state: &AppState,
    user_id: Uuid,
    command: &str,
    capability_id: &str,
    params: Value,
    request_id: String,
    render: fn(&OpsExecuteResponse) -> String,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let ops = ops_service::execute(
        state,
        user_id,
        OpsExecuteRequest {
            capability_id: capability_id.to_string(),
            surface: Some("telegram".to_string()),
            request_id: Some(request_id),
            confirmation_token: None,
            params: params.clone(),
        },
    )
    .await?;
    let reply_text = render(&ops);
    Ok(TelegramControlCommandPreview {
        command: command.to_string(),
        status: ops.status.clone(),
        capability_id: Some(capability_id.to_string()),
        params,
        reply_text,
        ops: Some(ops),
    })
}

fn render_static_command(
    command: &str,
    status: impl Into<String>,
    capability_id: Option<&str>,
    params: Value,
    reply_text: String,
) -> TelegramControlCommandPreview {
    TelegramControlCommandPreview {
        command: command.to_string(),
        status: status.into(),
        capability_id: capability_id.map(ToOwned::to_owned),
        params,
        reply_text,
        ops: None,
    }
}

pub(crate) fn parse_telegram_command(text: &str) -> Option<TelegramParsedCommand> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return None;
    }
    let normalized = trimmed.to_ascii_lowercase();
    if matches!(
        normalized.as_str(),
        "help" | "помощь" | "команды" | "commands"
    ) {
        return Some(TelegramParsedCommand::Help);
    }
    if matches!(normalized.as_str(), "боты" | "bots") {
        return Some(TelegramParsedCommand::Bots { limit: 10 });
    }

    if !trimmed.starts_with('/') {
        return None;
    }

    let mut parts = trimmed.split_whitespace();
    let command = parts
        .next()
        .unwrap_or_default()
        .trim_start_matches('/')
        .split('@')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let args = parts.collect::<Vec<_>>();

    match command.as_str() {
        "help" | "commands" => Some(TelegramParsedCommand::Help),
        "start" => Some(TelegramParsedCommand::Start),
        "whoami" | "me" => Some(TelegramParsedCommand::WhoAmI),
        "clear" => Some(TelegramParsedCommand::ClearContext),
        "bots" => Some(TelegramParsedCommand::Bots {
            limit: parse_limit(args.first().copied(), 10, 50),
        }),
        "events" | "delivery" => Some(TelegramParsedCommand::DeliveryEvents {
            limit: parse_limit(args.first().copied(), 5, 25),
        }),
        "bot_start" | "start_bot" => Some(TelegramParsedCommand::ProposedWrite {
            command,
            capability_id: "bot.start",
        }),
        "bot_stop" | "stop_bot" => Some(TelegramParsedCommand::ProposedWrite {
            command,
            capability_id: "bot.stop",
        }),
        _ => Some(TelegramParsedCommand::Unsupported { command }),
    }
}

fn parse_limit(value: Option<&str>, default: i64, max: i64) -> i64 {
    value
        .and_then(|value| value.parse::<i64>().ok())
        .unwrap_or(default)
        .clamp(1, max)
}

fn command_request_id(update_id: i64, message_id: i64, command: &str) -> String {
    format!("telegram-command-{update_id}-{message_id}-{command}")
}

fn telegram_help_text() -> String {
    [
        "Telegram Control commands:",
        "/help - show commands",
        "/whoami - show linked chat and user",
        "/bots [limit] - list bots",
        "/events [limit] - latest Telegram delivery events",
        "/clear - clear conversation context when context storage is enabled",
    ]
    .join("\n")
}

fn render_whoami(user_id: Uuid, chat_id: &str, message: &TelegramControlMessage) -> String {
    let telegram_user = message
        .from
        .as_ref()
        .map(|user| {
            user.username
                .as_ref()
                .map(|username| format!("{} (@{username})", user.id))
                .unwrap_or_else(|| user.id.to_string())
        })
        .unwrap_or_else(|| "unknown".to_string());
    format!(
        "Linked Stratix user: {user_id}\nTelegram chat: {chat_id}\nTelegram user: {telegram_user}\nChat type: {}",
        message.chat.kind
    )
}

fn render_bots_result(response: &OpsExecuteResponse) -> String {
    let bots = response
        .result
        .get("bots")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if bots.is_empty() {
        return "No bots found.".to_string();
    }

    let mut lines = vec![format!("Bots: {}", bots.len())];
    for bot in bots.iter().take(10) {
        let id = short_value(bot.get("id"));
        let status = str_value(bot.get("status")).unwrap_or("unknown");
        let symbol = str_value(bot.get("symbol")).unwrap_or("-");
        let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
        let mode = str_value(bot.get("mode")).unwrap_or("-");
        lines.push(format!("{id}: {status} {symbol}/{timeframe} {mode}"));
    }
    lines.join("\n")
}

fn render_delivery_events_result(response: &OpsExecuteResponse) -> String {
    let events = response
        .result
        .get("events")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if events.is_empty() {
        return "No Telegram delivery events found.".to_string();
    }

    let mut lines = vec![format!("Telegram delivery events: {}", events.len())];
    for event in events.iter().take(10) {
        let id = short_value(event.get("id"));
        let status = str_value(event.get("status")).unwrap_or("unknown");
        let kind = str_value(event.get("event_kind")).unwrap_or("event");
        let attempts = event
            .get("attempt_count")
            .and_then(Value::as_i64)
            .unwrap_or_default();
        lines.push(format!("{id}: {status} {kind}, attempts={attempts}"));
    }
    lines.join("\n")
}

fn str_value(value: Option<&Value>) -> Option<&str> {
    value
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
}

fn short_value(value: Option<&Value>) -> String {
    str_value(value)
        .map(|value| value.chars().take(8).collect::<String>())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "-".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_deterministic_read_only_commands() {
        assert_eq!(
            parse_telegram_command("/bots 7"),
            Some(TelegramParsedCommand::Bots { limit: 7 })
        );
        assert_eq!(
            parse_telegram_command("боты"),
            Some(TelegramParsedCommand::Bots { limit: 10 })
        );
        assert_eq!(
            parse_telegram_command("/events 3"),
            Some(TelegramParsedCommand::DeliveryEvents { limit: 3 })
        );
        assert_eq!(parse_telegram_command("show my bots"), None);
    }

    #[test]
    fn parses_unsupported_and_write_commands_without_execution() {
        assert_eq!(
            parse_telegram_command("/whatever"),
            Some(TelegramParsedCommand::Unsupported {
                command: "whatever".to_string()
            })
        );
        assert_eq!(
            parse_telegram_command("/bot_stop"),
            Some(TelegramParsedCommand::ProposedWrite {
                command: "bot_stop".to_string(),
                capability_id: "bot.stop"
            })
        );
    }

    #[test]
    fn renders_bots_result_for_telegram() {
        let response = OpsExecuteResponse {
            execution_id: "exec-1".to_string(),
            capability_id: "bot.list".to_string(),
            status: "succeeded".to_string(),
            result: json!({
                "bots": [{
                    "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                    "status": "running",
                    "symbol": "BTCUSDT",
                    "timeframe": "1m",
                    "mode": "paper"
                }]
            }),
        };

        let rendered = render_bots_result(&response);

        assert!(rendered.contains("Bots: 1"));
        assert!(rendered.contains("12345678: running BTCUSDT/1m paper"));
    }

    #[test]
    fn renders_delivery_events_result_for_telegram() {
        let response = OpsExecuteResponse {
            execution_id: "exec-1".to_string(),
            capability_id: "delivery.latest_events".to_string(),
            status: "succeeded".to_string(),
            result: json!({
                "events": [{
                    "id": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
                    "status": "sent",
                    "event_kind": "manual_test",
                    "attempt_count": 1
                }]
            }),
        };

        let rendered = render_delivery_events_result(&response);

        assert!(rendered.contains("Telegram delivery events: 1"));
        assert!(rendered.contains("aaaaaaaa: sent manual_test, attempts=1"));
    }
}
