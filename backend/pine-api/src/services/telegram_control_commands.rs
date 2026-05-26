use serde::Serialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::delivery::DeliveryButton;
use crate::error::ApiError;
use crate::repositories::ops_confirmation_repo::OpsConfirmationRepository;
use crate::services::ai::intent::{AiIntentMode, AiIntentResult};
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
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub buttons: Vec<DeliveryButton>,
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
    BotStatus {
        bot_id: Option<String>,
    },
    DeliveryEvents {
        limit: i64,
    },
    Strategies {
        limit: i64,
        query: Option<String>,
    },
    StrategyStatus {
        script_id: Option<String>,
    },
    ProposedWrite {
        command: String,
        capability_id: &'static str,
        script_id: Option<String>,
        bot_id: Option<String>,
    },
    Confirm {
        token: String,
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
        TelegramParsedCommand::BotStatus { bot_id } => {
            execute_bot_status_command(state, user_id, update_id, message.message_id, bot_id).await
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
        TelegramParsedCommand::Strategies { limit, query } => {
            execute_read_only_command(
                state,
                user_id,
                "strategies",
                "strategy.list",
                strategy_list_params(limit, query),
                command_request_id(update_id, message.message_id, "strategies"),
                render_strategy_list_result,
            )
            .await
        }
        TelegramParsedCommand::StrategyStatus { script_id } => {
            execute_strategy_status_command(
                state,
                user_id,
                update_id,
                message.message_id,
                script_id,
            )
            .await
        }
        TelegramParsedCommand::ProposedWrite {
            command,
            capability_id,
            script_id,
            bot_id,
        } => {
            execute_write_confirmation_command(
                state,
                user_id,
                update_id,
                message.message_id,
                &command,
                capability_id,
                script_id,
                bot_id,
            )
            .await
        }
        TelegramParsedCommand::Confirm { token } => {
            execute_confirmation_token(state, user_id, &token).await
        }
        TelegramParsedCommand::Unsupported { command } => Ok(render_static_command(
            &command,
            "unsupported",
            None,
            json!({}),
            format!("Unknown Telegram command '{command}'. Use /help for available commands."),
        )),
    }
}

pub(crate) async fn execute_ai_intent_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    intent: &AiIntentResult,
) -> Result<Option<TelegramControlCommandPreview>, ApiError> {
    if !matches!(intent.mode, AiIntentMode::Route | AiIntentMode::Draft) {
        return Ok(None);
    }
    let Some(capability_id) = intent
        .proposed_capability_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return Ok(None);
    };

    let params = intent.proposed_payload.clone().unwrap_or_else(|| json!({}));
    let command = command_for_capability(capability_id);
    let request_id = format!(
        "telegram-ai-{update_id}-{message_id}-{}",
        request_key_part(capability_id)
    );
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
    let reply_text = render_capability_result(&ops, command, &params);
    let buttons = confirmation_buttons(&ops);
    Ok(Some(TelegramControlCommandPreview {
        command: command.to_string(),
        status: ops.status.clone(),
        capability_id: Some(capability_id.to_string()),
        params,
        reply_text,
        buttons,
        ops: Some(ops),
    }))
}

async fn execute_write_confirmation_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    command: &str,
    capability_id: &str,
    script_id: Option<String>,
    bot_id: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = script_id.filter(|value| is_uuid(value)) else {
        return Ok(render_static_command(
            command,
            "missing_params",
            Some(capability_id),
            json!({}),
            format!(
                "Command '{command}' needs a strategy script_id. Use: /{command} <script_id> [bot_id]"
            ),
        ));
    };
    if let Some(bot_id) = bot_id.as_deref() {
        if !is_uuid(bot_id) {
            return Ok(render_static_command(
                command,
                "invalid_params",
                Some(capability_id),
                json!({ "script_id": script_id, "bot_id": bot_id }),
                "bot_id must be a UUID.".to_string(),
            ));
        }
    }

    let mut params = json!({ "script_id": script_id });
    if let Some(bot_id) = bot_id {
        params["bot_id"] = Value::String(bot_id);
    }
    let request_id = command_request_id(update_id, message_id, command);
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
    let reply_text = if ops.status == "confirmation_required" {
        render_confirmation_required(&ops, command, &params)
    } else {
        render_write_result(&ops, command)
    };
    let buttons = confirmation_buttons(&ops);
    Ok(TelegramControlCommandPreview {
        command: command.to_string(),
        status: ops.status.clone(),
        capability_id: Some(capability_id.to_string()),
        params,
        reply_text,
        buttons,
        ops: Some(ops),
    })
}

async fn execute_strategy_status_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    script_id: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = script_id.filter(|value| is_uuid(value)) else {
        return Ok(render_static_command(
            "status",
            "missing_params",
            Some("strategy.status"),
            json!({}),
            "Command 'status' needs a strategy script_id. Use: /status <script_id>".to_string(),
        ));
    };
    execute_read_only_command(
        state,
        user_id,
        "status",
        "strategy.status",
        json!({ "script_id": script_id }),
        command_request_id(update_id, message_id, "status"),
        render_strategy_status_result,
    )
    .await
}

async fn execute_bot_status_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    bot_id: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(bot_id) = bot_id.filter(|value| is_uuid(value)) else {
        return Ok(render_static_command(
            "bot_status",
            "missing_params",
            Some("bot.status"),
            json!({}),
            "Command 'bot_status' needs a bot_id. Use: /bot_status <bot_id>".to_string(),
        ));
    };
    execute_read_only_command(
        state,
        user_id,
        "bot_status",
        "bot.status",
        json!({ "bot_id": bot_id }),
        command_request_id(update_id, message_id, "bot_status"),
        render_bot_status_result,
    )
    .await
}

async fn execute_confirmation_token(
    state: &AppState,
    user_id: Uuid,
    token: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let token = token.trim();
    if token.is_empty() {
        return Ok(render_static_command(
            "confirm",
            "missing_params",
            None,
            json!({}),
            "Confirmation token is required. Use: /confirm <token>".to_string(),
        ));
    }

    let repo = OpsConfirmationRepository::new(state.db().pool().clone());
    let Some(record) = repo
        .find_pending_by_token(user_id, token)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Ok(render_static_command(
            "confirm",
            "invalid_confirmation",
            None,
            json!({ "token": token }),
            "Confirmation token is invalid, expired, or already used.".to_string(),
        ));
    };
    if record.surface != "telegram" {
        return Ok(render_static_command(
            "confirm",
            "invalid_confirmation",
            Some(&record.capability_id),
            json!({ "request_id": record.request_id, "surface": record.surface }),
            "This confirmation token does not belong to Telegram Control.".to_string(),
        ));
    }

    let ops = ops_service::execute(
        state,
        user_id,
        OpsExecuteRequest {
            capability_id: record.capability_id.clone(),
            surface: Some("telegram".to_string()),
            request_id: Some(record.request_id.clone()),
            confirmation_token: Some(token.to_string()),
            params: record.params_preview.clone(),
        },
    )
    .await?;
    let command = command_for_capability(&record.capability_id);
    let reply_text = render_write_result(&ops, command);
    Ok(TelegramControlCommandPreview {
        command: command.to_string(),
        status: ops.status.clone(),
        capability_id: Some(record.capability_id),
        params: record.params_preview,
        reply_text,
        buttons: Vec::new(),
        ops: Some(ops),
    })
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
        buttons: Vec::new(),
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
        buttons: Vec::new(),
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
        "confirm" => Some(TelegramParsedCommand::Confirm {
            token: args.first().copied().unwrap_or_default().to_string(),
        }),
        "bots" => Some(TelegramParsedCommand::Bots {
            limit: parse_limit(args.first().copied(), 10, 50),
        }),
        "bot_status" => Some(TelegramParsedCommand::BotStatus {
            bot_id: args.first().map(|value| value.to_string()),
        }),
        "bot" if is_bot_status_args(&args) => Some(TelegramParsedCommand::BotStatus {
            bot_id: args.get(1).map(|value| value.to_string()),
        }),
        "events" | "delivery" => Some(TelegramParsedCommand::DeliveryEvents {
            limit: parse_limit(args.first().copied(), 5, 25),
        }),
        "strategies" | "strategy_list" => {
            let (limit, query) = parse_list_limit_and_query(&args, 10, 25);
            Some(TelegramParsedCommand::Strategies { limit, query })
        }
        "strategy" if is_strategy_list_args(&args) => {
            let (limit, query) = parse_list_limit_and_query(&args[1..], 10, 25);
            Some(TelegramParsedCommand::Strategies { limit, query })
        }
        "status" | "strategy_status" | "strategy" => Some(TelegramParsedCommand::StrategyStatus {
            script_id: parse_strategy_status_script_id(&args),
        }),
        "bot_start" | "start_bot" => Some(TelegramParsedCommand::ProposedWrite {
            command,
            capability_id: "bot.start",
            script_id: args.first().map(|value| value.to_string()),
            bot_id: args.get(1).map(|value| value.to_string()),
        }),
        "bot_stop" | "stop_bot" => Some(TelegramParsedCommand::ProposedWrite {
            command,
            capability_id: "bot.stop",
            script_id: args.first().map(|value| value.to_string()),
            bot_id: args.get(1).map(|value| value.to_string()),
        }),
        _ => Some(TelegramParsedCommand::Unsupported { command }),
    }
}

pub(crate) fn parse_telegram_callback(data: &str) -> Option<TelegramParsedCommand> {
    let trimmed = data.trim();
    let token = trimmed
        .strip_prefix("ops_confirm:")
        .or_else(|| trimmed.strip_prefix("telegram_control:confirm:"))?
        .trim();
    if token.is_empty() {
        None
    } else {
        Some(TelegramParsedCommand::Confirm {
            token: token.to_string(),
        })
    }
}

fn parse_limit(value: Option<&str>, default: i64, max: i64) -> i64 {
    value
        .and_then(|value| value.parse::<i64>().ok())
        .unwrap_or(default)
        .clamp(1, max)
}

fn is_bot_status_args(args: &[&str]) -> bool {
    args.first()
        .is_some_and(|value| matches!(*value, "status" | "st"))
}

fn is_strategy_list_args(args: &[&str]) -> bool {
    args.first()
        .is_some_and(|value| matches!(*value, "list" | "ls"))
}

fn parse_list_limit_and_query(args: &[&str], default: i64, max: i64) -> (i64, Option<String>) {
    let (limit, query_start) = match args.first().and_then(|value| value.parse::<i64>().ok()) {
        Some(limit) => (limit.clamp(1, max), 1),
        None => (default, 0),
    };
    let query = args
        .get(query_start..)
        .unwrap_or(&[])
        .join(" ")
        .trim()
        .to_string();
    let query = if query.is_empty() { None } else { Some(query) };
    (limit, query)
}

fn parse_strategy_status_script_id(args: &[&str]) -> Option<String> {
    args.iter()
        .copied()
        .find(|value| is_uuid(value))
        .or_else(|| args.first().copied())
        .map(str::to_string)
}

fn command_request_id(update_id: i64, message_id: i64, command: &str) -> String {
    format!("telegram-command-{update_id}-{message_id}-{command}")
}

fn telegram_help_text() -> String {
    [
        "Telegram Control commands:",
        "/help - show commands",
        "/whoami - show linked chat and user",
        "/strategies [limit] [query] - list saved strategies",
        "/bots [limit] - list bots",
        "/bot_status <bot_id> - read one bot status",
        "/events [limit] - latest Telegram delivery events",
        "/status <script_id> - read strategy control status",
        "/bot_start <script_id> [bot_id] - request bot start confirmation",
        "/bot_stop <script_id> [bot_id] - request bot stop confirmation",
        "/confirm <token> - execute a pending confirmed command",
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

fn render_bot_status_result(response: &OpsExecuteResponse) -> String {
    let Some(bot) = response.result.get("bot") else {
        return "Bot status: not found.".to_string();
    };
    let id = short_value(bot.get("id"));
    let status = str_value(bot.get("status")).unwrap_or("unknown");
    let symbol = str_value(bot.get("symbol")).unwrap_or("-");
    let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
    let mode = str_value(bot.get("mode")).unwrap_or("-");
    let script_id = short_value(bot.get("script_id"));

    let mut lines = vec![
        format!("Bot {id}: {status}"),
        format!("Market: {symbol}/{timeframe} {mode}"),
        format!("Strategy: {script_id}"),
    ];
    if let Some(run) = bot.get("latest_run") {
        let run_status = str_value(run.get("status")).unwrap_or("unknown");
        let reason = str_value(run.get("reason"));
        lines.push(format!("Latest run: {run_status}"));
        if let Some(reason) = reason {
            lines.push(format!("Reason: {}", truncate_text(reason, 120)));
        }
        if let Some(stats) = run.get("stats") {
            let stats_summary = render_stats_summary(stats);
            if !stats_summary.is_empty() {
                lines.push(format!("Stats: {stats_summary}"));
            }
        }
    } else {
        lines.push("Latest run: none".to_string());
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

fn render_strategy_list_result(response: &OpsExecuteResponse) -> String {
    let strategies = response
        .result
        .get("strategies")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if strategies.is_empty() {
        return "Strategies: none found.".to_string();
    }

    let mut lines = vec![format!("Strategies: {}", strategies.len())];
    for strategy in strategies.iter().take(10) {
        let id = short_value(strategy.get("id"));
        let name = str_value(strategy.get("name")).unwrap_or("-");
        let version = strategy
            .get("version")
            .and_then(Value::as_i64)
            .map(|value| format!("v{value}"))
            .unwrap_or_else(|| "v?".to_string());
        let visibility = if strategy
            .get("is_public")
            .and_then(Value::as_bool)
            .unwrap_or(false)
        {
            "public"
        } else {
            "private"
        };
        lines.push(format!("{id}: {name} {version} {visibility}"));
    }
    if strategies.len() > 10 {
        lines.push("More strategies exist; narrow with /strategies <limit> <query>.".to_string());
    }
    lines.push("Use /status <script_id> for compile and health.".to_string());
    lines.join("\n")
}

fn render_strategy_status_result(response: &OpsExecuteResponse) -> String {
    let result = &response.result;
    let script = result.get("script");
    let passport = result.get("passport");
    let compile = result.get("compile");
    let health = result.get("latest_health");
    let decision = result.get("decision");
    let bots = result
        .get("bots")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    let name = script
        .and_then(|value| str_value(value.get("name")))
        .unwrap_or("-");
    let script_id = script
        .and_then(|value| str_value(value.get("id")))
        .map(short_text)
        .unwrap_or_else(|| "-".to_string());
    let compile_status = compile
        .and_then(|value| str_value(value.get("status")))
        .unwrap_or("unknown");
    let compile_stage = compile
        .and_then(|value| str_value(value.get("stage")))
        .unwrap_or("-");
    let readiness = passport
        .and_then(|value| str_value(value.get("readiness_label")))
        .or_else(|| passport.and_then(|value| str_value(value.get("readiness_state"))))
        .unwrap_or("unknown");
    let risk = passport
        .and_then(|value| str_value(value.get("risk_level")))
        .unwrap_or("unknown");
    let decision_label = decision
        .and_then(|value| str_value(value.get("label")))
        .or_else(|| decision.and_then(|value| str_value(value.get("state"))))
        .unwrap_or("unknown");

    let mut lines = vec![
        format!("Strategy {name} ({script_id})"),
        format!("Compile: {compile_status}/{compile_stage}"),
        format!("Passport: {readiness}, risk={risk}"),
        format!("Decision: {decision_label}"),
        format!("Bots: {}", bots.len()),
    ];
    if let Some(health) = health.and_then(Value::as_object) {
        let state = health
            .get("monitor_state")
            .and_then(Value::as_str)
            .unwrap_or("unknown");
        let score = health
            .get("health_score")
            .and_then(Value::as_f64)
            .map(format_score)
            .unwrap_or_else(|| "-".to_string());
        lines.push(format!("Health: {state}, score={score}"));
    }
    if let Some(reason) = decision.and_then(|value| str_value(value.get("reason"))) {
        lines.push(format!("Reason: {}", truncate_text(reason, 160)));
    }
    lines.join("\n")
}

fn render_capability_result(
    response: &OpsExecuteResponse,
    command: &str,
    params: &Value,
) -> String {
    if response.status == "confirmation_required" {
        return render_confirmation_required(response, command, params);
    }
    match response.capability_id.as_str() {
        "strategy.status" => render_strategy_status_result(response),
        "strategy.list" => render_strategy_list_result(response),
        "bot.status" => render_bot_status_result(response),
        "bot.list" => render_bots_result(response),
        "delivery.latest_events" => render_delivery_events_result(response),
        "bot.start" | "bot.stop" => render_write_result(response, command),
        _ => render_generic_result(response, command),
    }
}

fn render_confirmation_required(
    response: &OpsExecuteResponse,
    command: &str,
    params: &Value,
) -> String {
    let token = str_value(response.result.get("confirmation_token")).unwrap_or("-");
    let risk = str_value(response.result.get("risk_level")).unwrap_or("unknown");
    let script_id = str_value(params.get("script_id")).unwrap_or("-");
    let bot_id = str_value(params.get("bot_id"));
    let target = bot_id
        .map(|bot_id| format!("script={script_id}, bot={bot_id}"))
        .unwrap_or_else(|| format!("script={script_id}"));
    format!(
        "Confirmation required for {command} ({risk}).\nTarget: {target}\nNothing was changed yet.\nTo execute, send:\n/confirm {token}"
    )
}

fn render_generic_result(response: &OpsExecuteResponse, command: &str) -> String {
    format!("{command}: {}", response.status)
}

fn confirmation_buttons(response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
    str_value(response.result.get("confirmation_token"))
        .map(|token| {
            vec![DeliveryButton::callback(
                "Confirm",
                format!("ops_confirm:{token}"),
            )]
        })
        .unwrap_or_default()
}

fn render_write_result(response: &OpsExecuteResponse, command: &str) -> String {
    let status = response.status.as_str();
    let message = str_value(response.result.get("message"))
        .or_else(|| {
            response
                .result
                .get("execution")
                .and_then(|value| str_value(value.get("message")))
        })
        .unwrap_or("Operation completed.");
    format!("{command}: {status}\n{message}")
}

fn command_for_capability(capability_id: &str) -> &'static str {
    match capability_id {
        "strategy.status" => "status",
        "strategy.list" => "strategies",
        "bot.status" => "bot_status",
        "bot.start" => "bot_start",
        "bot.stop" => "bot_stop",
        _ => "confirm",
    }
}

fn strategy_list_params(limit: i64, query: Option<String>) -> Value {
    let mut params = json!({ "limit": limit });
    if let Some(query) = query {
        params["query"] = json!(query);
    }
    params
}

fn is_uuid(value: &str) -> bool {
    Uuid::parse_str(value.trim()).is_ok()
}

fn request_key_part(value: &str) -> String {
    value
        .chars()
        .map(|ch| if ch.is_ascii_alphanumeric() { ch } else { '-' })
        .collect()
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

fn short_text(value: &str) -> String {
    value.chars().take(8).collect()
}

fn truncate_text(value: &str, max_chars: usize) -> String {
    if value.chars().count() <= max_chars {
        return value.to_string();
    }
    format!("{}...", value.chars().take(max_chars).collect::<String>())
}

fn format_score(value: f64) -> String {
    format!("{value:.2}")
}

fn render_stats_summary(stats: &Value) -> String {
    let Some(stats) = stats.as_object() else {
        return String::new();
    };
    ["orders", "trades", "pnl", "realized_pnl", "fees_paid"]
        .into_iter()
        .filter_map(|key| stats.get(key).map(|value| (key, value)))
        .map(|(key, value)| {
            if let Some(number) = value.as_f64() {
                format!("{key}={number:.2}")
            } else {
                format!("{key}={value}")
            }
        })
        .take(4)
        .collect::<Vec<_>>()
        .join(", ")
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
            parse_telegram_command("/bot_status 12345678-1234-1234-1234-123456789abc"),
            Some(TelegramParsedCommand::BotStatus {
                bot_id: Some("12345678-1234-1234-1234-123456789abc".to_string())
            })
        );
        assert_eq!(
            parse_telegram_command("/bot status 12345678-1234-1234-1234-123456789abc"),
            Some(TelegramParsedCommand::BotStatus {
                bot_id: Some("12345678-1234-1234-1234-123456789abc".to_string())
            })
        );
        assert_eq!(
            parse_telegram_command("боты"),
            Some(TelegramParsedCommand::Bots { limit: 10 })
        );
        assert_eq!(
            parse_telegram_command("/events 3"),
            Some(TelegramParsedCommand::DeliveryEvents { limit: 3 })
        );
        assert_eq!(
            parse_telegram_command("/strategies 7 mean reversion"),
            Some(TelegramParsedCommand::Strategies {
                limit: 7,
                query: Some("mean reversion".to_string())
            })
        );
        assert_eq!(
            parse_telegram_command("/strategy list 5 btc"),
            Some(TelegramParsedCommand::Strategies {
                limit: 5,
                query: Some("btc".to_string())
            })
        );
        assert_eq!(
            parse_telegram_command("/status 12345678-1234-1234-1234-123456789abc"),
            Some(TelegramParsedCommand::StrategyStatus {
                script_id: Some("12345678-1234-1234-1234-123456789abc".to_string())
            })
        );
        assert_eq!(
            parse_telegram_command("/strategy status 12345678-1234-1234-1234-123456789abc"),
            Some(TelegramParsedCommand::StrategyStatus {
                script_id: Some("12345678-1234-1234-1234-123456789abc".to_string())
            })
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
            parse_telegram_command("/bot_stop 12345678-1234-1234-1234-123456789abc"),
            Some(TelegramParsedCommand::ProposedWrite {
                command: "bot_stop".to_string(),
                capability_id: "bot.stop",
                script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
                bot_id: None
            })
        );
    }

    #[test]
    fn parses_confirm_commands_and_callbacks() {
        assert_eq!(
            parse_telegram_command("/confirm token-1"),
            Some(TelegramParsedCommand::Confirm {
                token: "token-1".to_string()
            })
        );
        assert_eq!(
            parse_telegram_callback("ops_confirm:token-2"),
            Some(TelegramParsedCommand::Confirm {
                token: "token-2".to_string()
            })
        );
        assert_eq!(parse_telegram_callback("noop"), None);
    }

    #[test]
    fn renders_write_confirmation_with_confirm_command() {
        let response = OpsExecuteResponse {
            execution_id: "confirm-1".to_string(),
            capability_id: "bot.stop".to_string(),
            status: "confirmation_required".to_string(),
            result: json!({
                "confirmation_token": "token-1",
                "risk_level": "high",
                "request_id": "telegram-command-1-2-bot_stop"
            }),
        };

        let rendered = render_confirmation_required(
            &response,
            "bot_stop",
            &json!({"script_id": "12345678-1234-1234-1234-123456789abc"}),
        );

        assert!(rendered.contains("Confirmation required for bot_stop (high)."));
        assert!(rendered.contains("/confirm token-1"));
        assert_eq!(
            confirmation_buttons(&response)
                .first()
                .and_then(|button| button.callback_data.as_deref()),
            Some("ops_confirm:token-1")
        );
    }

    #[test]
    fn ai_request_ids_use_safe_capability_segments() {
        assert_eq!(
            request_key_part("delivery.latest_events"),
            "delivery-latest-events"
        );
        assert_eq!(command_for_capability("bot.start"), "bot_start");
        assert_eq!(command_for_capability("strategy.status"), "status");
        assert_eq!(command_for_capability("strategy.list"), "strategies");
        assert_eq!(command_for_capability("bot.status"), "bot_status");
        assert_eq!(command_for_capability("bot.unknown"), "confirm");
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
    fn renders_bot_status_result_for_telegram() {
        let response = OpsExecuteResponse {
            execution_id: "exec-1".to_string(),
            capability_id: "bot.status".to_string(),
            status: "succeeded".to_string(),
            result: json!({
                "bot": {
                    "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                    "script_id": "87654321-aaaa-bbbb-cccc-123456789abc",
                    "status": "running",
                    "symbol": "BTCUSDT",
                    "timeframe": "1m",
                    "mode": "paper",
                    "latest_run": {
                        "status": "running",
                        "reason": "manual start",
                        "stats": {
                            "orders": 2,
                            "trades": 1,
                            "pnl": 12.345
                        }
                    }
                }
            }),
        };

        let rendered = render_bot_status_result(&response);

        assert!(rendered.contains("Bot 12345678: running"));
        assert!(rendered.contains("Market: BTCUSDT/1m paper"));
        assert!(rendered.contains("Strategy: 87654321"));
        assert!(rendered.contains("Latest run: running"));
        assert!(rendered.contains("Stats: orders=2.00, trades=1.00, pnl=12.35"));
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

    #[test]
    fn renders_strategy_list_result_for_telegram() {
        let response = OpsExecuteResponse {
            execution_id: "exec-1".to_string(),
            capability_id: "strategy.list".to_string(),
            status: "succeeded".to_string(),
            result: json!({
                "strategies": [{
                    "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                    "name": "Mean Reversion",
                    "kind": "strategy",
                    "is_public": false,
                    "version": 4
                }]
            }),
        };

        let rendered = render_strategy_list_result(&response);

        assert!(rendered.contains("Strategies: 1"));
        assert!(rendered.contains("12345678: Mean Reversion v4 private"));
        assert!(rendered.contains("Use /status <script_id>"));
    }

    #[test]
    fn renders_strategy_status_result_for_telegram() {
        let response = OpsExecuteResponse {
            execution_id: "exec-1".to_string(),
            capability_id: "strategy.status".to_string(),
            status: "succeeded".to_string(),
            result: json!({
                "script": {
                    "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                    "name": "Mean Reversion"
                },
                "compile": {
                    "status": "ready",
                    "stage": "done"
                },
                "passport": {
                    "readiness_label": "Launch ready",
                    "readiness_state": "ready",
                    "risk_level": "low"
                },
                "latest_health": {
                    "monitor_state": "healthy",
                    "health_score": 0.87
                },
                "decision": {
                    "label": "Run paper",
                    "state": "ready",
                    "reason": "Good forward score."
                },
                "bots": [{
                    "id": "bot-1"
                }]
            }),
        };

        let rendered = render_strategy_status_result(&response);

        assert!(rendered.contains("Strategy Mean Reversion (12345678)"));
        assert!(rendered.contains("Compile: ready/done"));
        assert!(rendered.contains("Passport: Launch ready, risk=low"));
        assert!(rendered.contains("Decision: Run paper"));
        assert!(rendered.contains("Bots: 1"));
        assert!(rendered.contains("Health: healthy, score=0.87"));
        assert!(rendered.contains("Reason: Good forward score."));
    }
}
