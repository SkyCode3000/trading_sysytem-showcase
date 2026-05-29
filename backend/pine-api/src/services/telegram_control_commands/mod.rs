use base64::Engine;
use once_cell::sync::Lazy;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::delivery::DeliveryPhoto;
use crate::error::ApiError;
use crate::repositories::ops_confirmation_repo::OpsConfirmationRepository;
#[cfg(test)]
use crate::repositories::telegram_control_context_repo::TelegramControlContextRecord;
use crate::repositories::telegram_control_context_repo::{
    empty_context_summary, TelegramControlContextRepository, UpsertTelegramControlContextParams,
};
use crate::services::ai::intent::{AiIntentMode, AiIntentResult};
use crate::services::ops::{self as ops_service, OpsExecuteRequest, OpsExecuteResponse};
use crate::services::telegram_control::settings::{
    command_group_allowed, is_group_chat_kind, parse_telegram_control_settings,
};
use crate::services::telegram_control::ui_preferences::{
    resolve_page_size, PAGE_AI_HISTORY, PAGE_BOTS, PAGE_BOT_TRADES, PAGE_STRATEGIES,
    PAGE_STRATEGY_TRADES,
};
use crate::services::telegram_control::{TelegramControlMessage, TelegramControlSettings};
use crate::state::AppState;

mod bot_views;
mod buttons;
mod context;
mod control_preferences;
mod formatting;
mod helpers;
mod market_chart;
mod market_preferences;
mod metric_cards;
mod parser;
mod renderers;
mod strategy_chart;
mod strategy_views;
mod types;
mod user_settings;

use bot_views::{
    execute_bot_chart_command, execute_bot_create_params_command,
    execute_bot_create_strategy_list_command, execute_bot_create_submit_command,
    execute_bot_details_command, execute_bot_details_command_with_notice,
    execute_bot_params_command, execute_bot_trades_command, BotActionNotice,
};
#[cfg(test)]
use buttons::confirmation_buttons;
use buttons::response_buttons;
use context::{apply_context_to_command, persist_command_context};
#[cfg(test)]
use context::{command_with_context, context_ids_from_preview};
use control_preferences::{
    execute_ai_mode_toggle_command, execute_ai_preference_toggle_command,
    execute_ai_preferences_command, execute_control_context_ttl_set_command,
    execute_voice_preference_toggle_command, execute_voice_settings_command,
};
use formatting::{attach_telegram_ui, telegram_ui_payload};
use helpers::{command_request_id, is_uuid, request_key_part, str_value};
use market_chart::execute_market_chart_command;
pub(crate) use parser::{parse_telegram_callback, parse_telegram_command};
#[cfg(test)]
use renderers::render_strategy_chart_result;
use renderers::{
    command_for_capability, render_bot_status_result, render_bots_result, render_capability_result,
    render_confirmation_required, render_market_price_result, render_market_quote_result,
    render_market_symbol_search_result, render_market_ticker_24h_result,
    render_portfolio_risk_summary_result, render_scan_status_result, render_stats_root_result,
    render_strategy_details_result, render_strategy_list_result, render_strategy_trades_result,
    render_telegram_help_result, render_telegram_menu_text, render_telegram_session_result,
    render_workspace_stats_result, render_write_result, strategy_list_params,
    strategy_trade_page_count, telegram_help_commands, telegram_session_params,
};
use strategy_chart::execute_strategy_chart_command;
use strategy_views::{
    execute_strategy_backtest_setting_adjust_command,
    execute_strategy_backtest_setting_cycle_command,
    execute_strategy_backtest_setting_toggle_command, execute_strategy_backtest_settings_command,
    execute_strategy_backtest_settings_reset_command, execute_strategy_chart_market_command,
    execute_strategy_explain_command, execute_strategy_import_file_prompt_command,
    execute_strategy_import_file_submit_command, execute_strategy_import_text_append_command,
    execute_strategy_import_text_prompt_command, execute_strategy_import_text_submit_command,
    execute_strategy_market_list_edit_command, execute_strategy_market_list_reset_command,
    execute_strategy_market_list_set_command, execute_strategy_market_settings_command,
    execute_strategy_market_symbol_add_command, execute_strategy_market_symbol_add_prompt_command,
    execute_strategy_market_symbol_remove_command,
    execute_strategy_market_timeframe_toggle_command, execute_strategy_optimizer_command,
    execute_strategy_param_adjust_command, execute_strategy_param_edit_command,
    execute_strategy_param_options_command, execute_strategy_param_reset_command,
    execute_strategy_param_select_command, execute_strategy_param_set_exact_command,
    execute_strategy_param_toggle_command, execute_strategy_params_command,
};
#[cfg(test)]
pub(crate) use types::ParamAdjustDirection;
pub use types::TelegramControlCommandPreview;
pub(crate) use types::{TelegramCommandOrigin, TelegramParsedCommand};
use user_settings::{
    execute_ai_history_command, execute_chart_theme_set_command,
    execute_chart_theme_settings_command, execute_cleanup_settings_command,
    execute_cleanup_toggle_command, execute_display_mode_set_command,
    execute_display_settings_command, execute_icon_picker_command, execute_icon_set_command,
    execute_icon_settings_command, execute_keyboard_button_move_command,
    execute_keyboard_button_toggle_command, execute_keyboard_settings_command,
    execute_language_set_command, execute_language_settings_command,
    execute_notification_bind_chat_command, execute_notification_frequency_set_command,
    execute_notification_settings_command, execute_notification_test_command,
    execute_notification_toggle_command, execute_number_format_set_command,
    execute_number_format_settings_command, execute_pagination_page_size_adjust_command,
    execute_pagination_page_size_edit_command, execute_pagination_page_size_set_exact_command,
    execute_pagination_settings_command, execute_percent_precision_set_command,
    execute_percent_settings_command, execute_percent_style_set_command,
    execute_settings_group_command, execute_time_settings_command, execute_time_zone_set_command,
    execute_unit_format_set_command, execute_units_settings_command,
};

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
    if matches!(command, TelegramParsedCommand::CancelPendingInput) {
        return cancel_pending_input_command(state, user_id, chat_id, message.message_id).await;
    }
    let settings = load_control_settings(state, user_id).await?;
    if let Some(blocked) = preflight_command_policy(&settings, message, &command) {
        return Ok(blocked);
    }

    let mut preview = match command {
        TelegramParsedCommand::Help => {
            execute_read_only_command(
                state,
                user_id,
                chat_id,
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
                chat_id,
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
        TelegramParsedCommand::CancelPendingInput => Ok(render_static_command(
            "cancel_input",
            "no_pending_input",
            None,
            json!({ "reply_keyboard": "control" }),
            "No active input to cancel.".to_string(),
        )),
        TelegramParsedCommand::RefreshContext
        | TelegramParsedCommand::DetailsContext
        | TelegramParsedCommand::LatestContext => Ok(render_missing_context_command("followup")),
        TelegramParsedCommand::Bots { limit } => {
            let limit = resolve_page_size(state, user_id, chat_id, PAGE_BOTS, limit).await?;
            execute_read_only_command(
                state,
                user_id,
                chat_id,
                "bots",
                "bot.list",
                json!({ "limit": limit }),
                command_request_id(update_id, message.message_id, "bots"),
                render_bots_result,
            )
            .await
        }
        TelegramParsedCommand::BotStatus { bot_id } => {
            execute_bot_status_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                bot_id,
            )
            .await
        }
        TelegramParsedCommand::BotChart { bot_id } => {
            execute_bot_chart_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                bot_id,
            )
            .await
        }
        TelegramParsedCommand::BotDetails { bot_id } => {
            execute_bot_details_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                bot_id,
            )
            .await
        }
        TelegramParsedCommand::BotParams { bot_id } => {
            execute_bot_params_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                bot_id,
            )
            .await
        }
        TelegramParsedCommand::BotTrades { bot_id, page } => {
            let page_size = resolve_page_size(state, user_id, chat_id, PAGE_BOT_TRADES, 4).await?;
            execute_bot_trades_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                bot_id,
                page,
                page_size,
            )
            .await
        }
        TelegramParsedCommand::BotCreateStrategies { limit, offset } => {
            let limit = resolve_page_size(state, user_id, chat_id, PAGE_STRATEGIES, limit).await?;
            execute_bot_create_strategy_list_command(
                state,
                user_id,
                update_id,
                message.message_id,
                limit,
                offset,
            )
            .await
        }
        TelegramParsedCommand::BotCreateParams {
            script_id,
            symbol,
            timeframe,
        } => {
            execute_bot_create_params_command(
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
        TelegramParsedCommand::BotCreateSubmit => {
            execute_bot_create_submit_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
            )
            .await
        }
        TelegramParsedCommand::ScanStatus { script_id } => {
            execute_scan_status_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                script_id,
            )
            .await
        }
        TelegramParsedCommand::Stats => Ok(render_stats_root_command()),
        TelegramParsedCommand::StatsOverview => {
            execute_read_only_command(
                state,
                user_id,
                chat_id,
                "stats",
                "workspace.stats",
                json!({ "ai_lookback_hours": 24 }),
                command_request_id(update_id, message.message_id, "stats"),
                render_workspace_stats_result,
            )
            .await
        }
        TelegramParsedCommand::PortfolioRisk => {
            execute_read_only_command(
                state,
                user_id,
                chat_id,
                "risk",
                "portfolio.risk_summary",
                json!({ "limit": 100 }),
                command_request_id(update_id, message.message_id, "risk"),
                render_portfolio_risk_summary_result,
            )
            .await
        }
        TelegramParsedCommand::MarketChart { symbol, timeframe } => {
            execute_market_chart_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                symbol,
                timeframe,
            )
            .await
        }
        TelegramParsedCommand::Price { symbol } => {
            execute_market_price_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                symbol,
            )
            .await
        }
        TelegramParsedCommand::Quote { symbol } => {
            execute_market_quote_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                symbol,
            )
            .await
        }
        TelegramParsedCommand::Ticker24h { symbol } => {
            execute_market_ticker_24h_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                symbol,
            )
            .await
        }
        TelegramParsedCommand::SymbolSearch { query } => {
            execute_market_symbol_search_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                query,
            )
            .await
        }
        TelegramParsedCommand::Jobs { .. } => Ok(render_removed_telegram_page("jobs")),
        TelegramParsedCommand::AiUsage { lookback_hours } => {
            execute_read_only_command(
                state,
                user_id,
                chat_id,
                "stats",
                "workspace.stats",
                json!({ "ai_lookback_hours": lookback_hours }),
                command_request_id(update_id, message.message_id, "stats"),
                render_workspace_stats_result,
            )
            .await
        }
        TelegramParsedCommand::AiHistory { limit } => {
            let limit = resolve_page_size(state, user_id, chat_id, PAGE_AI_HISTORY, limit).await?;
            execute_ai_history_command(state, user_id, chat_id, limit).await
        }
        TelegramParsedCommand::JobStatus { .. } => Ok(render_removed_telegram_page("job")),
        TelegramParsedCommand::DeliveryEvents { .. } => Ok(render_removed_telegram_page("events")),
        TelegramParsedCommand::Strategies {
            limit,
            offset,
            query,
        } => {
            let limit = resolve_page_size(state, user_id, chat_id, PAGE_STRATEGIES, limit).await?;
            execute_read_only_command(
                state,
                user_id,
                chat_id,
                "strategies",
                "strategy.list",
                strategy_list_params(limit, offset, query),
                command_request_id(update_id, message.message_id, "strategies"),
                render_strategy_list_result,
            )
            .await
        }
        TelegramParsedCommand::StrategyImportTextPrompt => {
            execute_strategy_import_text_prompt_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::StrategyImportTextAppend { value } => {
            execute_strategy_import_text_append_command(state, user_id, chat_id, &value).await
        }
        TelegramParsedCommand::StrategyImportTextSubmit => {
            execute_strategy_import_text_submit_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
            )
            .await
        }
        TelegramParsedCommand::StrategyImportFilePrompt => {
            execute_strategy_import_file_prompt_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::StrategyImportFileSubmit => {
            execute_strategy_import_file_submit_command(state, user_id, update_id, chat_id, message)
                .await
        }
        TelegramParsedCommand::StrategyStatus {
            script_id,
            symbol,
            timeframe,
        } => {
            execute_strategy_status_command(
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
        TelegramParsedCommand::SettingsGroup { group } => {
            execute_settings_group_command(state, user_id, chat_id, &group).await
        }
        TelegramParsedCommand::DisplaySettings => {
            execute_display_settings_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::DisplayModeSet { screen, mode } => {
            execute_display_mode_set_command(state, user_id, chat_id, &screen, &mode).await
        }
        TelegramParsedCommand::PaginationSettings => {
            execute_pagination_settings_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::PaginationPageSizeAdjust { list, direction } => {
            execute_pagination_page_size_adjust_command(state, user_id, chat_id, &list, direction)
                .await
        }
        TelegramParsedCommand::PaginationPageSizeEdit { list } => {
            execute_pagination_page_size_edit_command(state, user_id, chat_id, &list).await
        }
        TelegramParsedCommand::PaginationPageSizeSetExact { list, value } => {
            execute_pagination_page_size_set_exact_command(state, user_id, chat_id, &list, &value)
                .await
        }
        TelegramParsedCommand::ChartThemeSettings => {
            execute_chart_theme_settings_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::ChartThemeSet { theme } => {
            execute_chart_theme_set_command(state, user_id, chat_id, &theme).await
        }
        TelegramParsedCommand::CleanupSettings => {
            execute_cleanup_settings_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::CleanupToggle { key } => {
            execute_cleanup_toggle_command(state, user_id, chat_id, &key).await
        }
        TelegramParsedCommand::KeyboardSettings => {
            execute_keyboard_settings_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::KeyboardButtonToggle { key } => {
            execute_keyboard_button_toggle_command(state, user_id, chat_id, &key).await
        }
        TelegramParsedCommand::KeyboardButtonMove { key, direction } => {
            execute_keyboard_button_move_command(state, user_id, chat_id, &key, direction).await
        }
        TelegramParsedCommand::IconSettings => {
            execute_icon_settings_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::IconPicker { key, group } => {
            execute_icon_picker_command(state, user_id, chat_id, &key, &group).await
        }
        TelegramParsedCommand::IconSet { key, icon } => {
            execute_icon_set_command(state, user_id, chat_id, &key, &icon).await
        }
        TelegramParsedCommand::TimeSettings => {
            execute_time_settings_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::TimeZoneSet { mode } => {
            execute_time_zone_set_command(state, user_id, chat_id, &mode).await
        }
        TelegramParsedCommand::LanguageSettings => {
            execute_language_settings_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::LanguageSet { language } => {
            execute_language_set_command(state, user_id, chat_id, &language).await
        }
        TelegramParsedCommand::NumberFormatSettings => {
            execute_number_format_settings_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::NumberFormatSet { format } => {
            execute_number_format_set_command(state, user_id, chat_id, &format).await
        }
        TelegramParsedCommand::PercentSettings => {
            execute_percent_settings_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::PercentStyleSet { entity, style } => {
            execute_percent_style_set_command(state, user_id, chat_id, &entity, &style).await
        }
        TelegramParsedCommand::PercentPrecisionSet { entity, precision } => {
            execute_percent_precision_set_command(state, user_id, chat_id, &entity, &precision)
                .await
        }
        TelegramParsedCommand::UnitsSettings => {
            execute_units_settings_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::UnitFormatSet { key, value } => {
            execute_unit_format_set_command(state, user_id, chat_id, &key, &value).await
        }
        TelegramParsedCommand::AiPreferences => {
            execute_ai_preferences_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::AiPreferenceToggle { key } => {
            execute_ai_preference_toggle_command(state, user_id, chat_id, &key).await
        }
        TelegramParsedCommand::AiModeToggle { mode } => {
            execute_ai_mode_toggle_command(state, user_id, chat_id, &mode).await
        }
        TelegramParsedCommand::VoiceSettings => {
            execute_voice_settings_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::VoicePreferenceToggle { key } => {
            execute_voice_preference_toggle_command(state, user_id, chat_id, &key).await
        }
        TelegramParsedCommand::ControlContextTtlSet { hours } => {
            execute_control_context_ttl_set_command(state, user_id, chat_id, hours).await
        }
        TelegramParsedCommand::NotificationSettings => {
            execute_notification_settings_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::NotificationBindChat => {
            execute_notification_bind_chat_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::NotificationToggle { key } => {
            execute_notification_toggle_command(state, user_id, chat_id, &key).await
        }
        TelegramParsedCommand::NotificationFrequencySet { seconds } => {
            execute_notification_frequency_set_command(state, user_id, chat_id, seconds).await
        }
        TelegramParsedCommand::NotificationTest => {
            execute_notification_test_command(state, user_id, chat_id).await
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
        TelegramParsedCommand::StrategyTrades {
            script_id,
            symbol,
            timeframe,
            page,
            view,
        } => {
            let page_size =
                resolve_page_size(state, user_id, chat_id, PAGE_STRATEGY_TRADES, 3).await?;
            execute_strategy_trades_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                script_id,
                symbol,
                timeframe,
                page,
                &view,
                page_size,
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
                false,
            )
            .await
        }
        TelegramParsedCommand::StrategyBacktestSettings {
            script_id,
            symbol,
            timeframe,
        } => {
            execute_strategy_backtest_settings_command(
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
        TelegramParsedCommand::StrategyBacktestSettingAdjust { key, direction } => {
            execute_strategy_backtest_setting_adjust_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                &key,
                direction,
            )
            .await
        }
        TelegramParsedCommand::StrategyBacktestSettingToggle { key } => {
            execute_strategy_backtest_setting_toggle_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                &key,
            )
            .await
        }
        TelegramParsedCommand::StrategyBacktestSettingCycle { key, direction } => {
            execute_strategy_backtest_setting_cycle_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                &key,
                direction,
            )
            .await
        }
        TelegramParsedCommand::StrategyBacktestSettingsReset => {
            execute_strategy_backtest_settings_reset_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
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
        TelegramParsedCommand::StrategyParamReset => {
            execute_strategy_param_reset_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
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
    apply_brand_photo_for_entry_or_empty_state(&mut preview);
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
    if matches!(capability_id, "bot.start" | "bot.stop") && ops.status != "confirmation_required" {
        if let Some(bot_id) = params
            .get("bot_id")
            .and_then(Value::as_str)
            .filter(|value| is_uuid(value))
            .map(ToOwned::to_owned)
        {
            let notice = bot_action_notice(capability_id, &ops);
            return execute_bot_details_command_with_notice(
                state,
                user_id,
                update_id,
                chat_id,
                message_id,
                Some(bot_id),
                Some(notice),
            )
            .await
            .map(Some);
        }
    }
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
    if let Some(bot) = ops.result.get("bot") {
        if let Some(status) = bot.get("status").and_then(Value::as_str) {
            params["bot_status"] = Value::String(status.to_string());
        }
        if let Some(mode) = bot.get("mode").and_then(Value::as_str) {
            params["bot_mode"] = Value::String(mode.to_string());
        }
    }
    if matches!(capability_id, "bot.start" | "bot.stop") && ops.status != "confirmation_required" {
        if let Some(bot_id) = params
            .get("bot_id")
            .and_then(Value::as_str)
            .filter(|value| is_uuid(value))
            .map(ToOwned::to_owned)
        {
            let notice = bot_action_notice(capability_id, &ops);
            return execute_bot_details_command_with_notice(
                state,
                user_id,
                update_id,
                chat_id,
                message_id,
                Some(bot_id),
                Some(notice),
            )
            .await;
        }
    }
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

fn bot_action_notice(capability_id: &str, ops: &OpsExecuteResponse) -> BotActionNotice {
    let action = if capability_id == "bot.start" {
        "started"
    } else {
        "stopped"
    };
    let outcome = str_value(ops.result.get("outcome")).unwrap_or("");
    let ok = ops.status == "succeeded"
        && !matches!(
            outcome.to_ascii_lowercase().as_str(),
            "rejected" | "failed" | "error"
        );
    let reason = str_value(ops.result.get("message"))
        .or_else(|| str_value(ops.result.get("reason")))
        .or_else(|| str_value(ops.result.get("error")));
    let message = if ok {
        format!("Bot {action} successfully.")
    } else if let Some(reason) = reason {
        format!("Bot action failed: {}", truncate_notice(reason))
    } else if outcome.is_empty() {
        "Bot action failed.".to_string()
    } else {
        format!("Bot action {outcome}.")
    };
    BotActionNotice { ok, message }
}

fn truncate_notice(value: &str) -> String {
    let value = value.trim();
    let mut chars = value.chars();
    let prefix = chars.by_ref().take(120).collect::<String>();
    if chars.next().is_some() {
        format!("{prefix}...")
    } else {
        prefix
    }
}

async fn execute_strategy_status_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    script_id: Option<String>,
    symbol: Option<String>,
    timeframe: Option<String>,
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
    let mut preview = execute_strategy_chart_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(script_id),
        symbol,
        timeframe,
        None,
    )
    .await?;
    let Some(ops) = preview.ops.clone() else {
        return Ok(preview);
    };
    preview.command = "status".to_string();
    preview.reply_text = render_strategy_details_result(
        &ops,
        preview.params.get("symbol").and_then(Value::as_str),
        preview.params.get("timeframe").and_then(Value::as_str),
        preview.params.get("range").and_then(Value::as_str),
        preview.params.get("backtest_summary"),
    );
    preview.buttons = response_buttons("status", &preview.params, &ops);
    Ok(preview)
}

async fn execute_strategy_trades_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    script_id: Option<String>,
    symbol: Option<String>,
    timeframe: Option<String>,
    page: i64,
    view: &str,
    page_size: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = script_id.filter(|value| is_uuid(value)) else {
        return Ok(render_static_command(
            "trades",
            "missing_params",
            Some("strategy.status"),
            json!({}),
            "Command 'trades' needs a strategy script_id.".to_string(),
        ));
    };
    let mut preview = execute_strategy_chart_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(script_id),
        symbol,
        timeframe,
        None,
    )
    .await?;
    let Some(ops) = preview.ops.clone() else {
        return Ok(preview);
    };
    preview.command = "trades".to_string();
    let view = normalized_trade_view(view);
    let page_size = page_size.clamp(1, 12) as usize;
    let total_pages =
        strategy_trade_page_count(preview.params.get("backtest_summary"), page_size, view).max(1);
    let page = page.max(0).min(total_pages - 1);
    preview.reply_text = render_strategy_trades_result(
        &ops,
        preview.params.get("symbol").and_then(Value::as_str),
        preview.params.get("timeframe").and_then(Value::as_str),
        preview.params.get("backtest_summary"),
        page,
        view,
        page_size,
    );
    preview.params["page"] = json!(page);
    preview.params["trade_view"] = json!(view);
    preview.params["total_trade_pages"] = json!(total_pages);
    preview.buttons = response_buttons("trades", &preview.params, &ops);
    Ok(preview)
}

fn normalized_trade_view(value: &str) -> &'static str {
    match value {
        "all" | "recent" => "all",
        "worst" => "worst",
        "best" => "best",
        "wins" => "wins",
        "losses" => "losses",
        "analyze" => "analyze",
        _ => "all",
    }
}

async fn execute_bot_status_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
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
        chat_id,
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
    chat_id: &str,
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
        chat_id,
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
    chat_id: &str,
    message_id: i64,
    symbol: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    execute_market_symbol_command(
        state,
        user_id,
        update_id,
        chat_id,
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
    chat_id: &str,
    message_id: i64,
    symbol: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    execute_market_symbol_command(
        state,
        user_id,
        update_id,
        chat_id,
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
    chat_id: &str,
    message_id: i64,
    symbol: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    execute_market_symbol_command(
        state,
        user_id,
        update_id,
        chat_id,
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
    chat_id: &str,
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
    let mut params = json!({ "symbol": symbol });
    params["timeframe"] = json!(market_nav_timeframe(state, user_id, chat_id).await);
    execute_read_only_command(
        state,
        user_id,
        chat_id,
        command,
        capability_id,
        params,
        command_request_id(update_id, message_id, command),
        render,
    )
    .await
}

async fn market_nav_timeframe(state: &AppState, user_id: Uuid, chat_id: &str) -> String {
    TelegramControlContextRepository::new(state.db().pool().clone())
        .get(user_id, chat_id)
        .await
        .ok()
        .flatten()
        .and_then(|context| context.active_timeframe)
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "1h".to_string())
}

async fn execute_market_symbol_search_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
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
        chat_id,
        "symbol_search",
        "market.symbol_search",
        json!({ "query": query, "limit": 10 }),
        command_request_id(update_id, message_id, "symbol_search"),
        render_market_symbol_search_result,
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
        TelegramParsedCommand::CancelPendingInput => None,
        TelegramParsedCommand::Bots { .. } => Some("bot.list"),
        TelegramParsedCommand::BotStatus { .. } => Some("bot.status"),
        TelegramParsedCommand::BotChart { .. } => Some("bot.status"),
        TelegramParsedCommand::BotDetails { .. } => Some("bot.status"),
        TelegramParsedCommand::BotParams { .. } => Some("bot.status"),
        TelegramParsedCommand::BotTrades { .. } => Some("bot.status"),
        TelegramParsedCommand::BotCreateStrategies { .. } => Some("strategy.list"),
        TelegramParsedCommand::BotCreateParams { .. } => Some("strategy.status"),
        TelegramParsedCommand::BotCreateSubmit => Some("bot.start"),
        TelegramParsedCommand::ScanStatus { .. } => Some("scan.status"),
        TelegramParsedCommand::Stats => None,
        TelegramParsedCommand::StatsOverview => Some("workspace.stats"),
        TelegramParsedCommand::PortfolioRisk => Some("portfolio.risk_summary"),
        TelegramParsedCommand::MarketChart { .. } => Some("chart.render_symbol"),
        TelegramParsedCommand::Price { .. } => Some("market.price"),
        TelegramParsedCommand::Quote { .. } => Some("market.quote"),
        TelegramParsedCommand::Ticker24h { .. } => Some("market.ticker_24h"),
        TelegramParsedCommand::SymbolSearch { .. } => Some("market.symbol_search"),
        TelegramParsedCommand::Jobs { .. } => None,
        TelegramParsedCommand::AiUsage { .. } => Some("system.ai_usage"),
        TelegramParsedCommand::AiHistory { .. } => Some("system.ai_usage"),
        TelegramParsedCommand::JobStatus { .. } => None,
        TelegramParsedCommand::DeliveryEvents { .. } => None,
        TelegramParsedCommand::Strategies { .. } => Some("strategy.list"),
        TelegramParsedCommand::StrategyImportTextPrompt
        | TelegramParsedCommand::StrategyImportTextAppend { .. }
        | TelegramParsedCommand::StrategyImportTextSubmit
        | TelegramParsedCommand::StrategyImportFilePrompt
        | TelegramParsedCommand::StrategyImportFileSubmit => Some("strategy.import"),
        TelegramParsedCommand::StrategyStatus { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyChart { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyChartMarket { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyTrades { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyMarketSettings => None,
        TelegramParsedCommand::DisplaySettings
        | TelegramParsedCommand::DisplayModeSet { .. }
        | TelegramParsedCommand::PaginationSettings
        | TelegramParsedCommand::PaginationPageSizeAdjust { .. }
        | TelegramParsedCommand::PaginationPageSizeEdit { .. }
        | TelegramParsedCommand::PaginationPageSizeSetExact { .. }
        | TelegramParsedCommand::ChartThemeSettings
        | TelegramParsedCommand::ChartThemeSet { .. }
        | TelegramParsedCommand::CleanupSettings
        | TelegramParsedCommand::CleanupToggle { .. }
        | TelegramParsedCommand::KeyboardSettings
        | TelegramParsedCommand::KeyboardButtonToggle { .. }
        | TelegramParsedCommand::KeyboardButtonMove { .. }
        | TelegramParsedCommand::IconSettings
        | TelegramParsedCommand::IconPicker { .. }
        | TelegramParsedCommand::IconSet { .. }
        | TelegramParsedCommand::TimeSettings
        | TelegramParsedCommand::TimeZoneSet { .. }
        | TelegramParsedCommand::LanguageSettings
        | TelegramParsedCommand::LanguageSet { .. }
        | TelegramParsedCommand::NumberFormatSettings
        | TelegramParsedCommand::NumberFormatSet { .. }
        | TelegramParsedCommand::PercentSettings
        | TelegramParsedCommand::PercentStyleSet { .. }
        | TelegramParsedCommand::PercentPrecisionSet { .. }
        | TelegramParsedCommand::UnitsSettings
        | TelegramParsedCommand::UnitFormatSet { .. } => None,
        TelegramParsedCommand::AiPreferences
        | TelegramParsedCommand::AiPreferenceToggle { .. }
        | TelegramParsedCommand::AiModeToggle { .. }
        | TelegramParsedCommand::VoiceSettings
        | TelegramParsedCommand::VoicePreferenceToggle { .. }
        | TelegramParsedCommand::ControlContextTtlSet { .. } => None,
        TelegramParsedCommand::NotificationSettings
        | TelegramParsedCommand::NotificationBindChat
        | TelegramParsedCommand::NotificationToggle { .. }
        | TelegramParsedCommand::NotificationFrequencySet { .. }
        | TelegramParsedCommand::NotificationTest => None,
        TelegramParsedCommand::StrategyMarketSymbolAddPrompt => None,
        TelegramParsedCommand::StrategyMarketSymbolAdd { .. } => None,
        TelegramParsedCommand::StrategyMarketSymbolRemove { .. } => None,
        TelegramParsedCommand::StrategyMarketTimeframeToggle { .. } => None,
        TelegramParsedCommand::StrategyMarketListEdit { .. } => None,
        TelegramParsedCommand::StrategyMarketListSet { .. } => None,
        TelegramParsedCommand::StrategyMarketListReset { .. } => None,
        TelegramParsedCommand::SettingsGroup { .. } => None,
        TelegramParsedCommand::StrategyParams { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyBacktestSettings { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyBacktestSettingAdjust { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyBacktestSettingToggle { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyBacktestSettingCycle { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyBacktestSettingsReset => Some("strategy.status"),
        TelegramParsedCommand::StrategyParamAdjust { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyParamToggle { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyParamEdit { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyParamOptions { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyParamSelect { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyParamSetExact { .. } => Some("strategy.status"),
        TelegramParsedCommand::StrategyParamReset => Some("strategy.status"),
        TelegramParsedCommand::StrategyOptimizer { .. } => Some("strategy.status"),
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

async fn cancel_pending_input_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    message_id: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let repo = TelegramControlContextRepository::new(state.db().pool().clone());
    let Some(context) = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Ok(render_static_command(
            "cancel_input",
            "no_pending_input",
            None,
            json!({ "reply_keyboard": "control" }),
            "No active input to cancel.".to_string(),
        ));
    };

    let pending_input = context.pending_input.clone().or_else(|| {
        context
            .last_result_summary
            .pointer("/params/pending_input")
            .cloned()
    });
    let Some(pending_input) = pending_input else {
        return Ok(render_static_command(
            "cancel_input",
            "no_pending_input",
            None,
            json!({ "reply_keyboard": "control" }),
            "No active input to cancel.".to_string(),
        ));
    };

    let mut summary = context.last_result_summary.clone();
    if let Some(params) = summary.get_mut("params").and_then(Value::as_object_mut) {
        params.remove("pending_input");
    }
    repo.upsert(UpsertTelegramControlContextParams {
        user_id,
        chat_id: chat_id.to_string(),
        last_command: context.last_command,
        last_message_id: context.last_message_id,
        last_strategy_id: context.last_strategy_id,
        last_bot_id: context.last_bot_id,
        last_ops_job_id: context.last_ops_job_id,
        active_message_id: context.active_message_id,
        active_route: None,
        last_control_message_at: context.last_control_message_at,
        reply_keyboard_version: context.reply_keyboard_version,
        pending_input: None,
        pending_input_expires_at: None,
        locale: context.locale,
        last_result_summary: summary,
    })
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;

    let cleanup_message_ids = pending_input
        .get("prompt_message_id")
        .and_then(Value::as_i64)
        .map(|prompt_message_id| vec![prompt_message_id, message_id])
        .unwrap_or_else(|| vec![message_id]);
    Ok(render_static_command(
        "cancel_input",
        "input_canceled",
        None,
        json!({
            "cleanup_message_ids": cleanup_message_ids,
            "reply_keyboard": "control",
        }),
        "Input canceled.".to_string(),
    ))
}

async fn execute_read_only_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    command: &str,
    capability_id: &str,
    mut params: Value,
    request_id: String,
    render: fn(&OpsExecuteResponse) -> String,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut ops = ops_service::execute(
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
    let telegram_ui = telegram_ui_payload(state, user_id, chat_id).await?;
    attach_telegram_ui(&mut ops.result, telegram_ui.clone());
    params[formatting::TELEGRAM_UI_KEY] = telegram_ui;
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

fn render_stats_root_command() -> TelegramControlCommandPreview {
    let params = json!({});
    let ops = OpsExecuteResponse {
        execution_id: String::new(),
        capability_id: "telegram.stats".to_string(),
        status: "succeeded".to_string(),
        result: json!({}),
    };
    TelegramControlCommandPreview {
        command: "stats_root".to_string(),
        status: "succeeded".to_string(),
        capability_id: None,
        params: params.clone(),
        reply_text: render_stats_root_result(),
        buttons: response_buttons("stats_root", &params, &ops),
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

fn apply_brand_photo_for_entry_or_empty_state(preview: &mut TelegramControlCommandPreview) {
    if preview.photo.is_some() {
        return;
    }
    if preview.command == "help"
        || preview.command == "menu"
        || (is_branded_empty_state_command(&preview.command)
            && is_empty_state_reply(&preview.reply_text))
    {
        preview.photo = Some(telegram_menu_photo());
    }
}

fn is_branded_empty_state_command(command: &str) -> bool {
    matches!(command, "bots" | "strategies" | "bot_create_strategies")
}

fn is_empty_state_reply(reply_text: &str) -> bool {
    let text = reply_text.trim_start();
    text.starts_with("No ")
        || text.contains("\nNo ")
        || text.contains(": not found.")
        || text.contains(": no data.")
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

fn render_removed_telegram_page(command: &str) -> TelegramControlCommandPreview {
    render_static_command(
        command,
        "removed",
        None,
        json!({ "command": command }),
        "This debug page was removed from the Telegram interface. Open Stats for the useful workspace and AI summary."
            .to_string(),
    )
}

fn render_missing_context_command(command: &str) -> TelegramControlCommandPreview {
    render_static_command(
        command,
        "missing_context",
        None,
        json!({ "command": command }),
        "No Telegram Control context is available yet. Run a concrete command first, for example /strategies, /bots, or /status <script_id>."
            .to_string(),
    )
}

#[cfg(test)]
mod tests;
