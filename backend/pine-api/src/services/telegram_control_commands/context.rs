use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::telegram_control_context_repo::{
    TelegramActivePanelRoute, TelegramControlContextRecord, TelegramControlContextRepository,
    UpsertTelegramControlContextParams,
};
use crate::services::query::optional_trimmed_owned;
use crate::state::AppState;

use super::types::{TelegramControlCommandPreview, TelegramParsedCommand};

pub(super) async fn apply_context_to_command(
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

pub(super) async fn persist_command_context(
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
            | "input_canceled"
            | "no_pending_input"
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
    let active_route = active_route_from_preview(preview, &ids, &params);
    let active_message_id = active_route.as_ref().map(|_| message_id);
    let (pending_input, pending_input_expires_at) = pending_input_from_params(&params);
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
        active_message_id,
        active_route,
        last_control_message_at: None,
        reply_keyboard_version: None,
        pending_input,
        pending_input_expires_at,
        locale: None,
        last_result_summary: summary,
    })
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(())
}

fn command_needs_context(command: &TelegramParsedCommand) -> bool {
    matches!(
        command,
        TelegramParsedCommand::BotStatus { bot_id: None }
            | TelegramParsedCommand::BotChart { bot_id: None }
            | TelegramParsedCommand::BotDetails { bot_id: None }
            | TelegramParsedCommand::BotParams { bot_id: None }
            | TelegramParsedCommand::BotTrades { bot_id: None, .. }
            | TelegramParsedCommand::BotCreateParams {
                script_id: None,
                ..
            }
            | TelegramParsedCommand::BotCreateSubmit
            | TelegramParsedCommand::ScanStatus { script_id: None }
            | TelegramParsedCommand::StrategyStatus {
                script_id: None,
                ..
            }
            | TelegramParsedCommand::StrategyChart {
                script_id: None,
                ..
            }
            | TelegramParsedCommand::StrategyChartMarket {
                script_id: None,
                ..
            }
            | TelegramParsedCommand::StrategyTrades {
                script_id: None,
                ..
            }
            | TelegramParsedCommand::StrategyParams {
                script_id: None,
                ..
            }
            | TelegramParsedCommand::StrategyBacktestSettings {
                script_id: None,
                ..
            }
            | TelegramParsedCommand::StrategyBacktestSettingAdjust { .. }
            | TelegramParsedCommand::StrategyBacktestSettingToggle { .. }
            | TelegramParsedCommand::StrategyBacktestSettingCycle { .. }
            | TelegramParsedCommand::StrategyBacktestSettingsReset
            | TelegramParsedCommand::StrategyParamAdjust { .. }
            | TelegramParsedCommand::StrategyParamToggle { .. }
            | TelegramParsedCommand::StrategyParamEdit { .. }
            | TelegramParsedCommand::StrategyParamOptions { .. }
            | TelegramParsedCommand::StrategyParamSelect { .. }
            | TelegramParsedCommand::StrategyParamSetExact { .. }
            | TelegramParsedCommand::StrategyParamReset
            | TelegramParsedCommand::StrategyOptimizer { script_id: None }
            | TelegramParsedCommand::StrategyExplain { script_id: None }
            | TelegramParsedCommand::ProposedWrite {
                capability_id: "optimizer.run",
                script_id: None,
                ..
            }
            | TelegramParsedCommand::ProposedWrite {
                capability_id: "bot.start" | "bot.stop",
                script_id: None,
                ..
            }
            | TelegramParsedCommand::RefreshContext
            | TelegramParsedCommand::DetailsContext
            | TelegramParsedCommand::LatestContext
    )
}

pub(super) fn command_with_context(
    command: TelegramParsedCommand,
    context: Option<&TelegramControlContextRecord>,
) -> TelegramParsedCommand {
    let Some(context) = context else {
        return missing_context_command(command);
    };
    match command {
        TelegramParsedCommand::BotStatus { bot_id: None } => TelegramParsedCommand::BotStatus {
            bot_id: context_bot_id(context),
        },
        TelegramParsedCommand::BotChart { bot_id: None } => TelegramParsedCommand::BotChart {
            bot_id: context_bot_id(context),
        },
        TelegramParsedCommand::BotDetails { bot_id: None } => TelegramParsedCommand::BotDetails {
            bot_id: context_bot_id(context),
        },
        TelegramParsedCommand::BotParams { bot_id: None } => TelegramParsedCommand::BotParams {
            bot_id: context_bot_id(context),
        },
        TelegramParsedCommand::BotTrades { bot_id: None, page } => {
            TelegramParsedCommand::BotTrades {
                bot_id: context_bot_id(context),
                page,
            }
        }
        TelegramParsedCommand::BotCreateParams {
            script_id: None,
            symbol,
            timeframe,
        } => TelegramParsedCommand::BotCreateParams {
            script_id: context_strategy_id(context),
            symbol,
            timeframe,
        },
        TelegramParsedCommand::BotCreateSubmit => TelegramParsedCommand::BotCreateSubmit,
        TelegramParsedCommand::ScanStatus { script_id: None } => {
            TelegramParsedCommand::ScanStatus {
                script_id: context_strategy_id(context),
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
            script_id: context_strategy_id(context),
            bot_id,
        },
        TelegramParsedCommand::ProposedWrite {
            command,
            capability_id: capability_id @ ("bot.start" | "bot.stop"),
            script_id: None,
            bot_id,
        } => TelegramParsedCommand::ProposedWrite {
            command,
            capability_id,
            script_id: context_strategy_id(context),
            bot_id: bot_id.or_else(|| context_bot_id(context)),
        },
        TelegramParsedCommand::StrategyStatus {
            script_id: None,
            symbol,
            timeframe,
        } => TelegramParsedCommand::StrategyStatus {
            script_id: context_strategy_id(context),
            symbol: symbol.or_else(|| context.active_symbol.clone()),
            timeframe: timeframe.or_else(|| context.active_timeframe.clone()),
        },
        TelegramParsedCommand::StrategyChart {
            script_id: None,
            symbol,
            timeframe,
        } => TelegramParsedCommand::StrategyChart {
            script_id: context_strategy_id(context),
            symbol: symbol.or_else(|| context.active_symbol.clone()),
            timeframe: timeframe.or_else(|| context.active_timeframe.clone()),
        },
        TelegramParsedCommand::StrategyChartMarket {
            script_id: None,
            symbol,
            timeframe,
        } => TelegramParsedCommand::StrategyChartMarket {
            script_id: context_strategy_id(context),
            symbol: symbol.or_else(|| context.active_symbol.clone()),
            timeframe: timeframe.or_else(|| context.active_timeframe.clone()),
        },
        TelegramParsedCommand::StrategyParams {
            script_id: None,
            symbol,
            timeframe,
        } => TelegramParsedCommand::StrategyParams {
            script_id: context_strategy_id(context),
            symbol: symbol.or_else(|| context.active_symbol.clone()),
            timeframe: timeframe.or_else(|| context.active_timeframe.clone()),
        },
        TelegramParsedCommand::StrategyBacktestSettings {
            script_id: None,
            symbol,
            timeframe,
        } => TelegramParsedCommand::StrategyBacktestSettings {
            script_id: context_strategy_id(context),
            symbol: symbol.or_else(|| context.active_symbol.clone()),
            timeframe: timeframe.or_else(|| context.active_timeframe.clone()),
        },
        TelegramParsedCommand::StrategyTrades {
            script_id: None,
            symbol,
            timeframe,
            page,
            view,
        } => TelegramParsedCommand::StrategyTrades {
            script_id: context_strategy_id(context),
            symbol: symbol.or_else(|| context.active_symbol.clone()),
            timeframe: timeframe.or_else(|| context.active_timeframe.clone()),
            page,
            view,
        },
        TelegramParsedCommand::StrategyOptimizer { script_id: None } => {
            TelegramParsedCommand::StrategyOptimizer {
                script_id: context_strategy_id(context),
            }
        }
        TelegramParsedCommand::StrategyExplain { script_id: None } => {
            TelegramParsedCommand::StrategyExplain {
                script_id: context_strategy_id(context),
            }
        }
        TelegramParsedCommand::RefreshContext => refresh_command_from_context(context),
        TelegramParsedCommand::DetailsContext => details_command_from_context(context),
        TelegramParsedCommand::LatestContext => latest_command_from_context(context),
        other => other,
    }
}

fn missing_context_command(command: TelegramParsedCommand) -> TelegramParsedCommand {
    match command {
        TelegramParsedCommand::RefreshContext => TelegramParsedCommand::Menu,
        TelegramParsedCommand::DetailsContext => TelegramParsedCommand::MissingContext {
            command: "details".to_string(),
        },
        TelegramParsedCommand::LatestContext => TelegramParsedCommand::MissingContext {
            command: "latest".to_string(),
        },
        TelegramParsedCommand::StrategyMarketSettings => TelegramParsedCommand::MissingContext {
            command: "market_settings".to_string(),
        },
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
        TelegramParsedCommand::BotCreateSubmit => TelegramParsedCommand::MissingContext {
            command: "bot_create".to_string(),
        },
        other => other,
    }
}

fn refresh_command_from_context(context: &TelegramControlContextRecord) -> TelegramParsedCommand {
    if let Some(command) = active_route_command_from_context(context) {
        return command;
    }
    last_command_from_context(context)
}

fn active_route_command_from_context(
    context: &TelegramControlContextRecord,
) -> Option<TelegramParsedCommand> {
    match context.active_screen.as_deref()? {
        "control_menu" => Some(TelegramParsedCommand::Menu),
        "strategy_list" => Some(TelegramParsedCommand::Strategies {
            limit: 10,
            offset: context.active_page.unwrap_or(0).max(0),
            query: None,
        }),
        "strategy_details" => Some(TelegramParsedCommand::StrategyStatus {
            script_id: context_strategy_id(context),
            symbol: context.active_symbol.clone(),
            timeframe: context.active_timeframe.clone(),
        }),
        "strategy_chart" | "strategy_chart_market" => Some(TelegramParsedCommand::StrategyChart {
            script_id: context_strategy_id(context),
            symbol: context.active_symbol.clone(),
            timeframe: context.active_timeframe.clone(),
        }),
        "strategy_params" => Some(TelegramParsedCommand::StrategyParams {
            script_id: context_strategy_id(context),
            symbol: context.active_symbol.clone(),
            timeframe: context.active_timeframe.clone(),
        }),
        "strategy_backtest" => Some(TelegramParsedCommand::StrategyBacktestSettings {
            script_id: context_strategy_id(context),
            symbol: context.active_symbol.clone(),
            timeframe: context.active_timeframe.clone(),
        }),
        "strategy_trades" => Some(TelegramParsedCommand::StrategyTrades {
            script_id: context_strategy_id(context),
            symbol: context.active_symbol.clone(),
            timeframe: context.active_timeframe.clone(),
            page: context.active_page.unwrap_or(0).max(0),
            view: context
                .active_view
                .clone()
                .unwrap_or_else(|| "all".to_string()),
        }),
        "strategy_scan" => Some(TelegramParsedCommand::ScanStatus {
            script_id: context_strategy_id(context),
        }),
        "strategy_optimizer" => Some(TelegramParsedCommand::StrategyOptimizer {
            script_id: context_strategy_id(context),
        }),
        "strategy_explain" => Some(TelegramParsedCommand::StrategyExplain {
            script_id: context_strategy_id(context),
        }),
        "settings" => Some(TelegramParsedCommand::StrategyMarketSettings),
        "settings_group" => Some(TelegramParsedCommand::SettingsGroup {
            group: context
                .active_view
                .clone()
                .unwrap_or_else(|| "interface".to_string()),
        }),
        "settings_about" => Some(TelegramParsedCommand::SettingsAbout),
        "settings_pairs" => Some(TelegramParsedCommand::StrategyMarketListEdit {
            list: "symbols".to_string(),
        }),
        "settings_timeframes" => Some(TelegramParsedCommand::StrategyMarketListEdit {
            list: "timeframes".to_string(),
        }),
        "settings_display" => Some(TelegramParsedCommand::DisplaySettings),
        "pagination_settings" => Some(TelegramParsedCommand::PaginationSettings),
        "chart_theme_settings" => Some(TelegramParsedCommand::ChartThemeSettings),
        "ai_preferences" => Some(TelegramParsedCommand::AiPreferences),
        "voice_settings" => Some(TelegramParsedCommand::VoiceSettings),
        "notification_settings" => Some(TelegramParsedCommand::NotificationSettings),
        "cleanup_settings" => Some(TelegramParsedCommand::CleanupSettings),
        "keyboard_settings" | "keyboard_button_edit" | "keyboard_add_sources" => {
            Some(TelegramParsedCommand::KeyboardSettings)
        }
        "icon_settings" => Some(TelegramParsedCommand::IconSettings),
        "icon_picker" => Some(TelegramParsedCommand::IconPicker {
            key: context
                .last_result_summary
                .pointer("/params/icon_key")
                .and_then(Value::as_str)
                .unwrap_or("pair")
                .to_string(),
            group: context
                .last_result_summary
                .pointer("/params/icon_group")
                .and_then(Value::as_str)
                .unwrap_or("checks")
                .to_string(),
        }),
        "time_settings" => Some(TelegramParsedCommand::TimeSettings),
        "language_settings" => Some(TelegramParsedCommand::LanguageSettings),
        "number_format_settings" => Some(TelegramParsedCommand::NumberFormatSettings),
        "percent_settings" => Some(TelegramParsedCommand::PercentSettings),
        "units_settings" => Some(TelegramParsedCommand::UnitsSettings),
        "ai_history" => Some(TelegramParsedCommand::AiHistory { limit: 10 }),
        "strategy_import_text" => Some(TelegramParsedCommand::StrategyImportTextPrompt),
        "strategy_import_file" => Some(TelegramParsedCommand::StrategyImportFilePrompt),
        "bot_list" => Some(TelegramParsedCommand::Bots { limit: 10 }),
        "bot_main" => Some(TelegramParsedCommand::BotDetails {
            bot_id: context_bot_id(context),
        }),
        "bot_params" => Some(TelegramParsedCommand::BotParams {
            bot_id: context_bot_id(context),
        }),
        "bot_fills" => Some(TelegramParsedCommand::BotTrades {
            bot_id: context_bot_id(context),
            page: context.active_page.unwrap_or(0).max(0),
        }),
        "bot_create_strategy" => Some(TelegramParsedCommand::BotCreateStrategies {
            limit: 10,
            offset: context.active_page.unwrap_or(0).max(0),
        }),
        "bot_create_params" => Some(TelegramParsedCommand::BotCreateParams {
            script_id: context_strategy_id(context),
            symbol: context.active_symbol.clone(),
            timeframe: context.active_timeframe.clone(),
        }),
        "market" => Some(TelegramParsedCommand::MarketChart {
            symbol: context.active_symbol.clone(),
            timeframe: context.active_timeframe.clone(),
        }),
        "risk" => Some(TelegramParsedCommand::PortfolioRisk),
        "stats" => Some(TelegramParsedCommand::StatsOverview),
        "stats_root" => Some(TelegramParsedCommand::Stats),
        _ => None,
    }
}

fn context_strategy_id(context: &TelegramControlContextRecord) -> Option<String> {
    context
        .active_script_id
        .or(context.last_strategy_id)
        .map(|id| id.to_string())
}

fn context_bot_id(context: &TelegramControlContextRecord) -> Option<String> {
    context
        .active_bot_id
        .or(context.last_bot_id)
        .map(|id| id.to_string())
}

fn last_command_from_context(context: &TelegramControlContextRecord) -> TelegramParsedCommand {
    match context.last_command.as_deref() {
        Some("help") => TelegramParsedCommand::Help,
        Some("menu") | Some("start") => TelegramParsedCommand::Menu,
        Some("whoami") => TelegramParsedCommand::WhoAmI,
        Some("bots") => TelegramParsedCommand::Bots { limit: 10 },
        Some("bot_status") => TelegramParsedCommand::BotStatus {
            bot_id: context.last_bot_id.map(|id| id.to_string()),
        },
        Some("bot_chart") => TelegramParsedCommand::BotChart {
            bot_id: context.last_bot_id.map(|id| id.to_string()),
        },
        Some("bot_details") => TelegramParsedCommand::BotDetails {
            bot_id: context.last_bot_id.map(|id| id.to_string()),
        },
        Some("bot_params") => TelegramParsedCommand::BotParams {
            bot_id: context.last_bot_id.map(|id| id.to_string()),
        },
        Some("bot_trades") => TelegramParsedCommand::BotTrades {
            bot_id: context.last_bot_id.map(|id| id.to_string()),
            page: 0,
        },
        Some("scan_status") => TelegramParsedCommand::ScanStatus {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
        },
        Some("scan_run") => TelegramParsedCommand::ScanStatus {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
        },
        Some("risk") => TelegramParsedCommand::PortfolioRisk,
        Some("stats") => TelegramParsedCommand::StatsOverview,
        Some("stats_root") => TelegramParsedCommand::Stats,
        Some("settings_about") => TelegramParsedCommand::SettingsAbout,
        Some("ai_history") => TelegramParsedCommand::AiHistory { limit: 10 },
        Some("market_chart") => TelegramParsedCommand::MarketChart {
            symbol: context.active_symbol.clone(),
            timeframe: context.active_timeframe.clone(),
        },
        Some("pagination_settings") => TelegramParsedCommand::PaginationSettings,
        Some("chart_theme_settings") => TelegramParsedCommand::ChartThemeSettings,
        Some("ai_preferences") => TelegramParsedCommand::AiPreferences,
        Some("voice_settings") => TelegramParsedCommand::VoiceSettings,
        Some("notification_settings") => TelegramParsedCommand::NotificationSettings,
        Some("cleanup_settings") => TelegramParsedCommand::CleanupSettings,
        Some("keyboard_settings") | Some("keyboard_button_edit") | Some("keyboard_add_sources") => {
            TelegramParsedCommand::KeyboardSettings
        }
        Some("icon_settings") => TelegramParsedCommand::IconSettings,
        Some("icon_picker") => TelegramParsedCommand::IconSettings,
        Some("time_settings") => TelegramParsedCommand::TimeSettings,
        Some("language_settings") => TelegramParsedCommand::LanguageSettings,
        Some("number_format_settings") => TelegramParsedCommand::NumberFormatSettings,
        Some("percent_settings") => TelegramParsedCommand::PercentSettings,
        Some("units_settings") => TelegramParsedCommand::UnitsSettings,
        Some("strategy_import_text") => TelegramParsedCommand::StrategyImportTextPrompt,
        Some("strategy_import_file") => TelegramParsedCommand::StrategyImportFilePrompt,
        Some("strategies") => TelegramParsedCommand::Strategies {
            limit: 10,
            offset: 0,
            query: None,
        },
        Some("status") => TelegramParsedCommand::StrategyStatus {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
            symbol: None,
            timeframe: None,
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
        Some("backtest_settings") => TelegramParsedCommand::StrategyBacktestSettings {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
            symbol: context.active_symbol.clone(),
            timeframe: context.active_timeframe.clone(),
        },
        Some("optimizer") => TelegramParsedCommand::StrategyOptimizer {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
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
        Some("bots") | Some("bot_status") | Some("bot_chart") | Some("bot_params")
        | Some("bot_trades")
            if context.last_bot_id.is_some() =>
        {
            TelegramParsedCommand::BotDetails {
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
                symbol: None,
                timeframe: None,
            }
        }
        _ if context.last_bot_id.is_some() => TelegramParsedCommand::BotStatus {
            bot_id: context.last_bot_id.map(|id| id.to_string()),
        },
        _ if context.last_strategy_id.is_some() => TelegramParsedCommand::StrategyStatus {
            script_id: context.last_strategy_id.map(|id| id.to_string()),
            symbol: None,
            timeframe: None,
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
    if let Some(bot_id) = context.last_bot_id {
        return TelegramParsedCommand::BotStatus {
            bot_id: Some(bot_id.to_string()),
        };
    }
    TelegramParsedCommand::MissingContext {
        command: "latest".to_string(),
    }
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

fn active_route_from_preview(
    preview: &TelegramControlCommandPreview,
    ids: &ContextIds,
    params: &Value,
) -> Option<TelegramActivePanelRoute> {
    let screen = active_screen_for_command(&preview.command)?;
    Some(TelegramActivePanelRoute {
        screen: Some(screen.to_string()),
        entity_type: active_entity_type_for_command(&preview.command).map(ToOwned::to_owned),
        script_id: ids.last_strategy_id,
        bot_id: ids.last_bot_id,
        symbol: string_param(params, "symbol"),
        timeframe: string_param(params, "timeframe"),
        page: int_param(params, "page").or_else(|| int_param(params, "offset")),
        view: string_param(params, "trade_view")
            .or_else(|| string_param(params, "view"))
            .or_else(|| string_param(params, "settings_group")),
    })
}

fn active_screen_for_command(command: &str) -> Option<&'static str> {
    match command {
        "menu" | "start" => Some("control_menu"),
        "help" => Some("help"),
        "whoami" => Some("session"),
        "strategies" => Some("strategy_list"),
        "status" => Some("strategy_details"),
        "chart" => Some("strategy_chart"),
        "chart_market" => Some("strategy_chart_market"),
        "chart_market_settings" => Some("settings"),
        "settings_group" => Some("settings_group"),
        "settings_about" => Some("settings_about"),
        "chart_market_pairs" | "chart_market_edit" => Some("settings_pairs"),
        "chart_market_timeframes" => Some("settings_timeframes"),
        "display_settings" => Some("settings_display"),
        "pagination_settings" => Some("pagination_settings"),
        "chart_theme_settings" => Some("chart_theme_settings"),
        "ai_preferences" => Some("ai_preferences"),
        "voice_settings" => Some("voice_settings"),
        "notification_settings" => Some("notification_settings"),
        "cleanup_settings" => Some("cleanup_settings"),
        "keyboard_settings"
        | "keyboard_button_edit"
        | "keyboard_add_sources"
        | "keyboard_source_categories"
        | "keyboard_source_base"
        | "keyboard_source_strategy"
        | "keyboard_source_bot"
        | "keyboard_source_pair"
        | "keyboard_source_timeframe"
        | "keyboard_source_tab" => Some("keyboard_settings"),
        "icon_settings" => Some("icon_settings"),
        "icon_picker" => Some("icon_picker"),
        "time_settings" => Some("time_settings"),
        "language_settings" => Some("language_settings"),
        "number_format_settings" => Some("number_format_settings"),
        "percent_settings" => Some("percent_settings"),
        "units_settings" => Some("units_settings"),
        "ai_history" => Some("ai_history"),
        "strategy_import_text" => Some("strategy_import_text"),
        "strategy_import_file" => Some("strategy_import_file"),
        "params" | "params_edit" | "params_options" => Some("strategy_params"),
        "backtest_settings" => Some("strategy_backtest"),
        "trades" => Some("strategy_trades"),
        "optimizer" => Some("strategy_optimizer"),
        "explain" => Some("strategy_explain"),
        "scan_status" | "scan_run" => Some("strategy_scan"),
        "bots" => Some("bot_list"),
        "bot_status" | "bot_details" | "bot_chart" | "bot_start" | "bot_stop" => Some("bot_main"),
        "bot_params" => Some("bot_params"),
        "bot_trades" => Some("bot_fills"),
        "bot_create_strategies" => Some("bot_create_strategy"),
        "bot_create_params" => Some("bot_create_params"),
        "bot_create" => Some("bot_create"),
        "risk" => Some("portfolio_risk"),
        "stats" => Some("stats"),
        "stats_root" => Some("stats_root"),
        "market_chart" | "price" | "quote" | "ticker" | "symbol_search" => Some("market"),
        _ => None,
    }
}

fn active_entity_type_for_command(command: &str) -> Option<&'static str> {
    match command {
        "menu" | "start" | "help" | "whoami" => Some("control"),
        "strategies" | "status" | "chart" | "chart_market" | "params" | "params_edit"
        | "params_options" | "backtest_settings" | "trades" | "optimizer" | "explain"
        | "scan_status" | "scan_run" => Some("strategy"),
        "bots"
        | "bot_status"
        | "bot_details"
        | "bot_chart"
        | "bot_start"
        | "bot_stop"
        | "bot_params"
        | "bot_trades"
        | "bot_create_strategies"
        | "bot_create_params"
        | "bot_create" => Some("bot"),
        "risk" => Some("portfolio"),
        "chart_market_settings"
        | "settings_group"
        | "settings_about"
        | "chart_market_pairs"
        | "chart_market_edit"
        | "chart_market_timeframes"
        | "display_settings"
        | "pagination_settings"
        | "chart_theme_settings"
        | "ai_preferences"
        | "voice_settings"
        | "notification_settings"
        | "cleanup_settings"
        | "keyboard_settings"
        | "keyboard_button_edit"
        | "keyboard_add_sources"
        | "keyboard_source_categories"
        | "keyboard_source_base"
        | "keyboard_source_strategy"
        | "keyboard_source_bot"
        | "keyboard_source_pair"
        | "keyboard_source_timeframe"
        | "keyboard_source_tab"
        | "icon_settings"
        | "icon_picker"
        | "time_settings"
        | "language_settings"
        | "number_format_settings"
        | "percent_settings"
        | "units_settings" => Some("settings"),
        "strategy_import_text" | "strategy_import_file" => Some("strategy"),
        "ai_history" => Some("ai"),
        "stats" | "stats_root" => Some("stats"),
        "market_chart" | "price" | "quote" | "ticker" | "symbol_search" => Some("market"),
        _ => None,
    }
}

fn string_param(params: &Value, key: &str) -> Option<String> {
    params
        .get(key)
        .and_then(Value::as_str)
        .and_then(|value| optional_trimmed_owned(Some(value)))
}

fn int_param(params: &Value, key: &str) -> Option<i64> {
    params.get(key).and_then(Value::as_i64)
}

fn pending_input_from_params(params: &Value) -> (Option<Value>, Option<DateTime<Utc>>) {
    let pending_input = params.get("pending_input").cloned();
    let pending_input_expires_at = pending_input
        .as_ref()
        .and_then(|pending| pending.get("expires_at"))
        .and_then(Value::as_str)
        .and_then(|expires_at| DateTime::parse_from_rfc3339(expires_at).ok())
        .map(|expires_at| expires_at.with_timezone(&Utc));
    (pending_input, pending_input_expires_at)
}

#[derive(Debug, Default, PartialEq, Eq)]
pub(super) struct ContextIds {
    pub(super) last_strategy_id: Option<Uuid>,
    pub(super) last_bot_id: Option<Uuid>,
    pub(super) last_ops_job_id: Option<Uuid>,
}

pub(super) fn context_ids_from_preview(preview: &TelegramControlCommandPreview) -> ContextIds {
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
