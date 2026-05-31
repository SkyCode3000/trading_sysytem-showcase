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
pub(crate) use strategy_chart::warm_chart_theme_preview_cache;

#[path = "mod/execution_helpers.rs"]
mod execution_helpers;
use execution_helpers::*;
pub(crate) use execution_helpers::{execute_ai_intent_command, telegram_menu_photo};

use strategy_views::{
    execute_settings_hints_toggle_command, execute_strategy_backtest_setting_adjust_command,
    execute_strategy_backtest_setting_cycle_command,
    execute_strategy_backtest_setting_toggle_command, execute_strategy_backtest_settings_command,
    execute_strategy_backtest_settings_reset_command, execute_strategy_chart_market_command,
    execute_strategy_explain_command, execute_strategy_import_file_prompt_command,
    execute_strategy_import_file_submit_command, execute_strategy_import_text_append_command,
    execute_strategy_import_text_prompt_command, execute_strategy_import_text_submit_command,
    execute_strategy_market_list_edit_command, execute_strategy_market_list_reset_command,
    execute_strategy_market_list_set_command, execute_strategy_market_settings_command,
    execute_strategy_market_symbol_add_command, execute_strategy_market_symbol_add_prompt_command,
    execute_strategy_market_symbol_delete_selected_command,
    execute_strategy_market_symbol_move_command, execute_strategy_market_symbol_remove_command,
    execute_strategy_market_symbol_select_command,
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
    execute_icon_settings_command, execute_keyboard_add_selected_command,
    execute_keyboard_add_source_toggle_command, execute_keyboard_add_sources_command,
    execute_keyboard_button_delete_selected_command, execute_keyboard_button_edit_command,
    execute_keyboard_button_move_command, execute_keyboard_button_rename_prompt_command,
    execute_keyboard_button_rename_submit_command, execute_keyboard_button_select_command,
    execute_keyboard_button_source_picker_command, execute_keyboard_button_source_set_command,
    execute_keyboard_settings_command, execute_keyboard_source_base_command,
    execute_keyboard_source_base_set_command, execute_keyboard_source_bot_list_command,
    execute_keyboard_source_bot_select_command, execute_keyboard_source_categories_command,
    execute_keyboard_source_chart_start_command, execute_keyboard_source_pair_select_command,
    execute_keyboard_source_strategy_list_command, execute_keyboard_source_strategy_select_command,
    execute_keyboard_source_tab_select_command, execute_keyboard_source_timeframe_select_command,
    execute_language_set_command, execute_language_settings_command,
    execute_notification_bind_chat_command, execute_notification_frequency_set_command,
    execute_notification_settings_command, execute_notification_test_command,
    execute_notification_toggle_command, execute_number_format_set_command,
    execute_number_format_settings_command, execute_pagination_page_size_adjust_command,
    execute_pagination_page_size_edit_command, execute_pagination_page_size_set_exact_command,
    execute_pagination_settings_command, execute_percent_precision_set_command,
    execute_percent_settings_command, execute_percent_style_set_command,
    execute_settings_about_command, execute_settings_group_command, execute_time_settings_command,
    execute_time_zone_set_command, execute_unit_format_set_command, execute_units_settings_command,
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
        TelegramParsedCommand::SettingsHintsToggle => {
            execute_settings_hints_toggle_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::SettingsGroup { group } => {
            execute_settings_group_command(state, user_id, chat_id, &group).await
        }
        TelegramParsedCommand::SettingsAbout => {
            execute_settings_about_command(state, user_id, chat_id).await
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
        TelegramParsedCommand::KeyboardButtonSelect { key } => {
            execute_keyboard_button_select_command(state, user_id, chat_id, &key).await
        }
        TelegramParsedCommand::KeyboardButtonMove { key, direction } => {
            execute_keyboard_button_move_command(state, user_id, chat_id, &key, direction).await
        }
        TelegramParsedCommand::KeyboardButtonDeleteSelected => {
            execute_keyboard_button_delete_selected_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::KeyboardButtonEdit { key } => {
            execute_keyboard_button_edit_command(state, user_id, chat_id, &key).await
        }
        TelegramParsedCommand::KeyboardButtonRenamePrompt { key } => {
            execute_keyboard_button_rename_prompt_command(state, user_id, chat_id, &key).await
        }
        TelegramParsedCommand::KeyboardButtonRenameSubmit { key, value } => {
            execute_keyboard_button_rename_submit_command(state, user_id, chat_id, &key, &value)
                .await
        }
        TelegramParsedCommand::KeyboardButtonSourcePicker { key } => {
            execute_keyboard_button_source_picker_command(state, user_id, chat_id, &key).await
        }
        TelegramParsedCommand::KeyboardButtonSourceSet { key, source } => {
            execute_keyboard_button_source_set_command(state, user_id, chat_id, &key, &source).await
        }
        TelegramParsedCommand::KeyboardAddSources => {
            execute_keyboard_add_sources_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::KeyboardAddSourceToggle { source } => {
            execute_keyboard_add_source_toggle_command(state, user_id, chat_id, &source).await
        }
        TelegramParsedCommand::KeyboardAddSelected => {
            execute_keyboard_add_selected_command(state, user_id, chat_id).await
        }
        TelegramParsedCommand::KeyboardSourceCategories { mode, key } => {
            execute_keyboard_source_categories_command(state, user_id, chat_id, &mode, key).await
        }
        TelegramParsedCommand::KeyboardSourceBase { mode, key } => {
            execute_keyboard_source_base_command(state, user_id, chat_id, &mode, key).await
        }
        TelegramParsedCommand::KeyboardSourceBaseSet { source } => {
            execute_keyboard_source_base_set_command(state, user_id, chat_id, &source).await
        }
        TelegramParsedCommand::KeyboardSourceStrategyList { mode, key } => {
            execute_keyboard_source_strategy_list_command(state, user_id, chat_id, &mode, key).await
        }
        TelegramParsedCommand::KeyboardSourceStrategySelect { script_id } => {
            execute_keyboard_source_strategy_select_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                &script_id,
            )
            .await
        }
        TelegramParsedCommand::KeyboardSourceBotList { mode, key } => {
            execute_keyboard_source_bot_list_command(state, user_id, chat_id, &mode, key).await
        }
        TelegramParsedCommand::KeyboardSourceBotSelect { bot_id } => {
            execute_keyboard_source_bot_select_command(state, user_id, chat_id, &bot_id).await
        }
        TelegramParsedCommand::KeyboardSourceChartStart { mode, key } => {
            execute_keyboard_source_chart_start_command(state, user_id, chat_id, &mode, key).await
        }
        TelegramParsedCommand::KeyboardSourcePairSelect { symbol } => {
            execute_keyboard_source_pair_select_command(state, user_id, chat_id, &symbol).await
        }
        TelegramParsedCommand::KeyboardSourceTimeframeSelect { timeframe } => {
            execute_keyboard_source_timeframe_select_command(state, user_id, chat_id, &timeframe)
                .await
        }
        TelegramParsedCommand::KeyboardSourceTabSelect { tab } => {
            execute_keyboard_source_tab_select_command(state, user_id, chat_id, &tab).await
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
        TelegramParsedCommand::StrategyMarketSymbolSelect { symbol } => {
            execute_strategy_market_symbol_select_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                &symbol,
            )
            .await
        }
        TelegramParsedCommand::StrategyMarketSymbolMove { symbol, direction } => {
            execute_strategy_market_symbol_move_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
                &symbol,
                direction,
            )
            .await
        }
        TelegramParsedCommand::StrategyMarketSymbolDeleteSelected => {
            execute_strategy_market_symbol_delete_selected_command(
                state,
                user_id,
                update_id,
                chat_id,
                message.message_id,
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

#[cfg(test)]
#[path = "tests.rs"]
mod tests;
