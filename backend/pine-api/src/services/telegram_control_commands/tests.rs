use super::*;
use serde_json::json;

#[test]
fn parses_deterministic_read_only_commands() {
    assert_eq!(
        parse_telegram_command("/bots 7"),
        Some(TelegramParsedCommand::Bots { limit: 7 })
    );
    assert_eq!(
        parse_telegram_command("/bot_create"),
        Some(TelegramParsedCommand::BotCreateStrategies {
            limit: 10,
            offset: 0
        })
    );
    assert_eq!(
        parse_telegram_command("/bot_status 12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::BotStatus {
            bot_id: Some("12345678-1234-1234-1234-123456789abc".to_string())
        })
    );
    assert_eq!(
        parse_telegram_command("/start bot_12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::BotDetails {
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
        parse_telegram_command("/scan status 12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::ScanStatus {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string())
        })
    );
    assert_eq!(
        parse_telegram_command("/scan run 12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::ProposedWrite {
            command: "scan_run".to_string(),
            capability_id: "optimizer.run",
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
            bot_id: None
        })
    );
    assert_eq!(
        parse_telegram_command("/stats"),
        Some(TelegramParsedCommand::Stats)
    );
    assert_eq!(
        parse_telegram_command("/risk"),
        Some(TelegramParsedCommand::PortfolioRisk)
    );
    assert_eq!(
        parse_telegram_command("open positions and pnl"),
        Some(TelegramParsedCommand::PortfolioRisk)
    );
    assert_eq!(
        parse_telegram_command("/price SOLUSDT"),
        Some(TelegramParsedCommand::Price {
            symbol: Some("SOLUSDT".to_string())
        })
    );
    assert_eq!(
        parse_telegram_command("/quote SOLUSDT"),
        Some(TelegramParsedCommand::Quote {
            symbol: Some("SOLUSDT".to_string())
        })
    );
    assert_eq!(
        parse_telegram_command("/ticker SOLUSDT"),
        Some(TelegramParsedCommand::Ticker24h {
            symbol: Some("SOLUSDT".to_string())
        })
    );
    assert_eq!(
        parse_telegram_command("/ai_usage 48"),
        Some(TelegramParsedCommand::StatsOverview)
    );
    assert_eq!(
        parse_telegram_command("/ai_history 12"),
        Some(TelegramParsedCommand::AiHistory { limit: 12 })
    );
    assert_eq!(
        parse_telegram_command("/settings"),
        Some(TelegramParsedCommand::StrategyMarketSettings)
    );
    assert_eq!(
        parse_telegram_command("ai history"),
        Some(TelegramParsedCommand::AiHistory { limit: 10 })
    );
    assert_eq!(
        parse_telegram_command("display mode"),
        Some(TelegramParsedCommand::DisplaySettings)
    );
    assert_eq!(
        parse_telegram_command("pagination"),
        Some(TelegramParsedCommand::PaginationSettings)
    );
    assert_eq!(
        parse_telegram_command("chart theme"),
        Some(TelegramParsedCommand::ChartThemeSettings)
    );
    assert_eq!(
        parse_telegram_command("/ai_settings"),
        Some(TelegramParsedCommand::AiPreferences)
    );
    assert_eq!(
        parse_telegram_command("voice settings"),
        Some(TelegramParsedCommand::VoiceSettings)
    );
    assert_eq!(
        parse_telegram_command("/notifications"),
        Some(TelegramParsedCommand::NotificationSettings)
    );
    assert_eq!(
        parse_telegram_command("alerts"),
        Some(TelegramParsedCommand::NotificationSettings)
    );
    assert_eq!(
        parse_telegram_command("/cleanup"),
        Some(TelegramParsedCommand::CleanupSettings)
    );
    assert_eq!(
        parse_telegram_command("/keyboard"),
        Some(TelegramParsedCommand::KeyboardSettings)
    );
    assert_eq!(
        parse_telegram_command("time zone"),
        Some(TelegramParsedCommand::TimeSettings)
    );
    assert_eq!(
        parse_telegram_command("language"),
        Some(TelegramParsedCommand::LanguageSettings)
    );
    assert_eq!(
        parse_telegram_command("number format"),
        Some(TelegramParsedCommand::NumberFormatSettings)
    );
    assert_eq!(
        parse_telegram_command("percent format"),
        Some(TelegramParsedCommand::PercentSettings)
    );
    assert_eq!(
        parse_telegram_command("units"),
        Some(TelegramParsedCommand::UnitsSettings)
    );
    assert_eq!(
        parse_telegram_command("/import_strategy"),
        Some(TelegramParsedCommand::StrategyImportTextPrompt)
    );
    assert_eq!(
        parse_telegram_command("/import_file"),
        Some(TelegramParsedCommand::StrategyImportFilePrompt)
    );
    assert_eq!(
        parse_telegram_command("switch to BTC 1h"),
        Some(TelegramParsedCommand::StrategyChart {
            script_id: None,
            symbol: Some("BTCUSDT".to_string()),
            timeframe: Some("1h".to_string())
        })
    );
    assert_eq!(
        parse_telegram_command("BTCUSDT 15m"),
        Some(TelegramParsedCommand::StrategyChart {
            script_id: None,
            symbol: Some("BTCUSDT".to_string()),
            timeframe: Some("15m".to_string())
        })
    );
    assert_eq!(parse_telegram_command("what is SOLUSDT price"), None);
    assert_eq!(
        parse_telegram_command("боты"),
        Some(TelegramParsedCommand::Bots { limit: 10 })
    );
    assert_eq!(
        parse_telegram_command("/strategies 7 mean reversion"),
        Some(TelegramParsedCommand::Strategies {
            limit: 7,
            offset: 0,
            query: Some("mean reversion".to_string())
        })
    );
    assert_eq!(
        parse_telegram_command("/strategy list 5 btc"),
        Some(TelegramParsedCommand::Strategies {
            limit: 5,
            offset: 0,
            query: Some("btc".to_string())
        })
    );
    assert_eq!(
        parse_telegram_command("какие у меня стратегии?"),
        Some(TelegramParsedCommand::Strategies {
            limit: 10,
            offset: 0,
            query: None
        })
    );
    assert_eq!(
        parse_telegram_command("/status 12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::StrategyStatus {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
            symbol: None,
            timeframe: None
        })
    );
    assert_eq!(
        parse_telegram_command("/strategy status 12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::StrategyStatus {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
            symbol: None,
            timeframe: None
        })
    );
    assert_eq!(
        parse_telegram_command("/chart 12345678-1234-1234-1234-123456789abc SOLUSDT 15m"),
        Some(TelegramParsedCommand::StrategyChart {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
            symbol: Some("SOLUSDT".to_string()),
            timeframe: Some("15m".to_string())
        })
    );
    assert_eq!(
        parse_telegram_command("/params 12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::StrategyParams {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
            symbol: None,
            timeframe: None
        })
    );
    assert_eq!(
        parse_telegram_command("/strategy optimizer 12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::StrategyOptimizer {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string())
        })
    );
    assert_eq!(
        parse_telegram_command("/strategy explain 12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::StrategyExplain {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string())
        })
    );
    assert_eq!(
        parse_telegram_command("refresh"),
        Some(TelegramParsedCommand::RefreshContext)
    );
    assert_eq!(
        parse_telegram_command("/details"),
        Some(TelegramParsedCommand::DetailsContext)
    );
    assert_eq!(
        parse_telegram_command("/latest"),
        Some(TelegramParsedCommand::LatestContext)
    );
    assert_eq!(
        parse_telegram_command("/menu"),
        Some(TelegramParsedCommand::Menu)
    );
    assert_eq!(
        parse_telegram_command("menu"),
        Some(TelegramParsedCommand::Menu)
    );
    assert_eq!(
        parse_telegram_command("Control"),
        Some(TelegramParsedCommand::RefreshContext)
    );
    assert_eq!(
        parse_telegram_command("New card"),
        Some(TelegramParsedCommand::RefreshContext)
    );
    assert_eq!(
        parse_telegram_command("Market"),
        Some(TelegramParsedCommand::MarketChart {
            symbol: None,
            timeframe: None
        })
    );
    assert_eq!(
        parse_telegram_command("Stats"),
        Some(TelegramParsedCommand::Stats)
    );
    assert_eq!(
        parse_telegram_command("Settings"),
        Some(TelegramParsedCommand::StrategyMarketSettings)
    );
    assert_eq!(
        parse_telegram_command("Cancel"),
        Some(TelegramParsedCommand::CancelPendingInput)
    );
    assert_eq!(
        parse_telegram_command("/cancel"),
        Some(TelegramParsedCommand::CancelPendingInput)
    );
    assert_eq!(
        parse_telegram_command("/new"),
        Some(TelegramParsedCommand::ClearContext)
    );
    assert_eq!(
        parse_telegram_command("show my bots"),
        Some(TelegramParsedCommand::Bots { limit: 10 })
    );
    assert_eq!(
        parse_telegram_command("chart"),
        Some(TelegramParsedCommand::MarketChart {
            symbol: None,
            timeframe: None
        })
    );
    assert_eq!(
        parse_telegram_command("trades"),
        Some(TelegramParsedCommand::StrategyTrades {
            script_id: None,
            symbol: None,
            timeframe: None,
            page: 0,
            view: "all".to_string()
        })
    );
    assert_eq!(
        parse_telegram_command("what went wrong in trades"),
        Some(TelegramParsedCommand::StrategyTrades {
            script_id: None,
            symbol: None,
            timeframe: None,
            page: 0,
            view: "analyze".to_string()
        })
    );
    assert_eq!(
        parse_telegram_command("fills"),
        Some(TelegramParsedCommand::BotTrades {
            bot_id: None,
            page: 0
        })
    );
    assert_eq!(
        parse_telegram_command("stop bot"),
        Some(TelegramParsedCommand::ProposedWrite {
            command: "bot_stop".to_string(),
            capability_id: "bot.stop",
            script_id: None,
            bot_id: None
        })
    );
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
        parse_telegram_command("/cancel token-1"),
        Some(TelegramParsedCommand::CancelConfirmation {
            token: "token-1".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("ops_confirm:token-2"),
        Some(TelegramParsedCommand::Confirm {
            token: "token-2".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:bnew:10:20"),
        Some(TelegramParsedCommand::BotCreateStrategies {
            limit: 10,
            offset: 20
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:bnewp:12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::BotCreateParams {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
            symbol: None,
            timeframe: None
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:bcreate"),
        Some(TelegramParsedCommand::BotCreateSubmit)
    );
    assert_eq!(
        parse_telegram_callback("ops_cancel:token-2"),
        Some(TelegramParsedCommand::CancelConfirmation {
            token: "token-2".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:bots:7"),
        Some(TelegramParsedCommand::Bots { limit: 7 })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:menu"),
        Some(TelegramParsedCommand::Menu)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:scanrun:12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::ProposedWrite {
            command: "scan_run".to_string(),
            capability_id: "optimizer.run",
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
            bot_id: None
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:status:12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::StrategyStatus {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
            symbol: None,
            timeframe: None
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:chart:12345678-1234-1234-1234-123456789abc:SOLUSDT:15m"),
        Some(TelegramParsedCommand::StrategyChart {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
            symbol: Some("SOLUSDT".to_string()),
            timeframe: Some("15m".to_string())
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:cmkt:12345678-1234-1234-1234-123456789abc:SOLUSDT:15m"),
        Some(TelegramParsedCommand::StrategyChartMarket {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
            symbol: Some("SOLUSDT".to_string()),
            timeframe: Some("15m".to_string())
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:mset"),
        Some(TelegramParsedCommand::StrategyMarketSettings)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:dset"),
        Some(TelegramParsedCommand::DisplaySettings)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:dmode:ai:card"),
        Some(TelegramParsedCommand::DisplayModeSet {
            screen: "ai".to_string(),
            mode: "card".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:aihist:10"),
        Some(TelegramParsedCommand::AiHistory { limit: 10 })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:aiset"),
        Some(TelegramParsedCommand::AiPreferences)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:aitog:ai_enabled"),
        Some(TelegramParsedCommand::AiPreferenceToggle {
            key: "ai_enabled".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:aimode:route"),
        Some(TelegramParsedCommand::AiModeToggle {
            mode: "route".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:vset"),
        Some(TelegramParsedCommand::VoiceSettings)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:vtog:voice_enabled"),
        Some(TelegramParsedCommand::VoicePreferenceToggle {
            key: "voice_enabled".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:cttl:72"),
        Some(TelegramParsedCommand::ControlContextTtlSet { hours: 72 })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:nset"),
        Some(TelegramParsedCommand::NotificationSettings)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:nbind"),
        Some(TelegramParsedCommand::NotificationBindChat)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:ntog:group_optimizer"),
        Some(TelegramParsedCommand::NotificationToggle {
            key: "group_optimizer".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:nfreq:900"),
        Some(TelegramParsedCommand::NotificationFrequencySet { seconds: 900 })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:ntest"),
        Some(TelegramParsedCommand::NotificationTest)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:clset"),
        Some(TelegramParsedCommand::CleanupSettings)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:cltog:files"),
        Some(TelegramParsedCommand::CleanupToggle {
            key: "files".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:kset"),
        Some(TelegramParsedCommand::KeyboardSettings)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:ktog:market"),
        Some(TelegramParsedCommand::KeyboardButtonToggle {
            key: "market".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:kup:market"),
        Some(TelegramParsedCommand::KeyboardButtonMove {
            key: "market".to_string(),
            direction: ParamAdjustDirection::Decrease,
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:kdown:market"),
        Some(TelegramParsedCommand::KeyboardButtonMove {
            key: "market".to_string(),
            direction: ParamAdjustDirection::Increase,
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:tzmode:utc"),
        Some(TelegramParsedCommand::TimeZoneSet {
            mode: "utc".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:lang:ru"),
        Some(TelegramParsedCommand::LanguageSet {
            language: "ru".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:numfmt:compact_ru"),
        Some(TelegramParsedCommand::NumberFormatSet {
            format: "compact_ru".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:pctstyle:pnl:signed_comma"),
        Some(TelegramParsedCommand::PercentStyleSet {
            entity: "pnl".to_string(),
            style: "signed_comma".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:pctprec:commission:3"),
        Some(TelegramParsedCommand::PercentPrecisionSet {
            entity: "commission".to_string(),
            precision: "3".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:unit:currency:dollar"),
        Some(TelegramParsedCommand::UnitFormatSet {
            key: "currency".to_string(),
            value: "dollar".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:imptxt"),
        Some(TelegramParsedCommand::StrategyImportTextPrompt)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:impfile"),
        Some(TelegramParsedCommand::StrategyImportFilePrompt)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:msadd"),
        Some(TelegramParsedCommand::StrategyMarketSymbolAddPrompt)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:msrm:BNBUSDT"),
        Some(TelegramParsedCommand::StrategyMarketSymbolRemove {
            symbol: "BNBUSDT".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:mtog:4h"),
        Some(TelegramParsedCommand::StrategyMarketTimeframeToggle {
            timeframe: "4h".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:msym"),
        Some(TelegramParsedCommand::StrategyMarketListEdit {
            list: "symbols".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:mtf"),
        Some(TelegramParsedCommand::StrategyMarketListEdit {
            list: "timeframes".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:mclr:timeframes"),
        Some(TelegramParsedCommand::StrategyMarketListReset {
            list: "timeframes".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:params:12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::StrategyParams {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
            symbol: None,
            timeframe: None
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:pinc:2"),
        Some(TelegramParsedCommand::StrategyParamAdjust {
            param_index: 2,
            direction: ParamAdjustDirection::Increase
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:pdec:1"),
        Some(TelegramParsedCommand::StrategyParamAdjust {
            param_index: 1,
            direction: ParamAdjustDirection::Decrease
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:pbool:7"),
        Some(TelegramParsedCommand::StrategyParamToggle { param_index: 7 })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:pedit:3"),
        Some(TelegramParsedCommand::StrategyParamEdit { param_index: 3 })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:ptxt:5"),
        Some(TelegramParsedCommand::StrategyParamEdit { param_index: 5 })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:psel:4"),
        Some(TelegramParsedCommand::StrategyParamOptions { param_index: 4 })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:pval:4:2"),
        Some(TelegramParsedCommand::StrategyParamSelect {
            param_index: 4,
            option_index: 2
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:t:12345678-1234-1234-1234-123456789abc:SOLUSDT:15m:0:loss"),
        Some(TelegramParsedCommand::StrategyTrades {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
            symbol: Some("SOLUSDT".to_string()),
            timeframe: Some("15m".to_string()),
            page: 0,
            view: "losses".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:t:12345678-1234-1234-1234-123456789abc:SOLUSDT:15m:0:x"),
        Some(TelegramParsedCommand::StrategyTrades {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string()),
            symbol: Some("SOLUSDT".to_string()),
            timeframe: Some("15m".to_string()),
            page: 0,
            view: "analyze".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:optimizer:12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::StrategyOptimizer {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string())
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:mnav:strategies:10"),
        Some(TelegramParsedCommand::Strategies {
            limit: 10,
            offset: 0,
            query: None
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:mnav:mchart:SOLUSDT:1h"),
        Some(TelegramParsedCommand::MarketChart {
            symbol: Some("SOLUSDT".to_string()),
            timeframe: Some("1h".to_string())
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:mchart:BTCUSDT:15m"),
        Some(TelegramParsedCommand::MarketChart {
            symbol: Some("BTCUSDT".to_string()),
            timeframe: Some("15m".to_string())
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:mnav:msym"),
        Some(TelegramParsedCommand::StrategyMarketListEdit {
            list: "symbols".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:mnav:mtf"),
        Some(TelegramParsedCommand::StrategyMarketListEdit {
            list: "timeframes".to_string()
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:explain:12345678-1234-1234-1234-123456789abc"),
        Some(TelegramParsedCommand::StrategyExplain {
            script_id: Some("12345678-1234-1234-1234-123456789abc".to_string())
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:stats"),
        Some(TelegramParsedCommand::Stats)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:stov"),
        Some(TelegramParsedCommand::StatsOverview)
    );
    assert_eq!(
        parse_telegram_callback("tgctl:pginc:bfill"),
        Some(TelegramParsedCommand::PaginationPageSizeAdjust {
            list: "bfill".to_string(),
            direction: ParamAdjustDirection::Increase,
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:ctset:light"),
        Some(TelegramParsedCommand::ChartThemeSet {
            theme: "light".to_string(),
        })
    );
    assert_eq!(
        parse_telegram_callback("tgctl:risk"),
        Some(TelegramParsedCommand::PortfolioRisk)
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
            "expires_at": chrono::Utc::now().timestamp_millis(),
            "risk_level": "high",
            "request_id": "telegram-command-1-2-bot_stop",
            "chat_id": "42",
            "params_hash": "hash-1"
        }),
    };

    let rendered = render_confirmation_required(
        &response,
        "bot_stop",
        &json!({"script_id": "12345678-1234-1234-1234-123456789abc"}),
    );

    assert!(rendered.contains("Confirmation required"));
    assert!(rendered.contains("Command: <code>bot_stop</code>"));
    assert!(rendered.contains("/confirm token-1"));
    assert!(rendered.contains("/cancel token-1"));
    assert!(!rendered.contains("hash-1"));
    assert_eq!(
        confirmation_buttons(&response)
            .first()
            .and_then(|button| button.callback_data.as_deref()),
        Some("ops_confirm:token-1")
    );
    assert_eq!(
        confirmation_buttons(&response)
            .get(1)
            .and_then(|button| button.callback_data.as_deref()),
        Some("ops_cancel:token-1")
    );
}

#[test]
fn voice_origin_cannot_execute_confirmation_tokens() {
    assert!(TelegramCommandOrigin::Text.allows_confirmation_execution());
    assert!(TelegramCommandOrigin::Callback.allows_confirmation_execution());
    assert!(!TelegramCommandOrigin::Voice.allows_confirmation_execution());

    let blocked = render_confirmation_origin_blocked(TelegramCommandOrigin::Voice);

    assert_eq!(blocked.command, "confirm");
    assert_eq!(blocked.status, "confirmation_blocked");
    assert_eq!(blocked.params["origin"], "voice");
    assert!(blocked.ops.is_none());
    assert!(blocked.reply_text.contains("Confirmation was not executed"));
}

#[test]
fn context_fills_missing_followup_entity_ids() {
    let strategy_id = uuid::Uuid::parse_str("12345678-1234-1234-1234-123456789abc").unwrap();
    let bot_id = uuid::Uuid::parse_str("87654321-1234-1234-1234-123456789abc").unwrap();
    let job_id = uuid::Uuid::parse_str("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee").unwrap();
    let context = TelegramControlContextRecord {
        user_id: uuid::Uuid::nil(),
        chat_id: "42".to_string(),
        last_command: Some("strategies".to_string()),
        last_message_id: Some(7),
        last_strategy_id: Some(strategy_id),
        last_bot_id: Some(bot_id),
        last_ops_job_id: Some(job_id),
        active_message_id: Some(7),
        active_screen: Some("strategy_list".to_string()),
        active_entity_type: Some("strategy".to_string()),
        active_script_id: Some(strategy_id),
        active_bot_id: Some(bot_id),
        active_symbol: None,
        active_timeframe: None,
        active_page: Some(0),
        active_view: None,
        active_route_version: 1,
        last_control_message_at: None,
        reply_keyboard_version: None,
        pending_input: None,
        pending_input_expires_at: None,
        locale: Some("en".to_string()),
        expires_at: Some(chrono::Utc::now() + chrono::Duration::hours(1)),
        last_result_summary: json!({}),
        updated_at: chrono::Utc::now(),
    };

    assert_eq!(
        command_with_context(
            TelegramParsedCommand::StrategyStatus {
                script_id: None,
                symbol: None,
                timeframe: None,
            },
            Some(&context),
        ),
        TelegramParsedCommand::StrategyStatus {
            script_id: Some(strategy_id.to_string()),
            symbol: None,
            timeframe: None
        }
    );
    assert_eq!(
        command_with_context(
            TelegramParsedCommand::BotStatus { bot_id: None },
            Some(&context)
        ),
        TelegramParsedCommand::BotStatus {
            bot_id: Some(bot_id.to_string())
        }
    );
    assert_eq!(
        command_with_context(TelegramParsedCommand::DetailsContext, Some(&context)),
        TelegramParsedCommand::StrategyStatus {
            script_id: Some(strategy_id.to_string()),
            symbol: None,
            timeframe: None
        }
    );
    assert_eq!(
        command_with_context(TelegramParsedCommand::LatestContext, Some(&context)),
        TelegramParsedCommand::ScanStatus {
            script_id: Some(strategy_id.to_string())
        }
    );
    assert_eq!(
        command_with_context(
            TelegramParsedCommand::StrategyParams {
                script_id: None,
                symbol: None,
                timeframe: None
            },
            Some(&context)
        ),
        TelegramParsedCommand::StrategyParams {
            script_id: Some(strategy_id.to_string()),
            symbol: None,
            timeframe: None
        }
    );
}

#[test]
fn context_refresh_replays_last_read_command() {
    let strategy_id = uuid::Uuid::parse_str("12345678-1234-1234-1234-123456789abc").unwrap();
    let context = TelegramControlContextRecord {
        user_id: uuid::Uuid::nil(),
        chat_id: "42".to_string(),
        last_command: Some("scan_status".to_string()),
        last_message_id: Some(7),
        last_strategy_id: Some(strategy_id),
        last_bot_id: None,
        last_ops_job_id: None,
        active_message_id: Some(7),
        active_screen: Some("strategy_scan".to_string()),
        active_entity_type: Some("strategy".to_string()),
        active_script_id: Some(strategy_id),
        active_bot_id: None,
        active_symbol: None,
        active_timeframe: None,
        active_page: None,
        active_view: None,
        active_route_version: 1,
        last_control_message_at: None,
        reply_keyboard_version: None,
        pending_input: None,
        pending_input_expires_at: None,
        locale: None,
        expires_at: Some(chrono::Utc::now() + chrono::Duration::hours(1)),
        last_result_summary: json!({}),
        updated_at: chrono::Utc::now(),
    };

    assert_eq!(
        command_with_context(TelegramParsedCommand::RefreshContext, Some(&context)),
        TelegramParsedCommand::ScanStatus {
            script_id: Some(strategy_id.to_string())
        }
    );
    assert_eq!(
        command_with_context(TelegramParsedCommand::RefreshContext, None),
        TelegramParsedCommand::Menu
    );
}

#[test]
fn control_refresh_restores_active_route() {
    let strategy_id = uuid::Uuid::parse_str("12345678-1234-1234-1234-123456789abc").unwrap();
    let context = TelegramControlContextRecord {
        user_id: uuid::Uuid::nil(),
        chat_id: "42".to_string(),
        last_command: Some("chart".to_string()),
        last_message_id: Some(7),
        last_strategy_id: Some(strategy_id),
        last_bot_id: None,
        last_ops_job_id: None,
        active_message_id: Some(7),
        active_screen: Some("strategy_trades".to_string()),
        active_entity_type: Some("strategy".to_string()),
        active_script_id: Some(strategy_id),
        active_bot_id: None,
        active_symbol: Some("SOLUSDT".to_string()),
        active_timeframe: Some("1h".to_string()),
        active_page: Some(2),
        active_view: Some("worst".to_string()),
        active_route_version: 4,
        last_control_message_at: None,
        reply_keyboard_version: Some("control-v1".to_string()),
        pending_input: None,
        pending_input_expires_at: None,
        locale: None,
        expires_at: Some(chrono::Utc::now() + chrono::Duration::hours(1)),
        last_result_summary: json!({}),
        updated_at: chrono::Utc::now(),
    };

    assert_eq!(
        command_with_context(TelegramParsedCommand::RefreshContext, Some(&context)),
        TelegramParsedCommand::StrategyTrades {
            script_id: Some(strategy_id.to_string()),
            symbol: Some("SOLUSDT".to_string()),
            timeframe: Some("1h".to_string()),
            page: 2,
            view: "worst".to_string(),
        }
    );
}

#[test]
fn control_refresh_keeps_stats_root_tab() {
    let context = TelegramControlContextRecord {
        user_id: uuid::Uuid::nil(),
        chat_id: "42".to_string(),
        last_command: Some("stats_root".to_string()),
        last_message_id: Some(7),
        last_strategy_id: None,
        last_bot_id: None,
        last_ops_job_id: None,
        active_message_id: Some(7),
        active_screen: Some("stats_root".to_string()),
        active_entity_type: Some("stats".to_string()),
        active_script_id: None,
        active_bot_id: None,
        active_symbol: None,
        active_timeframe: None,
        active_page: None,
        active_view: None,
        active_route_version: 4,
        last_control_message_at: None,
        reply_keyboard_version: Some("control-v1".to_string()),
        pending_input: None,
        pending_input_expires_at: None,
        locale: None,
        expires_at: Some(chrono::Utc::now() + chrono::Duration::hours(1)),
        last_result_summary: json!({}),
        updated_at: chrono::Utc::now(),
    };

    assert_eq!(
        command_with_context(TelegramParsedCommand::RefreshContext, Some(&context)),
        TelegramParsedCommand::Stats
    );
}

#[test]
fn context_fills_active_market_and_bot_for_natural_commands() {
    let strategy_id = uuid::Uuid::parse_str("12345678-1234-1234-1234-123456789abc").unwrap();
    let bot_id = uuid::Uuid::parse_str("87654321-1234-1234-1234-123456789abc").unwrap();
    let context = TelegramControlContextRecord {
        user_id: uuid::Uuid::nil(),
        chat_id: "42".to_string(),
        last_command: Some("bot_details".to_string()),
        last_message_id: Some(7),
        last_strategy_id: Some(strategy_id),
        last_bot_id: Some(bot_id),
        last_ops_job_id: None,
        active_message_id: Some(7),
        active_screen: Some("bot_main".to_string()),
        active_entity_type: Some("bot".to_string()),
        active_script_id: Some(strategy_id),
        active_bot_id: Some(bot_id),
        active_symbol: Some("SOLUSDT".to_string()),
        active_timeframe: Some("1h".to_string()),
        active_page: None,
        active_view: None,
        active_route_version: 2,
        last_control_message_at: None,
        reply_keyboard_version: Some("control-v1".to_string()),
        pending_input: None,
        pending_input_expires_at: None,
        locale: None,
        expires_at: Some(chrono::Utc::now() + chrono::Duration::hours(1)),
        last_result_summary: json!({}),
        updated_at: chrono::Utc::now(),
    };

    assert_eq!(
        command_with_context(
            TelegramParsedCommand::StrategyChart {
                script_id: None,
                symbol: None,
                timeframe: None,
            },
            Some(&context)
        ),
        TelegramParsedCommand::StrategyChart {
            script_id: Some(strategy_id.to_string()),
            symbol: Some("SOLUSDT".to_string()),
            timeframe: Some("1h".to_string()),
        }
    );
    assert_eq!(
        command_with_context(
            TelegramParsedCommand::ProposedWrite {
                command: "bot_stop".to_string(),
                capability_id: "bot.stop",
                script_id: None,
                bot_id: None,
            },
            Some(&context)
        ),
        TelegramParsedCommand::ProposedWrite {
            command: "bot_stop".to_string(),
            capability_id: "bot.stop",
            script_id: Some(strategy_id.to_string()),
            bot_id: Some(bot_id.to_string()),
        }
    );
}

#[test]
fn context_ids_from_preview_extracts_primary_entities() {
    let strategy_id = "12345678-1234-1234-1234-123456789abc";
    let bot_id = "87654321-1234-1234-1234-123456789abc";
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "bot.status".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "bot": {
                "id": bot_id,
                "script_id": strategy_id
            }
        }),
    };
    let preview = TelegramControlCommandPreview {
        command: "bot_status".to_string(),
        status: "succeeded".to_string(),
        capability_id: Some("bot.status".to_string()),
        params: json!({}),
        reply_text: "ok".to_string(),
        buttons: vec![],
        photo: None,
        ops: Some(response),
    };

    let ids = context_ids_from_preview(&preview);

    assert_eq!(
        ids.last_strategy_id.map(|id| id.to_string()).as_deref(),
        Some(strategy_id)
    );
    assert_eq!(
        ids.last_bot_id.map(|id| id.to_string()).as_deref(),
        Some(bot_id)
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
    assert_eq!(command_for_capability("scan.status"), "scan_status");
    assert_eq!(command_for_capability("workspace.stats"), "stats");
    assert_eq!(command_for_capability("market.price"), "price");
    assert_eq!(command_for_capability("market.quote"), "quote");
    assert_eq!(command_for_capability("market.ticker_24h"), "ticker");
    assert_eq!(command_for_capability("ops.jobs"), "confirm");
    assert_eq!(command_for_capability("ops.job_status"), "confirm");
    assert_eq!(command_for_capability("system.ai_usage"), "stats");
    assert_eq!(command_for_capability("bot.status"), "bot_status");
    assert_eq!(command_for_capability("portfolio.risk_summary"), "risk");
    assert_eq!(command_for_capability("bot.unknown"), "confirm");
}

#[test]
fn renders_bots_result_for_telegram() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "bot.list".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "telegram_bot_username": "stratix_bot",
            "bots": [{
                "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                "status": "running",
                "symbol": "BTCUSDT",
                "timeframe": "1m",
                "mode": "paper",
                "strategy_name": "HF Paper Pulse Isolated 2026-05-23 0100",
                "latest_run": {
                    "stats": {
                        "net_pnl": 12.345,
                        "position_qty": 0.25
                    }
                }
            }]
        }),
    };

    let rendered = render_bots_result(&response);

    assert!(rendered.contains("Trading bots"));
    assert!(rendered.contains("BTCUSDT / 1m"));
    assert!(rendered.contains("1. <code>BTCUSDT / 1m</code> - running"));
    assert!(rendered.contains("\u{1F7E2} <b>HF Paper Pulse Isolated 2026-05-23 0100</b>"));
    assert!(
        rendered.contains("\u{1F7E2} Net <code>+12.345</code> - \u{1F7E2} Pos <code>0.25</code>")
    );
    assert!(rendered.contains("Portfolio risk"));
    assert!(rendered.contains("Bots <code>1/1 running</code>"));
    assert!(rendered.contains("Open positions <code>1</code>"));
    assert!(rendered.contains(
        "Open <a href=\"https://t.me/stratix_bot?start=bot_12345678-aaaa-bbbb-cccc-123456789abc\">bot</a>"
    ));
    assert!(!rendered.contains("tg://msg"));
    assert!(!rendered.contains("Open from the matching button below."));
    assert!(!rendered.contains("id:"));
    assert!(!rendered.contains("- paper"));
    assert!(!rendered.contains("- strategy"));
    let buttons = response_buttons("bots", &json!({"limit": 10}), &response);
    assert_eq!(
        buttons
            .first()
            .and_then(|button| button.callback_data.as_deref()),
        Some("tgctl:bdet:12345678-aaaa-bbbb-cccc-123456789abc")
    );
    assert_eq!(
        buttons.last().map(|button| button.label.as_str()),
        Some("Create new bot")
    );

    let bots = response.result["bots"].clone();
    let without_username = OpsExecuteResponse {
        result: json!({
            "bots": bots
        }),
        ..response
    };
    let rendered = render_bots_result(&without_username);
    assert!(!rendered.contains("Open from the matching button below."));
    assert!(!rendered.contains("https://t.me/"));
}

#[test]
fn renders_portfolio_risk_summary_for_telegram() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "portfolio.risk_summary".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "summary": {
                "risk_level": "medium",
                "risk_score": 0.42,
                "bots_total": 2,
                "bots_running": 1,
                "positions_open": 1,
                "total_net_pnl": -7.5,
                "total_unrealized_pnl": -2.5,
                "total_exposure_notional": 1234.5
            },
            "positions": [{
                "symbol": "SOLUSDT",
                "timeframe": "15m",
                "side": "long",
                "position_qty": 2.0,
                "net_pnl": -7.5,
                "risk_level": "medium"
            }],
            "risk_checks": [{
                "id": "pnl",
                "status": "warn",
                "detail": "Net PnL is negative."
            }]
        }),
    };

    let rendered = render_capability_result(&response, "risk", &json!({}));

    assert!(rendered.contains("Portfolio risk"));
    assert!(rendered.contains("Open positions"));
    assert!(rendered.contains("SOLUSDT / 15m"));
    assert!(rendered.contains("Net PnL is negative."));
    let buttons = response_buttons("risk", &json!({ "limit": 100 }), &response);
    assert!(buttons
        .iter()
        .any(|button| button.callback_data.as_deref() == Some("tgctl:risk")));
}

#[test]
fn read_only_responses_include_safe_navigation_buttons() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "bot.list".to_string(),
        status: "succeeded".to_string(),
        result: json!({"bots": []}),
    };
    let buttons = response_buttons("bots", &json!({"limit": 10}), &response);

    assert_eq!(
        buttons
            .first()
            .and_then(|button| button.callback_data.as_deref()),
        Some("tgctl:bnew:10:0")
    );
    assert_eq!(buttons.len(), 1);
    assert_eq!(
        buttons.last().map(|button| button.label.as_str()),
        Some("Create new bot")
    );
    assert!(buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .all(|data| (1..=64).contains(&data.as_bytes().len())));
}

#[test]
fn menu_and_help_have_separate_surfaces() {
    let menu = render_menu_command("menu");

    assert_eq!(menu.command, "menu");
    assert!(menu.reply_text.contains("<b>Stratix</b>"));
    assert!(menu.photo.is_some());
    let menu_labels = menu
        .buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    assert_eq!(
        menu_labels,
        vec!["Strategies", "Bots", "Chart", "Stats", "Settings"]
    );
    assert!(menu
        .buttons
        .iter()
        .any(|button| button.callback_data.as_deref() == Some("tgctl:mnav:strategies:10")));

    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "telegram.help".to_string(),
        status: "succeeded".to_string(),
        result: json!({}),
    };
    let help_buttons = response_buttons("help", &json!({}), &response);

    assert!(help_buttons.is_empty());
    let mut help = render_static_command(
        "help",
        "succeeded",
        Some("telegram.help"),
        json!({}),
        render_telegram_help_result(&response),
    );
    apply_brand_photo_for_entry_or_empty_state(&mut help);
    assert!(help.photo.is_some());

    let mut empty = render_static_command(
        "bots",
        "succeeded",
        Some("bot.list"),
        json!({}),
        "No bots found.".to_string(),
    );
    apply_brand_photo_for_entry_or_empty_state(&mut empty);
    assert!(empty.photo.is_some());
}

#[test]
fn strategy_status_buttons_link_report_actions() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "strategy.status".to_string(),
        status: "succeeded".to_string(),
        result: json!({}),
    };
    let script_id = "12345678-1234-1234-1234-123456789abc";
    let buttons = response_buttons("status", &json!({"script_id": script_id}), &response);
    let callbacks = buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();

    assert!(callbacks.contains(&"tgctl:chart:12345678-1234-1234-1234-123456789abc"));
    assert!(callbacks.contains(&"tgctl:params:12345678-1234-1234-1234-123456789abc"));
    assert!(callbacks.contains(&"tgctl:bt:12345678-1234-1234-1234-123456789abc"));
    assert!(callbacks.contains(&"tgctl:t:12345678-1234-1234-1234-123456789abc:::0:r"));
    assert!(callbacks.contains(&"tgctl:status:12345678-1234-1234-1234-123456789abc"));
    assert!(!callbacks.contains(&"tgctl:optimizer:12345678-1234-1234-1234-123456789abc"));
    assert!(!callbacks.contains(&"tgctl:market:12345678-1234-1234-1234-123456789abc"));
    assert!(!callbacks.contains(&"tgctl:explain:12345678-1234-1234-1234-123456789abc"));
    assert!(!callbacks.contains(&"tgctl:scan:12345678-1234-1234-1234-123456789abc"));
}

#[test]
fn strategy_chart_buttons_offer_default_market_switches() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "strategy.status".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "passport": {
                "evidence": {
                    "symbols": ["DOGEUSDT"],
                    "timeframes": ["1m"]
                }
            }
        }),
    };
    let script_id = "12345678-1234-1234-1234-123456789abc";
    let buttons = response_buttons(
        "chart",
        &json!({
            "script_id": script_id,
            "symbol": "DOGEUSDT",
            "timeframe": "1m"
        }),
        &response,
    );
    let callbacks = buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();
    let labels = buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();

    assert_eq!(labels.first().copied(), Some("\u{2713} DOGEUSDT"));
    assert!(labels.contains(&"BTCUSDT"));
    assert!(labels.contains(&"\u{2713} DOGEUSDT"));
    assert!(!labels.contains(&"* DOGEUSDT"));
    assert!(labels.contains(&"\u{2713} 1m"));
    assert!(!labels.contains(&"* 1m"));
    assert!(labels.contains(&"5m"));
    assert!(!labels.contains(&"Refresh"));
    assert!(!labels.contains(&"Market"));
    assert!(!labels.contains(&"Optimizer"));
    assert!(!labels.contains(&"Explain"));
    assert!(callbacks.contains(&"tgctl:chart:12345678-1234-1234-1234-123456789abc:BTCUSDT:1m"));
    assert!(callbacks.contains(&"tgctl:chart:12345678-1234-1234-1234-123456789abc:DOGEUSDT:5m"));
    assert!(callbacks.contains(&"tgctl:params:12345678-1234-1234-1234-123456789abc:DOGEUSDT:1m"));
    assert!(callbacks.contains(&"tgctl:t:12345678-1234-1234-1234-123456789abc:DOGEUSDT:1m:0:r"));
    assert!(callbacks
        .iter()
        .all(|data| (1..=64).contains(&data.as_bytes().len())));

    let market_buttons = response_buttons(
        "chart_market",
        &json!({
            "script_id": script_id,
            "symbol": "DOGEUSDT",
            "timeframe": "1m"
        }),
        &response,
    );
    let market_callbacks = market_buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();
    let market_labels = market_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    assert!(
        market_callbacks.contains(&"tgctl:chart:12345678-1234-1234-1234-123456789abc:BTCUSDT:1m")
    );
    assert!(
        market_callbacks.contains(&"tgctl:chart:12345678-1234-1234-1234-123456789abc:DOGEUSDT:5m")
    );
    assert!(
        market_callbacks.contains(&"tgctl:t:12345678-1234-1234-1234-123456789abc:DOGEUSDT:1m:0:r")
    );
    assert!(market_labels.contains(&"\u{2713} DOGEUSDT"));
    assert!(market_labels.contains(&"\u{2713} 1m"));
    assert!(market_labels.contains(&"Settings"));

    let custom_market_buttons = response_buttons(
        "chart",
        &json!({
            "script_id": script_id,
            "symbol": "BNBUSDT",
            "timeframe": "4h",
            "market_symbols": ["BNBUSDT", "AVAXUSDT"],
            "market_timeframes": ["4h", "1d"]
        }),
        &response,
    );
    let custom_labels = custom_market_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    assert!(custom_labels.contains(&"\u{2713} BNBUSDT"));
    assert!(!custom_labels.contains(&"* BNBUSDT"));
    assert!(custom_labels.contains(&"AVAXUSDT"));
    assert!(custom_labels.contains(&"\u{2713} 4h"));
    assert!(!custom_labels.contains(&"* 4h"));
    assert!(custom_labels.contains(&"1d"));
    assert!(!custom_labels.contains(&"BTCUSDT"));

    let settings_root_buttons = response_buttons(
        "chart_market_settings",
        &json!({
            "script_id": script_id,
            "symbol": "BNBUSDT",
            "timeframe": "4h",
            "market_symbols": ["BNBUSDT", "AVAXUSDT"],
            "market_timeframes": ["4h", "1d"]
        }),
        &response,
    );
    let settings_root_labels = settings_root_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    let settings_root_callbacks = settings_root_buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();
    assert!(settings_root_labels.contains(&"Language"));
    assert!(settings_root_labels.contains(&"Interface"));
    assert!(settings_root_labels.contains(&"Market"));
    assert!(settings_root_labels.contains(&"Formats"));
    assert!(settings_root_labels.contains(&"Automation"));
    assert!(!settings_root_labels.contains(&"Trading pairs"));
    assert!(!settings_root_labels.contains(&"Display mode"));
    assert!(!settings_root_labels.contains(&"Menu"));
    assert!(settings_root_callbacks.contains(&"tgctl:mnav:langset"));
    assert!(settings_root_callbacks.contains(&"tgctl:sg:interface"));
    assert!(settings_root_callbacks.contains(&"tgctl:sg:market"));
    assert!(settings_root_callbacks.contains(&"tgctl:sg:formats"));
    assert!(settings_root_callbacks.contains(&"tgctl:sg:automation"));

    let market_settings_buttons = response_buttons(
        "settings_group",
        &json!({ "settings_group": "market" }),
        &response,
    );
    let market_settings_labels = market_settings_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    let market_settings_callbacks = market_settings_buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();
    assert!(market_settings_labels.contains(&"Trading pairs"));
    assert!(market_settings_labels.contains(&"Timeframes"));
    assert!(market_settings_labels.contains(&"Back"));
    assert!(market_settings_callbacks.contains(&"tgctl:msym"));
    assert!(market_settings_callbacks.contains(&"tgctl:mtf"));
    assert!(market_settings_callbacks.contains(&"tgctl:mset"));

    let global_settings_root_buttons =
        response_buttons("chart_market_settings", &json!({}), &response);
    let global_settings_root_labels = global_settings_root_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    let global_settings_text =
        renderers::render_strategy_chart_market_settings_result(&response, &json!({}));
    assert!(global_settings_text.contains("<b>Settings</b>"));
    assert!(!global_settings_text.contains("Telegram settings"));
    assert!(global_settings_root_labels.contains(&"Language"));
    assert!(global_settings_root_labels.contains(&"Interface"));
    assert!(global_settings_root_labels.contains(&"Market"));
    assert!(global_settings_root_labels.contains(&"Formats"));
    assert!(global_settings_root_labels.contains(&"Automation"));

    let display_mode_buttons = response_buttons(
        "display_settings",
        &json!({
            "display_modes": {
                "default": "smart",
                "strategy": "card",
                "bot": "card",
                "market": "card",
                "settings": "card",
                "stats": "card",
                "ai": "messages",
                "notifications": "messages"
            }
        }),
        &response,
    );
    let display_labels = display_mode_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    let display_callbacks = display_mode_buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();
    assert!(display_labels
        .windows(2)
        .any(|pair| pair == ["Strategy", "Card"]));
    assert!(display_labels
        .windows(2)
        .any(|pair| pair == ["AI/history", "Messages"]));
    assert!(!display_labels.contains(&"Notifications"));
    assert!(!display_labels.contains(&"Settings"));
    assert!(display_callbacks.contains(&"tgctl:dmode:strategy:messages"));
    assert!(display_callbacks.contains(&"tgctl:dmode:ai:smart"));

    let ai_buttons = response_buttons(
        "ai_preferences",
        &json!({
            "settings": {
                "enabled": true,
                "ai_enabled": true,
                "voice_enabled": false,
                "context_ttl_hours": 24,
                "group_chats_read_only": true,
                "allowed_command_groups": ["status", "bots"],
                "allowed_ai_modes": ["route", "answer"]
            },
            "speech": {
                "ready": true,
                "provider": "local",
                "model": "base"
            }
        }),
        &response,
    );
    let ai_labels = ai_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    let ai_callbacks = ai_buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();
    assert!(ai_labels.windows(2).any(|pair| pair == ["AI", "On"]));
    assert!(ai_labels.windows(2).any(|pair| pair == ["Route", "On"]));
    assert!(ai_labels.windows(2).any(|pair| pair == ["Explain", "Off"]));
    assert!(ai_labels.windows(2).any(|pair| pair == ["Memory", "24h"]));
    assert!(ai_callbacks.contains(&"tgctl:aimode:explain"));
    assert!(ai_callbacks.contains(&"tgctl:cttl:72"));

    let voice_buttons = response_buttons(
        "voice_settings",
        &json!({
            "settings": {
                "voice_enabled": false,
                "ai_enabled": true
            },
            "speech": {
                "ready": false
            }
        }),
        &response,
    );
    let voice_labels = voice_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    assert!(voice_labels.windows(2).any(|pair| pair == ["Voice", "Off"]));
    assert!(voice_labels
        .windows(2)
        .any(|pair| pair == ["AI routing", "On"]));
    assert!(voice_labels
        .windows(2)
        .any(|pair| pair == ["Speech", "Not ready"]));
    assert!(!voice_labels.contains(&"AI preferences"));

    let notification_buttons = response_buttons(
        "notification_settings",
        &json!({
            "current_chat_id": "42",
            "channels": {
                "in_app_enabled": true,
                "telegram_enabled": true,
                "telegram_chat_id": "42",
                "telegram_available": true,
                "telegram_source": "workspace_default"
            },
            "frequency": {
                "telegram_dedupe_window_seconds": 900
            },
            "groups": {
                "script_compile_enabled": true,
                "optimizer_enabled": false,
                "bot_status_enabled": true
            },
            "events": {
                "script_compile_queued_enabled": false,
                "script_compile_started_enabled": false,
                "script_compile_completed_enabled": true,
                "script_compile_failed_enabled": true,
                "optimizer_queued_enabled": true,
                "optimizer_started_enabled": true,
                "optimizer_canceling_enabled": true,
                "optimizer_completed_enabled": true,
                "optimizer_failed_enabled": true,
                "optimizer_canceled_enabled": true,
                "bot_running_enabled": true,
                "bot_stopped_enabled": true,
                "bot_error_enabled": true
            }
        }),
        &response,
    );
    let notification_labels = notification_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    let notification_callbacks = notification_buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();
    assert!(notification_labels
        .windows(2)
        .any(|pair| pair == ["Telegram", "This chat"]));
    assert!(notification_labels
        .windows(2)
        .any(|pair| pair == ["Spam guard", "15m"]));
    assert!(notification_labels
        .windows(2)
        .any(|pair| pair == ["Optimizer", "Off"]));
    assert!(!notification_callbacks
        .iter()
        .any(|callback| callback.starts_with("tgctl:ntog:event_")));
    assert!(notification_callbacks.contains(&"tgctl:ntog:group_optimizer"));
    assert!(notification_callbacks.contains(&"tgctl:nfreq:3600"));
    assert!(notification_callbacks.contains(&"tgctl:ntest"));

    let settings_buttons = response_buttons(
        "chart_market_pairs",
        &json!({ "market_symbols": ["BNBUSDT", "AVAXUSDT"] }),
        &response,
    );
    let settings_labels = settings_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    assert_eq!(
        settings_labels
            .iter()
            .filter(|label| **label == "Add pair")
            .count(),
        1
    );
    assert!(settings_labels.contains(&"BNBUSDT"));
    assert!(settings_labels.contains(&"Remove"));
    assert!(!settings_labels.contains(&"Reset pairs"));
    assert!(!settings_labels.contains(&"Reset timeframes"));

    let timeframe_settings = response_buttons(
        "chart_market_timeframes",
        &json!({ "market_timeframes": ["4h", "1d"] }),
        &response,
    );
    let timeframe_labels = timeframe_settings
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    assert!(!timeframe_labels.contains(&"Reset"));
    assert!(timeframe_labels.contains(&"\u{2713} 4h"));
    assert!(timeframe_labels.contains(&"3m"));
}

#[test]
fn renders_settings_subpages_with_consistent_localized_descriptions() {
    let mut preferences =
        crate::services::telegram_control::ui_preferences::TelegramUiPreferences::default();
    preferences.language =
        crate::services::telegram_control::ui_preferences::TelegramLanguage::Russian;
    let display_preferences =
        crate::services::telegram_control::display_preferences::TelegramDisplayPreferences::default(
        );
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "telegram.settings".to_string(),
        status: "succeeded".to_string(),
        result: json!({}),
    };
    let params = json!({ "telegram_ui": { "language": "ru" } });

    let display =
        renderers::render_display_settings_result(&display_preferences, preferences.language);
    assert!(display.contains("<b>Режим отображения</b>"));
    assert!(display.contains("<b>Режим отображения</b> - выбирает"));
    assert!(display.contains("Экраны стратегий"));

    let interface = renderers::render_settings_group_result("interface", preferences.language);
    assert!(interface.contains("<b>Интерфейс</b>"));
    assert!(interface.contains("<b>Клавиатура</b> - настраивает"));

    let market = renderers::render_settings_group_result("market", preferences.language);
    assert!(market.contains("<b>Рынок</b>"));
    assert!(market.contains("<b>Торговые пары</b> - задает"));
    assert!(market.contains("<b>Таймфреймы</b> - задает"));

    let pagination = renderers::render_pagination_settings_result(&preferences);
    assert!(pagination.contains("<b>Пагинация</b> - управляет"));
    assert!(pagination.contains("<b>Список стратегий</b> - задает"));

    let chart_theme = renderers::render_chart_theme_settings_result(&preferences);
    assert!(chart_theme.contains("<b>Тема графика</b> - выбирает"));
    assert!(chart_theme.contains("<b>Превью</b> - показывает"));

    let cleanup = renderers::render_cleanup_settings_result(&preferences);
    assert!(cleanup.contains("<b>Очистка чата</b>"));
    assert!(cleanup.contains("<b>Команды</b> - чистит"));
    assert!(cleanup.contains("<b>Голос</b> - чистит"));

    let keyboard = renderers::render_keyboard_settings_result(&preferences);
    assert!(keyboard.contains("<b>Клавиатура</b> - выбирает"));
    assert!(keyboard.contains("<b>Включенные кнопки</b> - строки"));

    let time = renderers::render_time_settings_result(&preferences);
    assert!(time.contains("<b>Время</b> - выбирает"));
    assert!(time.contains("<b>UTC</b> - показывает"));

    let language = renderers::render_language_settings_result(&preferences);
    assert!(language.contains("<b>Язык</b> - переключает"));
    assert!(language.contains("<b>Русский</b> - использует"));

    let number = renderers::render_number_format_settings_result(&preferences);
    assert!(number.contains("<b>Формат чисел</b> - управляет"));
    assert!(number.contains("<b>Умный</b> - малые значения"));

    let percent = renderers::render_percent_settings_result(&preferences);
    assert!(percent.contains("<b>Формат процентов</b> - управляет"));
    assert!(percent.contains("<b>Тип метрики</b> - хранит"));

    let units = renderers::render_units_settings_result(&preferences);
    assert!(units.contains("<b>Единицы</b> - управляет"));
    assert!(units.contains("<b>Единицы времени</b> - min/h/d или м/ч/д."));

    let pairs = renderers::render_strategy_chart_market_pairs_settings_result(&response, &params);
    assert!(pairs.contains("<b>Торговые пары</b> - задает"));
    assert!(pairs.contains("<b>Добавить / удалить</b> - меняет"));
    assert!(!pairs.contains("These global pairs"));

    let timeframes =
        renderers::render_strategy_chart_market_timeframes_settings_result(&response, &params);
    assert!(timeframes.contains("<b>Таймфреймы</b> - задает"));
    assert!(timeframes.contains("<b>Общий список</b> - применяется"));
    assert!(!timeframes.contains("Toggle the global timeframes"));
}

#[test]
fn renders_strategy_cockpit_views_for_telegram() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "strategy.status".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "script": {
                "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                "name": "HF Pulse"
            },
            "passport": {
                "evidence": {
                    "symbols": ["SOLUSDT", "BTCUSDT"],
                    "timeframes": ["15m", "1h"],
                    "market_slots": 4,
                    "parameter_grid": [{
                        "id": "input_1",
                        "label": "Input 1",
                        "kind": "integer",
                        "min": 10.0,
                        "max": 30.0,
                        "step": 5.0,
                        "points": 5
                    }, {
                        "id": "mode",
                        "label": "Mode",
                        "kind": "select",
                        "options": ["long", "short"],
                        "points": 2
                    }]
                }
            },
            "opportunity_radar": {
                "best_opportunity": {
                    "symbol": "SOLUSDT",
                    "timeframe": "15m",
                    "inputs": [{"id": "input_1", "value": 20}, {"id": "mode", "value": "long"}]
                }
            },
            "latest_optimizer_run": {
                "status": "completed",
                "trigger_source": "manual",
                "progress": 1.0,
                "processed_configs": 48,
                "total_configs": 48,
                "request": {
                    "symbols": ["SOLUSDT"],
                    "timeframes": ["15m"],
                    "sort_by": "net_profit",
                    "top_k": 10
                }
            },
            "bots": [{ "id": "87654321-aaaa-bbbb-cccc-123456789abc" }]
        }),
    };
    let params = renderers::render_strategy_params_result(
        &response,
        Some("SOLUSDT"),
        Some("15m"),
        None,
        None,
        Some(&json!({
            "net_profit": -646.19,
            "net_profit_percent": -0.15,
            "total_trades": 33,
            "win_rate": 24.24,
            "profit_factor": 0.31,
            "max_drawdown_percent": 0.27,
            "sharpe_ratio": -8.41
        })),
    );
    let details = renderers::render_strategy_details_result(
        &response,
        Some("SOLUSDT"),
        Some("15m"),
        Some("2026-05-01 00:00 - 2026-05-27 23:59 UTC"),
        Some(&json!({
            "net_profit": 27.48,
            "net_profit_percent": 27.48,
            "gross_profit": 93.2,
            "gross_loss": -65.72,
            "commission_paid": -15.34,
            "total_trades": 33,
            "open_trades": 0,
            "winning_trades": 8,
            "losing_trades": 25,
            "win_rate": 24.24,
            "profit_factor": 1.418,
            "avg_trade": 0.83,
            "avg_winning_trade": 11.65,
            "avg_losing_trade": -2.63,
            "avg_win_loss_ratio": 4.43,
            "avg_bars_in_trade": 17.2,
            "max_drawdown": -8.31,
            "max_drawdown_percent": 8.31,
            "sharpe_ratio": 0.42,
            "largest_winning_trade": 21.5,
            "largest_losing_trade": -7.1,
            "largest_trade_runup_percent": 16.87,
            "largest_trade_drawdown_percent": 2.27,
            "recovery_factor": 3.31
        })),
    );
    let optimizer = renderers::render_strategy_optimizer_result(&response);
    let explain = renderers::render_strategy_explain_result(&response);

    assert!(params.contains("HF Pulse params"));
    assert!(params.contains("SOLUSDT / 15m"));
    assert!(params.contains("Backtest"));
    assert!(params.contains("-646.19 (-0.15%)"));
    assert!(params.contains("33 • Win 24.24%"));
    assert!(!params.contains("Length"));
    assert!(details.contains("HF Pulse report"));
    assert!(details.contains("Performance"));
    assert!(details.contains("Gross P/L"));
    assert!(details.contains("Trades analysis"));
    assert!(details.contains("Closed / open"));
    assert!(details.contains("Risk and efficiency"));
    assert!(details.contains("Recovery"));
    assert!(!details.contains("Compile"));
    assert!(!details.contains("Passport"));
    let param_buttons = response_buttons(
        "params",
        &json!({
            "script_id": "12345678-aaaa-bbbb-cccc-123456789abc",
            "symbol": "SOLUSDT",
            "timeframe": "15m",
            "input_schema": [{
                "id": "input_1",
                "title": "Squeeze Length",
                "type": "int",
                "input_kind": "int",
                "default": 14,
                "min": 10.0,
                "max": 30.0,
                "step": 5.0
            }]
        }),
        &response,
    );
    let param_callbacks = param_buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();
    assert!(param_callbacks.contains(&"tgctl:pdec:0"));
    assert!(param_callbacks.contains(&"tgctl:pinc:0"));
    assert!(param_callbacks.contains(&"tgctl:pedit:0"));
    assert!(param_callbacks.contains(&"tgctl:psel:1"));
    assert!(param_callbacks.contains(&"tgctl:preset"));
    assert!(param_callbacks.contains(&"tgctl:bt:12345678-aaaa-bbbb-cccc-123456789abc:SOLUSDT:15m"));
    assert!(
        param_callbacks.contains(&"tgctl:t:12345678-aaaa-bbbb-cccc-123456789abc:SOLUSDT:15m:0:r")
    );
    let param_labels = param_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    assert!(param_labels.contains(&"Squeeze Length"));
    assert!(param_labels.contains(&"-"));
    assert!(param_labels.contains(&"‹"));
    assert!(param_labels.contains(&"20"));
    assert!(param_labels.contains(&"+"));
    assert!(param_labels.contains(&"›"));
    assert!(param_labels.contains(&"Reset"));
    assert!(param_labels.contains(&"Test"));
    let option_buttons = response_buttons(
        "params_options",
        &json!({
            "script_id": "12345678-aaaa-bbbb-cccc-123456789abc",
            "symbol": "SOLUSDT",
            "timeframe": "15m",
            "param_index": 1
        }),
        &response,
    );
    let option_callbacks = option_buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();
    assert!(option_callbacks.contains(&"tgctl:pval:1:0"));
    assert!(option_callbacks.contains(&"tgctl:pval:1:1"));
    assert!(optimizer.contains("Optimizer"));
    assert!(optimizer.contains("48/48 configs"));
    assert!(explain.contains("Strategy explain"));
    assert!(explain.contains("Best candidate: SOLUSDT / 15m"));
}

#[test]
fn strategy_backtest_settings_buttons_configure_backtest_patch() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "strategy.status".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "script": {
                "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                "name": "Squeeze Regime Strategy"
            }
        }),
    };
    let buttons = response_buttons(
        "backtest_settings",
        &json!({
            "script_id": "12345678-aaaa-bbbb-cccc-123456789abc",
            "symbol": "SOLUSDT",
            "timeframe": "15m",
            "strategy_settings": {
                "initial_capital": 1000000,
                "currency": "Default",
                "default_qty_value": 1,
                "default_qty_type": "contracts",
                "pyramiding": 0,
                "commission_value": 0.05,
                "commission_type": "percent",
                "backtest_fill_limits_assumption": 0,
                "slippage": 0,
                "margin_long": 0,
                "margin_short": 0,
                "calc_on_order_fills": false,
                "calc_on_every_tick": false,
                "use_bar_magnifier": false,
                "process_orders_on_close": false,
                "fill_orders_on_standard_ohlc": false
            }
        }),
        &response,
    );
    let callbacks = buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();
    let labels = buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();

    assert!(callbacks.contains(&"tgctl:btdec:initial_capital"));
    assert!(callbacks.contains(&"tgctl:btinc:initial_capital"));
    assert!(callbacks.contains(&"tgctl:btcy:default_qty_type:1"));
    assert!(callbacks.contains(&"tgctl:bttog:calc_on_every_tick"));
    assert!(callbacks.contains(&"tgctl:btrst"));
    assert!(callbacks.contains(&"tgctl:params:12345678-aaaa-bbbb-cccc-123456789abc:SOLUSDT:15m"));
    assert!(labels.contains(&"Initial capital"));
    assert!(labels.contains(&"Reset backtest"));
    assert!(labels.contains(&"\u{2713} Test"));
}

#[test]
fn strategy_params_buttons_merge_schema_inputs_and_full_options() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "strategy.status".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "script": {
                "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                "name": "Squeeze Regime Strategy"
            },
            "passport": {
                "evidence": {
                    "parameter_grid": [{
                        "id": "percentEnter",
                        "label": "Entry Offset %",
                        "kind": "numeric",
                        "min": 0.0,
                        "max": 25.0,
                        "step": 0.1
                    }, {
                        "id": "bindingMode",
                        "label": "Binding Mode",
                        "kind": "select",
                        "options": ["high", "hl2", "hlc3"]
                    }]
                }
            },
            "opportunity_radar": {
                "best_opportunity": {
                    "inputs": [
                        { "id": "broker", "value": 1.0 },
                        { "id": "percentEnter", "value": 2.4 }
                    ]
                }
            }
        }),
    };
    let params = json!({
        "script_id": "12345678-aaaa-bbbb-cccc-123456789abc",
        "symbol": "SOLUSDT",
        "timeframe": "1h",
        "input_schema": [
            { "id": "isShort", "title": "Short Mode", "type": "bool", "input_kind": "bool", "default": false },
            { "id": "percentEnter", "title": "Entry Offset %", "type": "float", "input_kind": "float", "default": 1.2, "min": 0.0, "max": 25.0, "step": 0.1 },
            { "id": "percentExit", "title": "Exit Offset %", "type": "float", "input_kind": "float", "default": 1.6, "min": 0.1, "max": 30.0, "step": 0.1 },
            { "id": "bindingMode", "title": "Binding Mode", "type": "string", "input_kind": "select", "default": "hl2", "options": ["low", "high", "open", "close", "hl2", "oc2", "ohlc4", "hlc3"] },
            { "id": "broker", "title": "Broker", "type": "string", "input_kind": "string", "default": "paper" },
            { "id": "oncePerCandle", "title": "One Entry Per Chart Candle", "type": "bool", "input_kind": "bool", "default": true },
            { "id": "stopLossPercent", "title": "Stop Loss %", "type": "float", "input_kind": "float", "default": 0.8, "min": 0.0, "max": 25.0, "step": 0.1 },
            { "id": "stopLossMinutes", "title": "Time Stop Minutes", "type": "int", "input_kind": "int", "default": 0, "min": 0, "max": 10080, "step": 30 },
            { "id": "stopOnKlineClosed", "title": "Close-Based Stop", "type": "bool", "input_kind": "bool", "default": false }
        ]
    });

    let param_buttons = response_buttons("params", &params, &response);
    let labels = param_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    assert!(labels.contains(&"Entry Offset %"));
    assert!(labels.contains(&"Exit Offset %"));
    assert!(labels.contains(&"Binding Mode"));
    assert!(labels.contains(&"Broker"));
    assert!(labels.contains(&"paper"));
    assert!(!labels.contains(&"1.0"));
    assert!(labels.contains(&"Short Mode"));
    assert!(labels.contains(&"Off"));
    assert!(labels
        .iter()
        .any(|label| label.starts_with("One Entry Per")));
    assert!(labels.contains(&"On"));
    assert!(labels.contains(&"Close-Based Stop"));
    let callbacks = param_buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();
    assert!(callbacks.contains(&"tgctl:pbool:0"));
    assert!(callbacks.contains(&"tgctl:ptxt:4"));
    assert!(callbacks.contains(&"tgctl:pbool:5"));
    assert!(callbacks.contains(&"tgctl:pbool:8"));

    let options = response_buttons(
        "params_options",
        &json!({
            "script_id": "12345678-aaaa-bbbb-cccc-123456789abc",
            "symbol": "SOLUSDT",
            "timeframe": "1h",
            "param_index": 3,
            "input_schema": params["input_schema"].clone()
        }),
        &response,
    );
    let option_labels = options
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    for expected in [
        "low", "high", "open", "close", "hl2", "oc2", "ohlc4", "hlc3",
    ] {
        assert!(option_labels
            .iter()
            .any(|label| label.trim_start_matches("\u{2713} ") == expected));
    }
}

#[test]
fn strategy_params_buttons_format_color_inputs() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "strategy.status".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "script": {
                "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                "name": "Athena Momentum Squeeze"
            },
            "passport": {
                "evidence": {
                    "parameter_grid": []
                }
            }
        }),
    };
    let params = json!({
        "script_id": "12345678-aaaa-bbbb-cccc-123456789abc",
        "symbol": "BTCUSDT",
        "timeframe": "1m",
        "input_schema": [
            { "id": "plotEnabled", "title": "Plot?", "type": "bool", "input_kind": "bool", "default": true, "inline": "plot" },
            { "id": "input_25", "title": "input_25", "type": "color", "input_kind": "color", "default": 1286557951, "inline": "plot" },
            { "id": "input_26", "title": "input_26", "type": "int", "input_kind": "int", "default": 2, "min": 1, "max": 10, "step": 1, "inline": "plot" }
        ]
    });

    let labels = response_buttons("params", &params, &response)
        .into_iter()
        .map(|button| button.label)
        .collect::<Vec<_>>();

    assert!(labels.contains(&"Plot?".to_string()));
    assert!(labels.contains(&"Color".to_string()));
    assert!(labels.contains(&"Green #4CAF50".to_string()));
    assert!(labels.contains(&"Value".to_string()));
    assert!(!labels.contains(&"1286557951".to_string()));
    assert!(!labels.contains(&"input_25".to_string()));
    assert!(!labels.contains(&"input_26".to_string()));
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
                        "net_pnl": 12.345,
                        "realized_pnl": 10.0,
                        "unrealized_pnl": 2.345,
                        "fees_paid": 0.25,
                        "position_qty": 0.25,
                        "position_avg_price": 65000.0,
                        "last_price": 65100.0
                    }
                }
            }
        }),
    };

    let rendered = render_bot_status_result(&response);

    assert!(rendered.contains("BTCUSDT 1m bot"));
    assert!(rendered.contains("BTCUSDT / 1m • running"));
    assert!(!rendered.contains("• paper"));
    assert!(rendered.contains("<b>Net</b> +12.345"));
    assert!(rendered.contains("<b>Position</b> 0.25"));
    assert!(rendered.contains("<b>Realized</b> +10"));
    assert!(rendered.contains("<b>Unrealized</b> +2.345"));
    assert!(rendered.contains("<b>Avg</b> 65000 • <b>Last</b> 65100"));
    assert!(rendered.contains("<b>Fees</b> 0.25 • <b>Trades</b> 1"));
    assert!(rendered.contains("<b>Run status</b> Running"));
    let buttons = response_buttons(
        "bot_chart",
        &json!({
            "bot_id": "12345678-aaaa-bbbb-cccc-123456789abc",
            "script_id": "87654321-aaaa-bbbb-cccc-123456789abc",
            "bot_status": "running"
        }),
        &response,
    );
    let callbacks = buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();
    let labels = buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    assert_eq!(
        labels,
        vec![
            "\u{1F534} Stop Bot",
            "\u{2713} Status",
            "Params",
            "Fill",
            "Refresh"
        ]
    );
    assert_eq!(
        callbacks.first().copied(),
        Some("tgctl:bstop:12345678-aaaa-bbbb-cccc-123456789abc")
    );
    assert!(callbacks.contains(&"tgctl:bstop:12345678-aaaa-bbbb-cccc-123456789abc"));
    assert!(!callbacks.contains(&"tgctl:bstart:12345678-aaaa-bbbb-cccc-123456789abc"));
    assert!(callbacks.contains(&"tgctl:bparams:12345678-aaaa-bbbb-cccc-123456789abc"));
    assert!(callbacks.contains(&"tgctl:bdet:12345678-aaaa-bbbb-cccc-123456789abc"));
    assert!(!callbacks.contains(&"tgctl:bchart:12345678-aaaa-bbbb-cccc-123456789abc"));
    assert!(callbacks
        .iter()
        .all(|data| (1..=64).contains(&data.as_bytes().len())));

    let trade_buttons = response_buttons(
        "bot_trades",
        &json!({
            "bot_id": "12345678-aaaa-bbbb-cccc-123456789abc",
            "script_id": "87654321-aaaa-bbbb-cccc-123456789abc",
            "bot_status": "running",
            "page": 1,
            "total_pages": 3
        }),
        &response,
    );
    let trade_labels = trade_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    assert_eq!(trade_labels[0], "Prev");
    assert_eq!(trade_labels[1], "Next");
    assert_eq!(trade_labels[2], "\u{1F534} Stop Bot");
}

#[test]
fn renders_bot_params_with_strategy_input_labels() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "bot.status".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "bot": {
                "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                "strategy_name": "Squeeze Regime Strategy",
                "status": "running",
                "symbol": "BTCUSDT",
                "timeframe": "1h",
                "mode": "paper",
                "config": {
                    "inputs": {
                        "input_0": false,
                        "input_1": 1.2,
                        "input_3": "hl2"
                    }
                }
            }
        }),
    };
    let params = json!({
        "strategy_name": "Squeeze Regime Strategy",
        "input_overrides": {
            "input_0": false,
            "input_1": 1.2,
            "input_3": "hl2"
        },
        "input_schema": [
            { "id": "isShort", "title": "Short Mode", "type": "bool", "input_kind": "bool", "default": true },
            { "id": "percentEnter", "title": "Entry Offset %", "type": "float", "input_kind": "float", "default": 1.0 },
            { "id": "unused", "title": "Unused", "type": "float", "input_kind": "float", "default": 2.0 },
            { "id": "bindingMode", "title": "Binding Mode", "type": "string", "input_kind": "select", "default": "close" }
        ]
    });

    let rendered = renderers::render_bot_params_result(&response, &params);

    assert!(rendered.contains("Squeeze Regime Strategy"));
    assert!(!rendered.contains("Parameters"));
    assert!(!rendered.contains("Inputs"));
    assert!(rendered.contains("Short Mode"));
    assert!(rendered.contains("Off"));
    assert!(rendered.contains("Entry Offset %"));
    assert!(rendered.contains("1.2"));
    assert!(rendered.contains("Binding Mode"));
    assert!(rendered.contains("hl2"));
    assert!(!rendered.contains("input_0"));
}

#[test]
fn renders_scan_status_result_for_telegram() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "scan.status".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "script": {
                "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                "name": "Mean Reversion"
            },
            "certification_job": {
                "status": "running",
                "stage_label": "Optimizer scan",
                "message": "Waiting for active optimizer run.",
                "progress": 0.25
            },
            "latest_optimizer_run": {
                "status": "running",
                "trigger_source": "certification",
                "progress": 0.5
            },
            "latest_health": {
                "monitor_state": "healthy",
                "health_score": 0.91
            },
            "passport": {
                "readiness_label": "Scanning",
                "next_action_label": "Wait"
            }
        }),
    };

    let rendered = render_scan_status_result(&response);

    assert!(rendered.contains("Scan status"));
    assert!(rendered.contains("Mean Reversion"));
    assert!(rendered.contains("Certification: <code>running - Optimizer scan - 25%</code>"));
    assert!(rendered.contains("Optimizer: <code>running - certification - 50%</code>"));
    assert!(rendered.contains("Health: <code>healthy - score 0.91</code>"));
}

#[test]
fn renders_scan_run_result_with_optimizer_and_ops_ids() {
    let response = OpsExecuteResponse {
        execution_id: "aaaaaaaa-1111-2222-3333-bbbbbbbbbbbb".to_string(),
        capability_id: "optimizer.run".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "action": {
                "outcome": "accepted",
                "reason": "Queued optimizer rescan from latest run.",
                "optimizer_run_id": "12345678-aaaa-bbbb-cccc-123456789abc"
            }
        }),
    };

    let rendered = render_write_result(&response, "scan_run");

    assert!(rendered.contains("Action: <code>scan_run</code>"));
    assert!(rendered.contains("Status: <code>succeeded</code>"));
    assert!(rendered.contains("Queued optimizer rescan from latest run."));
    assert!(rendered.contains("Optimizer run: <code>12345678-aaaa-bbbb-cccc-123456789abc</code>"));
    assert!(rendered.contains("Ops job: <code>aaaaaaaa-1111-2222-3333-bbbbbbbbbbbb</code>"));
}

#[test]
fn renders_stats_and_ai_usage_for_telegram() {
    let stats = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "workspace.stats".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "strategies": 3,
            "bots_total": 2,
            "bots_running": 1,
            "recent_ops_24h": 9,
            "recent_strategies": [
                {
                    "id": "strategy-1",
                    "name": "Squeeze Regime Strategy",
                    "kind": "strategy",
                    "updated_at": 1779968400000i64
                }
            ],
            "recent_bots": [
                {
                    "id": "bot-1",
                    "strategy_name": "Squeeze Regime Strategy",
                    "status": "running",
                    "symbol": "SOLUSDT",
                    "timeframe": "1m",
                    "mode": "strategy"
                }
            ],
            "ai_usage": {
                "lookback_hours": 24,
                "total_runs": 3,
                "succeeded_runs": 2,
                "failed_runs": 1,
                "total_tokens": 1200,
                "input_tokens": 800,
                "output_tokens": 390,
                "reasoning_tokens": 10,
                "estimated_cost_usd": 0.0012,
                "avg_latency_ms": 250.0,
                "total_latency_ms": 750
            },
            "telegram_control": {
                "lookback_hours": 24,
                "total_events": 8,
                "processed_events": 6,
                "failed_events": 2,
                "voice_events": 3,
                "voice_processed_events": 2,
                "voice_failed_events": 1,
                "avg_voice_transcription_ms": 420.0,
                "avg_voice_total_ms": 900.0,
                "avg_voice_ai_ms": 250.0,
                "avg_voice_command_ms": 80.0,
                "voice_latency_stages": [
                    {
                        "stage": "transcription",
                        "sample_count": 3,
                        "avg_ms": 420.0,
                        "p50_ms": 390.0,
                        "p95_ms": 820.0,
                        "max_ms": 900.0
                    },
                    {
                        "stage": "ai_route",
                        "sample_count": 2,
                        "avg_ms": 250.0,
                        "p50_ms": 240.0,
                        "p95_ms": 500.0,
                        "max_ms": 520.0
                    },
                    {
                        "stage": "command_render",
                        "sample_count": 3,
                        "avg_ms": 80.0,
                        "p50_ms": 70.0,
                        "p95_ms": 120.0,
                        "max_ms": 130.0
                    },
                    {
                        "stage": "total",
                        "sample_count": 3,
                        "avg_ms": 900.0,
                        "p50_ms": 870.0,
                        "p95_ms": 1500.0,
                        "max_ms": 1600.0
                    }
                ],
                "latest_processed_at": "2026-05-28T12:34:00Z"
            }
        }),
    };
    let rendered = render_workspace_stats_result(&stats);
    assert!(rendered.contains("Trading bots: <code>1/2 running</code>"));
    assert!(rendered.contains("Recent strategies"));
    assert!(rendered.contains("Squeeze Regime Strategy"));
    assert!(rendered.contains("Recent bots"));
    assert!(rendered.contains("SOLUSDT / 1m"));
    assert!(rendered.contains("AI usage (24h)"));
    assert!(rendered.contains("Tokens: <code>1200</code>"));
    assert!(rendered.contains("Estimated cost: <code>$0.001200</code>"));
    assert!(rendered.contains("Telegram control (24h)"));
    assert!(rendered.contains("Voice timing: <code>transcribe 420 ms"));
    assert!(rendered.contains("Voice p50/p95:"));
    assert!(rendered.contains("total 870ms/1500ms"));
    assert!(rendered.contains("Slowest p95 stage: <code>transcribe 820ms</code>"));
    assert!(rendered.contains("Last control: <code>05-28 12:34 UTC</code>"));
}

#[test]
fn renders_market_price_for_telegram() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "market.price".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "symbol": "SOLUSDT",
            "exchange": "binance",
            "fetched_at": "2026-05-26T12:00:00Z",
            "price": 181.234567,
            "bid": 181.2,
            "ask": 181.25,
            "spread_percent": 0.0275,
            "change_percent_24h": 3.456,
            "quote_volume_24h": 123456789.0
        }),
    };

    let rendered = render_market_price_result(&response);

    assert!(rendered.contains("Market price"));
    assert!(rendered.contains("Price: <code>181.2346</code>"));
    assert!(rendered.contains("24h: <code>3.46%</code>"));
    assert!(rendered.contains("Volume <code>123.46M</code>"));
    assert!(rendered.contains("Bid/ask: <code>181.2 / 181.25</code>"));

    let buttons = response_buttons(
        "price",
        &json!({ "symbol": "SOLUSDT", "timeframe": "15m" }),
        &response,
    );
    let labels = buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    let callbacks = buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();
    assert!(labels.contains(&"Chart"));
    assert!(labels.contains(&"\u{2713} Price"));
    assert!(labels.contains(&"Quote"));
    assert!(labels.contains(&"24h"));
    assert!(callbacks.contains(&"tgctl:mchart:SOLUSDT:15m"));
    assert!(callbacks.contains(&"tgctl:quote:SOLUSDT"));
    assert!(callbacks.contains(&"tgctl:ticker:SOLUSDT"));
}

#[test]
fn telegram_ui_preferences_affect_rendered_cards() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "market.price".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "telegram_ui": {
                "number_format": "compact_ru",
                "percent_formats": {
                    "pnl": { "style": "signed_comma", "precision": "2" },
                    "tiny": { "style": "spaced", "precision": "auto" }
                },
                "units": {
                    "currency": { "value": "usdt" },
                    "duration": { "value": "ru" },
                    "large_number": { "value": "ru" },
                    "position": { "value": "coins" }
                }
            },
            "symbol": "SOLUSDT",
            "exchange": "binance",
            "fetched_at": "2026-05-26T12:00:00Z",
            "price": 181.234567,
            "bid": 181.2,
            "ask": 181.25,
            "spread_percent": 0.0275,
            "change_percent_24h": 3.456,
            "quote_volume_24h": 123456789.0
        }),
    };

    let rendered = render_market_price_result(&response);

    assert!(rendered.contains("+3,46%"));
    assert!(rendered.contains("0.028 %"));
    assert!(rendered.contains("123,46 \u{043C}\u{043B}\u{043D}"));
}

#[test]
fn renders_market_quote_and_ticker_for_telegram() {
    let quote = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "market.quote".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "symbol": "SOLUSDT",
            "exchange": "binance",
            "fetched_at": "2026-05-26T12:00:00Z",
            "bid": 181.2,
            "ask": 181.25,
            "mid": 181.225,
            "spread": 0.05,
            "spread_percent": 0.0275,
            "last_price": 181.234567
        }),
    };
    let rendered_quote = render_market_quote_result(&quote);
    assert!(rendered_quote.contains("Market quote"));
    assert!(rendered_quote.contains("Bid/ask: <code>181.2 / 181.25</code>"));
    assert!(rendered_quote.contains("Spread: <code>0.05 (0.03%)</code>"));
    let quote_buttons = response_buttons(
        "quote",
        &json!({ "symbol": "SOLUSDT", "timeframe": "15m" }),
        &quote,
    );
    let quote_labels = quote_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    assert!(quote_labels.contains(&"Chart"));
    assert!(quote_labels.contains(&"Price"));
    assert!(quote_labels.contains(&"\u{2713} Quote"));
    assert!(quote_labels.contains(&"24h"));

    let ticker = OpsExecuteResponse {
        execution_id: "exec-2".to_string(),
        capability_id: "market.ticker_24h".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "symbol": "SOLUSDT",
            "exchange": "binance",
            "fetched_at": "2026-05-26T12:00:00Z",
            "last_price": 181.234567,
            "open_24h": 175.0,
            "high_24h": 183.0,
            "low_24h": 170.0,
            "change_percent_24h": 3.456,
            "quote_volume_24h": 123456789.0,
            "volatility_percent_24h": 7.4285
        }),
    };
    let rendered_ticker = render_market_ticker_24h_result(&ticker);
    assert!(rendered_ticker.contains("24h ticker"));
    assert!(rendered_ticker.contains("Change <code>3.46%</code>"));
    assert!(rendered_ticker.contains("Volume: <code>123.46M</code>"));
    let ticker_buttons = response_buttons(
        "ticker",
        &json!({ "symbol": "SOLUSDT", "timeframe": "15m" }),
        &ticker,
    );
    let ticker_labels = ticker_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    assert!(ticker_labels.contains(&"Chart"));
    assert!(ticker_labels.contains(&"Price"));
    assert!(ticker_labels.contains(&"Quote"));
    assert!(ticker_labels.contains(&"\u{2713} 24h"));
}

#[test]
fn renders_market_chart_and_digest_for_telegram() {
    let chart = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "chart.render_symbol".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "symbol": "SOLUSDT",
            "timeframe": "15m",
            "bars_count": 500,
            "current_market": {
                "price": 186.42,
                "change_percent_24h": -1.2,
                "quote_volume_24h": 987654321.0
            },
            "chart": {
                "payload": {
                    "bars": [
                        { "close": 180.0, "volume": 100.0 },
                        { "close": 184.0, "volume": 120.0 },
                        { "close": 185.0, "volume": 140.0 }
                    ]
                }
            },
            "range": {
                "label": "2026-05-01 00:00 - 2026-05-08 00:00 UTC"
            },
            "fetched_at": "2026-05-28T12:34:00Z"
        }),
    };
    let rendered_chart = renderers::render_market_chart_result(&chart);
    assert!(rendered_chart.contains("Market chart"));
    assert!(rendered_chart.contains("\u{1F534} <b>SOLUSDT / 15m</b>"));
    assert!(rendered_chart.contains("Price: <code>186.42</code>"));
    assert!(rendered_chart.contains("Period (UTC)"));
    assert!(rendered_chart.contains("From"));
    assert!(rendered_chart.contains("2026-05-01 00:00"));
    assert!(rendered_chart.contains("To"));
    assert!(rendered_chart.contains("2026-05-08 00:00"));
    assert!(!rendered_chart.contains("Bars:"));
    assert!(!rendered_chart.contains("Source:"));

    let digest = OpsExecuteResponse {
        execution_id: "exec-2".to_string(),
        capability_id: "research.market_digest".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "symbol": "SOLUSDT",
            "telegram_digest": "SOLUSDT is up over 24h.",
            "fetched_at": "2026-05-28T12:34:00Z",
            "sources": [{
                "title": "Binance spot 24h ticker",
                "source_id": "binance_spot_ticker_24h",
                "current": true
            }],
            "staleness_policy": {
                "max_source_age_hours": 24
            }
        }),
    };
    let rendered_digest = renderers::render_market_digest_result(&digest);
    assert!(rendered_digest.contains("Market digest"));
    assert!(rendered_digest.contains("SOLUSDT is up"));
    assert!(rendered_digest.contains("old news rejected"));
}

#[test]
fn renders_strategy_list_result_for_telegram() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "strategy.list".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "limit": 11,
            "page_size": 10,
            "offset": 0,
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

    assert!(rendered.contains("Recent strategies"));
    assert!(rendered.contains("Showing <code>1-1</code>"));
    assert!(rendered.contains("Open a strategy from the buttons below."));
    assert!(!rendered.contains("Mean Reversion"));
    assert!(!rendered.contains("id:"));
}

#[test]
fn renders_strategy_trade_filters_and_analysis() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "strategy.status".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "script": {
                "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                "name": "Trade Lens"
            }
        }),
    };
    let summary = json!({
        "trades": [
            {
                "direction": "Long",
                "pnl": 4.2,
                "entry_price": 100.0,
                "exit_price": 104.2,
                "entry_time_label": "2026-05-20 10:00",
                "exit_time_label": "2026-05-20 12:00",
                "max_runup_percent": 5.0,
                "max_drawdown_percent": 0.5,
                "bars": 2
            },
            {
                "direction": "Long",
                "pnl": -2.1,
                "entry_price": 105.0,
                "exit_price": 102.9,
                "entry_time_label": "2026-05-21 10:00",
                "exit_time_label": "2026-05-21 11:00",
                "max_runup_percent": 0.2,
                "max_drawdown_percent": 2.7,
                "bars": 1
            },
            {
                "direction": "Short",
                "pnl": -1.4,
                "entry_price": 103.0,
                "exit_price": 104.4,
                "entry_time_label": "2026-05-22 10:00",
                "exit_time_label": "2026-05-22 11:00",
                "max_runup_percent": 0.1,
                "max_drawdown_percent": 1.9,
                "bars": 1
            }
        ]
    });

    let losses = renderers::render_strategy_trades_result(
        &response,
        Some("SOLUSDT"),
        Some("15m"),
        Some(&summary),
        0,
        "losses",
        3,
    );
    let analysis = renderers::render_strategy_trades_result(
        &response,
        Some("SOLUSDT"),
        Some("15m"),
        Some(&summary),
        0,
        "analyze",
        3,
    );
    let buttons = response_buttons(
        "trades",
        &json!({
            "script_id": "12345678-aaaa-bbbb-cccc-123456789abc",
            "symbol": "SOLUSDT",
            "timeframe": "15m",
            "trade_view": "losses",
            "total_trade_pages": 1
        }),
        &response,
    );
    let labels = buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();

    assert!(losses.contains("Losing trades"));
    assert!(losses.contains("1-2 of 2"));
    assert!(!losses.contains("PnL +4.2"));
    assert!(analysis.contains("Trade Lens trade analysis"));
    assert!(analysis.contains("Longest loss streak"));
    assert!(analysis.contains("Loss pressure: Long 1 • Short 1"));
    assert!(labels.contains(&"All"));
    assert!(labels.contains(&"Wins"));
    assert!(labels.iter().any(|label| label.contains("Losses")));
    assert!(labels.contains(&"Analyze"));
}

#[test]
fn strategy_list_buttons_open_chart_for_numbered_items() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "strategy.list".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "page_size": 10,
            "offset": 0,
            "strategies": (0..11).map(|index| json!({
                "id": format!("12345678-aaaa-bbbb-cccc-{:012}", index),
                "name": format!("Mean Reversion {index}"),
                "kind": "strategy",
                "is_public": false,
                "version": 4
            })).collect::<Vec<_>>()
        }),
    };

    let buttons = response_buttons(
        "strategies",
        &json!({"limit": 11, "page_size": 10, "offset": 0}),
        &response,
    );
    let callbacks = buttons
        .iter()
        .filter_map(|button| button.callback_data.as_deref())
        .collect::<Vec<_>>();

    assert_eq!(
        callbacks
            .iter()
            .filter(|callback| callback.starts_with("tgctl:chart:"))
            .count(),
        10
    );
    assert!(callbacks.contains(&"tgctl:strategies:10:10"));
    assert!(!callbacks.contains(&"tgctl:stats"));

    let paged_response = OpsExecuteResponse {
        execution_id: "exec-2".to_string(),
        capability_id: "strategy.list".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "page_size": 10,
            "offset": 20,
            "strategies": [{
                "id": "12345678-aaaa-bbbb-cccc-000000000020",
                "name": "Paged Strategy",
                "kind": "strategy",
                "is_public": false,
                "version": 1
            }]
        }),
    };
    let paged_buttons = response_buttons(
        "strategies",
        &json!({"limit": 11, "page_size": 10, "offset": 20}),
        &paged_response,
    );
    let labels = paged_buttons
        .iter()
        .map(|button| button.label.as_str())
        .collect::<Vec<_>>();
    assert!(labels.contains(&"21. Paged Strategy"));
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

    let rendered = renderers::render_strategy_status_result(&response);

    assert!(rendered.contains("Strategy"));
    assert!(rendered.contains("Mean Reversion"));
    assert!(rendered.contains("Compile"));
    assert!(rendered.contains("ready • done"));
    assert!(rendered.contains("Passport"));
    assert!(rendered.contains("Launch ready • risk low"));
    assert!(rendered.contains("Decision"));
    assert!(rendered.contains("Run paper"));
    assert!(rendered.contains("Bots"));
    assert!(rendered.contains("1"));
    assert!(rendered.contains("Health"));
    assert!(rendered.contains("healthy • score 0.87"));
    assert!(rendered.contains("Reason"));
    assert!(rendered.contains("Good forward score."));
}

#[test]
fn renders_strategy_audit_and_metrics_for_telegram() {
    let audit = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "strategy.audit".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "script": {
                "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                "name": "Mean Reversion"
            },
            "summary": "Mean Reversion: decision Run paper, passport ready, optimizer completed.",
            "checks": [{
                "id": "compile",
                "status": "ok",
                "detail": "Compile state is recorded."
            }],
            "decision": {
                "reason": "Good forward score."
            }
        }),
    };
    let rendered_audit = renderers::render_strategy_audit_result(&audit);
    assert!(rendered_audit.contains("Strategy audit"));
    assert!(rendered_audit.contains("Mean Reversion"));
    assert!(rendered_audit.contains("compile: ok"));

    let metrics = OpsExecuteResponse {
        execution_id: "exec-2".to_string(),
        capability_id: "strategy.backtest_summary".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "script": {
                "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                "name": "Mean Reversion"
            },
            "status": "available",
            "message": "Latest stored optimizer opportunity metrics are available.",
            "metrics": {
                "symbol": "SOLUSDT",
                "timeframe": "15m",
                "net_profit": 128.5,
                "net_profit_percent": 3.25,
                "total_trades": 12,
                "win_rate": 58.33,
                "profit_factor": 1.84,
                "max_drawdown_percent": 4.2,
                "sharpe_ratio": 0.91
            }
        }),
    };
    let rendered_metrics = renderers::render_strategy_backtest_summary_result(&metrics);
    assert!(rendered_metrics.contains("Strategy metrics"));
    assert!(rendered_metrics.contains("SOLUSDT / 15m"));
    assert!(rendered_metrics.contains("+128.5 (3.25%)"));
}

#[test]
fn renders_strategy_chart_caption_for_telegram() {
    let response = OpsExecuteResponse {
        execution_id: "exec-1".to_string(),
        capability_id: "strategy.status".to_string(),
        status: "succeeded".to_string(),
        result: json!({
            "script": {
                "id": "12345678-aaaa-bbbb-cccc-123456789abc",
                "name": "Mean Reversion"
            },
            "passport": {
                "readiness_label": "Launch ready"
            },
            "decision": {
                "label": "Run paper"
            }
        }),
    };

    let rendered = render_strategy_chart_result(
        &response,
        Some("SOLUSDT"),
        Some("15m"),
        Some("2026-05-01 00:00 - 2026-05-08 00:00 UTC"),
        Some(&json!({
            "net_profit": 128.5,
            "net_profit_percent": 3.25,
            "total_trades": 12,
            "win_rate": 58.333,
            "profit_factor": 1.84,
            "max_drawdown_percent": 4.2,
            "sharpe_ratio": 1.17
        })),
        Some(&json!({
            "price": 118.4,
            "bid": 118.39,
            "ask": 118.41,
            "spread_percent": 0.0169,
            "change_percent_24h": 2.14,
            "high_24h": 121.0,
            "low_24h": 114.2,
            "quote_volume_24h": 123456789.0
        })),
        None,
    );

    assert!(rendered.contains("Mean Reversion"));
    assert!(rendered.contains("SOLUSDT / 15m"));
    assert!(rendered.contains("Period (UTC)"));
    assert!(rendered.contains("From"));
    assert!(rendered.contains("2026-05-01 00:00"));
    assert!(rendered.contains("To"));
    assert!(rendered.contains("2026-05-08 00:00"));
    assert!(rendered.contains("Current market"));
    assert!(rendered.contains("118.4"));
    assert!(rendered.contains("Backtest"));
    assert!(rendered.contains("+128.5 (3.25%)"));
    assert!(rendered.contains("12 • Win 58.33%"));
    assert!(rendered.contains("1.84 / 4.2%"));
    assert!(rendered.contains("Sharpe"));
    assert!(!rendered.contains("Strategy chart"));
    assert!(!rendered.contains("Passport"));
    assert!(!rendered.contains("Decision"));
}
