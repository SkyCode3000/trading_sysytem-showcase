use std::collections::BTreeMap;

use serde::Serialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::telegram_control_user_settings_repo::{
    empty_telegram_control_user_settings, TelegramControlUserSettingsRepository,
};
use crate::services::telegram_control::i18n::reply_keyboard_label;
use crate::state::AppState;

const PAGINATION_KEY: &str = "pagination";
const CHART_THEME_KEY: &str = "chart_theme";
const CLEANUP_KEY: &str = "cleanup";
const REPLY_KEYBOARD_KEY: &str = "reply_keyboard";
const TIME_ZONE_KEY: &str = "time_zone";
const LANGUAGE_KEY: &str = "language";
const NUMBER_FORMAT_KEY: &str = "number_format";
const PERCENT_FORMATS_KEY: &str = "percent_formats";
const UNITS_KEY: &str = "units";
const ICONS_KEY: &str = "icons";

pub(crate) const PAGE_STRATEGIES: &str = "strategies";
pub(crate) const PAGE_BOTS: &str = "bots";
pub(crate) const PAGE_BOT_TRADES: &str = "bot_trades";
pub(crate) const PAGE_STRATEGY_TRADES: &str = "strategy_trades";
pub(crate) const PAGE_AI_HISTORY: &str = "ai_history";

pub(crate) const CLEANUP_INPUT_VALUES: &str = "input_values";
pub(crate) const CLEANUP_FILES: &str = "files";
pub(crate) const CLEANUP_AI_PROMPTS: &str = "ai_prompts";
pub(crate) const CLEANUP_COMMANDS: &str = "commands";
pub(crate) const CLEANUP_VOICE: &str = "voice";

pub(crate) const KEYBOARD_STRATEGIES: &str = "strategies";
pub(crate) const KEYBOARD_BOTS: &str = "bots";
pub(crate) const KEYBOARD_MARKET: &str = "market";
pub(crate) const KEYBOARD_STATS: &str = "stats";
pub(crate) const KEYBOARD_SETTINGS: &str = "settings";
pub(crate) const KEYBOARD_NEW_CARD: &str = "new_card";

pub(crate) const PERCENT_PNL: &str = "pnl";
pub(crate) const PERCENT_WINRATE: &str = "winrate";
pub(crate) const PERCENT_DRAWDOWN: &str = "drawdown";
pub(crate) const PERCENT_COMMISSION: &str = "commission";
pub(crate) const PERCENT_TINY: &str = "tiny";

pub(crate) const UNIT_CURRENCY: &str = "currency";
pub(crate) const UNIT_DURATION: &str = "duration";
pub(crate) const UNIT_LARGE_NUMBER: &str = "large_number";
pub(crate) const UNIT_POSITION: &str = "position";

pub(crate) const ICON_PAIR_SELECTED: &str = "pair_selected";
pub(crate) const ICON_TIMEFRAME_SELECTED: &str = "timeframe_selected";
pub(crate) const ICON_NAVIGATION_SELECTED: &str = "navigation_selected";
pub(crate) const ICON_OPTION_SELECTED: &str = "option_selected";
pub(crate) const ICON_NUMERIC_ADJUST: &str = "numeric_adjust";
pub(crate) const ICON_ARROW_PAIR: &str = "arrow_pair";
pub(crate) const ICON_LEVEL_STRONG: &str = "level_strong";
pub(crate) const ICON_LEVEL_GOOD: &str = "level_good";
pub(crate) const ICON_LEVEL_MIXED: &str = "level_mixed";
pub(crate) const ICON_LEVEL_WEAK: &str = "level_weak";
pub(crate) const ICON_STATUS_RUNNING: &str = "status_running";
pub(crate) const ICON_STATUS_PENDING: &str = "status_pending";
pub(crate) const ICON_STATUS_STOPPED: &str = "status_stopped";
pub(crate) const ICON_STATUS_ERROR: &str = "status_error";
pub(crate) const ICON_TRADE_BUY: &str = "trade_buy";
pub(crate) const ICON_TRADE_SELL: &str = "trade_sell";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct TelegramIconOption {
    pub(crate) key: &'static str,
    pub(crate) callback_key: &'static str,
    pub(crate) label: &'static str,
    pub(crate) default: &'static str,
    pub(crate) default_group: &'static str,
}

pub(crate) const ICON_OPTIONS: &[TelegramIconOption] = &[
    TelegramIconOption {
        key: ICON_PAIR_SELECTED,
        callback_key: "pair",
        label: "Pair check",
        default: "\u{2713}",
        default_group: "checks",
    },
    TelegramIconOption {
        key: ICON_TIMEFRAME_SELECTED,
        callback_key: "tf",
        label: "Timeframe check",
        default: "\u{2713}",
        default_group: "checks",
    },
    TelegramIconOption {
        key: ICON_NAVIGATION_SELECTED,
        callback_key: "nav",
        label: "Navigation check",
        default: "\u{2713}",
        default_group: "checks",
    },
    TelegramIconOption {
        key: ICON_OPTION_SELECTED,
        callback_key: "opt",
        label: "Option check",
        default: "\u{2713}",
        default_group: "checks",
    },
    TelegramIconOption {
        key: ICON_NUMERIC_ADJUST,
        callback_key: "num",
        label: "Numeric controls",
        default: "- +",
        default_group: "arrows",
    },
    TelegramIconOption {
        key: ICON_ARROW_PAIR,
        callback_key: "arr",
        label: "Arrow pair",
        default: "\u{2039} \u{203A}",
        default_group: "arrows",
    },
    TelegramIconOption {
        key: ICON_LEVEL_STRONG,
        callback_key: "str",
        label: "Strong",
        default: "\u{1F7E2}",
        default_group: "levels",
    },
    TelegramIconOption {
        key: ICON_LEVEL_GOOD,
        callback_key: "good",
        label: "Good",
        default: "\u{1F7E1}",
        default_group: "levels",
    },
    TelegramIconOption {
        key: ICON_LEVEL_MIXED,
        callback_key: "mix",
        label: "Mixed",
        default: "\u{1F7E0}",
        default_group: "levels",
    },
    TelegramIconOption {
        key: ICON_LEVEL_WEAK,
        callback_key: "weak",
        label: "Weak",
        default: "\u{1F534}",
        default_group: "levels",
    },
    TelegramIconOption {
        key: ICON_STATUS_RUNNING,
        callback_key: "run",
        label: "Running",
        default: "\u{1F7E2}",
        default_group: "status",
    },
    TelegramIconOption {
        key: ICON_STATUS_PENDING,
        callback_key: "wait",
        label: "Pending",
        default: "\u{1F7E1}",
        default_group: "status",
    },
    TelegramIconOption {
        key: ICON_STATUS_STOPPED,
        callback_key: "stop",
        label: "Stopped",
        default: "\u{26AA}",
        default_group: "status",
    },
    TelegramIconOption {
        key: ICON_STATUS_ERROR,
        callback_key: "err",
        label: "Error",
        default: "\u{1F534}",
        default_group: "status",
    },
    TelegramIconOption {
        key: ICON_TRADE_BUY,
        callback_key: "buy",
        label: "Buy",
        default: "\u{1F535}",
        default_group: "flow",
    },
    TelegramIconOption {
        key: ICON_TRADE_SELL,
        callback_key: "sell",
        label: "Sell",
        default: "\u{1F7E0}",
        default_group: "flow",
    },
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct TelegramIconPaletteItem {
    pub(crate) callback_key: &'static str,
    pub(crate) emoji: &'static str,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct TelegramIconPaletteGroup {
    pub(crate) key: &'static str,
    pub(crate) callback_key: &'static str,
    pub(crate) label: &'static str,
    pub(crate) items: &'static [TelegramIconPaletteItem],
}

const ICON_PALETTE_CHECKS: &[TelegramIconPaletteItem] = &[
    TelegramIconPaletteItem {
        callback_key: "ck01",
        emoji: "\u{2713}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck02",
        emoji: "\u{2714}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck03",
        emoji: "\u{2705}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck04",
        emoji: "\u{2611}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck05",
        emoji: "\u{1F539}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck06",
        emoji: "\u{1F538}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck07",
        emoji: "\u{1F537}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck08",
        emoji: "\u{1F536}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck09",
        emoji: "\u{25AA}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck10",
        emoji: "\u{25AB}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck11",
        emoji: "\u{25FE}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck12",
        emoji: "\u{25FD}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck13",
        emoji: "\u{2B50}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck14",
        emoji: "\u{2728}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck15",
        emoji: "\u{1F4CC}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck16",
        emoji: "\u{1F7E2}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck17",
        emoji: "\u{1F535}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck18",
        emoji: "\u{1F7E3}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck19",
        emoji: "\u{26AA}",
    },
    TelegramIconPaletteItem {
        callback_key: "ck20",
        emoji: "\u{26AB}",
    },
];

const ICON_PALETTE_LEVELS: &[TelegramIconPaletteItem] = &[
    TelegramIconPaletteItem {
        callback_key: "lv01",
        emoji: "\u{1F7E2}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv02",
        emoji: "\u{1F7E1}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv03",
        emoji: "\u{1F7E0}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv04",
        emoji: "\u{1F534}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv05",
        emoji: "\u{1F535}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv06",
        emoji: "\u{1F7E3}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv07",
        emoji: "\u{26AA}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv08",
        emoji: "\u{26AB}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv09",
        emoji: "\u{1F7E4}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv10",
        emoji: "\u{2705}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv11",
        emoji: "\u{274C}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv12",
        emoji: "\u{26A0}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv13",
        emoji: "\u{1F4C8}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv14",
        emoji: "\u{1F4C9}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv15",
        emoji: "\u{1F4CA}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv16",
        emoji: "\u{1F525}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv17",
        emoji: "\u{2744}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv18",
        emoji: "\u{26A1}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv19",
        emoji: "\u{1F4A0}",
    },
    TelegramIconPaletteItem {
        callback_key: "lv20",
        emoji: "\u{1F539}",
    },
];

const ICON_PALETTE_STATUS: &[TelegramIconPaletteItem] = &[
    TelegramIconPaletteItem {
        callback_key: "st01",
        emoji: "\u{1F7E2}",
    },
    TelegramIconPaletteItem {
        callback_key: "st02",
        emoji: "\u{1F7E1}",
    },
    TelegramIconPaletteItem {
        callback_key: "st03",
        emoji: "\u{1F7E0}",
    },
    TelegramIconPaletteItem {
        callback_key: "st04",
        emoji: "\u{1F534}",
    },
    TelegramIconPaletteItem {
        callback_key: "st05",
        emoji: "\u{1F535}",
    },
    TelegramIconPaletteItem {
        callback_key: "st06",
        emoji: "\u{1F7E3}",
    },
    TelegramIconPaletteItem {
        callback_key: "st07",
        emoji: "\u{26AA}",
    },
    TelegramIconPaletteItem {
        callback_key: "st08",
        emoji: "\u{26AB}",
    },
    TelegramIconPaletteItem {
        callback_key: "st09",
        emoji: "\u{2705}",
    },
    TelegramIconPaletteItem {
        callback_key: "st10",
        emoji: "\u{274C}",
    },
    TelegramIconPaletteItem {
        callback_key: "st11",
        emoji: "\u{25B6}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "st12",
        emoji: "\u{23F8}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "st13",
        emoji: "\u{23F9}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "st14",
        emoji: "\u{23F3}",
    },
    TelegramIconPaletteItem {
        callback_key: "st15",
        emoji: "\u{231B}",
    },
    TelegramIconPaletteItem {
        callback_key: "st16",
        emoji: "\u{1F6A6}",
    },
    TelegramIconPaletteItem {
        callback_key: "st17",
        emoji: "\u{1F514}",
    },
    TelegramIconPaletteItem {
        callback_key: "st18",
        emoji: "\u{1F515}",
    },
    TelegramIconPaletteItem {
        callback_key: "st19",
        emoji: "\u{1F6AB}",
    },
    TelegramIconPaletteItem {
        callback_key: "st20",
        emoji: "\u{1F6A8}",
    },
];

const ICON_PALETTE_FLOW: &[TelegramIconPaletteItem] = &[
    TelegramIconPaletteItem {
        callback_key: "fl01",
        emoji: "\u{1F535}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl02",
        emoji: "\u{1F7E0}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl03",
        emoji: "\u{1F7E2}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl04",
        emoji: "\u{1F534}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl05",
        emoji: "\u{1F4C8}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl06",
        emoji: "\u{1F4C9}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl07",
        emoji: "\u{2B06}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl08",
        emoji: "\u{2B07}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl09",
        emoji: "\u{2197}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl10",
        emoji: "\u{2198}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl11",
        emoji: "\u{1F680}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl12",
        emoji: "\u{2693}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl13",
        emoji: "\u{1F4B0}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl14",
        emoji: "\u{1F4B8}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl15",
        emoji: "\u{1F4A5}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl16",
        emoji: "\u{1F4A7}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl17",
        emoji: "\u{1F50B}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl18",
        emoji: "\u{1F4A4}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl19",
        emoji: "\u{1F3AF}",
    },
    TelegramIconPaletteItem {
        callback_key: "fl20",
        emoji: "\u{1F6E1}\u{FE0F}",
    },
];

const ICON_PALETTE_SHAPES: &[TelegramIconPaletteItem] = &[
    TelegramIconPaletteItem {
        callback_key: "sh01",
        emoji: "\u{1F7E2}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh02",
        emoji: "\u{1F7E1}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh03",
        emoji: "\u{1F7E0}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh04",
        emoji: "\u{1F534}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh05",
        emoji: "\u{1F535}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh06",
        emoji: "\u{1F7E3}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh07",
        emoji: "\u{1F7E4}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh08",
        emoji: "\u{26AA}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh09",
        emoji: "\u{26AB}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh10",
        emoji: "\u{1F7E9}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh11",
        emoji: "\u{1F7E8}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh12",
        emoji: "\u{1F7E7}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh13",
        emoji: "\u{1F7E5}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh14",
        emoji: "\u{1F7E6}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh15",
        emoji: "\u{1F7EA}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh16",
        emoji: "\u{1F7EB}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh17",
        emoji: "\u{2B1C}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh18",
        emoji: "\u{2B1B}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh19",
        emoji: "\u{1F539}",
    },
    TelegramIconPaletteItem {
        callback_key: "sh20",
        emoji: "\u{1F538}",
    },
];

const ICON_PALETTE_ARROWS: &[TelegramIconPaletteItem] = &[
    TelegramIconPaletteItem {
        callback_key: "ar00",
        emoji: "- +",
    },
    TelegramIconPaletteItem {
        callback_key: "ar01",
        emoji: "\u{2190} \u{2192}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar02",
        emoji: "\u{2B05}\u{FE0F} \u{27A1}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar03",
        emoji: "\u{21D0} \u{21D2}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar04",
        emoji: "\u{21A4} \u{21A6}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar05",
        emoji: "\u{21A2} \u{21A3}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar06",
        emoji: "\u{219E} \u{21A0}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar07",
        emoji: "\u{219C} \u{219D}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar08",
        emoji: "\u{219A} \u{219B}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar09",
        emoji: "\u{21DA} \u{21DB}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar10",
        emoji: "\u{27F5} \u{27F6}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar11",
        emoji: "\u{27F8} \u{27F9}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar12",
        emoji: "\u{27FA} \u{27F7}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar13",
        emoji: "\u{21A9}\u{FE0F} \u{21AA}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar14",
        emoji: "\u{21AB} \u{21AC}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar15",
        emoji: "\u{21AD}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar16",
        emoji: "\u{21E0} \u{21E2}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar17",
        emoji: "\u{21C7} \u{21C9}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar18",
        emoji: "\u{21E6} \u{21E8}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar19",
        emoji: "\u{2B60} \u{2B62}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar20",
        emoji: "\u{2B9C} \u{2B9E}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar21",
        emoji: "\u{25C0}\u{FE0F} \u{25B6}\u{FE0F}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar22",
        emoji: "\u{2039} \u{203A}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar23",
        emoji: "\u{00AB} \u{00BB}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar24",
        emoji: "\u{276E} \u{276F}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar25",
        emoji: "\u{276C} \u{276D}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar26",
        emoji: "\u{2770} \u{2771}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar27",
        emoji: "\u{27E8} \u{27E9}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar28",
        emoji: "\u{25C1} \u{25B7}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar29",
        emoji: "\u{25C2} \u{25B8}",
    },
    TelegramIconPaletteItem {
        callback_key: "ar30",
        emoji: "\u{23EA} \u{23E9}",
    },
];

pub(crate) const ICON_PALETTE_GROUPS: &[TelegramIconPaletteGroup] = &[
    TelegramIconPaletteGroup {
        key: "checks",
        callback_key: "checks",
        label: "Checks",
        items: ICON_PALETTE_CHECKS,
    },
    TelegramIconPaletteGroup {
        key: "levels",
        callback_key: "levels",
        label: "Metric levels",
        items: ICON_PALETTE_LEVELS,
    },
    TelegramIconPaletteGroup {
        key: "status",
        callback_key: "status",
        label: "Status icons",
        items: ICON_PALETTE_STATUS,
    },
    TelegramIconPaletteGroup {
        key: "flow",
        callback_key: "flow",
        label: "Flow icons",
        items: ICON_PALETTE_FLOW,
    },
    TelegramIconPaletteGroup {
        key: "shapes",
        callback_key: "shapes",
        label: "Shapes",
        items: ICON_PALETTE_SHAPES,
    },
    TelegramIconPaletteGroup {
        key: "arrows",
        callback_key: "arrows",
        label: "Arrows",
        items: ICON_PALETTE_ARROWS,
    },
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub(crate) enum TelegramChartTheme {
    Dark,
    Light,
}

impl TelegramChartTheme {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Dark => "dark",
            Self::Light => "light",
        }
    }

    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::Dark => "Dark",
            Self::Light => "Light",
        }
    }

    pub(crate) fn render_theme_id(self) -> &'static str {
        match self {
            Self::Dark => "dark-pro",
            Self::Light => "light-pro",
        }
    }

    pub(crate) fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "dark" | "dark-pro" | "night" => Some(Self::Dark),
            "light" | "light-pro" | "day" => Some(Self::Light),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TelegramTimeZoneMode {
    Local,
    Utc,
    Exchange,
}

impl TelegramTimeZoneMode {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Local => "local",
            Self::Utc => "utc",
            Self::Exchange => "exchange",
        }
    }

    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::Local => "Local time",
            Self::Utc => "UTC",
            Self::Exchange => "Exchange time",
        }
    }

    pub(crate) fn next(self) -> Self {
        match self {
            Self::Local => Self::Utc,
            Self::Utc => Self::Exchange,
            Self::Exchange => Self::Local,
        }
    }

    pub(crate) fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "local" | "local_time" => Some(Self::Local),
            "utc" => Some(Self::Utc),
            "exchange" | "exchange_time" => Some(Self::Exchange),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TelegramLanguage {
    English,
    Russian,
}

impl TelegramLanguage {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::English => "en",
            Self::Russian => "ru",
        }
    }

    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::English => "English",
            Self::Russian => "Russian",
        }
    }

    pub(crate) fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "en" | "eng" | "english" => Some(Self::English),
            "ru" | "rus" | "russian" => Some(Self::Russian),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TelegramNumberFormat {
    Full,
    Short,
    CompactRu,
    Smart,
}

impl TelegramNumberFormat {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Full => "full",
            Self::Short => "short",
            Self::CompactRu => "compact_ru",
            Self::Smart => "smart",
        }
    }

    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::Full => "Full",
            Self::Short => "Short",
            Self::CompactRu => "Compact RU",
            Self::Smart => "Smart",
        }
    }

    pub(crate) fn next(self) -> Self {
        match self {
            Self::Full => Self::Short,
            Self::Short => Self::CompactRu,
            Self::CompactRu => Self::Smart,
            Self::Smart => Self::Full,
        }
    }

    pub(crate) fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "full" => Some(Self::Full),
            "short" => Some(Self::Short),
            "compact_ru" | "ru" => Some(Self::CompactRu),
            "smart" => Some(Self::Smart),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TelegramPercentStyle {
    Signed,
    Spaced,
    SignedComma,
    Pct,
}

impl TelegramPercentStyle {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Signed => "signed",
            Self::Spaced => "spaced",
            Self::SignedComma => "signed_comma",
            Self::Pct => "pct",
        }
    }

    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::Signed => "+2.45%",
            Self::Spaced => "2.45 %",
            Self::SignedComma => "+2,45%",
            Self::Pct => "2.45 pct",
        }
    }

    pub(crate) fn next(self) -> Self {
        match self {
            Self::Signed => Self::Spaced,
            Self::Spaced => Self::SignedComma,
            Self::SignedComma => Self::Pct,
            Self::Pct => Self::Signed,
        }
    }

    pub(crate) fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "signed" | "plus" => Some(Self::Signed),
            "spaced" | "space" => Some(Self::Spaced),
            "signed_comma" | "comma" => Some(Self::SignedComma),
            "pct" => Some(Self::Pct),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TelegramPercentPrecision {
    Auto,
    Digits(u8),
}

impl TelegramPercentPrecision {
    pub(crate) fn as_str(self) -> String {
        match self {
            Self::Auto => "auto".to_string(),
            Self::Digits(value) => value.min(3).to_string(),
        }
    }

    pub(crate) fn label(self) -> String {
        match self {
            Self::Auto => "auto".to_string(),
            Self::Digits(value) => value.min(3).to_string(),
        }
    }

    pub(crate) fn next(self) -> Self {
        match self {
            Self::Auto => Self::Digits(0),
            Self::Digits(0) => Self::Digits(1),
            Self::Digits(1) => Self::Digits(2),
            Self::Digits(2) => Self::Digits(3),
            _ => Self::Auto,
        }
    }

    pub(crate) fn parse(value: &str) -> Option<Self> {
        let value = value.trim().to_ascii_lowercase();
        if value == "auto" {
            return Some(Self::Auto);
        }
        value
            .parse::<u8>()
            .ok()
            .filter(|digits| *digits <= 3)
            .map(Self::Digits)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TelegramCurrencyUnit {
    Usdt,
    Dollar,
}

impl TelegramCurrencyUnit {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Usdt => "usdt",
            Self::Dollar => "dollar",
        }
    }

    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::Usdt => "USDT",
            Self::Dollar => "$",
        }
    }

    pub(crate) fn next(self) -> Self {
        match self {
            Self::Usdt => Self::Dollar,
            Self::Dollar => Self::Usdt,
        }
    }

    pub(crate) fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "usdt" => Some(Self::Usdt),
            "dollar" | "$" | "usd" => Some(Self::Dollar),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TelegramDurationUnit {
    English,
    Russian,
}

impl TelegramDurationUnit {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::English => "en",
            Self::Russian => "ru",
        }
    }

    pub(crate) fn label(self) -> &'static str {
        if matches!(self, Self::Russian) {
            return "\u{043C}/\u{0447}/\u{0434}";
        }
        match self {
            Self::English => "min/h/d",
            Self::Russian => "м/ч/д",
        }
    }

    pub(crate) fn next(self) -> Self {
        match self {
            Self::English => Self::Russian,
            Self::Russian => Self::English,
        }
    }

    pub(crate) fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "en" | "english" => Some(Self::English),
            "ru" | "russian" => Some(Self::Russian),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TelegramLargeNumberUnit {
    English,
    Russian,
}

impl TelegramLargeNumberUnit {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::English => "en",
            Self::Russian => "ru",
        }
    }

    pub(crate) fn label(self) -> &'static str {
        if matches!(self, Self::Russian) {
            return "\u{0442}\u{044B}\u{0441}/\u{043C}\u{043B}\u{043D}/\u{043C}\u{043B}\u{0440}\u{0434}";
        }
        match self {
            Self::English => "K/M/B",
            Self::Russian => "тыс/млн/млрд",
        }
    }

    pub(crate) fn next(self) -> Self {
        match self {
            Self::English => Self::Russian,
            Self::Russian => Self::English,
        }
    }

    pub(crate) fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "en" | "english" | "kmb" => Some(Self::English),
            "ru" | "russian" | "compact_ru" => Some(Self::Russian),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TelegramPositionUnit {
    Lots,
    Contracts,
    Coins,
}

impl TelegramPositionUnit {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Lots => "lots",
            Self::Contracts => "contracts",
            Self::Coins => "coins",
        }
    }

    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::Lots => "Lots",
            Self::Contracts => "Contracts",
            Self::Coins => "Coins",
        }
    }

    pub(crate) fn next(self) -> Self {
        match self {
            Self::Lots => Self::Contracts,
            Self::Contracts => Self::Coins,
            Self::Coins => Self::Lots,
        }
    }

    pub(crate) fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "lots" => Some(Self::Lots),
            "contracts" => Some(Self::Contracts),
            "coins" => Some(Self::Coins),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct TelegramPaginationList {
    pub(crate) key: &'static str,
    pub(crate) callback_key: &'static str,
    pub(crate) label: &'static str,
    pub(crate) default: i64,
    pub(crate) min: i64,
    pub(crate) max: i64,
}

pub(crate) const PAGINATION_LIST_OPTIONS: &[TelegramPaginationList] = &[
    TelegramPaginationList {
        key: PAGE_STRATEGIES,
        callback_key: "strat",
        label: "Strategies",
        default: 10,
        min: 1,
        max: 25,
    },
    TelegramPaginationList {
        key: PAGE_BOTS,
        callback_key: "bots",
        label: "Bots",
        default: 10,
        min: 1,
        max: 50,
    },
    TelegramPaginationList {
        key: PAGE_BOT_TRADES,
        callback_key: "bfill",
        label: "Bot trades",
        default: 4,
        min: 1,
        max: 20,
    },
    TelegramPaginationList {
        key: PAGE_STRATEGY_TRADES,
        callback_key: "strfill",
        label: "Strategy trades",
        default: 3,
        min: 1,
        max: 12,
    },
    TelegramPaginationList {
        key: PAGE_AI_HISTORY,
        callback_key: "ai",
        label: "AI history",
        default: 10,
        min: 1,
        max: 30,
    },
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct TelegramCleanupOption {
    pub(crate) key: &'static str,
    pub(crate) callback_key: &'static str,
    pub(crate) label: &'static str,
    pub(crate) default: bool,
}

pub(crate) const CLEANUP_OPTIONS: &[TelegramCleanupOption] = &[
    TelegramCleanupOption {
        key: CLEANUP_INPUT_VALUES,
        callback_key: "values",
        label: "Input values",
        default: true,
    },
    TelegramCleanupOption {
        key: CLEANUP_FILES,
        callback_key: "files",
        label: "Files",
        default: true,
    },
    TelegramCleanupOption {
        key: CLEANUP_AI_PROMPTS,
        callback_key: "ai",
        label: "AI prompts",
        default: false,
    },
    TelegramCleanupOption {
        key: CLEANUP_COMMANDS,
        callback_key: "cmd",
        label: "Commands",
        default: false,
    },
    TelegramCleanupOption {
        key: CLEANUP_VOICE,
        callback_key: "voice",
        label: "Voice",
        default: false,
    },
];

#[derive(Debug, Clone, Serialize)]
pub(crate) struct TelegramCleanupPreferences {
    pub(crate) enabled: bool,
    pub(crate) categories: BTreeMap<String, bool>,
}

impl Default for TelegramCleanupPreferences {
    fn default() -> Self {
        Self {
            enabled: false,
            categories: CLEANUP_OPTIONS
                .iter()
                .map(|option| (option.key.to_string(), option.default))
                .collect(),
        }
    }
}

impl TelegramCleanupPreferences {
    pub(crate) fn enabled_for(&self, key: &str) -> bool {
        self.enabled
            && self
                .categories
                .get(key)
                .copied()
                .or_else(|| cleanup_option_by_key(key).map(|option| option.default))
                .unwrap_or(false)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct TelegramReplyKeyboardOption {
    pub(crate) key: &'static str,
    pub(crate) callback_key: &'static str,
    pub(crate) label: &'static str,
    pub(crate) default_enabled: bool,
}

pub(crate) const REPLY_KEYBOARD_OPTIONS: &[TelegramReplyKeyboardOption] = &[
    TelegramReplyKeyboardOption {
        key: KEYBOARD_STRATEGIES,
        callback_key: "strat",
        label: "Strategies",
        default_enabled: true,
    },
    TelegramReplyKeyboardOption {
        key: KEYBOARD_BOTS,
        callback_key: "bots",
        label: "Bots",
        default_enabled: true,
    },
    TelegramReplyKeyboardOption {
        key: KEYBOARD_MARKET,
        callback_key: "market",
        label: "Market",
        default_enabled: true,
    },
    TelegramReplyKeyboardOption {
        key: KEYBOARD_STATS,
        callback_key: "stats",
        label: "Stats",
        default_enabled: true,
    },
    TelegramReplyKeyboardOption {
        key: KEYBOARD_SETTINGS,
        callback_key: "settings",
        label: "Settings",
        default_enabled: true,
    },
    TelegramReplyKeyboardOption {
        key: KEYBOARD_NEW_CARD,
        callback_key: "new",
        label: "New Card",
        default_enabled: true,
    },
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct TelegramPercentEntityOption {
    pub(crate) key: &'static str,
    pub(crate) label: &'static str,
    pub(crate) default_style: TelegramPercentStyle,
    pub(crate) default_precision: TelegramPercentPrecision,
}

pub(crate) const PERCENT_ENTITY_OPTIONS: &[TelegramPercentEntityOption] = &[
    TelegramPercentEntityOption {
        key: PERCENT_PNL,
        label: "PnL",
        default_style: TelegramPercentStyle::Signed,
        default_precision: TelegramPercentPrecision::Digits(2),
    },
    TelegramPercentEntityOption {
        key: PERCENT_WINRATE,
        label: "Winrate",
        default_style: TelegramPercentStyle::Spaced,
        default_precision: TelegramPercentPrecision::Digits(0),
    },
    TelegramPercentEntityOption {
        key: PERCENT_DRAWDOWN,
        label: "Drawdown",
        default_style: TelegramPercentStyle::Signed,
        default_precision: TelegramPercentPrecision::Digits(1),
    },
    TelegramPercentEntityOption {
        key: PERCENT_COMMISSION,
        label: "Commission",
        default_style: TelegramPercentStyle::Spaced,
        default_precision: TelegramPercentPrecision::Digits(3),
    },
    TelegramPercentEntityOption {
        key: PERCENT_TINY,
        label: "Tiny values",
        default_style: TelegramPercentStyle::Spaced,
        default_precision: TelegramPercentPrecision::Auto,
    },
];

#[derive(Debug, Clone)]
pub(crate) struct TelegramPercentFormatPreference {
    pub(crate) style: TelegramPercentStyle,
    pub(crate) precision: TelegramPercentPrecision,
}

impl TelegramPercentFormatPreference {
    fn from_option(option: &TelegramPercentEntityOption) -> Self {
        Self {
            style: option.default_style,
            precision: option.default_precision,
        }
    }
}

#[derive(Debug, Clone)]
pub(crate) struct TelegramUnitPreferences {
    pub(crate) currency: TelegramCurrencyUnit,
    pub(crate) duration: TelegramDurationUnit,
    pub(crate) large_number: TelegramLargeNumberUnit,
    pub(crate) position: TelegramPositionUnit,
}

impl Default for TelegramUnitPreferences {
    fn default() -> Self {
        Self {
            currency: TelegramCurrencyUnit::Usdt,
            duration: TelegramDurationUnit::English,
            large_number: TelegramLargeNumberUnit::English,
            position: TelegramPositionUnit::Contracts,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct TelegramReplyKeyboardItemPreference {
    pub(crate) key: String,
    pub(crate) callback_key: String,
    pub(crate) label: String,
    pub(crate) enabled: bool,
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct TelegramReplyKeyboardPreferences {
    pub(crate) items: Vec<TelegramReplyKeyboardItemPreference>,
}

impl Default for TelegramReplyKeyboardPreferences {
    fn default() -> Self {
        Self {
            items: REPLY_KEYBOARD_OPTIONS
                .iter()
                .map(default_reply_keyboard_item)
                .collect(),
        }
    }
}

impl TelegramReplyKeyboardPreferences {
    pub(crate) fn rows(&self, language: TelegramLanguage) -> Vec<Vec<String>> {
        let labels = self
            .items
            .iter()
            .filter(|item| item.enabled)
            .map(|item| reply_keyboard_label(language, &item.key, &item.label))
            .collect::<Vec<_>>();
        if labels.is_empty() {
            return TelegramReplyKeyboardPreferences::default().rows(language);
        }
        labels
            .chunks(3)
            .map(|chunk| chunk.to_vec())
            .collect::<Vec<_>>()
    }

    pub(crate) fn version_signature(&self) -> String {
        self.items
            .iter()
            .map(|item| {
                format!(
                    "{}{}",
                    item.callback_key,
                    if item.enabled { "1" } else { "0" }
                )
            })
            .collect::<Vec<_>>()
            .join(".")
    }
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct TelegramIconPreferences {
    pub(crate) values: BTreeMap<String, String>,
}

impl Default for TelegramIconPreferences {
    fn default() -> Self {
        Self {
            values: ICON_OPTIONS
                .iter()
                .map(|option| (option.key.to_string(), option.default.to_string()))
                .collect(),
        }
    }
}

impl TelegramIconPreferences {
    pub(crate) fn icon(&self, key: &str) -> &str {
        self.values
            .get(key)
            .map(String::as_str)
            .or_else(|| icon_option_by_key(key).map(|option| option.default))
            .unwrap_or("\u{2713}")
    }
}

#[derive(Debug, Clone)]
pub(crate) struct TelegramUiPreferences {
    pub(crate) page_sizes: BTreeMap<String, i64>,
    pub(crate) chart_theme: TelegramChartTheme,
    pub(crate) cleanup: TelegramCleanupPreferences,
    pub(crate) reply_keyboard: TelegramReplyKeyboardPreferences,
    pub(crate) icons: TelegramIconPreferences,
    pub(crate) time_zone: TelegramTimeZoneMode,
    pub(crate) language: TelegramLanguage,
    pub(crate) number_format: TelegramNumberFormat,
    pub(crate) percent_formats: BTreeMap<String, TelegramPercentFormatPreference>,
    pub(crate) units: TelegramUnitPreferences,
}

impl Default for TelegramUiPreferences {
    fn default() -> Self {
        let page_sizes = PAGINATION_LIST_OPTIONS
            .iter()
            .map(|option| (option.key.to_string(), option.default))
            .collect();
        Self {
            page_sizes,
            chart_theme: TelegramChartTheme::Dark,
            cleanup: TelegramCleanupPreferences::default(),
            reply_keyboard: TelegramReplyKeyboardPreferences::default(),
            icons: TelegramIconPreferences::default(),
            time_zone: TelegramTimeZoneMode::Local,
            language: TelegramLanguage::English,
            number_format: TelegramNumberFormat::Smart,
            percent_formats: PERCENT_ENTITY_OPTIONS
                .iter()
                .map(|option| {
                    (
                        option.key.to_string(),
                        TelegramPercentFormatPreference::from_option(option),
                    )
                })
                .collect(),
            units: TelegramUnitPreferences::default(),
        }
    }
}

impl TelegramUiPreferences {
    pub(crate) fn page_size(&self, key: &str) -> i64 {
        self.page_sizes
            .get(key)
            .copied()
            .or_else(|| pagination_option_by_key(key).map(|option| option.default))
            .unwrap_or(10)
    }

    pub(crate) fn reply_keyboard_rows(&self) -> Vec<Vec<String>> {
        self.reply_keyboard.rows(self.language)
    }
}

pub(crate) fn ui_preferences_payload(preferences: &TelegramUiPreferences) -> Value {
    let percent_formats = preferences
        .percent_formats
        .iter()
        .filter_map(|(key, value)| {
            let option = percent_entity_option_by_key(key)?;
            Some((
                key.clone(),
                json!({
                    "label": option.label,
                    "style": value.style.as_str(),
                    "style_label": value.style.label(),
                    "style_next": value.style.next().as_str(),
                    "precision": value.precision.as_str(),
                    "precision_label": value.precision.label(),
                    "precision_next": value.precision.next().as_str(),
                }),
            ))
        })
        .collect::<serde_json::Map<_, _>>();
    let icons = ICON_OPTIONS
        .iter()
        .map(|option| {
            (
                option.key.to_string(),
                json!({
                    "callback_key": option.callback_key,
                    "label": option.label,
                    "value": preferences.icons.icon(option.key),
                    "default_group": option.default_group,
                }),
            )
        })
        .collect::<serde_json::Map<_, _>>();
    json!({
        "pagination": preferences.page_sizes.clone(),
        "chart_theme": preferences.chart_theme.as_str(),
        "cleanup": preferences.cleanup,
        "reply_keyboard": preferences.reply_keyboard,
        "icons": Value::Object(icons),
        "time_zone": preferences.time_zone.as_str(),
        "time_zone_label": preferences.time_zone.label(),
        "time_zone_next": preferences.time_zone.next().as_str(),
        "language": preferences.language.as_str(),
        "language_label": preferences.language.label(),
        "number_format": preferences.number_format.as_str(),
        "number_format_label": preferences.number_format.label(),
        "number_format_next": preferences.number_format.next().as_str(),
        "percent_formats": Value::Object(percent_formats),
        "units": {
            UNIT_CURRENCY: {
                "value": preferences.units.currency.as_str(),
                "label": preferences.units.currency.label(),
                "next": preferences.units.currency.next().as_str(),
            },
            UNIT_DURATION: {
                "value": preferences.units.duration.as_str(),
                "label": preferences.units.duration.label(),
                "next": preferences.units.duration.next().as_str(),
            },
            UNIT_LARGE_NUMBER: {
                "value": preferences.units.large_number.as_str(),
                "label": preferences.units.large_number.label(),
                "next": preferences.units.large_number.next().as_str(),
            },
            UNIT_POSITION: {
                "value": preferences.units.position.as_str(),
                "label": preferences.units.position.label(),
                "next": preferences.units.position.next().as_str(),
            },
        },
    })
}

pub(crate) async fn load_ui_preferences(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramUiPreferences, ApiError> {
    let settings = load_settings(state, user_id, chat_id).await?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) async fn resolve_page_size(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
    requested: i64,
) -> Result<i64, ApiError> {
    let Some(option) = pagination_option_by_key(key) else {
        return Ok(requested.max(1));
    };
    let requested = requested.clamp(option.min, option.max);
    if requested != option.default {
        return Ok(requested);
    }
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(preferences
        .page_size(option.key)
        .clamp(option.min, option.max))
}

pub(crate) async fn adjust_page_size(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    callback_key: &str,
    delta: i64,
) -> Result<TelegramUiPreferences, ApiError> {
    let Some(option) = pagination_option_by_callback(callback_key) else {
        return Err(ApiError::invalid_request(
            "Unknown Telegram pagination list.",
        ));
    };
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    let preferences = parse_ui_preferences(&settings);
    let next = (preferences.page_size(option.key) + delta).clamp(option.min, option.max);
    upsert_page_size(&mut settings, option.key, next)?;
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) async fn set_page_size(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    callback_key: &str,
    value: i64,
) -> Result<TelegramUiPreferences, ApiError> {
    let Some(option) = pagination_option_by_callback(callback_key) else {
        return Err(ApiError::invalid_request(
            "Unknown Telegram pagination list.",
        ));
    };
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    upsert_page_size(
        &mut settings,
        option.key,
        value.clamp(option.min, option.max),
    )?;
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) async fn save_chart_theme(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    theme: TelegramChartTheme,
) -> Result<TelegramUiPreferences, ApiError> {
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    ensure_object(&mut settings)?;
    let Some(object) = settings.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    object.insert(CHART_THEME_KEY.to_string(), json!(theme.as_str()));
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) async fn save_time_zone_mode(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    mode: TelegramTimeZoneMode,
) -> Result<TelegramUiPreferences, ApiError> {
    upsert_string_preference(state, user_id, chat_id, TIME_ZONE_KEY, mode.as_str()).await
}

pub(crate) async fn save_language(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    language: TelegramLanguage,
) -> Result<TelegramUiPreferences, ApiError> {
    upsert_string_preference(state, user_id, chat_id, LANGUAGE_KEY, language.as_str()).await
}

pub(crate) async fn save_number_format(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    format: TelegramNumberFormat,
) -> Result<TelegramUiPreferences, ApiError> {
    upsert_string_preference(state, user_id, chat_id, NUMBER_FORMAT_KEY, format.as_str()).await
}

pub(crate) async fn save_percent_style(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    entity: &str,
    style: TelegramPercentStyle,
) -> Result<TelegramUiPreferences, ApiError> {
    if percent_entity_option_by_key(entity).is_none() {
        return Err(ApiError::invalid_request(
            "Unknown Telegram percent entity.",
        ));
    }
    upsert_percent_preference(state, user_id, chat_id, entity, "style", style.as_str()).await
}

pub(crate) async fn save_percent_precision(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    entity: &str,
    precision: TelegramPercentPrecision,
) -> Result<TelegramUiPreferences, ApiError> {
    if percent_entity_option_by_key(entity).is_none() {
        return Err(ApiError::invalid_request(
            "Unknown Telegram percent entity.",
        ));
    }
    upsert_percent_preference(
        state,
        user_id,
        chat_id,
        entity,
        "precision",
        &precision.as_str(),
    )
    .await
}

pub(crate) async fn save_unit_preference(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
    value: &str,
) -> Result<TelegramUiPreferences, ApiError> {
    if !is_valid_unit_preference(key, value) {
        return Err(ApiError::invalid_request("Unknown Telegram unit setting."));
    }
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    ensure_object(&mut settings)?;
    let Some(object) = settings.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    let units = object.entry(UNITS_KEY).or_insert_with(|| json!({}));
    if !units.is_object() {
        *units = json!({});
    }
    let Some(units) = units.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    units.insert(key.to_string(), json!(value));
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) async fn save_icon_preference(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    option_callback_key: &str,
    item_callback_key: &str,
) -> Result<TelegramUiPreferences, ApiError> {
    let Some(option) = icon_option_by_callback(option_callback_key) else {
        return Err(ApiError::invalid_request("Unknown Telegram icon setting."));
    };
    let Some(item) = icon_palette_item_by_callback(item_callback_key) else {
        return Err(ApiError::invalid_request("Unknown Telegram icon choice."));
    };
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    ensure_object(&mut settings)?;
    let Some(object) = settings.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    let icons = object.entry(ICONS_KEY).or_insert_with(|| json!({}));
    if !icons.is_object() {
        *icons = json!({});
    }
    let Some(icons) = icons.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    icons.insert(option.key.to_string(), json!(item.emoji));
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) async fn toggle_cleanup_preference(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    callback_key: &str,
) -> Result<TelegramUiPreferences, ApiError> {
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    let preferences = parse_ui_preferences(&settings);
    ensure_object(&mut settings)?;
    let Some(object) = settings.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    let cleanup = object.entry(CLEANUP_KEY).or_insert_with(|| json!({}));
    if !cleanup.is_object() {
        *cleanup = json!({});
    }
    let Some(cleanup) = cleanup.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };

    if matches!(callback_key, "enabled" | "all") {
        cleanup.insert("enabled".to_string(), json!(!preferences.cleanup.enabled));
    } else if let Some(option) = cleanup_option_by_callback(callback_key) {
        cleanup.insert(
            option.key.to_string(),
            json!(!preferences.cleanup.enabled_for(option.key)),
        );
    } else {
        return Err(ApiError::invalid_request(
            "Unknown Telegram cleanup setting.",
        ));
    }

    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) async fn toggle_reply_keyboard_button(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    callback_key: &str,
) -> Result<TelegramUiPreferences, ApiError> {
    let Some(option) = reply_keyboard_option_by_callback(callback_key) else {
        return Err(ApiError::invalid_request(
            "Unknown Telegram keyboard button.",
        ));
    };
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    let preferences = parse_ui_preferences(&settings);
    let currently_enabled = preferences
        .reply_keyboard
        .items
        .iter()
        .find(|item| item.key == option.key)
        .map(|item| item.enabled)
        .unwrap_or(option.default_enabled);
    let enabled_count = preferences
        .reply_keyboard
        .items
        .iter()
        .filter(|item| item.enabled)
        .count();
    let next_enabled = !currently_enabled || enabled_count > 1;
    upsert_reply_keyboard_enabled(&mut settings, option.key, next_enabled)?;
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) async fn move_reply_keyboard_button(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    callback_key: &str,
    delta: i64,
) -> Result<TelegramUiPreferences, ApiError> {
    let Some(option) = reply_keyboard_option_by_callback(callback_key) else {
        return Err(ApiError::invalid_request(
            "Unknown Telegram keyboard button.",
        ));
    };
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    let preferences = parse_ui_preferences(&settings);
    let mut order = preferences
        .reply_keyboard
        .items
        .iter()
        .map(|item| item.key.clone())
        .collect::<Vec<_>>();
    if let Some(index) = order.iter().position(|key| key == option.key) {
        let next_index = (index as i64 + delta).clamp(0, order.len().saturating_sub(1) as i64);
        order.swap(index, next_index as usize);
    }
    upsert_reply_keyboard_order(&mut settings, &order)?;
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) fn pagination_option_by_callback(
    callback_key: &str,
) -> Option<&'static TelegramPaginationList> {
    PAGINATION_LIST_OPTIONS
        .iter()
        .find(|option| option.callback_key == callback_key)
}

pub(crate) fn pagination_option_by_key(key: &str) -> Option<&'static TelegramPaginationList> {
    PAGINATION_LIST_OPTIONS
        .iter()
        .find(|option| option.key == key)
}

pub(crate) fn cleanup_option_by_callback(
    callback_key: &str,
) -> Option<&'static TelegramCleanupOption> {
    CLEANUP_OPTIONS
        .iter()
        .find(|option| option.callback_key == callback_key)
}

pub(crate) fn cleanup_option_by_key(key: &str) -> Option<&'static TelegramCleanupOption> {
    CLEANUP_OPTIONS.iter().find(|option| option.key == key)
}

pub(crate) fn reply_keyboard_option_by_callback(
    callback_key: &str,
) -> Option<&'static TelegramReplyKeyboardOption> {
    REPLY_KEYBOARD_OPTIONS
        .iter()
        .find(|option| option.callback_key == callback_key)
}

pub(crate) fn percent_entity_option_by_key(
    key: &str,
) -> Option<&'static TelegramPercentEntityOption> {
    PERCENT_ENTITY_OPTIONS
        .iter()
        .find(|option| option.key == key)
}

fn parse_ui_preferences(settings: &Value) -> TelegramUiPreferences {
    let mut preferences = TelegramUiPreferences::default();
    let pagination = settings.get(PAGINATION_KEY).and_then(Value::as_object);
    for option in PAGINATION_LIST_OPTIONS {
        let value = pagination
            .and_then(|pagination| pagination.get(option.key))
            .and_then(Value::as_i64)
            .unwrap_or(option.default)
            .clamp(option.min, option.max);
        preferences.page_sizes.insert(option.key.to_string(), value);
    }
    if let Some(theme) = settings
        .get(CHART_THEME_KEY)
        .and_then(Value::as_str)
        .and_then(TelegramChartTheme::parse)
    {
        preferences.chart_theme = theme;
    }
    let cleanup = settings.get(CLEANUP_KEY).and_then(Value::as_object);
    preferences.cleanup.enabled = cleanup
        .and_then(|cleanup| cleanup.get("enabled"))
        .and_then(Value::as_bool)
        .unwrap_or(preferences.cleanup.enabled);
    for option in CLEANUP_OPTIONS {
        let enabled = cleanup
            .and_then(|cleanup| cleanup.get(option.key))
            .and_then(Value::as_bool)
            .unwrap_or(option.default);
        preferences
            .cleanup
            .categories
            .insert(option.key.to_string(), enabled);
    }
    preferences.reply_keyboard = parse_reply_keyboard_preferences(settings);
    preferences.icons = parse_icon_preferences(settings);
    if let Some(mode) = settings
        .get(TIME_ZONE_KEY)
        .and_then(Value::as_str)
        .and_then(TelegramTimeZoneMode::parse)
    {
        preferences.time_zone = mode;
    }
    if let Some(language) = settings
        .get(LANGUAGE_KEY)
        .and_then(Value::as_str)
        .and_then(TelegramLanguage::parse)
    {
        preferences.language = language;
    }
    if let Some(format) = settings
        .get(NUMBER_FORMAT_KEY)
        .and_then(Value::as_str)
        .and_then(TelegramNumberFormat::parse)
    {
        preferences.number_format = format;
    }
    preferences.percent_formats = parse_percent_preferences(settings);
    preferences.units = parse_unit_preferences(settings);
    preferences
}

async fn load_settings(state: &AppState, user_id: Uuid, chat_id: &str) -> Result<Value, ApiError> {
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    load_settings_with_repo(&repo, user_id, chat_id).await
}

async fn load_settings_with_repo(
    repo: &TelegramControlUserSettingsRepository,
    user_id: Uuid,
    chat_id: &str,
) -> Result<Value, ApiError> {
    Ok(repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(|record| record.settings)
        .unwrap_or_else(empty_telegram_control_user_settings))
}

fn upsert_page_size(settings: &mut Value, key: &str, value: i64) -> Result<(), ApiError> {
    ensure_object(settings)?;
    let Some(object) = settings.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    let pagination = object.entry(PAGINATION_KEY).or_insert_with(|| json!({}));
    if !pagination.is_object() {
        *pagination = json!({});
    }
    let Some(pagination) = pagination.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    pagination.insert(key.to_string(), json!(value));
    Ok(())
}

async fn upsert_string_preference(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
    value: &str,
) -> Result<TelegramUiPreferences, ApiError> {
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    ensure_object(&mut settings)?;
    let Some(object) = settings.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    object.insert(key.to_string(), json!(value));
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

async fn upsert_percent_preference(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    entity: &str,
    field: &str,
    value: &str,
) -> Result<TelegramUiPreferences, ApiError> {
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    ensure_object(&mut settings)?;
    let Some(object) = settings.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    let formats = object
        .entry(PERCENT_FORMATS_KEY)
        .or_insert_with(|| json!({}));
    if !formats.is_object() {
        *formats = json!({});
    }
    let Some(formats) = formats.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    let entity_settings = formats
        .entry(entity.to_string())
        .or_insert_with(|| json!({}));
    if !entity_settings.is_object() {
        *entity_settings = json!({});
    }
    let Some(entity_settings) = entity_settings.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    entity_settings.insert(field.to_string(), json!(value));
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

fn upsert_reply_keyboard_enabled(
    settings: &mut Value,
    key: &str,
    enabled: bool,
) -> Result<(), ApiError> {
    let keyboard = ensure_reply_keyboard_object(settings)?;
    let enabled_map = keyboard.entry("enabled").or_insert_with(|| json!({}));
    if !enabled_map.is_object() {
        *enabled_map = json!({});
    }
    let Some(enabled_map) = enabled_map.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    enabled_map.insert(key.to_string(), json!(enabled));
    Ok(())
}

fn upsert_reply_keyboard_order(settings: &mut Value, order: &[String]) -> Result<(), ApiError> {
    let keyboard = ensure_reply_keyboard_object(settings)?;
    keyboard.insert("order".to_string(), json!(order));
    Ok(())
}

fn ensure_reply_keyboard_object(
    settings: &mut Value,
) -> Result<&mut serde_json::Map<String, Value>, ApiError> {
    ensure_object(settings)?;
    let Some(object) = settings.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    let keyboard = object
        .entry(REPLY_KEYBOARD_KEY)
        .or_insert_with(|| json!({}));
    if !keyboard.is_object() {
        *keyboard = json!({});
    }
    keyboard
        .as_object_mut()
        .ok_or_else(|| ApiError::internal("Telegram UI settings are not writable."))
}

fn parse_reply_keyboard_preferences(settings: &Value) -> TelegramReplyKeyboardPreferences {
    let keyboard = settings.get(REPLY_KEYBOARD_KEY).and_then(Value::as_object);
    let enabled = keyboard
        .and_then(|value| value.get("enabled"))
        .and_then(Value::as_object);
    let configured_order = keyboard
        .and_then(|value| value.get("order"))
        .and_then(Value::as_array)
        .map(|values| {
            values
                .iter()
                .filter_map(Value::as_str)
                .filter(|key| reply_keyboard_option_by_key(key).is_some())
                .map(ToOwned::to_owned)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let mut ordered_keys = Vec::new();
    for key in configured_order {
        if !ordered_keys.contains(&key) {
            ordered_keys.push(key);
        }
    }
    for option in REPLY_KEYBOARD_OPTIONS {
        if !ordered_keys.iter().any(|key| key == option.key) {
            ordered_keys.push(option.key.to_string());
        }
    }

    TelegramReplyKeyboardPreferences {
        items: ordered_keys
            .into_iter()
            .filter_map(|key| {
                let option = reply_keyboard_option_by_key(&key)?;
                let mut item = default_reply_keyboard_item(option);
                item.enabled = enabled
                    .and_then(|enabled| enabled.get(option.key))
                    .and_then(Value::as_bool)
                    .unwrap_or(option.default_enabled);
                Some(item)
            })
            .collect(),
    }
}

fn parse_percent_preferences(
    settings: &Value,
) -> BTreeMap<String, TelegramPercentFormatPreference> {
    let configured = settings.get(PERCENT_FORMATS_KEY).and_then(Value::as_object);
    PERCENT_ENTITY_OPTIONS
        .iter()
        .map(|option| {
            let entity = configured.and_then(|formats| formats.get(option.key));
            let style = entity
                .and_then(|entity| entity.get("style"))
                .and_then(Value::as_str)
                .and_then(TelegramPercentStyle::parse)
                .unwrap_or(option.default_style);
            let precision = entity
                .and_then(|entity| entity.get("precision"))
                .and_then(Value::as_str)
                .and_then(TelegramPercentPrecision::parse)
                .unwrap_or(option.default_precision);
            (
                option.key.to_string(),
                TelegramPercentFormatPreference { style, precision },
            )
        })
        .collect()
}

fn parse_unit_preferences(settings: &Value) -> TelegramUnitPreferences {
    let configured = settings.get(UNITS_KEY).and_then(Value::as_object);
    let defaults = TelegramUnitPreferences::default();
    TelegramUnitPreferences {
        currency: configured
            .and_then(|value| value.get(UNIT_CURRENCY))
            .and_then(Value::as_str)
            .and_then(TelegramCurrencyUnit::parse)
            .unwrap_or(defaults.currency),
        duration: configured
            .and_then(|value| value.get(UNIT_DURATION))
            .and_then(Value::as_str)
            .and_then(TelegramDurationUnit::parse)
            .unwrap_or(defaults.duration),
        large_number: configured
            .and_then(|value| value.get(UNIT_LARGE_NUMBER))
            .and_then(Value::as_str)
            .and_then(TelegramLargeNumberUnit::parse)
            .unwrap_or(defaults.large_number),
        position: configured
            .and_then(|value| value.get(UNIT_POSITION))
            .and_then(Value::as_str)
            .and_then(TelegramPositionUnit::parse)
            .unwrap_or(defaults.position),
    }
}

fn parse_icon_preferences(settings: &Value) -> TelegramIconPreferences {
    let configured = settings.get(ICONS_KEY).and_then(Value::as_object);
    TelegramIconPreferences {
        values: ICON_OPTIONS
            .iter()
            .map(|option| {
                let value = configured
                    .and_then(|icons| icons.get(option.key))
                    .and_then(Value::as_str)
                    .filter(|value| icon_value_is_allowed(value))
                    .unwrap_or(option.default);
                (option.key.to_string(), value.to_string())
            })
            .collect(),
    }
}

fn is_valid_unit_preference(key: &str, value: &str) -> bool {
    match key {
        UNIT_CURRENCY => TelegramCurrencyUnit::parse(value).is_some(),
        UNIT_DURATION => TelegramDurationUnit::parse(value).is_some(),
        UNIT_LARGE_NUMBER => TelegramLargeNumberUnit::parse(value).is_some(),
        UNIT_POSITION => TelegramPositionUnit::parse(value).is_some(),
        _ => false,
    }
}

pub(crate) fn icon_option_by_callback(callback_key: &str) -> Option<&'static TelegramIconOption> {
    ICON_OPTIONS
        .iter()
        .find(|option| option.callback_key == callback_key)
}

pub(crate) fn icon_option_by_key(key: &str) -> Option<&'static TelegramIconOption> {
    ICON_OPTIONS.iter().find(|option| option.key == key)
}

pub(crate) fn icon_palette_group_by_callback(
    callback_key: &str,
) -> Option<&'static TelegramIconPaletteGroup> {
    ICON_PALETTE_GROUPS
        .iter()
        .find(|group| group.callback_key == callback_key)
}

pub(crate) fn icon_palette_item_by_callback(
    callback_key: &str,
) -> Option<&'static TelegramIconPaletteItem> {
    ICON_PALETTE_GROUPS
        .iter()
        .flat_map(|group| group.items.iter())
        .find(|item| item.callback_key == callback_key)
}

pub(crate) fn icon_palette_group_for_item_callback(
    callback_key: &str,
) -> Option<&'static TelegramIconPaletteGroup> {
    ICON_PALETTE_GROUPS.iter().find(|group| {
        group
            .items
            .iter()
            .any(|item| item.callback_key == callback_key)
    })
}

fn icon_value_is_allowed(value: &str) -> bool {
    ICON_PALETTE_GROUPS
        .iter()
        .flat_map(|group| group.items.iter())
        .any(|item| item.emoji == value)
}

fn reply_keyboard_option_by_key(key: &str) -> Option<&'static TelegramReplyKeyboardOption> {
    REPLY_KEYBOARD_OPTIONS
        .iter()
        .find(|option| option.key == key)
}

fn default_reply_keyboard_item(
    option: &TelegramReplyKeyboardOption,
) -> TelegramReplyKeyboardItemPreference {
    TelegramReplyKeyboardItemPreference {
        key: option.key.to_string(),
        callback_key: option.callback_key.to_string(),
        label: option.label.to_string(),
        enabled: option.default_enabled,
    }
}

fn ensure_object(value: &mut Value) -> Result<(), ApiError> {
    if value.is_object() {
        return Ok(());
    }
    if value.is_null() {
        *value = json!({});
        return Ok(());
    }
    Err(ApiError::internal(
        "Telegram UI settings are not an object.",
    ))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn parses_ui_preferences_with_clamped_page_sizes() {
        let preferences = parse_ui_preferences(&json!({
            "pagination": {
                "strategies": 40,
                "bot_trades": 0
            },
            "chart_theme": "light",
            "cleanup": {
                "enabled": true,
                "ai_prompts": true,
                "commands": false
            },
            "reply_keyboard": {
                "order": ["new_card", "settings", "strategies"],
                "enabled": {
                    "settings": false
                }
            },
            "time_zone": "utc",
            "language": "ru",
            "number_format": "compact_ru",
            "percent_formats": {
                "pnl": {
                    "style": "signed_comma",
                    "precision": "3"
                },
                "tiny": {
                    "precision": "auto"
                }
            },
            "units": {
                "currency": "dollar",
                "duration": "ru",
                "large_number": "ru",
                "position": "coins"
            },
            "icons": {
                "pair_selected": "🔹",
                "arrow_pair": "← →",
                "numeric_adjust": "← →",
                "level_weak": "⚠️"
            }
        }));

        assert_eq!(preferences.page_size(PAGE_STRATEGIES), 25);
        assert_eq!(preferences.page_size(PAGE_BOT_TRADES), 1);
        assert_eq!(preferences.page_size(PAGE_AI_HISTORY), 10);
        assert_eq!(preferences.chart_theme, TelegramChartTheme::Light);
        assert!(preferences.cleanup.enabled_for(CLEANUP_INPUT_VALUES));
        assert!(preferences.cleanup.enabled_for(CLEANUP_AI_PROMPTS));
        assert!(!preferences.cleanup.enabled_for(CLEANUP_COMMANDS));
        assert_eq!(
            preferences.reply_keyboard.rows(preferences.language),
            vec![
                vec![
                    "Новая карточка".to_string(),
                    "Стратегии".to_string(),
                    "Боты".to_string()
                ],
                vec!["График".to_string(), "Статистика".to_string()]
            ]
        );
        assert!(preferences
            .reply_keyboard
            .version_signature()
            .starts_with("new1.settings0.strat1"));
        assert_eq!(preferences.time_zone, TelegramTimeZoneMode::Utc);
        assert_eq!(preferences.language, TelegramLanguage::Russian);
        assert_eq!(preferences.number_format, TelegramNumberFormat::CompactRu);
        let pnl_percent = preferences
            .percent_formats
            .get(PERCENT_PNL)
            .expect("pnl percent format");
        assert_eq!(pnl_percent.style, TelegramPercentStyle::SignedComma);
        assert_eq!(pnl_percent.precision, TelegramPercentPrecision::Digits(3));
        assert_eq!(preferences.units.currency, TelegramCurrencyUnit::Dollar);
        assert_eq!(preferences.units.duration, TelegramDurationUnit::Russian);
        assert_eq!(
            preferences.units.large_number,
            TelegramLargeNumberUnit::Russian
        );
        assert_eq!(preferences.units.position, TelegramPositionUnit::Coins);
        assert_eq!(preferences.icons.icon(ICON_PAIR_SELECTED), "🔹");
        assert_eq!(preferences.icons.icon(ICON_ARROW_PAIR), "← →");
        assert_eq!(preferences.icons.icon(ICON_NUMERIC_ADJUST), "← →");
        assert_eq!(preferences.icons.icon(ICON_LEVEL_WEAK), "⚠️");
        assert_eq!(preferences.icons.icon(ICON_LEVEL_STRONG), "\u{1F7E2}");
    }
}
