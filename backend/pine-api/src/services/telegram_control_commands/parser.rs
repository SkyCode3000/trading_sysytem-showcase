use super::helpers::is_uuid;
use super::types::{ParamAdjustDirection, TelegramParsedCommand};

pub(crate) fn parse_telegram_command(text: &str) -> Option<TelegramParsedCommand> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return None;
    }
    let normalized = trimmed.to_lowercase();
    if matches!(
        normalized.as_str(),
        "help" | "помощь" | "команды" | "commands"
    ) {
        return Some(TelegramParsedCommand::Help);
    }
    if matches!(normalized.as_str(), "menu" | "start") {
        return Some(TelegramParsedCommand::Menu);
    }
    if matches!(
        normalized.as_str(),
        "control" | "new card" | "new_card" | "clone" | "clone card" | "open card" | "контроль"
    ) {
        return Some(TelegramParsedCommand::RefreshContext);
    }
    if normalized == "cancel" {
        return Some(TelegramParsedCommand::CancelPendingInput);
    }
    if asks_for_bot_list(&normalized) {
        return Some(TelegramParsedCommand::Bots { limit: 10 });
    }
    if asks_for_bot_fills(&normalized) {
        return Some(TelegramParsedCommand::BotTrades {
            bot_id: None,
            page: 0,
        });
    }
    if asks_for_bot_start(&normalized) {
        return Some(TelegramParsedCommand::ProposedWrite {
            command: "bot_start".to_string(),
            capability_id: "bot.start",
            script_id: None,
            bot_id: None,
        });
    }
    if asks_for_bot_stop(&normalized) {
        return Some(TelegramParsedCommand::ProposedWrite {
            command: "bot_stop".to_string(),
            capability_id: "bot.stop",
            script_id: None,
            bot_id: None,
        });
    }
    if asks_for_portfolio_risk(&normalized) {
        return Some(TelegramParsedCommand::PortfolioRisk);
    }
    if matches!(
        normalized.as_str(),
        "chart" | "график" | "market" | "рынок" | "market chart" | "chart market" | "график рынка"
    ) {
        return Some(TelegramParsedCommand::MarketChart {
            symbol: None,
            timeframe: None,
        });
    }
    if matches!(normalized.as_str(), "stats" | "статистика") {
        return Some(TelegramParsedCommand::Stats);
    }
    if matches!(
        normalized.as_str(),
        "ai history" | "ai chat history" | "history ai" | "история ai" | "история ии"
    ) {
        return Some(TelegramParsedCommand::AiHistory { limit: 10 });
    }
    if matches!(
        normalized.as_str(),
        "display settings" | "display mode" | "message mode" | "режим сообщений"
    ) {
        return Some(TelegramParsedCommand::DisplaySettings);
    }
    if matches!(
        normalized.as_str(),
        "pagination" | "page size" | "page sizes"
    ) {
        return Some(TelegramParsedCommand::PaginationSettings);
    }
    if matches!(normalized.as_str(), "chart theme" | "theme" | "chart skin") {
        return Some(TelegramParsedCommand::ChartThemeSettings);
    }
    if matches!(
        normalized.as_str(),
        "chat cleanup" | "cleanup" | "clean chat" | "message cleanup"
    ) {
        return Some(TelegramParsedCommand::CleanupSettings);
    }
    if matches!(
        normalized.as_str(),
        "keyboard" | "reply keyboard" | "control keyboard" | "buttons"
    ) {
        return Some(TelegramParsedCommand::KeyboardSettings);
    }
    if matches!(
        normalized.as_str(),
        "icons" | "icon settings" | "emoji" | "emoji settings" | "иконки" | "эмодзи"
    ) {
        return Some(TelegramParsedCommand::IconSettings);
    }
    if matches!(
        normalized.as_str(),
        "time settings" | "timezone" | "time zone"
    ) {
        return Some(TelegramParsedCommand::TimeSettings);
    }
    if matches!(normalized.as_str(), "language" | "language settings") {
        return Some(TelegramParsedCommand::LanguageSettings);
    }
    if matches!(
        normalized.as_str(),
        "number format" | "numbers" | "number settings"
    ) {
        return Some(TelegramParsedCommand::NumberFormatSettings);
    }
    if matches!(
        normalized.as_str(),
        "percent format" | "percent" | "percentage format"
    ) {
        return Some(TelegramParsedCommand::PercentSettings);
    }
    if matches!(normalized.as_str(), "units" | "unit settings" | "suffixes") {
        return Some(TelegramParsedCommand::UnitsSettings);
    }
    if matches!(
        normalized.as_str(),
        "ai settings" | "ai preferences" | "ai prefs" | "ии настройки" | "настройки ии"
    ) {
        return Some(TelegramParsedCommand::AiPreferences);
    }
    if matches!(
        normalized.as_str(),
        "voice" | "voice settings" | "голос" | "настройки голоса"
    ) {
        return Some(TelegramParsedCommand::VoiceSettings);
    }
    if matches!(
        normalized.as_str(),
        "notifications" | "alerts" | "notification settings" | "alert settings"
    ) {
        return Some(TelegramParsedCommand::NotificationSettings);
    }
    if matches!(normalized.as_str(), "settings" | "настройки") {
        return Some(TelegramParsedCommand::StrategyMarketSettings);
    }
    if let Some((symbol, timeframe)) = parse_chart_market_update(&normalized) {
        return Some(TelegramParsedCommand::StrategyChart {
            script_id: None,
            symbol,
            timeframe,
        });
    }
    if asks_for_strategy_list(&normalized) {
        return Some(TelegramParsedCommand::Strategies {
            limit: 10,
            offset: 0,
            query: None,
        });
    }
    if matches!(
        normalized.as_str(),
        "import strategy" | "strategy import" | "import text"
    ) {
        return Some(TelegramParsedCommand::StrategyImportTextPrompt);
    }
    if asks_for_trade_analysis(&normalized) {
        return Some(TelegramParsedCommand::StrategyTrades {
            script_id: None,
            symbol: None,
            timeframe: None,
            page: 0,
            view: "analyze".to_string(),
        });
    }
    if asks_for_strategy_trades(&normalized) {
        return Some(TelegramParsedCommand::StrategyTrades {
            script_id: None,
            symbol: None,
            timeframe: None,
            page: 0,
            view: "all".to_string(),
        });
    }
    if asks_for_strategy_params(&normalized) {
        return Some(TelegramParsedCommand::StrategyParams {
            script_id: None,
            symbol: None,
            timeframe: None,
        });
    }
    if asks_for_strategy_chart(&normalized) {
        return Some(TelegramParsedCommand::StrategyChart {
            script_id: None,
            symbol: None,
            timeframe: None,
        });
    }

    if matches!(
        normalized.as_str(),
        "refresh" | "reload" | "update" | "again" | "repeat"
    ) {
        return Some(TelegramParsedCommand::RefreshContext);
    }
    if matches!(
        normalized.as_str(),
        "details" | "detail" | "more" | "show details" | "this" | "it"
    ) {
        return Some(TelegramParsedCommand::DetailsContext);
    }
    if matches!(
        normalized.as_str(),
        "latest" | "last" | "last scan" | "latest scan" | "recent"
    ) {
        return Some(TelegramParsedCommand::LatestContext);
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
        "start" => {
            parse_start_payload(args.first().copied()).or(Some(TelegramParsedCommand::Start))
        }
        "whoami" | "me" => Some(TelegramParsedCommand::WhoAmI),
        "clear" | "new" => Some(TelegramParsedCommand::ClearContext),
        "menu" => Some(TelegramParsedCommand::Menu),
        "refresh" | "reload" | "again" | "repeat" => Some(TelegramParsedCommand::RefreshContext),
        "details" | "detail" | "more" => Some(TelegramParsedCommand::DetailsContext),
        "latest" | "last" => Some(TelegramParsedCommand::LatestContext),
        "confirm" => Some(TelegramParsedCommand::Confirm {
            token: args.first().copied().unwrap_or_default().to_string(),
        }),
        "cancel" if args.is_empty() => Some(TelegramParsedCommand::CancelPendingInput),
        "cancel" | "cancel_confirm" => Some(TelegramParsedCommand::CancelConfirmation {
            token: args.first().copied().unwrap_or_default().to_string(),
        }),
        "bots" => Some(TelegramParsedCommand::Bots {
            limit: parse_limit(args.first().copied(), 10, 50),
        }),
        "bot_status" => Some(TelegramParsedCommand::BotStatus {
            bot_id: args.first().map(|value| value.to_string()),
        }),
        "bot_chart" => Some(TelegramParsedCommand::BotChart {
            bot_id: args.first().map(|value| value.to_string()),
        }),
        "bot_details" => Some(TelegramParsedCommand::BotDetails {
            bot_id: args.first().map(|value| value.to_string()),
        }),
        "bot_params" => Some(TelegramParsedCommand::BotParams {
            bot_id: args.first().map(|value| value.to_string()),
        }),
        "bot_trades" | "bot_fills" => Some(TelegramParsedCommand::BotTrades {
            bot_id: args.first().map(|value| value.to_string()),
            page: 0,
        }),
        "bot_create" | "create_bot" | "new_bot" => {
            Some(TelegramParsedCommand::BotCreateStrategies {
                limit: 10,
                offset: 0,
            })
        }
        "bot" if is_bot_status_args(&args) => Some(TelegramParsedCommand::BotStatus {
            bot_id: args.get(1).map(|value| value.to_string()),
        }),
        "scan_run" | "run_scan" | "rescan" => Some(TelegramParsedCommand::ProposedWrite {
            command: "scan_run".to_string(),
            capability_id: "optimizer.run",
            script_id: args.first().map(|value| value.to_string()),
            bot_id: None,
        }),
        "scan_status" => Some(TelegramParsedCommand::ScanStatus {
            script_id: args.first().map(|value| value.to_string()),
        }),
        "scan" if is_scan_run_args(&args) => Some(TelegramParsedCommand::ProposedWrite {
            command: "scan_run".to_string(),
            capability_id: "optimizer.run",
            script_id: args.get(1).map(|value| value.to_string()),
            bot_id: None,
        }),
        "scan" if is_scan_status_args(&args) => Some(TelegramParsedCommand::ScanStatus {
            script_id: args.get(1).map(|value| value.to_string()),
        }),
        "risk" | "positions" | "portfolio" | "pnl" => Some(TelegramParsedCommand::PortfolioRisk),
        "stats" => Some(TelegramParsedCommand::Stats),
        "stov" | "stats_overview" => Some(TelegramParsedCommand::StatsOverview),
        "market" | "market_chart" | "mchart" => Some(TelegramParsedCommand::MarketChart {
            symbol: args.first().map(|value| value.to_string()),
            timeframe: args.get(1).map(|value| value.to_string()),
        }),
        "price" => Some(TelegramParsedCommand::Price {
            symbol: args.first().map(|value| value.to_string()),
        }),
        "quote" => Some(TelegramParsedCommand::Quote {
            symbol: args.first().map(|value| value.to_string()),
        }),
        "ticker" | "ticker_24h" => Some(TelegramParsedCommand::Ticker24h {
            symbol: args.first().map(|value| value.to_string()),
        }),
        "symbol_search" | "symbols_search" | "market_search" => {
            Some(TelegramParsedCommand::SymbolSearch {
                query: (!args.is_empty()).then(|| args.join(" ")),
            })
        }
        "ai_usage" | "ai_costs" | "tokens" => Some(TelegramParsedCommand::StatsOverview),
        "ai_history" | "aihistory" => Some(TelegramParsedCommand::AiHistory {
            limit: parse_limit(args.first().copied(), 10, 30),
        }),
        "display_settings" | "display_mode" => Some(TelegramParsedCommand::DisplaySettings),
        "pagination" | "page_size" | "page_sizes" => {
            Some(TelegramParsedCommand::PaginationSettings)
        }
        "chart_theme" | "theme" => Some(TelegramParsedCommand::ChartThemeSettings),
        "cleanup" | "chat_cleanup" => Some(TelegramParsedCommand::CleanupSettings),
        "keyboard" | "reply_keyboard" | "control_keyboard" | "buttons" => {
            Some(TelegramParsedCommand::KeyboardSettings)
        }
        "icons" | "icon_settings" | "emoji" => Some(TelegramParsedCommand::IconSettings),
        "time" | "time_settings" | "timezone" | "time_zone" => {
            Some(TelegramParsedCommand::TimeSettings)
        }
        "language" | "lang" => Some(TelegramParsedCommand::LanguageSettings),
        "number_format" | "numbers" => Some(TelegramParsedCommand::NumberFormatSettings),
        "percent" | "percent_format" | "percentage" => Some(TelegramParsedCommand::PercentSettings),
        "units" | "unit_settings" | "suffixes" => Some(TelegramParsedCommand::UnitsSettings),
        "ai_settings" | "ai_preferences" | "ai_prefs" => Some(TelegramParsedCommand::AiPreferences),
        "voice" | "voice_settings" => Some(TelegramParsedCommand::VoiceSettings),
        "notifications" | "notification_settings" | "alerts" | "alert_settings" => {
            Some(TelegramParsedCommand::NotificationSettings)
        }
        "settings" | "preferences" => Some(TelegramParsedCommand::StrategyMarketSettings),
        "strategies" | "strategy_list" => {
            let (limit, query) = parse_list_limit_and_query(&args, 10, 25);
            Some(TelegramParsedCommand::Strategies {
                limit,
                offset: 0,
                query,
            })
        }
        "import_strategy" | "strategy_import" | "import_text" => {
            Some(TelegramParsedCommand::StrategyImportTextPrompt)
        }
        "import_file" | "strategy_import_file" => {
            Some(TelegramParsedCommand::StrategyImportFilePrompt)
        }
        "strategy" if is_strategy_list_args(&args) => {
            let (limit, query) = parse_list_limit_and_query(&args[1..], 10, 25);
            Some(TelegramParsedCommand::Strategies {
                limit,
                offset: 0,
                query,
            })
        }
        "strategy" if is_strategy_params_args(&args) => {
            Some(TelegramParsedCommand::StrategyParams {
                script_id: args.get(1).map(|value| value.to_string()),
                symbol: args.get(2).map(|value| value.to_string()),
                timeframe: args.get(3).map(|value| value.to_string()),
            })
        }
        "strategy" if is_strategy_optimizer_args(&args) => {
            Some(TelegramParsedCommand::StrategyOptimizer {
                script_id: args.get(1).map(|value| value.to_string()),
            })
        }
        "strategy" if is_strategy_explain_args(&args) => {
            Some(TelegramParsedCommand::StrategyExplain {
                script_id: args.get(1).map(|value| value.to_string()),
            })
        }
        "status" | "strategy_status" | "strategy" => Some(TelegramParsedCommand::StrategyStatus {
            script_id: parse_strategy_status_script_id(&args),
            symbol: parse_strategy_status_market_arg(&args, 0),
            timeframe: parse_strategy_status_market_arg(&args, 1),
        }),
        "chart" | "strategy_chart" => Some(TelegramParsedCommand::StrategyChart {
            script_id: args.first().map(|value| value.to_string()),
            symbol: args.get(1).map(|value| value.to_string()),
            timeframe: args.get(2).map(|value| value.to_string()),
        }),
        "params" | "strategy_params" => Some(TelegramParsedCommand::StrategyParams {
            script_id: args.first().map(|value| value.to_string()),
            symbol: args.get(1).map(|value| value.to_string()),
            timeframe: args.get(2).map(|value| value.to_string()),
        }),
        "backtest" | "strategy_backtest" | "test" => {
            Some(TelegramParsedCommand::StrategyBacktestSettings {
                script_id: args.first().map(|value| value.to_string()),
                symbol: args.get(1).map(|value| value.to_string()),
                timeframe: args.get(2).map(|value| value.to_string()),
            })
        }
        "trades" | "strategy_trades" => Some(TelegramParsedCommand::StrategyTrades {
            script_id: args.first().map(|value| value.to_string()),
            symbol: args.get(1).map(|value| value.to_string()),
            timeframe: args.get(2).map(|value| value.to_string()),
            page: 0,
            view: "recent".to_string(),
        }),
        "optimizer" | "strategy_optimizer" => Some(TelegramParsedCommand::StrategyOptimizer {
            script_id: args.first().map(|value| value.to_string()),
        }),
        "explain" | "strategy_explain" => Some(TelegramParsedCommand::StrategyExplain {
            script_id: args.first().map(|value| value.to_string()),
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
    if let Some(token) = trimmed
        .strip_prefix("ops_confirm:")
        .or_else(|| trimmed.strip_prefix("telegram_control:confirm:"))
        .map(str::trim)
    {
        return if token.is_empty() {
            None
        } else {
            Some(TelegramParsedCommand::Confirm {
                token: token.to_string(),
            })
        };
    }
    if let Some(token) = trimmed
        .strip_prefix("ops_cancel:")
        .or_else(|| trimmed.strip_prefix("telegram_control:cancel:"))
        .map(str::trim)
    {
        return if token.is_empty() {
            None
        } else {
            Some(TelegramParsedCommand::CancelConfirmation {
                token: token.to_string(),
            })
        };
    }
    parse_tgctl_callback(trimmed.strip_prefix("tgctl:")?)
}

fn parse_tgctl_callback(data: &str) -> Option<TelegramParsedCommand> {
    let mut parts = data.split(':');
    let action = parts.next()?.trim();
    match action {
        "mnav" => parse_menu_navigation(parts.next(), parts.collect::<Vec<_>>()),
        "menu" => Some(TelegramParsedCommand::Menu),
        "cancel" => Some(TelegramParsedCommand::CancelPendingInput),
        "bots" => Some(TelegramParsedCommand::Bots {
            limit: parse_limit(parts.next(), 10, 50),
        }),
        "bot" => Some(TelegramParsedCommand::BotStatus {
            bot_id: parts.next().map(ToOwned::to_owned),
        }),
        "bchart" => Some(TelegramParsedCommand::BotChart {
            bot_id: parts.next().map(ToOwned::to_owned),
        }),
        "bdet" => Some(TelegramParsedCommand::BotDetails {
            bot_id: parts.next().map(ToOwned::to_owned),
        }),
        "bparams" => Some(TelegramParsedCommand::BotParams {
            bot_id: parts.next().map(ToOwned::to_owned),
        }),
        "btr" => Some(TelegramParsedCommand::BotTrades {
            bot_id: parts.next().map(ToOwned::to_owned),
            page: parse_offset(parts.next()),
        }),
        "bnew" => Some(TelegramParsedCommand::BotCreateStrategies {
            limit: parse_limit(parts.next(), 10, 25),
            offset: parse_offset(parts.next()),
        }),
        "bnewp" => Some(TelegramParsedCommand::BotCreateParams {
            script_id: parts.next().map(ToOwned::to_owned),
            symbol: parts.next().map(ToOwned::to_owned),
            timeframe: parts.next().map(ToOwned::to_owned),
        }),
        "bcreate" => Some(TelegramParsedCommand::BotCreateSubmit),
        "bstart" => Some(TelegramParsedCommand::ProposedWrite {
            command: "bot_start".to_string(),
            capability_id: "bot.start",
            script_id: None,
            bot_id: parts.next().map(ToOwned::to_owned),
        }),
        "bstop" => Some(TelegramParsedCommand::ProposedWrite {
            command: "bot_stop".to_string(),
            capability_id: "bot.stop",
            script_id: None,
            bot_id: parts.next().map(ToOwned::to_owned),
        }),
        "risk" => Some(TelegramParsedCommand::PortfolioRisk),
        "strategies" => Some(TelegramParsedCommand::Strategies {
            limit: parse_limit(parts.next(), 10, 25),
            offset: parse_offset(parts.next()),
            query: None,
        }),
        "imptxt" => Some(TelegramParsedCommand::StrategyImportTextPrompt),
        "impfile" => Some(TelegramParsedCommand::StrategyImportFilePrompt),
        "impgo" => Some(TelegramParsedCommand::StrategyImportTextSubmit),
        "status" => Some(TelegramParsedCommand::StrategyStatus {
            script_id: parts.next().map(ToOwned::to_owned),
            symbol: parts.next().map(ToOwned::to_owned),
            timeframe: parts.next().map(ToOwned::to_owned),
        }),
        "trades" => Some(TelegramParsedCommand::StrategyTrades {
            script_id: parts.next().map(ToOwned::to_owned),
            symbol: parts.next().map(ToOwned::to_owned),
            timeframe: parts.next().map(ToOwned::to_owned),
            page: parse_offset(parts.next()),
            view: parts.next().unwrap_or("recent").to_string(),
        }),
        "t" => Some(TelegramParsedCommand::StrategyTrades {
            script_id: parts.next().map(ToOwned::to_owned),
            symbol: parts.next().map(ToOwned::to_owned),
            timeframe: parts.next().map(ToOwned::to_owned),
            page: parse_offset(parts.next()),
            view: short_trade_view(parts.next()),
        }),
        "chart" => Some(TelegramParsedCommand::StrategyChart {
            script_id: parts.next().map(ToOwned::to_owned),
            symbol: parts.next().map(ToOwned::to_owned),
            timeframe: parts.next().map(ToOwned::to_owned),
        }),
        "mchart" => Some(TelegramParsedCommand::MarketChart {
            symbol: parts.next().map(ToOwned::to_owned),
            timeframe: parts.next().map(ToOwned::to_owned),
        }),
        "chart_market" | "cmkt" => Some(TelegramParsedCommand::StrategyChartMarket {
            script_id: parts.next().map(ToOwned::to_owned),
            symbol: parts.next().map(ToOwned::to_owned),
            timeframe: parts.next().map(ToOwned::to_owned),
        }),
        "mset" => Some(TelegramParsedCommand::StrategyMarketSettings),
        "hinttog" => Some(TelegramParsedCommand::SettingsHintsToggle),
        "sg" => parts
            .next()
            .map(|group| TelegramParsedCommand::SettingsGroup {
                group: group.to_string(),
            }),
        "dset" => Some(TelegramParsedCommand::DisplaySettings),
        "dmode" => Some(TelegramParsedCommand::DisplayModeSet {
            screen: parts.next().unwrap_or_default().to_string(),
            mode: parts.next().unwrap_or_default().to_string(),
        }),
        "pgset" => Some(TelegramParsedCommand::PaginationSettings),
        "pgedit" => parts
            .next()
            .map(|list| TelegramParsedCommand::PaginationPageSizeEdit {
                list: list.to_string(),
            }),
        "pgdec" => parse_page_size_adjust(parts.next(), ParamAdjustDirection::Decrease),
        "pginc" => parse_page_size_adjust(parts.next(), ParamAdjustDirection::Increase),
        "ctheme" => Some(TelegramParsedCommand::ChartThemeSettings),
        "ctset" => Some(TelegramParsedCommand::ChartThemeSet {
            theme: parts.next().unwrap_or("dark").to_string(),
        }),
        "clset" => Some(TelegramParsedCommand::CleanupSettings),
        "cltog" => Some(TelegramParsedCommand::CleanupToggle {
            key: parts.next().unwrap_or("enabled").to_string(),
        }),
        "kset" => Some(TelegramParsedCommand::KeyboardSettings),
        "ktog" => Some(TelegramParsedCommand::KeyboardButtonToggle {
            key: parts.next().unwrap_or_default().to_string(),
        }),
        "kup" => parse_keyboard_button_move(parts.next(), ParamAdjustDirection::Decrease),
        "kdown" => parse_keyboard_button_move(parts.next(), ParamAdjustDirection::Increase),
        "iset" => Some(TelegramParsedCommand::IconSettings),
        "icpick" => Some(TelegramParsedCommand::IconPicker {
            key: parts.next().unwrap_or("pair").to_string(),
            group: parts.next().unwrap_or("checks").to_string(),
        }),
        "icset" => Some(TelegramParsedCommand::IconSet {
            key: parts.next().unwrap_or("pair").to_string(),
            icon: parts.next().unwrap_or_default().to_string(),
        }),
        "tzset" => Some(TelegramParsedCommand::TimeSettings),
        "tzmode" => Some(TelegramParsedCommand::TimeZoneSet {
            mode: parts.next().unwrap_or("local").to_string(),
        }),
        "langset" => Some(TelegramParsedCommand::LanguageSettings),
        "lang" => Some(TelegramParsedCommand::LanguageSet {
            language: parts.next().unwrap_or("en").to_string(),
        }),
        "numset" => Some(TelegramParsedCommand::NumberFormatSettings),
        "numfmt" => Some(TelegramParsedCommand::NumberFormatSet {
            format: parts.next().unwrap_or("smart").to_string(),
        }),
        "pctset" => Some(TelegramParsedCommand::PercentSettings),
        "pctstyle" => Some(TelegramParsedCommand::PercentStyleSet {
            entity: parts.next().unwrap_or_default().to_string(),
            style: parts.next().unwrap_or("signed").to_string(),
        }),
        "pctprec" => Some(TelegramParsedCommand::PercentPrecisionSet {
            entity: parts.next().unwrap_or_default().to_string(),
            precision: parts.next().unwrap_or("auto").to_string(),
        }),
        "unitset" => Some(TelegramParsedCommand::UnitsSettings),
        "unit" => Some(TelegramParsedCommand::UnitFormatSet {
            key: parts.next().unwrap_or_default().to_string(),
            value: parts.next().unwrap_or_default().to_string(),
        }),
        "aiset" => Some(TelegramParsedCommand::AiPreferences),
        "aitog" => Some(TelegramParsedCommand::AiPreferenceToggle {
            key: parts.next().unwrap_or("ai_enabled").to_string(),
        }),
        "aimode" => Some(TelegramParsedCommand::AiModeToggle {
            mode: parts.next().unwrap_or_default().to_string(),
        }),
        "vset" => Some(TelegramParsedCommand::VoiceSettings),
        "vtog" => Some(TelegramParsedCommand::VoicePreferenceToggle {
            key: parts.next().unwrap_or("voice_enabled").to_string(),
        }),
        "cttl" => Some(TelegramParsedCommand::ControlContextTtlSet {
            hours: parse_limit(parts.next(), 24, 24 * 30),
        }),
        "nset" => Some(TelegramParsedCommand::NotificationSettings),
        "nbind" => Some(TelegramParsedCommand::NotificationBindChat),
        "ntog" => Some(TelegramParsedCommand::NotificationToggle {
            key: parts.next().unwrap_or_default().to_string(),
        }),
        "nfreq" => parts
            .next()
            .and_then(|value| value.parse::<i32>().ok())
            .map(|seconds| TelegramParsedCommand::NotificationFrequencySet { seconds }),
        "ntest" => Some(TelegramParsedCommand::NotificationTest),
        "aihist" => Some(TelegramParsedCommand::AiHistory {
            limit: parse_limit(parts.next(), 10, 30),
        }),
        "msnoop" => Some(TelegramParsedCommand::StrategyMarketListEdit {
            list: "symbols".to_string(),
        }),
        "msadd" => Some(TelegramParsedCommand::StrategyMarketSymbolAddPrompt),
        "msrm" => Some(TelegramParsedCommand::StrategyMarketSymbolRemove {
            symbol: parts.next().unwrap_or_default().to_string(),
        }),
        "mtog" => Some(TelegramParsedCommand::StrategyMarketTimeframeToggle {
            timeframe: parts.next().unwrap_or_default().to_string(),
        }),
        "msym" => Some(TelegramParsedCommand::StrategyMarketListEdit {
            list: "symbols".to_string(),
        }),
        "mtf" => Some(TelegramParsedCommand::StrategyMarketListEdit {
            list: "timeframes".to_string(),
        }),
        "mclr" => Some(TelegramParsedCommand::StrategyMarketListReset {
            list: parts.next().unwrap_or("symbols").to_string(),
        }),
        "params" => Some(TelegramParsedCommand::StrategyParams {
            script_id: parts.next().map(ToOwned::to_owned),
            symbol: parts.next().map(ToOwned::to_owned),
            timeframe: parts.next().map(ToOwned::to_owned),
        }),
        "bt" => Some(TelegramParsedCommand::StrategyBacktestSettings {
            script_id: parts.next().map(ToOwned::to_owned),
            symbol: parts.next().map(ToOwned::to_owned),
            timeframe: parts.next().map(ToOwned::to_owned),
        }),
        "btdec" => parse_backtest_setting_adjust(parts.next(), ParamAdjustDirection::Decrease),
        "btinc" => parse_backtest_setting_adjust(parts.next(), ParamAdjustDirection::Increase),
        "btval" => Some(TelegramParsedCommand::StrategyBacktestSettings {
            script_id: None,
            symbol: None,
            timeframe: None,
        }),
        "bttog" => parts
            .next()
            .map(|key| TelegramParsedCommand::StrategyBacktestSettingToggle {
                key: key.to_string(),
            }),
        "btcy" => parse_backtest_setting_cycle(parts.next(), parts.next()),
        "btrst" => Some(TelegramParsedCommand::StrategyBacktestSettingsReset),
        "preset" => Some(TelegramParsedCommand::StrategyParamReset),
        "pdec" => parse_param_adjust(parts.next(), ParamAdjustDirection::Decrease),
        "pinc" => parse_param_adjust(parts.next(), ParamAdjustDirection::Increase),
        "pbool" => parse_param_index(parts.next())
            .map(|param_index| TelegramParsedCommand::StrategyParamToggle { param_index }),
        "pedit" | "ptxt" => parse_param_index(parts.next())
            .map(|param_index| TelegramParsedCommand::StrategyParamEdit { param_index }),
        "psel" => parse_param_index(parts.next())
            .map(|param_index| TelegramParsedCommand::StrategyParamOptions { param_index }),
        "pval" => parse_param_value(parts.next(), parts.next()),
        "optimizer" => Some(TelegramParsedCommand::StrategyOptimizer {
            script_id: parts.next().map(ToOwned::to_owned),
        }),
        "explain" => Some(TelegramParsedCommand::StrategyExplain {
            script_id: parts.next().map(ToOwned::to_owned),
        }),
        "scan" => Some(TelegramParsedCommand::ScanStatus {
            script_id: parts.next().map(ToOwned::to_owned),
        }),
        "scanrun" => Some(TelegramParsedCommand::ProposedWrite {
            command: "scan_run".to_string(),
            capability_id: "optimizer.run",
            script_id: parts.next().map(ToOwned::to_owned),
            bot_id: None,
        }),
        "stats" => Some(TelegramParsedCommand::Stats),
        "stov" | "stats_overview" => Some(TelegramParsedCommand::StatsOverview),
        "price" => Some(TelegramParsedCommand::Price {
            symbol: parts.next().map(ToOwned::to_owned),
        }),
        "quote" => Some(TelegramParsedCommand::Quote {
            symbol: parts.next().map(ToOwned::to_owned),
        }),
        "ticker" | "ticker_24h" => Some(TelegramParsedCommand::Ticker24h {
            symbol: parts.next().map(ToOwned::to_owned),
        }),
        "symbol_search" => Some(TelegramParsedCommand::SymbolSearch {
            query: parts.next().map(ToOwned::to_owned),
        }),
        "ai_usage" => Some(TelegramParsedCommand::StatsOverview),
        _ => None,
    }
}

fn parse_menu_navigation(action: Option<&str>, args: Vec<&str>) -> Option<TelegramParsedCommand> {
    match action? {
        "bots" => Some(TelegramParsedCommand::Bots {
            limit: parse_limit(args.first().copied(), 10, 50),
        }),
        "strategies" => Some(TelegramParsedCommand::Strategies {
            limit: parse_limit(args.first().copied(), 10, 25),
            offset: 0,
            query: None,
        }),
        "mchart" | "market_chart" => Some(TelegramParsedCommand::MarketChart {
            symbol: args.first().map(|value| value.to_string()),
            timeframe: args.get(1).map(|value| value.to_string()),
        }),
        "price" => Some(TelegramParsedCommand::Price {
            symbol: args.first().map(|value| value.to_string()),
        }),
        "mset" => Some(TelegramParsedCommand::StrategyMarketSettings),
        "hinttog" | "hints" => Some(TelegramParsedCommand::SettingsHintsToggle),
        "sg" => args
            .first()
            .map(|group| TelegramParsedCommand::SettingsGroup {
                group: (*group).to_string(),
            }),
        "msym" => Some(TelegramParsedCommand::StrategyMarketListEdit {
            list: "symbols".to_string(),
        }),
        "mtf" => Some(TelegramParsedCommand::StrategyMarketListEdit {
            list: "timeframes".to_string(),
        }),
        "dset" => Some(TelegramParsedCommand::DisplaySettings),
        "pgset" | "pagination" => Some(TelegramParsedCommand::PaginationSettings),
        "ctheme" | "chart_theme" => Some(TelegramParsedCommand::ChartThemeSettings),
        "clset" | "cleanup" | "chat_cleanup" => Some(TelegramParsedCommand::CleanupSettings),
        "kset" | "keyboard" | "reply_keyboard" => Some(TelegramParsedCommand::KeyboardSettings),
        "iset" | "icons" | "icon_settings" | "emoji" => Some(TelegramParsedCommand::IconSettings),
        "tzset" | "time" | "timezone" => Some(TelegramParsedCommand::TimeSettings),
        "langset" | "language" => Some(TelegramParsedCommand::LanguageSettings),
        "numset" | "numbers" => Some(TelegramParsedCommand::NumberFormatSettings),
        "pctset" | "percent" => Some(TelegramParsedCommand::PercentSettings),
        "unitset" | "units" => Some(TelegramParsedCommand::UnitsSettings),
        "aiset" | "ai_settings" => Some(TelegramParsedCommand::AiPreferences),
        "vset" | "voice" => Some(TelegramParsedCommand::VoiceSettings),
        "nset" | "notifications" => Some(TelegramParsedCommand::NotificationSettings),
        "aihist" => Some(TelegramParsedCommand::AiHistory {
            limit: parse_limit(args.first().copied(), 10, 30),
        }),
        "risk" => Some(TelegramParsedCommand::PortfolioRisk),
        "stats" => Some(TelegramParsedCommand::Stats),
        "ai_usage" => Some(TelegramParsedCommand::StatsOverview),
        _ => None,
    }
}

fn parse_start_payload(value: Option<&str>) -> Option<TelegramParsedCommand> {
    let bot_id = value?.trim().strip_prefix("bot_")?.trim();
    if !is_uuid(bot_id) {
        return None;
    }
    Some(TelegramParsedCommand::BotDetails {
        bot_id: Some(bot_id.to_string()),
    })
}

fn parse_param_adjust(
    index: Option<&str>,
    direction: ParamAdjustDirection,
) -> Option<TelegramParsedCommand> {
    let param_index = parse_param_index(index)?;
    Some(TelegramParsedCommand::StrategyParamAdjust {
        param_index,
        direction,
    })
}

fn parse_backtest_setting_adjust(
    key: Option<&str>,
    direction: ParamAdjustDirection,
) -> Option<TelegramParsedCommand> {
    let key = key?.trim();
    if key.is_empty() {
        return None;
    }
    Some(TelegramParsedCommand::StrategyBacktestSettingAdjust {
        key: key.to_string(),
        direction,
    })
}

fn parse_backtest_setting_cycle(
    key: Option<&str>,
    direction: Option<&str>,
) -> Option<TelegramParsedCommand> {
    let key = key?.trim();
    if key.is_empty() {
        return None;
    }
    let direction = match direction {
        Some("-1") | Some("prev") => ParamAdjustDirection::Decrease,
        _ => ParamAdjustDirection::Increase,
    };
    Some(TelegramParsedCommand::StrategyBacktestSettingCycle {
        key: key.to_string(),
        direction,
    })
}

fn parse_page_size_adjust(
    list: Option<&str>,
    direction: ParamAdjustDirection,
) -> Option<TelegramParsedCommand> {
    let list = list?.trim();
    if list.is_empty() {
        return None;
    }
    Some(TelegramParsedCommand::PaginationPageSizeAdjust {
        list: list.to_string(),
        direction,
    })
}

fn parse_keyboard_button_move(
    key: Option<&str>,
    direction: ParamAdjustDirection,
) -> Option<TelegramParsedCommand> {
    let key = key?.trim();
    if key.is_empty() {
        return None;
    }
    Some(TelegramParsedCommand::KeyboardButtonMove {
        key: key.to_string(),
        direction,
    })
}

fn parse_param_index(index: Option<&str>) -> Option<usize> {
    index?.trim().parse::<usize>().ok()
}

fn parse_param_value(
    param_index: Option<&str>,
    option_index: Option<&str>,
) -> Option<TelegramParsedCommand> {
    Some(TelegramParsedCommand::StrategyParamSelect {
        param_index: parse_param_index(param_index)?,
        option_index: parse_param_index(option_index)?,
    })
}

fn parse_limit(value: Option<&str>, default: i64, max: i64) -> i64 {
    value
        .and_then(|value| value.parse::<i64>().ok())
        .unwrap_or(default)
        .clamp(1, max)
}

fn parse_offset(value: Option<&str>) -> i64 {
    value
        .and_then(|value| value.parse::<i64>().ok())
        .unwrap_or(0)
        .max(0)
}

fn short_trade_view(value: Option<&str>) -> String {
    match value.unwrap_or("r") {
        "a" | "all" | "r" | "recent" => "all",
        "w" | "worst" => "worst",
        "b" | "best" => "best",
        "win" | "wins" => "wins",
        "loss" | "losses" => "losses",
        "x" | "analyze" | "analysis" => "analyze",
        _ => "all",
    }
    .to_string()
}

fn is_bot_status_args(args: &[&str]) -> bool {
    args.first()
        .is_some_and(|value| matches!(*value, "status" | "st"))
}

fn is_scan_status_args(args: &[&str]) -> bool {
    args.first()
        .is_some_and(|value| matches!(*value, "status" | "st"))
}

fn is_scan_run_args(args: &[&str]) -> bool {
    args.first()
        .is_some_and(|value| matches!(*value, "run" | "start" | "rescan"))
}

fn is_strategy_list_args(args: &[&str]) -> bool {
    args.first()
        .is_some_and(|value| matches!(*value, "list" | "ls"))
}

fn is_strategy_params_args(args: &[&str]) -> bool {
    args.first()
        .is_some_and(|value| matches!(*value, "params" | "parameters"))
}

fn is_strategy_optimizer_args(args: &[&str]) -> bool {
    args.first()
        .is_some_and(|value| matches!(*value, "optimizer" | "optimization"))
}

fn is_strategy_explain_args(args: &[&str]) -> bool {
    args.first()
        .is_some_and(|value| matches!(*value, "explain" | "summary"))
}

fn asks_for_strategy_list(normalized: &str) -> bool {
    matches!(
        normalized,
        "strategies" | "strategy list" | "мои стратегии" | "стратегии"
    ) || normalized.contains("show strategies")
        || normalized.contains("list strategies")
        || normalized.contains("покажи стратегии")
        || normalized.contains("список стратег")
        || normalized.contains("какие у меня стратег")
        || normalized.contains("мои стратег")
}

fn asks_for_bot_list(normalized: &str) -> bool {
    matches!(normalized, "боты" | "bots" | "bot list" | "my bots")
        || normalized.contains("show my bots")
        || normalized.contains("show bots")
        || normalized.contains("list bots")
        || normalized.contains("покажи бот")
        || normalized.contains("список бот")
        || normalized.contains("мои бот")
}

fn asks_for_portfolio_risk(normalized: &str) -> bool {
    matches!(
        normalized,
        "risk" | "positions" | "portfolio" | "pnl" | "bot risk"
    ) || normalized.contains("portfolio risk")
        || normalized.contains("risk summary")
        || normalized.contains("open positions")
        || normalized.contains("positions pnl")
        || normalized.contains("position pnl")
        || normalized.contains("bot cockpit")
}

fn asks_for_strategy_chart(normalized: &str) -> bool {
    matches!(normalized, "chart" | "graph" | "график")
        || normalized.contains("show chart")
        || normalized.contains("open chart")
        || normalized.contains("покажи график")
        || normalized.contains("открой график")
}

fn parse_chart_market_update(normalized: &str) -> Option<(Option<String>, Option<String>)> {
    if normalized.starts_with('/') {
        return None;
    }
    if looks_like_price_or_ticker_question(normalized) {
        return None;
    }
    let symbol = extract_market_symbol(normalized);
    let timeframe = extract_timeframe(normalized);
    if symbol.is_none() && timeframe.is_none() {
        return None;
    }
    if timeframe.is_some() || symbol.is_some() && asks_for_market_switch(normalized) {
        return Some((symbol, timeframe));
    }
    None
}

fn asks_for_market_switch(normalized: &str) -> bool {
    normalized.contains("switch")
        || normalized.contains("change")
        || normalized.contains("set ")
        || normalized.contains("use ")
        || normalized.contains("show ")
        || normalized.contains("open ")
        || normalized.contains("chart")
        || normalized.contains("graph")
        || normalized.contains("market")
        || normalized.contains("pair")
        || normalized.contains("timeframe")
        || normalized.contains("постав")
        || normalized.contains("поменя")
        || normalized.contains("переключ")
}

fn looks_like_price_or_ticker_question(normalized: &str) -> bool {
    normalized.contains("price")
        || normalized.contains("quote")
        || normalized.contains("ticker")
        || normalized.contains("bid")
        || normalized.contains("ask")
        || normalized.contains("spread")
        || normalized.contains("volume")
        || normalized.contains("24h")
        || normalized.contains("цена")
        || normalized.contains("курс")
        || normalized.contains("стоит")
}

fn extract_timeframe(normalized: &str) -> Option<String> {
    market_tokens(normalized)
        .into_iter()
        .map(|token| token.to_ascii_lowercase())
        .find(|token| {
            matches!(
                token.as_str(),
                "1m" | "3m"
                    | "5m"
                    | "15m"
                    | "30m"
                    | "1h"
                    | "2h"
                    | "4h"
                    | "6h"
                    | "8h"
                    | "12h"
                    | "1d"
                    | "3d"
                    | "1w"
            )
        })
}

fn extract_market_symbol(normalized: &str) -> Option<String> {
    let tokens = market_tokens(normalized)
        .into_iter()
        .map(|token| normalize_symbol_token(&token))
        .filter(|token| !token.is_empty())
        .collect::<Vec<_>>();
    for token in &tokens {
        if looks_like_market_pair(token) {
            return Some(token.clone());
        }
    }
    for pair in tokens.windows(2) {
        let base = pair[0].as_str();
        let quote = pair[1].as_str();
        if is_common_base(base) && is_common_quote(quote) {
            return Some(format!("{base}{quote}"));
        }
    }
    tokens
        .iter()
        .find(|token| is_common_base(token))
        .map(|base| format!("{base}USDT"))
}

fn market_tokens(value: &str) -> Vec<String> {
    value
        .split(|ch: char| !(ch.is_ascii_alphanumeric() || ch == ':' || ch == '@'))
        .map(str::trim)
        .filter(|token| !token.is_empty())
        .map(ToOwned::to_owned)
        .collect()
}

fn normalize_symbol_token(token: &str) -> String {
    token
        .split_once(':')
        .map(|(_, symbol)| symbol)
        .unwrap_or(token)
        .split('@')
        .next()
        .unwrap_or(token)
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric())
        .map(|ch| ch.to_ascii_uppercase())
        .collect()
}

fn looks_like_market_pair(token: &str) -> bool {
    (5..=24).contains(&token.len())
        && token.chars().all(|ch| ch.is_ascii_alphanumeric())
        && ["USDT", "USDC", "BUSD", "BTC", "ETH", "BNB", "USD"]
            .iter()
            .any(|quote| token.ends_with(quote) && token.len() > quote.len())
}

fn is_common_base(token: &str) -> bool {
    matches!(
        token,
        "BTC"
            | "ETH"
            | "SOL"
            | "BNB"
            | "DOGE"
            | "XRP"
            | "ADA"
            | "AVAX"
            | "TON"
            | "TRX"
            | "DOT"
            | "LINK"
            | "LTC"
            | "BCH"
            | "APT"
            | "ARB"
            | "OP"
            | "SUI"
            | "NEAR"
    )
}

fn is_common_quote(token: &str) -> bool {
    matches!(
        token,
        "USDT" | "USDC" | "BUSD" | "BTC" | "ETH" | "BNB" | "USD"
    )
}

fn asks_for_strategy_params(normalized: &str) -> bool {
    matches!(
        normalized,
        "params" | "parameters" | "inputs" | "settings params" | "параметры"
    ) || normalized.contains("show params")
        || normalized.contains("open params")
        || normalized.contains("strategy params")
        || normalized.contains("покажи параметр")
        || normalized.contains("открой параметр")
}

fn asks_for_strategy_trades(normalized: &str) -> bool {
    matches!(normalized, "trades" | "deals" | "closed trades" | "сделки")
        || normalized.contains("show trades")
        || normalized.contains("open trades")
        || normalized.contains("strategy trades")
        || normalized.contains("покажи сдел")
        || normalized.contains("открой сдел")
}

fn asks_for_trade_analysis(normalized: &str) -> bool {
    normalized.contains("what went wrong")
        || normalized.contains("why losses")
        || normalized.contains("analyze trades")
        || normalized.contains("trade analysis")
        || normalized.contains("пошло не так")
        || normalized.contains("почему минус")
        || normalized.contains("анализ сдел")
}

fn asks_for_bot_fills(normalized: &str) -> bool {
    matches!(
        normalized,
        "fills" | "bot fills" | "executions" | "bot trades" | "исполнения"
    ) || normalized.contains("show fills")
        || normalized.contains("open fills")
        || normalized.contains("покажи фил")
        || normalized.contains("открой фил")
}

fn asks_for_bot_start(normalized: &str) -> bool {
    if normalized.starts_with('/') {
        return false;
    }
    matches!(
        normalized,
        "start bot" | "run bot" | "launch bot" | "запусти бот"
    ) || (normalized.contains("start") && normalized.contains("bot"))
        || (normalized.contains("run") && normalized.contains("bot"))
        || (normalized.contains("запус") && normalized.contains("бот"))
}

fn asks_for_bot_stop(normalized: &str) -> bool {
    if normalized.starts_with('/') {
        return false;
    }
    matches!(normalized, "stop bot" | "pause bot" | "останови бот")
        || (normalized.contains("stop") && normalized.contains("bot"))
        || (normalized.contains("pause") && normalized.contains("bot"))
        || (normalized.contains("останов") && normalized.contains("бот"))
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

fn parse_strategy_status_market_arg(args: &[&str], index: usize) -> Option<String> {
    args.iter()
        .copied()
        .filter(|value| !is_uuid(value))
        .filter(|value| !value.eq_ignore_ascii_case("status"))
        .nth(index)
        .map(str::to_string)
}
