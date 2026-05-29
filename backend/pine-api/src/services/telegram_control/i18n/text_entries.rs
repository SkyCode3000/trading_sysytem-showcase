use super::TextKey;

#[derive(Debug, Clone, Copy)]
pub(super) struct TextEntry {
    pub(super) en: &'static str,
    pub(super) ru: &'static str,
}

impl TextKey {
    pub(super) fn entry(self) -> TextEntry {
        match self {
            Self::Ai => TextEntry {
                en: "AI",
                ru: "РР",
            },
            Self::AiHistory => TextEntry {
                en: "AI history",
                ru: "РСЃС‚РѕСЂРёСЏ РР",
            },
            Self::AiPrompts => TextEntry {
                en: "AI prompts",
                ru: "Р—Р°РїСЂРѕСЃС‹ РР",
            },
            Self::AiRouting => TextEntry {
                en: "AI routing",
                ru: "РњР°СЂС€СЂСѓС‚РёР·Р°С†РёСЏ РР",
            },
            Self::Back => TextEntry {
                en: "Back",
                ru: "РќР°Р·Р°Рґ",
            },
            Self::BotList => TextEntry {
                en: "Bot list",
                ru: "РЎРїРёСЃРѕРє Р±РѕС‚РѕРІ",
            },
            Self::BotTrades => TextEntry {
                en: "Bot trades",
                ru: "РЎРґРµР»РєРё Р±РѕС‚Р°",
            },
            Self::Bots => TextEntry {
                en: "Bots",
                ru: "Р‘РѕС‚С‹",
            },
            Self::Card => TextEntry {
                en: "Card",
                ru: "РљР°СЂС‚РѕС‡РєР°",
            },
            Self::Chart => TextEntry {
                en: "Chart",
                ru: "Р“СЂР°С„РёРє",
            },
            Self::ChartTheme => TextEntry {
                en: "Chart theme",
                ru: "РўРµРјР° РіСЂР°С„РёРєР°",
            },
            Self::ChatCleanup => TextEntry {
                en: "Chat cleanup",
                ru: "РћС‡РёСЃС‚РєР° С‡Р°С‚Р°",
            },
            Self::Cleanup => TextEntry {
                en: "Cleanup",
                ru: "РћС‡РёСЃС‚РєР°",
            },
            Self::Compile => TextEntry {
                en: "Compile",
                ru: "РЎРѕР±СЂР°С‚СЊ",
            },
            Self::Confirm => TextEntry {
                en: "Confirm",
                ru: "РџРѕРґС‚РІРµСЂРґРёС‚СЊ",
            },
            Self::Default => TextEntry {
                en: "Default",
                ru: "РџРѕ СѓРјРѕР»С‡Р°РЅРёСЋ",
            },
            Self::Dark => TextEntry {
                en: "Dark",
                ru: "РўРµРјРЅР°СЏ",
            },
            Self::DisplayMode => TextEntry {
                en: "Display mode",
                ru: "Р РµР¶РёРј РѕС‚РѕР±СЂР°Р¶РµРЅРёСЏ",
            },
            Self::English => TextEntry {
                en: "English",
                ru: "РђРЅРіР»РёР№СЃРєРёР№",
            },
            Self::ExchangeTime => TextEntry {
                en: "Exchange time",
                ru: "Р’СЂРµРјСЏ Р±РёСЂР¶Рё",
            },
            Self::Files => TextEntry {
                en: "Files",
                ru: "Р¤Р°Р№Р»С‹",
            },
            Self::FlowIcons => TextEntry {
                en: "Flow icons",
                ru: "РРєРѕРЅРєРё РґРµР№СЃС‚РІРёР№",
            },
            Self::Automation => TextEntry {
                en: "Automation",
                ru: "РђРІС‚РѕРјР°С‚РёР·Р°С†РёСЏ",
            },
            Self::Formats => TextEntry {
                en: "Formats",
                ru: "Р¤РѕСЂРјР°С‚С‹",
            },
            Self::Full => TextEntry {
                en: "Full",
                ru: "РџРѕР»РЅС‹Р№",
            },
            Self::Good => TextEntry {
                en: "Good",
                ru: "РҐРѕСЂРѕС€Рѕ",
            },
            Self::GroupSafety => TextEntry {
                en: "Group safety",
                ru: "Р‘РµР·РѕРїР°СЃРЅРѕСЃС‚СЊ РіСЂСѓРїРї",
            },
            Self::IconNavigationCheck => TextEntry {
                en: "Navigation check",
                ru: "Р“Р°Р»РѕС‡РєР° РІРєР»Р°РґРєРё",
            },
            Self::IconOptionCheck => TextEntry {
                en: "Option check",
                ru: "Р“Р°Р»РѕС‡РєР° РїСѓРЅРєС‚Р°",
            },
            Self::IconPairCheck => TextEntry {
                en: "Pair check",
                ru: "Р“Р°Р»РѕС‡РєР° РїР°СЂС‹",
            },
            Self::IconTimeframeCheck => TextEntry {
                en: "Timeframe check",
                ru: "Р“Р°Р»РѕС‡РєР° С‚Р°Р№РјС„СЂРµР№РјР°",
            },
            Self::IconArrowPair => TextEntry {
                en: "Arrow pair",
                ru: "РџР°СЂР° СЃС‚СЂРµР»РѕРє",
            },
            Self::Icons => TextEntry {
                en: "Icons",
                ru: "РРєРѕРЅРєРё",
            },
            Self::InputValues => TextEntry {
                en: "Input values",
                ru: "Р’РІРѕРґ Р·РЅР°С‡РµРЅРёР№",
            },
            Self::Interface => TextEntry {
                en: "Interface",
                ru: "РРЅС‚РµСЂС„РµР№СЃ",
            },
            Self::Keyboard => TextEntry {
                en: "Keyboard",
                ru: "РљР»Р°РІРёР°С‚СѓСЂР°",
            },
            Self::Language => TextEntry {
                en: "Language",
                ru: "РЇР·С‹Рє",
            },
            Self::LargeNumbers => TextEntry {
                en: "Large numbers",
                ru: "Р‘РѕР»СЊС€РёРµ С‡РёСЃР»Р°",
            },
            Self::Light => TextEntry {
                en: "Light",
                ru: "РЎРІРµС‚Р»Р°СЏ",
            },
            Self::LocalTime => TextEntry {
                en: "Local time",
                ru: "РњРµСЃС‚РЅРѕРµ РІСЂРµРјСЏ",
            },
            Self::Market => TextEntry {
                en: "Market",
                ru: "Р С‹РЅРѕРє",
            },
            Self::Messages => TextEntry {
                en: "Messages",
                ru: "РЎРѕРѕР±С‰РµРЅРёСЏ",
            },
            Self::Money => TextEntry {
                en: "Money",
                ru: "Р”РµРЅСЊРіРё",
            },
            Self::NewCard => TextEntry {
                en: "New Card",
                ru: "РќРѕРІР°СЏ РєР°СЂС‚РѕС‡РєР°",
            },
            Self::Notifications => TextEntry {
                en: "Notifications",
                ru: "РЈРІРµРґРѕРјР»РµРЅРёСЏ",
            },
            Self::NumberFormat => TextEntry {
                en: "Number format",
                ru: "Р¤РѕСЂРјР°С‚ С‡РёСЃРµР»",
            },
            Self::Numbers => TextEntry {
                en: "Numbers",
                ru: "Р§РёСЃР»Р°",
            },
            Self::Off => TextEntry {
                en: "Off",
                ru: "Р’С‹РєР»",
            },
            Self::On => TextEntry {
                en: "On",
                ru: "Р’РєР»",
            },
            Self::Pagination => TextEntry {
                en: "Pagination",
                ru: "РџР°РіРёРЅР°С†РёСЏ",
            },
            Self::Percent => TextEntry {
                en: "Percent",
                ru: "РџСЂРѕС†РµРЅС‚С‹",
            },
            Self::PercentFormat => TextEntry {
                en: "Percent format",
                ru: "Р¤РѕСЂРјР°С‚ РїСЂРѕС†РµРЅС‚РѕРІ",
            },
            Self::PositionUnits => TextEntry {
                en: "Position units",
                ru: "Р•РґРёРЅРёС†С‹ РїРѕР·РёС†РёРё",
            },
            Self::Russian => TextEntry {
                en: "Russian",
                ru: "Р СѓСЃСЃРєРёР№",
            },
            Self::Settings => TextEntry {
                en: "Settings",
                ru: "РќР°СЃС‚СЂРѕР№РєРё",
            },
            Self::Short => TextEntry {
                en: "Short",
                ru: "РљРѕСЂРѕС‚РєРёР№",
            },
            Self::Smart => TextEntry {
                en: "Smart",
                ru: "РЈРјРЅС‹Р№",
            },
            Self::Stopped => TextEntry {
                en: "Stopped",
                ru: "РћСЃС‚Р°РЅРѕРІР»РµРЅ",
            },
            Self::Strong => TextEntry {
                en: "Strong",
                ru: "РЎРёР»СЊРЅРѕ",
            },
            Self::Speech => TextEntry {
                en: "Speech",
                ru: "Р РµС‡СЊ",
            },
            Self::Stats => TextEntry {
                en: "Stats",
                ru: "РЎС‚Р°С‚РёСЃС‚РёРєР°",
            },
            Self::Strategies => TextEntry {
                en: "Strategies",
                ru: "РЎС‚СЂР°С‚РµРіРёРё",
            },
            Self::StrategyList => TextEntry {
                en: "Strategy list",
                ru: "РЎРїРёСЃРѕРє СЃС‚СЂР°С‚РµРіРёР№",
            },
            Self::StrategyScreens => TextEntry {
                en: "Strategy",
                ru: "Р­РєСЂР°РЅС‹ СЃС‚СЂР°С‚РµРіРёР№",
            },
            Self::StatusIcons => TextEntry {
                en: "Status icons",
                ru: "РРєРѕРЅРєРё СЃС‚Р°С‚СѓСЃР°",
            },
            Self::Time => TextEntry {
                en: "Time",
                ru: "Р’СЂРµРјСЏ",
            },
            Self::TimeUnits => TextEntry {
                en: "Time units",
                ru: "Р•РґРёРЅРёС†С‹ РІСЂРµРјРµРЅРё",
            },
            Self::Timeframes => TextEntry {
                en: "Timeframes",
                ru: "РўР°Р№РјС„СЂРµР№РјС‹",
            },
            Self::TradingPairs => TextEntry {
                en: "Trading pairs",
                ru: "РўРѕСЂРіРѕРІС‹Рµ РїР°СЂС‹",
            },
            Self::Units => TextEntry {
                en: "Units",
                ru: "Р•РґРёРЅРёС†С‹",
            },
            Self::Voice => TextEntry {
                en: "Voice",
                ru: "Р“РѕР»РѕСЃ",
            },
            Self::Weak => TextEntry {
                en: "Weak",
                ru: "РЎР»Р°Р±Рѕ",
            },
        }
    }
}
