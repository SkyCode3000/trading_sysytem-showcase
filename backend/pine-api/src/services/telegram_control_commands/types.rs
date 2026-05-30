use serde::Serialize;
use serde_json::Value;

use crate::delivery::{DeliveryButton, DeliveryPhoto};
use crate::services::ops::OpsExecuteResponse;

#[derive(Debug, Serialize)]
pub struct TelegramControlCommandPreview {
    pub command: String,
    pub status: String,
    pub capability_id: Option<String>,
    pub params: Value,
    pub reply_text: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub buttons: Vec<DeliveryButton>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub photo: Option<DeliveryPhoto>,
    pub ops: Option<OpsExecuteResponse>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TelegramCommandOrigin {
    Text,
    Callback,
    Voice,
}

impl TelegramCommandOrigin {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Text => "text",
            Self::Callback => "callback",
            Self::Voice => "voice",
        }
    }

    pub(crate) fn allows_confirmation_execution(self) -> bool {
        matches!(self, Self::Text | Self::Callback)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum TelegramParsedCommand {
    Help,
    Menu,
    Start,
    WhoAmI,
    ClearContext,
    CancelPendingInput,
    RefreshContext,
    DetailsContext,
    LatestContext,
    Bots {
        limit: i64,
    },
    BotStatus {
        bot_id: Option<String>,
    },
    BotChart {
        bot_id: Option<String>,
    },
    BotDetails {
        bot_id: Option<String>,
    },
    BotParams {
        bot_id: Option<String>,
    },
    BotTrades {
        bot_id: Option<String>,
        page: i64,
    },
    BotCreateStrategies {
        limit: i64,
        offset: i64,
    },
    BotCreateParams {
        script_id: Option<String>,
        symbol: Option<String>,
        timeframe: Option<String>,
    },
    BotCreateSubmit,
    ScanStatus {
        script_id: Option<String>,
    },
    Stats,
    StatsOverview,
    PortfolioRisk,
    MarketChart {
        symbol: Option<String>,
        timeframe: Option<String>,
    },
    Price {
        symbol: Option<String>,
    },
    Quote {
        symbol: Option<String>,
    },
    Ticker24h {
        symbol: Option<String>,
    },
    SymbolSearch {
        query: Option<String>,
    },
    Jobs {
        limit: i64,
    },
    AiUsage {
        lookback_hours: i64,
    },
    AiHistory {
        limit: i64,
    },
    JobStatus {
        job_id: Option<String>,
    },
    DeliveryEvents {
        limit: i64,
    },
    Strategies {
        limit: i64,
        offset: i64,
        query: Option<String>,
    },
    StrategyImportTextPrompt,
    StrategyImportTextAppend {
        value: String,
    },
    StrategyImportTextSubmit,
    StrategyImportFilePrompt,
    StrategyImportFileSubmit,
    StrategyStatus {
        script_id: Option<String>,
        symbol: Option<String>,
        timeframe: Option<String>,
    },
    StrategyChart {
        script_id: Option<String>,
        symbol: Option<String>,
        timeframe: Option<String>,
    },
    StrategyChartMarket {
        script_id: Option<String>,
        symbol: Option<String>,
        timeframe: Option<String>,
    },
    StrategyTrades {
        script_id: Option<String>,
        symbol: Option<String>,
        timeframe: Option<String>,
        page: i64,
        view: String,
    },
    StrategyMarketSettings,
    SettingsHintsToggle,
    SettingsGroup {
        group: String,
    },
    SettingsAbout,
    DisplaySettings,
    DisplayModeSet {
        screen: String,
        mode: String,
    },
    PaginationSettings,
    PaginationPageSizeAdjust {
        list: String,
        direction: ParamAdjustDirection,
    },
    PaginationPageSizeEdit {
        list: String,
    },
    PaginationPageSizeSetExact {
        list: String,
        value: String,
    },
    ChartThemeSettings,
    ChartThemeSet {
        theme: String,
    },
    CleanupSettings,
    CleanupToggle {
        key: String,
    },
    KeyboardSettings,
    KeyboardButtonSelect {
        key: String,
    },
    KeyboardButtonMove {
        key: String,
        direction: ParamAdjustDirection,
    },
    KeyboardButtonDeleteSelected,
    KeyboardButtonEdit {
        key: String,
    },
    KeyboardButtonRenamePrompt {
        key: String,
    },
    KeyboardButtonRenameSubmit {
        key: String,
        value: String,
    },
    KeyboardButtonSourcePicker {
        key: String,
    },
    KeyboardButtonSourceSet {
        key: String,
        source: String,
    },
    KeyboardSourceCategories {
        mode: String,
        key: Option<String>,
    },
    KeyboardSourceBase {
        mode: String,
        key: Option<String>,
    },
    KeyboardSourceBaseSet {
        source: String,
    },
    KeyboardSourceStrategyList {
        mode: String,
        key: Option<String>,
    },
    KeyboardSourceStrategySelect {
        script_id: String,
    },
    KeyboardSourceBotList {
        mode: String,
        key: Option<String>,
    },
    KeyboardSourceBotSelect {
        bot_id: String,
    },
    KeyboardSourceChartStart {
        mode: String,
        key: Option<String>,
    },
    KeyboardSourcePairSelect {
        symbol: String,
    },
    KeyboardSourceTimeframeSelect {
        timeframe: String,
    },
    KeyboardSourceTabSelect {
        tab: String,
    },
    KeyboardAddSources,
    KeyboardAddSourceToggle {
        source: String,
    },
    KeyboardAddSelected,
    IconSettings,
    IconPicker {
        key: String,
        group: String,
    },
    IconSet {
        key: String,
        icon: String,
    },
    TimeSettings,
    TimeZoneSet {
        mode: String,
    },
    LanguageSettings,
    LanguageSet {
        language: String,
    },
    NumberFormatSettings,
    NumberFormatSet {
        format: String,
    },
    PercentSettings,
    PercentStyleSet {
        entity: String,
        style: String,
    },
    PercentPrecisionSet {
        entity: String,
        precision: String,
    },
    UnitsSettings,
    UnitFormatSet {
        key: String,
        value: String,
    },
    AiPreferences,
    AiPreferenceToggle {
        key: String,
    },
    AiModeToggle {
        mode: String,
    },
    VoiceSettings,
    VoicePreferenceToggle {
        key: String,
    },
    ControlContextTtlSet {
        hours: i64,
    },
    NotificationSettings,
    NotificationBindChat,
    NotificationToggle {
        key: String,
    },
    NotificationFrequencySet {
        seconds: i32,
    },
    NotificationTest,
    StrategyMarketSymbolAddPrompt,
    StrategyMarketSymbolAdd {
        value: String,
    },
    StrategyMarketSymbolRemove {
        symbol: String,
    },
    StrategyMarketSymbolSelect {
        symbol: String,
    },
    StrategyMarketSymbolMove {
        symbol: String,
        direction: ParamAdjustDirection,
    },
    StrategyMarketSymbolDeleteSelected,
    StrategyMarketTimeframeToggle {
        timeframe: String,
    },
    StrategyMarketListEdit {
        list: String,
    },
    StrategyMarketListSet {
        list: String,
        value: String,
    },
    StrategyMarketListReset {
        list: String,
    },
    StrategyParams {
        script_id: Option<String>,
        symbol: Option<String>,
        timeframe: Option<String>,
    },
    StrategyBacktestSettings {
        script_id: Option<String>,
        symbol: Option<String>,
        timeframe: Option<String>,
    },
    StrategyBacktestSettingAdjust {
        key: String,
        direction: ParamAdjustDirection,
    },
    StrategyBacktestSettingToggle {
        key: String,
    },
    StrategyBacktestSettingCycle {
        key: String,
        direction: ParamAdjustDirection,
    },
    StrategyBacktestSettingsReset,
    StrategyParamAdjust {
        param_index: usize,
        direction: ParamAdjustDirection,
    },
    StrategyParamReset,
    StrategyParamToggle {
        param_index: usize,
    },
    StrategyParamEdit {
        param_index: usize,
    },
    StrategyParamOptions {
        param_index: usize,
    },
    StrategyParamSelect {
        param_index: usize,
        option_index: usize,
    },
    StrategyParamSetExact {
        param_index: usize,
        value: String,
    },
    StrategyOptimizer {
        script_id: Option<String>,
    },
    StrategyExplain {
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
    CancelConfirmation {
        token: String,
    },
    Unsupported {
        command: String,
    },
    MissingContext {
        command: String,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ParamAdjustDirection {
    Decrease,
    Increase,
}
