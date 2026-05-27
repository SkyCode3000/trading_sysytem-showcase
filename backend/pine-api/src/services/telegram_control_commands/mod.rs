use base64::Engine;
use once_cell::sync::Lazy;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::delivery::DeliveryPhoto;
use crate::error::ApiError;
use crate::repositories::ops_confirmation_repo::OpsConfirmationRepository;
use crate::repositories::telegram_control_context_repo::{
    empty_context_summary, TelegramControlContextRecord, TelegramControlContextRepository,
    UpsertTelegramControlContextParams,
};
use crate::services::ai::intent::{AiIntentMode, AiIntentResult};
use crate::services::ops::{self as ops_service, OpsExecuteRequest, OpsExecuteResponse};
use crate::services::telegram_control::settings::{
    command_group_allowed, is_group_chat_kind, parse_telegram_control_settings,
};
use crate::services::telegram_control::{TelegramControlMessage, TelegramControlSettings};
use crate::state::AppState;

mod buttons;
mod helpers;
mod parser;
mod renderers;
mod strategy_chart;
mod strategy_views;
mod types;

#[cfg(test)]
use buttons::confirmation_buttons;
use buttons::response_buttons;
use helpers::{command_request_id, is_uuid, request_key_part};
pub(crate) use parser::{parse_telegram_callback, parse_telegram_command};
#[cfg(test)]
use renderers::render_strategy_chart_result;
use renderers::{
    command_for_capability, render_ai_usage_result, render_bot_status_result, render_bots_result,
    render_capability_result, render_confirmation_required, render_delivery_events_result,
    render_job_status_result, render_jobs_result, render_market_price_result,
    render_market_quote_result, render_market_symbol_search_result,
    render_market_ticker_24h_result, render_scan_status_result, render_strategy_list_result,
    render_strategy_status_result, render_telegram_help_result, render_telegram_menu_text,
    render_telegram_session_result, render_workspace_stats_result, render_write_result,
    strategy_list_params, telegram_help_commands, telegram_session_params,
};
use strategy_chart::execute_strategy_chart_command;
use strategy_views::{
    execute_strategy_chart_market_command, execute_strategy_explain_command,
    execute_strategy_market_command, execute_strategy_market_list_edit_command,
    execute_strategy_market_list_reset_command, execute_strategy_market_list_set_command,
    execute_strategy_market_settings_command, execute_strategy_market_symbol_add_command,
    execute_strategy_market_symbol_add_prompt_command,
    execute_strategy_market_symbol_remove_command,
    execute_strategy_market_timeframe_toggle_command, execute_strategy_optimizer_command,
    execute_strategy_param_adjust_command, execute_strategy_param_edit_command,
    execute_strategy_param_options_command, execute_strategy_param_select_command,
    execute_strategy_param_set_exact_command, execute_strategy_param_toggle_command,
    execute_strategy_params_command,
};
#[cfg(test)]
pub(crate) use types::ParamAdjustDirection;
pub use types::TelegramControlCommandPreview;
pub(crate) use types::{TelegramCommandOrigin, TelegramParsedCommand};

const TELEGRAM_MENU_IMAGE_BYTES: &[u8] =
    include_bytes!("../../../assets/telegram/stratix-menu.png");

static TELEGRAM_MENU_IMAGE_BASE64: Lazy<String> =
    Lazy::new(|| base64::engine::general_purpose::STANDARD.encode(TELEGRAM_MENU_IMAGE_BYTES));

pub(crate) async fn execute_telegram_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message: &TelegramControlMessage,
    command: TelegramParsedCommand,
) -> Result<TelegramControlCommandPreview, ApiError> {
    execute_telegram_command_from_origin(
        state,
        user_id,
        update_id,
        chat_id,
        message,
        TelegramCommandOrigin::Text,
        command,
    )
    .await
}

pub(crate) async fn execute_telegram_command_from_origin(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message: &TelegramControlMessage,
    origin: TelegramCommandOrigin,
    command: TelegramParsedCommand,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let command = apply_context_to_command(state, user_id, chat_id, command).await?;
    if matches!(command, TelegramParsedCommand::ClearContext) {
        return clear_context_command(state, user_id, chat_id).await;
    }
    let settings = load_control_settings(state, user_id).await?;
    if let Some(blocked) = preflight_command_policy(&settings, message, &command) {
        return Ok(blocked);
    }

    let preview = match command {
        TelegramParsedCommand::Help => {
            execute_read_only_command(
                state,
                user_id,
                "help",
                "telegram.help",
                json!({ "commands": telegram_help_commands() }),
                command_request_id(update_id, message.message_id, "help"),
                render_telegram_help_result,
            )
            .await
        }
        TelegramParsedCommand::Menu => Ok(render_menu_command("menu")),
        TelegramParsedCommand::Start => Ok(render_menu_command("start")),
        TelegramParsedCommand::WhoAmI => {
            execute_read_only_command(
                state,
                user_id,
                "whoami",
                "telegram.session",
                telegram_session_params(user_id, chat_id, message),
                command_request_id(update_id, message.message_id, "whoami"),
                render_telegram_session_result,
            )
            .await
        }
        TelegramParsedCommand::ClearContext => Ok(render_static_command(
            "clear",
            "not_implemented",
            None,
            json!({}),
            "Context reset is planned, but no Telegram conversation context is stored yet."
                .to_string(),
        )),
        TelegramParsedCommand::RefreshContext
        | TelegramParsedCommand::DetailsContext
        | TelegramParsedCommand::LatestContext => Ok(render_missing_context_command("followup")),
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
        TelegramParsedCommand::ScanStatus { script_id } => {
            execute_scan_status_command(state, user_id, update_id, message.message_id, script_id)
                .await
        }
        TelegramParsedCommand::Stats => {
            execute_read_only_command(
                state,
                user_id,
                "stats",
                "workspace.stats",
                json!({}),
                command_request_id(update_id, message.message_id, "stats"),
                render_workspace_stats_result,
            )
            .await
        }
        TelegramParsedCommand::Price { symbol } => {
            execute_market_price_command(state, user_id, update_id, message.message_id, symbol)
                .await
        }
        TelegramParsedCommand::Quote { symbol } => {
            execute_market_quote_command(state, user_id, update_id, message.message_id, symbol)
                .await
        }
        TelegramParsedCommand::Ticker24h { symbol } => {
            execute_market_ticker_24h_command(state, user_id, update_id, message.message_id, symbol)
                .await
        }
        TelegramParsedCommand::SymbolSearch { query } => {
            execute_market_symbol_search_command(
                state,
                user_id,
                update_id,
                message.message_id,
                query,
            )
            .await
        }
        TelegramParsedCommand::Jobs { limit } => {
            execute_read_only_command(
                state,
                user_id,
                "jobs",
                "ops.jobs",
                json!({ "limit": limit, "surface": "telegram" }),
                command_request_id(update_id, message.message_id, "jobs"),
                render_jobs_result,
            )
            .await
        }
        TelegramParsedCommand::AiUsage { lookback_hours } => {
            execute_read_only_command(
                state,
                user_id,
                "ai_usage",
                "system.ai_usage",
                json!({ "lookback_hours": lookback_hours }),
                command_request_id(update_id, message.message_id, "ai_usage"),
                render_ai_usage_result,
            )
            .await
        }
        TelegramParsedCommand::JobStatus { job_id } => {
            execute_job_status_command(state, user_id, update_id, message.message_id, job_id).await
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
        TelegramParsedCommand::Strategies {
            limit,
            offset,
            query,
        } => {
            execute_read_only_command(
                state,
                user_id,
                "strategies",
                "strategy.list",
                strategy_list_params(limit, offset, query),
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
        TelegramParsedCommand::StrategyChart {
            script_id,
            symbol,
            timeframe,
        } => {
            execute_strategy_chart_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                script_id,
                symbol,
                timeframe,
                None,
            )
            .await
        }
        TelegramParsedCommand::StrategyMarketListEdit { list } => {
            execute_strategy_market_list_edit_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                &list,
            )
            .await
        }
        TelegramParsedCommand::StrategyMarketSettings => {
            execute_strategy_market_settings_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
            )
            .await
        }
        TelegramParsedCommand::StrategyMarketSymbolAddPrompt => {
            execute_strategy_market_symbol_add_prompt_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
            )
            .await
        }
        TelegramParsedCommand::StrategyMarketSymbolAdd { value } => {
            execute_strategy_market_symbol_add_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                &value,
            )
            .await
        }
        TelegramParsedCommand::StrategyMarketSymbolRemove { symbol } => {
            execute_strategy_market_symbol_remove_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                &symbol,
            )
            .await
        }
        TelegramParsedCommand::StrategyMarketTimeframeToggle { timeframe } => {
            execute_strategy_market_timeframe_toggle_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                &timeframe,
            )
            .await
        }
        TelegramParsedCommand::StrategyMarketListSet { list, value } => {
            execute_strategy_market_list_set_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                &list,
                &value,
            )
            .await
        }
        TelegramParsedCommand::StrategyMarketListReset { list } => {
            execute_strategy_market_list_reset_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                &list,
            )
            .await
        }
        TelegramParsedCommand::StrategyChartMarket {
            script_id,
            symbol,
            timeframe,
        } => {
            execute_strategy_chart_market_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                script_id,
                symbol,
                timeframe,
            )
            .await
        }
        TelegramParsedCommand::StrategyParams {
            script_id,
            symbol,
            timeframe,
        } => {
            execute_strategy_params_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                script_id,
                symbol,
                timeframe,
                None,
            )
            .await
        }
        TelegramParsedCommand::StrategyParamAdjust {
            param_index,
            direction,
        } => {
            execute_strategy_param_adjust_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                param_index,
                direction,
            )
            .await
        }
        TelegramParsedCommand::StrategyParamToggle { param_index } => {
            execute_strategy_param_toggle_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                param_index,
            )
            .await
        }
        TelegramParsedCommand::StrategyParamEdit { param_index } => {
            execute_strategy_param_edit_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                param_index,
            )
            .await
        }
        TelegramParsedCommand::StrategyParamOptions { param_index } => {
            execute_strategy_param_options_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                param_index,
            )
            .await
        }
        TelegramParsedCommand::StrategyParamSelect {
            param_index,
            option_index,
        } => {
            execute_strategy_param_select_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                param_index,
                option_index,
            )
            .await
        }
        TelegramParsedCommand::StrategyParamSetExact { param_index, value } => {
            execute_strategy_param_set_exact_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                param_index,
                &value,
            )
            .await
        }
        TelegramParsedCommand::StrategyOptimizer { script_id } => {
            execute_strategy_optimizer_command(
                state,
                user_id,
                update_id,
                message.message_id,
                script_id,
            )
            .await
        }
        TelegramParsedCommand::StrategyMarket {
            script_id,
            symbol,
            timeframe,
        } => {
            execute_strategy_market_command(
                state,
                user_id,
                update_id,
                message.message_id,
                script_id,
                symbol,
                timeframe,
            )
            .await
        }
        TelegramParsedCommand::StrategyExplain { script_id } => {
            execute_strategy_explain_command(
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
                chat_id,
                message.message_id,
                &command,
                capability_id,
                script_id,
                bot_id,
            )
            .await
        }
        TelegramParsedCommand::Confirm { token } => {
            if !origin.allows_confirmation_execution() {
                return Ok(render_confirmation_origin_blocked(origin));
            }
            execute_confirmation_token(state, user_id, chat_id, &message.chat.kind, &token).await
        }
        TelegramParsedCommand::CancelConfirmation { token } => {
            if !origin.allows_confirmation_execution() {
                return Ok(render_confirmation_origin_blocked(origin));
            }
            execute_cancel_confirmation_token(state, user_id, chat_id, &token).await
        }
        TelegramParsedCommand::Unsupported { command } => Ok(render_static_command(
            &command,
            "unsupported",
            None,
            json!({}),
            format!("Unknown Telegram command '{command}'. Use /help for available commands."),
        )),
        TelegramParsedCommand::MissingContext { command } => {
            Ok(render_missing_context_command(&command))
        }
    }?;
    persist_command_context(state, user_id, chat_id, message.message_id, &preview).await?;
    Ok(preview)
}

pub(crate) async fn execute_ai_intent_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message: &TelegramControlMessage,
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
    let settings = load_control_settings(state, user_id).await?;
    if !command_group_allowed(&settings, capability_id) {
        return Ok(Some(render_static_command(
            command,
            "disabled_command_group",
            Some(capability_id),
            params,
            "This Telegram Control command group is disabled for this workspace.".to_string(),
        )));
    }
    if settings.group_chats_read_only
        && is_group_chat_kind(&message.chat.kind)
        && is_write_capability(capability_id)
    {
        return Ok(Some(render_static_command(
            command,
            "group_read_only",
            Some(capability_id),
            params,
            "Group chats are read-only for Telegram Control. Use a private linked chat for write actions."
                .to_string(),
        )));
    }
    let message_id = message.message_id;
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
            confirmation_chat_id: Some(chat_id.to_string()),
            params: params.clone(),
        },
    )
    .await?;
    let reply_text = render_capability_result(&ops, command, &params);
    let buttons = response_buttons(command, &params, &ops);
    Ok(Some(TelegramControlCommandPreview {
        command: command.to_string(),
        status: ops.status.clone(),
        capability_id: Some(capability_id.to_string()),
        params,
        reply_text,
        buttons,
        photo: None,
        ops: Some(ops),
    }))
}

async fn execute_write_confirmation_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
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
            confirmation_chat_id: Some(chat_id.to_string()),
            params: params.clone(),
        },
    )
    .await?;
    let reply_text = if ops.status == "confirmation_required" {
        render_confirmation_required(&ops, command, &params)
    } else {
        render_write_result(&ops, command)
    };
    let buttons = response_buttons(command, &params, &ops);
    Ok(TelegramControlCommandPreview {
        command: command.to_string(),
        status: ops.status.clone(),
        capability_id: Some(capability_id.to_string()),
        params,
        reply_text,
        buttons,
        photo: None,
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

async fn execute_scan_status_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    script_id: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = script_id.filter(|value| is_uuid(value)) else {
        return Ok(render_static_command(
            "scan_status",
            "missing_params",
            Some("scan.status"),
            json!({}),
            "Command 'scan_status' needs a strategy script_id. Use: /scan_status <script_id>"
                .to_string(),
        ));
    };
    execute_read_only_command(
        state,
        user_id,
        "scan_status",
        "scan.status",
        json!({ "script_id": script_id }),
        command_request_id(update_id, message_id, "scan_status"),
        render_scan_status_result,
    )
    .await
}

async fn execute_market_price_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    symbol: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    execute_market_symbol_command(
        state,
        user_id,
        update_id,
        message_id,
        "price",
        "market.price",
        symbol,
        "Command 'price' needs a symbol. Use: /price SOLUSDT",
        render_market_price_result,
    )
    .await
}

async fn execute_market_quote_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    symbol: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    execute_market_symbol_command(
        state,
        user_id,
        update_id,
        message_id,
        "quote",
        "market.quote",
        symbol,
        "Command 'quote' needs a symbol. Use: /quote SOLUSDT",
        render_market_quote_result,
    )
    .await
}

async fn execute_market_ticker_24h_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    symbol: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    execute_market_symbol_command(
        state,
        user_id,
        update_id,
        message_id,
        "ticker",
        "market.ticker_24h",
        symbol,
        "Command 'ticker' needs a symbol. Use: /ticker SOLUSDT",
        render_market_ticker_24h_result,
    )
    .await
}

async fn execute_market_symbol_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    command: &'static str,
    capability_id: &'static str,
    symbol: Option<String>,
    missing_params_message: &'static str,
    render: fn(&OpsExecuteResponse) -> String,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(symbol) = symbol
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
    else {
        return Ok(render_static_command(
            command,
            "missing_params",
            Some(capability_id),
            json!({}),
            missing_params_message.to_string(),
        ));
    };
    execute_read_only_command(
        state,
        user_id,
        command,
        capability_id,
        json!({ "symbol": symbol }),
        command_request_id(update_id, message_id, command),
        render,
    )
    .await
}

async fn execute_market_symbol_search_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    query: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(query) = query
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
    else {
        return Ok(render_static_command(
            "symbol_search",
            "missing_params",
            Some("market.symbol_search"),
            json!({}),
            "Command 'symbol_search' needs a query. Use: /symbol_search SOL".to_string(),
        ));
    };
    execute_read_only_command(
        state,
        user_id,
        "symbol_search",
        "market.symbol_search",
        json!({ "query": query, "limit": 10 }),
        command_request_id(update_id, message_id, "symbol_search"),
        render_market_symbol_search_result,
    )
    .await
}

async fn execute_job_status_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    job_id: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(job_id) = job_id.filter(|value| is_uuid(value)) else {
        return Ok(render_static_command(
            "job",
            "missing_params",
            Some("ops.job_status"),
            json!({}),
            "Command 'job' needs a job_id. Use: /job <job_id>".to_string(),
        ));
    };
    execute_read_only_command(
        state,
        user_id,
        "job",
        "ops.job_status",
        json!({ "job_id": job_id }),
        command_request_id(update_id, message_id, "job"),
        render_job_status_result,
    )
    .await
}

async fn execute_confirmation_token(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    chat_kind: &str,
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
    if record.chat_id.as_deref() != Some(chat_id) {
        return Ok(render_static_command(
            "confirm",
            "invalid_confirmation_chat",
            Some(&record.capability_id),
            json!({ "request_id": record.request_id }),
            "This confirmation token belongs to a different Telegram chat.".to_string(),
        ));
    }
    if is_group_chat_kind(chat_kind) && is_write_capability(&record.capability_id) {
        return Ok(render_static_command(
            "confirm",
            "group_read_only",
            Some(&record.capability_id),
            json!({ "request_id": record.request_id }),
            "Group chats are read-only for Telegram Control. Open a private linked chat to confirm write actions."
                .to_string(),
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
            confirmation_chat_id: Some(chat_id.to_string()),
            params: record.params_preview.clone(),
        },
    )
    .await?;
    let command = command_for_capability(&record.capability_id);
    let reply_text = render_write_result(&ops, command);
    let buttons = response_buttons(command, &record.params_preview, &ops);
    Ok(TelegramControlCommandPreview {
        command: command.to_string(),
        status: ops.status.clone(),
        capability_id: Some(record.capability_id),
        params: record.params_preview,
        reply_text,
        buttons,
        photo: None,
        ops: Some(ops),
    })
}

async fn execute_cancel_confirmation_token(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    token: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let token = token.trim();
    if token.is_empty() {
        return Ok(render_static_command(
            "cancel",
            "missing_params",
            None,
            json!({}),
            "Confirmation token is required. Use: /cancel <token>".to_string(),
        ));
    }

    let repo = OpsConfirmationRepository::new(state.db().pool().clone());
    let Some(record) = repo
        .cancel_pending_by_token(user_id, "telegram", token, Some(chat_id))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Ok(render_static_command(
            "cancel",
            "invalid_confirmation",
            None,
            json!({ "token": token }),
            "Confirmation token is invalid, expired, already used, or already canceled."
                .to_string(),
        ));
    };
    Ok(render_static_command(
        "cancel",
        "confirmation_canceled",
        Some(&record.capability_id),
        json!({
            "request_id": record.request_id,
            "confirmation_token": record.token,
            "capability_id": record.capability_id,
        }),
        "Confirmation canceled. Nothing was changed.".to_string(),
    ))
}

async fn load_control_settings(
    state: &AppState,
    user_id: Uuid,
) -> Result<TelegramControlSettings, ApiError> {
    let profile = state
        .user_repo()
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(profile
        .as_ref()
        .map(|profile| parse_telegram_control_settings(&profile.settings))
        .unwrap_or_default())
}

fn preflight_command_policy(
    settings: &TelegramControlSettings,
    message: &TelegramControlMessage,
    command: &TelegramParsedCommand,
) -> Option<TelegramControlCommandPreview> {
    let capability_id = capability_for_parsed_command(command)?;
    if !command_group_allowed(settings, capability_id) {
        return Some(render_static_command(
            command_for_capability(capability_id),
            "disabled_command_group",
            Some(capability_id),
            json!({}),
            "This Telegram Control command group is disabled for this workspace.".to_string(),
        ));
    }
    if is_group_chat_kind(&message.chat.kind) && is_write_capability(capability_id) {
        return Some(render_static_command(
            command_for_capability(capability_id),
            "group_read_only",
            Some(capability_id),
            json!({}),
            "Group chats are read-only for Telegram Control. Use a private linked chat for write actions."
                .to_string(),
        ));
    }
    None
}

fn capability_for_parsed_command(command: &TelegramParsedCommand) -> Option<&'static str> {
    match command {
        TelegramParsedCommand::Help => Some("telegram.help"),
        TelegramParsedCommand::Menu => None,
        TelegramParsedCommand::WhoAmI => Some("telegram.session"),
        TelegramParsedCommand::Bots { .. } => Some("bot.list"),
        TelegramParsedCommand::BotStatus { .. } => Some("bot.status"),
        TelegramParsedCommand::ScanStatus { .. } => Some("scan.status"),
        TelegramParsedCommand::Stats => Some("workspace.stats"),
        TelegramParsedCommand::Price { .. } => Some("market.price"),
        TelegramParsedCommand::Quote { .. } => Some("market.quote"),
        TelegramParsedCommand::Ticker24h { .. } => Some("market.ticker_24h"),
        TelegramParsedCommand::SymbolSearch { .. } => Some("market.symbol_search"),
        TelegramParsedCommand::Jobs { .. } => Some("ops.jobs"),
        TelegramParsedCommand::AiUsage { .. } => Some("system.ai_usage"),
        TelegramParsedCommand::JobStatus { .. } => Some("ops.job_status"),
        TelegramParsedCommand::DeliveryEvents { .. } => Some("delivery.latest_events"),
        TelegramParsedCommand::Strategies { .. } => Some("strategy.list"),
        TelegramParsedCommand::StrategyStatus { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyChart { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyChartMarket { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyMarketSettings => Some("strategy.status"),
        TelegramParsedCommand::StrategyMarketSymbolAddPrompt => Some("strategy.status"),
        TelegramParsedCommand::StrategyMarketSymbolAdd { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyMarketSymbolRemove { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyMarketTimeframeToggle { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyMarketListEdit { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyMarketListSet { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyMarketListReset { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyParams { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyParamAdjust { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyParamToggle { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyParamEdit { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyParamOptions { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyParamSelect { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyParamSetExact { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyOptimizer { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyMarket { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyExplain { .. } => Some("strategy.status"),
        TelegramParsedCommand::ProposedWrite { capability_id, .. } => Some(*capability_id),
        TelegramParsedCommand::Confirm { .. }
        | TelegramParsedCommand::CancelConfirmation { .. } => None,
        TelegramParsedCommand::Start
        | TelegramParsedCommand::ClearContext
        | TelegramParsedCommand::RefreshContext
        | TelegramParsedCommand::DetailsContext
        | TelegramParsedCommand::LatestContext
        | TelegramParsedCommand::Unsupported { .. }
        | TelegramParsedCommand::MissingContext { .. } => None,
    }
}

fn is_write_capability(capability_id: &str) -> bool {
    matches!(capability_id, "bot.start" | "bot.stop" | "optimizer.run")
}

async fn clear_context_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let repo = TelegramControlContextRepository::new(state.db().pool().clone());
    repo.clear(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(render_static_command(
        "clear",
        "cleared",
        None,
        empty_context_summary(),
        "Telegram Control context cleared for this chat.".to_string(),
    ))
}

async fn apply_context_to_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    command: TelegramParsedCommand,
) -> Result<TelegramParsedCommand, ApiError> {
    if !command_needs_context(&command) {
        return Ok(command);
    }

    let repo = TelegramControlContextRepository::new(state.db().pool().clone());
    let context = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(command_with_context(command, context.as_ref()))
}

fn command_needs_context(command: &TelegramParsedCommand) -> bool {
    matches!(
        command,
        TelegramParsedCommand::BotStatus { bot_id: None }
            | TelegramParsedCommand::ScanStatus { script_id: None }
            | TelegramParsedCommand::JobStatus { job_id: None }
            | TelegramParsedCommand::StrategyStatus { script_id: None }
            | TelegramParsedCommand::StrategyChart {
                script_id: None,
                ..
            }
            | TelegramParsedCommand::StrategyChartMarket {
                script_id: None,
                ..
            }
            | TelegramParsedCommand::StrategyMarketSettings
            | TelegramParsedCommand::StrategyMarketSymbolAddPrompt
            | TelegramParsedCommand::StrategyMarketSymbolAdd { .. }
            | TelegramParsedCommand::StrategyMarketSymbolRemove { .. }
            | TelegramParsedCommand::StrategyMarketTimeframeToggle { .. }
            | TelegramParsedCommand::StrategyMarketListEdit { .. }
            | TelegramParsedCommand::StrategyMarketListSet { .. }
            | TelegramParsedCommand::StrategyMarketListReset { .. }
            | TelegramParsedCommand::StrategyParams {
                script_id: None,
                ..
            }
            | TelegramParsedCommand::StrategyParamAdjust { .. }
            | TelegramParsedCommand::StrategyParamToggle { .. }
            | TelegramParsedCommand::StrategyParamEdit { .. }
            | TelegramParsedCommand::StrategyParamOptions { .. }
            | TelegramParsedCommand::StrategyParamSelect { .. }
            | TelegramParsedCommand::StrategyParamSetExact { .. }
            | TelegramParsedCommand::StrategyOptimizer { script_id: None }
            | TelegramParsedCommand::StrategyMarket {
                script_id: None,
                ..
            }
            | TelegramParsedCommand::StrategyExplain { script_id: None }
            | TelegramParsedCommand::ProposedWrite {
                capability_id: "optimizer.run",
                script_id: None,
                ..
            }
            | TelegramParsedCommand::RefreshContext
            | TelegramParsedCommand::DetailsContext
            | TelegramParsedCommand::LatestContext
    )
}

fn command_with_context(
    command: TelegramParsedCommand,
    context: Option<&TelegramControlContextRecord>,
) -> TelegramParsedCommand {
    let Some(context) = context else {
        return match command {
            TelegramParsedCommand::RefreshContext => TelegramParsedCommand::MissingContext {
                command: "refresh".to_string(),
            },
            TelegramParsedCommand::DetailsContext => TelegramParsedCommand::MissingContext {
                command: "details".to_string(),
            },
            TelegramParsedCommand::LatestContext => TelegramParsedCommand::MissingContext {
                command: "latest".to_string(),
            },
            TelegramParsedCommand::StrategyMarketSettings => {
                TelegramParsedCommand::MissingContext {
                    command: "market_settings".to_string(),
                }
            }
            TelegramParsedCommand::StrategyMarketSymbolAddPrompt
            | TelegramParsedCommand::StrategyMarketSymbolAdd { .. }
            | TelegramParsedCommand::StrategyMarketSymbolRemove { .. }
            | TelegramParsedCommand::StrategyMarketTimeframeToggle { .. }
            | TelegramParsedCommand::StrategyMarketListEdit { .. }
            | TelegramParsedCommand::StrategyMarketListSet { .. }
            | TelegramParsedCommand::StrategyMarketListReset { .. } => {
                TelegramParsedCommand::MissingContext {
                    command: "market_settings".to_string(),
                }
            }
            other => other,
        };
    };
    match command {
        TelegramParsedCommand::BotStatus { bot_id: None } => TelegramParsedCommand::BotStatus {
            bot_id: context.last_bot_id.map(|id| id.to_string()),
        },
        TelegramParsedCommand::ScanStatus { script_id: None } => {
            TelegramParsedCommand::ScanStatus {
                script_id: context.last_strategy_id.map(|id| id.to_string()),
            }
        }
        TelegramParsedCommand::ProposedWrite {
            command,
            capability_id: "optimizer.run",
            script_id: None,
            bot_id,
        } => TelegramParsedCommand::ProposedWrite {
            command,
            capability_id: "optimizer.run",
            script_id: context.last_strategy_id.map(|id| id.to_string()),
            bot_id,
        },
        TelegramParsedCommand::JobStatus { job_id: None } => TelegramParsedCommand::JobStatus {
            job_id: context.last_ops_job_id.map(|id| id.to_string()),
        },
        TelegramParsedCommand::StrategyStatus { script_id: None } => {
            TelegramParsedCommand::StrategyStatus {
                script_id: context.last_strategy_id.map(|id| id.to_string()),
            }
        }
        TelegramParsedCommand::StrategyChart {
            script_id: None,
            symbol,
            timeframe,
        } => TelegramParsedCommand::StrategyChart {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
            symbol,
            timeframe,
        },
        TelegramParsedCommand::StrategyChartMarket {
            script_id: None,
            symbol,
            timeframe,
        } => TelegramParsedCommand::StrategyChartMarket {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
            symbol,
            timeframe,
        },
        TelegramParsedCommand::StrategyParams {
            script_id: None,
            symbol,
            timeframe,
        } => TelegramParsedCommand::StrategyParams {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
            symbol,
            timeframe,
        },
        TelegramParsedCommand::StrategyOptimizer { script_id: None } => {
            TelegramParsedCommand::StrategyOptimizer {
                script_id: context.last_strategy_id.map(|id| id.to_string()),
            }
        }
        TelegramParsedCommand::StrategyMarket {
            script_id: None,
            symbol,
            timeframe,
        } => TelegramParsedCommand::StrategyMarket {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
            symbol,
            timeframe,
        },
        TelegramParsedCommand::StrategyExplain { script_id: None } => {
            TelegramParsedCommand::StrategyExplain {
                script_id: context.last_strategy_id.map(|id| id.to_string()),
            }
        }
        TelegramParsedCommand::RefreshContext => refresh_command_from_context(context),
        TelegramParsedCommand::DetailsContext => details_command_from_context(context),
        TelegramParsedCommand::LatestContext => latest_command_from_context(context),
        other => other,
    }
}

fn refresh_command_from_context(context: &TelegramControlContextRecord) -> TelegramParsedCommand {
    match context.last_command.as_deref() {
        Some("help") => TelegramParsedCommand::Help,
        Some("menu") | Some("start") => TelegramParsedCommand::Menu,
        Some("whoami") => TelegramParsedCommand::WhoAmI,
        Some("bots") => TelegramParsedCommand::Bots { limit: 10 },
        Some("bot_status") => TelegramParsedCommand::BotStatus {
            bot_id: context.last_bot_id.map(|id| id.to_string()),
        },
        Some("scan_status") => TelegramParsedCommand::ScanStatus {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
        },
        Some("scan_run") => TelegramParsedCommand::ScanStatus {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
        },
        Some("stats") => TelegramParsedCommand::Stats,
        Some("jobs") => TelegramParsedCommand::Jobs { limit: 10 },
        Some("job") => TelegramParsedCommand::JobStatus {
            job_id: context.last_ops_job_id.map(|id| id.to_string()),
        },
        Some("events") => TelegramParsedCommand::DeliveryEvents { limit: 5 },
        Some("strategies") => TelegramParsedCommand::Strategies {
            limit: 10,
            offset: 0,
            query: None,
        },
        Some("status") => TelegramParsedCommand::StrategyStatus {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
        },
        Some("chart") => TelegramParsedCommand::StrategyChart {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
            symbol: None,
            timeframe: None,
        },
        Some("params") => TelegramParsedCommand::StrategyParams {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
            symbol: None,
            timeframe: None,
        },
        Some("optimizer") => TelegramParsedCommand::StrategyOptimizer {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
        },
        Some("market") => TelegramParsedCommand::StrategyMarket {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
            symbol: None,
            timeframe: None,
        },
        Some("explain") => TelegramParsedCommand::StrategyExplain {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
        },
        _ => TelegramParsedCommand::MissingContext {
            command: "refresh".to_string(),
        },
    }
}

fn details_command_from_context(context: &TelegramControlContextRecord) -> TelegramParsedCommand {
    match context.last_command.as_deref() {
        Some("jobs") | Some("job") if context.last_ops_job_id.is_some() => {
            TelegramParsedCommand::JobStatus {
                job_id: context.last_ops_job_id.map(|id| id.to_string()),
            }
        }
        Some("bots") | Some("bot_status") if context.last_bot_id.is_some() => {
            TelegramParsedCommand::BotStatus {
                bot_id: context.last_bot_id.map(|id| id.to_string()),
            }
        }
        Some("scan_status") if context.last_strategy_id.is_some() => {
            TelegramParsedCommand::ScanStatus {
                script_id: context.last_strategy_id.map(|id| id.to_string()),
            }
        }
        Some("strategies") | Some("status") if context.last_strategy_id.is_some() => {
            TelegramParsedCommand::StrategyStatus {
                script_id: context.last_strategy_id.map(|id| id.to_string()),
            }
        }
        _ if context.last_bot_id.is_some() => TelegramParsedCommand::BotStatus {
            bot_id: context.last_bot_id.map(|id| id.to_string()),
        },
        _ if context.last_strategy_id.is_some() => TelegramParsedCommand::StrategyStatus {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
        },
        _ if context.last_ops_job_id.is_some() => TelegramParsedCommand::JobStatus {
            job_id: context.last_ops_job_id.map(|id| id.to_string()),
        },
        _ => TelegramParsedCommand::MissingContext {
            command: "details".to_string(),
        },
    }
}

fn latest_command_from_context(context: &TelegramControlContextRecord) -> TelegramParsedCommand {
    if let Some(script_id) = context.last_strategy_id {
        return TelegramParsedCommand::ScanStatus {
            script_id: Some(script_id.to_string()),
        };
    }
    if let Some(job_id) = context.last_ops_job_id {
        return TelegramParsedCommand::JobStatus {
            job_id: Some(job_id.to_string()),
        };
    }
    if let Some(bot_id) = context.last_bot_id {
        return TelegramParsedCommand::BotStatus {
            bot_id: Some(bot_id.to_string()),
        };
    }
    TelegramParsedCommand::MissingContext {
        command: "latest".to_string(),
    }
}

async fn persist_command_context(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    message_id: i64,
    preview: &TelegramControlCommandPreview,
) -> Result<(), ApiError> {
    if matches!(
        preview.status.as_str(),
        "unsupported"
            | "missing_params"
            | "missing_context"
            | "invalid_params"
            | "invalid_confirmation"
            | "confirmation_blocked"
    ) {
        return Ok(());
    }

    let ids = context_ids_from_preview(preview);
    let repo = TelegramControlContextRepository::new(state.db().pool().clone());
    let previous = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let params = merge_persistent_context_params(&preview.params, previous.as_ref());
    let summary = json!({
        "command": preview.command,
        "status": preview.status,
        "capability_id": preview.capability_id,
        "last_strategy_id": ids.last_strategy_id.map(|id| id.to_string()),
        "last_bot_id": ids.last_bot_id.map(|id| id.to_string()),
        "last_ops_job_id": ids.last_ops_job_id.map(|id| id.to_string()),
        "params": params,
    });
    repo.upsert(UpsertTelegramControlContextParams {
        user_id,
        chat_id: chat_id.to_string(),
        last_command: Some(preview.command.clone()),
        last_message_id: Some(message_id),
        last_strategy_id: ids.last_strategy_id,
        last_bot_id: ids.last_bot_id,
        last_ops_job_id: ids.last_ops_job_id,
        locale: None,
        last_result_summary: summary,
    })
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(())
}

fn merge_persistent_context_params(
    params: &Value,
    previous: Option<&TelegramControlContextRecord>,
) -> Value {
    let mut merged = params.clone();
    let Some(object) = merged.as_object_mut() else {
        return merged;
    };
    let previous_params = previous
        .and_then(|context| context.last_result_summary.get("params"))
        .and_then(Value::as_object);
    for key in ["market_symbols", "market_timeframes"] {
        if object.contains_key(key) {
            continue;
        }
        if let Some(value) = previous_params.and_then(|params| params.get(key)).cloned() {
            object.insert(key.to_string(), value);
        }
    }
    merged
}

#[derive(Debug, Default, PartialEq, Eq)]
struct ContextIds {
    last_strategy_id: Option<Uuid>,
    last_bot_id: Option<Uuid>,
    last_ops_job_id: Option<Uuid>,
}

fn context_ids_from_preview(preview: &TelegramControlCommandPreview) -> ContextIds {
    let result = preview.ops.as_ref().map(|ops| &ops.result);
    ContextIds {
        last_strategy_id: uuid_from_path(&preview.params, &["script_id"])
            .or_else(|| result.and_then(|value| uuid_from_path(value, &["script", "id"])))
            .or_else(|| {
                result.and_then(|value| uuid_from_path(value, &["snapshot", "script", "id"]))
            })
            .or_else(|| result.and_then(|value| uuid_from_path(value, &["bot", "script_id"])))
            .or_else(|| result.and_then(|value| first_uuid_in_array(value, "strategies", "id"))),
        last_bot_id: uuid_from_path(&preview.params, &["bot_id"])
            .or_else(|| result.and_then(|value| uuid_from_path(value, &["bot", "id"])))
            .or_else(|| result.and_then(|value| first_uuid_in_array(value, "bots", "id"))),
        last_ops_job_id: uuid_from_path(&preview.params, &["job_id"])
            .or_else(|| {
                preview
                    .ops
                    .as_ref()
                    .and_then(|ops| parse_uuid(&ops.execution_id))
            })
            .or_else(|| result.and_then(|value| uuid_from_path(value, &["job", "id"])))
            .or_else(|| result.and_then(|value| first_uuid_in_array(value, "jobs", "id"))),
    }
}

fn uuid_from_path(value: &Value, path: &[&str]) -> Option<Uuid> {
    let mut current = value;
    for key in path {
        current = current.get(*key)?;
    }
    current.as_str().and_then(parse_uuid)
}

fn first_uuid_in_array(value: &Value, array_key: &str, id_key: &str) -> Option<Uuid> {
    value
        .get(array_key)
        .and_then(Value::as_array)
        .and_then(|items| items.first())
        .and_then(|item| item.get(id_key))
        .and_then(Value::as_str)
        .and_then(parse_uuid)
}

fn parse_uuid(value: &str) -> Option<Uuid> {
    Uuid::parse_str(value).ok()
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
            confirmation_chat_id: None,
            params: params.clone(),
        },
    )
    .await?;
    let reply_text = render(&ops);
    let buttons = response_buttons(command, &params, &ops);
    Ok(TelegramControlCommandPreview {
        command: command.to_string(),
        status: ops.status.clone(),
        capability_id: Some(capability_id.to_string()),
        params,
        reply_text,
        buttons,
        photo: None,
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
        photo: None,
        ops: None,
    }
}

fn render_menu_command(command: &str) -> TelegramControlCommandPreview {
    let mut preview = render_static_command(
        command,
        "rendered",
        None,
        json!({ "screen": "menu" }),
        render_telegram_menu_text(),
    );
    preview.buttons = response_buttons(
        "menu",
        &preview.params,
        &OpsExecuteResponse {
            execution_id: String::new(),
            capability_id: "telegram.menu".to_string(),
            status: "succeeded".to_string(),
            result: json!({}),
        },
    );
    preview.photo = Some(telegram_menu_photo());
    preview
}

fn telegram_menu_photo() -> DeliveryPhoto {
    DeliveryPhoto {
        bytes_base64: TELEGRAM_MENU_IMAGE_BASE64.clone(),
        filename: "stratix-menu.png".to_string(),
    }
}

fn render_confirmation_origin_blocked(
    origin: TelegramCommandOrigin,
) -> TelegramControlCommandPreview {
    render_static_command(
        "confirm",
        "confirmation_blocked",
        None,
        json!({
            "origin": origin.as_str(),
            "reason": "typed_or_callback_confirmation_required"
        }),
        "Confirmation was not executed. For safety, confirmations must use the Confirm button or a typed /confirm command."
            .to_string(),
    )
}

fn render_missing_context_command(command: &str) -> TelegramControlCommandPreview {
    render_static_command(
        command,
        "missing_context",
        None,
        json!({ "command": command }),
        "No Telegram Control context is available yet. Run a concrete command first, for example /strategies, /bots, /jobs, or /status <script_id>."
            .to_string(),
    )
}

#[cfg(test)]
mod tests;
