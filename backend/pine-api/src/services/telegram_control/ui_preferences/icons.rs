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
