use super::super::types::{ParamAdjustDirection, TelegramParsedCommand};
use super::parse_limit;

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
        "about" => Some(TelegramParsedCommand::SettingsAbout),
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
        "ktog" | "ksel" => Some(TelegramParsedCommand::KeyboardButtonSelect {
            key: parts.next().unwrap_or_default().to_string(),
        }),
        "kup" => parse_keyboard_button_move(parts.next(), ParamAdjustDirection::Decrease),
        "kdown" => parse_keyboard_button_move(parts.next(), ParamAdjustDirection::Increase),
        "kdel" => Some(TelegramParsedCommand::KeyboardButtonDeleteSelected),
        "kedit" => Some(TelegramParsedCommand::KeyboardButtonEdit {
            key: parts.next().unwrap_or_default().to_string(),
        }),
        "krename" => Some(TelegramParsedCommand::KeyboardButtonRenamePrompt {
            key: parts.next().unwrap_or_default().to_string(),
        }),
        "ksource" => Some(TelegramParsedCommand::KeyboardButtonSourcePicker {
            key: parts.next().unwrap_or_default().to_string(),
        }),
        "ksset" => Some(TelegramParsedCommand::KeyboardButtonSourceSet {
            key: parts.next().unwrap_or_default().to_string(),
            source: parts.next().unwrap_or_default().to_string(),
        }),
        "kscats" => Some(TelegramParsedCommand::KeyboardSourceCategories {
            mode: parts.next().unwrap_or("add").to_string(),
            key: callback_key_part(parts.next()),
        }),
        "kscat" => parse_keyboard_source_category(parts.next(), parts.next(), parts.next()),
        "ksbase" => Some(TelegramParsedCommand::KeyboardSourceBase {
            mode: parts.next().unwrap_or("add").to_string(),
            key: callback_key_part(parts.next()),
        }),
        "kbbase" => Some(TelegramParsedCommand::KeyboardSourceBaseSet {
            source: parts.next().unwrap_or_default().to_string(),
        }),
        "ksstr" => Some(TelegramParsedCommand::KeyboardSourceStrategyList {
            mode: parts.next().unwrap_or("add").to_string(),
            key: callback_key_part(parts.next()),
        }),
        "kbstr" => Some(TelegramParsedCommand::KeyboardSourceStrategySelect {
            script_id: parts.next().unwrap_or_default().to_string(),
        }),
        "ksbot" => Some(TelegramParsedCommand::KeyboardSourceBotList {
            mode: parts.next().unwrap_or("add").to_string(),
            key: callback_key_part(parts.next()),
        }),
        "kbbot" => Some(TelegramParsedCommand::KeyboardSourceBotSelect {
            bot_id: parts.next().unwrap_or_default().to_string(),
        }),
        "kschart" => Some(TelegramParsedCommand::KeyboardSourceChartStart {
            mode: parts.next().unwrap_or("add").to_string(),
            key: callback_key_part(parts.next()),
        }),
        "kbpair" => Some(TelegramParsedCommand::KeyboardSourcePairSelect {
            symbol: parts.next().unwrap_or_default().to_string(),
        }),
        "kbtf" => Some(TelegramParsedCommand::KeyboardSourceTimeframeSelect {
            timeframe: parts.next().unwrap_or_default().to_string(),
        }),
        "kbtab" => Some(TelegramParsedCommand::KeyboardSourceTabSelect {
            tab: parts.next().unwrap_or("chart").to_string(),
        }),
        "ksnoop" => Some(TelegramParsedCommand::KeyboardSettings),
        "kadd" => Some(TelegramParsedCommand::KeyboardAddSources),
        "kaddsel" => Some(TelegramParsedCommand::KeyboardAddSourceToggle {
            source: parts.next().unwrap_or_default().to_string(),
        }),
        "kaddok" => Some(TelegramParsedCommand::KeyboardAddSelected),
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
        "msel" => Some(TelegramParsedCommand::StrategyMarketSymbolSelect {
            symbol: parts.next().unwrap_or_default().to_string(),
        }),
        "msup" => Some(TelegramParsedCommand::StrategyMarketSymbolMove {
            symbol: parts.next().unwrap_or_default().to_string(),
            direction: ParamAdjustDirection::Decrease,
        }),
        "msdown" => Some(TelegramParsedCommand::StrategyMarketSymbolMove {
            symbol: parts.next().unwrap_or_default().to_string(),
            direction: ParamAdjustDirection::Increase,
        }),
        "msdel" => Some(TelegramParsedCommand::StrategyMarketSymbolDeleteSelected),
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
        "about" => Some(TelegramParsedCommand::SettingsAbout),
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

fn callback_key_part(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty() && *value != "-")
        .map(ToOwned::to_owned)
}

fn parse_keyboard_source_category(
    mode: Option<&str>,
    key: Option<&str>,
    category: Option<&str>,
) -> Option<TelegramParsedCommand> {
    let mode = mode.unwrap_or("add").to_string();
    let key = callback_key_part(key);
    match category.unwrap_or("base") {
        "base" => Some(TelegramParsedCommand::KeyboardSourceBase { mode, key }),
        "strategy" => Some(TelegramParsedCommand::KeyboardSourceStrategyList { mode, key }),
        "bot" => Some(TelegramParsedCommand::KeyboardSourceBotList { mode, key }),
        "chart" => Some(TelegramParsedCommand::KeyboardSourceChartStart { mode, key }),
        _ => Some(TelegramParsedCommand::KeyboardSourceCategories { mode, key }),
    }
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
