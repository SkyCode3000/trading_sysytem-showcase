use serde_json::Value;

use super::ui_preferences::TelegramLanguage;

const TELEGRAM_UI_KEY: &str = "telegram_ui";

#[path = "i18n/phrases.rs"]
mod phrases;
#[path = "i18n/text_entries.rs"]
mod text_entries;

pub(crate) use phrases::{translate_buttons, translate_text};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TextKey {
    Ai,
    AiHistory,
    AiPrompts,
    AiRouting,
    About,
    Back,
    BotList,
    BotTrades,
    Bots,
    Card,
    Chart,
    ChartTheme,
    ChatCleanup,
    Cleanup,
    Compile,
    Confirm,
    Default,
    DisplayMode,
    Dark,
    English,
    ExchangeTime,
    Files,
    FlowIcons,
    Automation,
    Formats,
    Full,
    Good,
    GroupSafety,
    Hints,
    IconNavigationCheck,
    IconOptionCheck,
    IconPairCheck,
    IconTimeframeCheck,
    IconArrowPair,
    Icons,
    InputValues,
    Interface,
    Keyboard,
    Language,
    LargeNumbers,
    Light,
    LocalTime,
    Market,
    Messages,
    Money,
    NewCard,
    Notifications,
    NumberFormat,
    Numbers,
    Off,
    On,
    Pagination,
    Percent,
    PercentFormat,
    PositionUnits,
    Russian,
    Settings,
    Short,
    Smart,
    Stopped,
    Strong,
    Speech,
    Stats,
    Strategies,
    StrategyList,
    StrategyScreens,
    StatusIcons,
    Time,
    TimeUnits,
    Timeframes,
    TradingPairs,
    Units,
    Voice,
    Weak,
}

pub(crate) fn t(language: TelegramLanguage, key: TextKey) -> &'static str {
    let entry = key.entry();
    match language {
        TelegramLanguage::English => entry.en,
        TelegramLanguage::Russian => entry.ru,
    }
}

pub(crate) fn phrase(language: TelegramLanguage, english: &'static str) -> &'static str {
    if language == TelegramLanguage::English {
        return english;
    }
    phrases::RU_PHRASES
        .iter()
        .find(|entry| entry.en == english)
        .map(|entry| entry.ru)
        .unwrap_or(english)
}

pub(crate) fn on_off(language: TelegramLanguage, value: bool) -> &'static str {
    if value {
        t(language, TextKey::On)
    } else {
        t(language, TextKey::Off)
    }
}

pub(crate) fn selected_label(language: TelegramLanguage, key: TextKey, selected: bool) -> String {
    let label = t(language, key);
    if selected {
        format!("\u{2713} {label}")
    } else {
        label.to_string()
    }
}

pub(crate) fn language_from_params(params: &Value) -> TelegramLanguage {
    params
        .get("language")
        .and_then(Value::as_str)
        .or_else(|| {
            params
                .pointer(&format!("/{TELEGRAM_UI_KEY}/language"))
                .and_then(Value::as_str)
        })
        .and_then(TelegramLanguage::parse)
        .unwrap_or(TelegramLanguage::English)
}

pub(crate) fn language_from_result(result: &Value) -> TelegramLanguage {
    result
        .pointer(&format!("/{TELEGRAM_UI_KEY}/language"))
        .and_then(Value::as_str)
        .and_then(TelegramLanguage::parse)
        .unwrap_or(TelegramLanguage::English)
}

pub(crate) fn reply_keyboard_label(
    language: TelegramLanguage,
    key: &str,
    fallback: &str,
) -> String {
    match key {
        "strategies" if fallback == "Strategies" => t(language, TextKey::Strategies).to_string(),
        "bots" if fallback == "Bots" => t(language, TextKey::Bots).to_string(),
        "market" if fallback == "Market" => t(language, TextKey::Chart).to_string(),
        "stats" if fallback == "Stats" => t(language, TextKey::Stats).to_string(),
        "settings" if fallback == "Settings" => t(language, TextKey::Settings).to_string(),
        "new_card" if fallback == "New Card" => t(language, TextKey::NewCard).to_string(),
        _ => fallback.to_string(),
    }
}

pub(crate) fn icon_option_label(language: TelegramLanguage, key: &str, fallback: &str) -> String {
    match key {
        "pair_selected" => t(language, TextKey::IconPairCheck).to_string(),
        "timeframe_selected" => t(language, TextKey::IconTimeframeCheck).to_string(),
        "navigation_selected" => t(language, TextKey::IconNavigationCheck).to_string(),
        "option_selected" => t(language, TextKey::IconOptionCheck).to_string(),
        "numeric_adjust" => phrase(language, "Numeric controls").to_string(),
        "arrow_pair" => t(language, TextKey::IconArrowPair).to_string(),
        "level_strong" => t(language, TextKey::Strong).to_string(),
        "level_good" => t(language, TextKey::Good).to_string(),
        "level_mixed" => phrase(language, "Mixed").to_string(),
        "level_weak" => t(language, TextKey::Weak).to_string(),
        "status_running" => phrase(language, "Running").to_string(),
        "status_pending" => phrase(language, "Pending").to_string(),
        "status_stopped" => t(language, TextKey::Stopped).to_string(),
        "status_error" => phrase(language, "Error").to_string(),
        "trade_buy" => phrase(language, "Buy").to_string(),
        "trade_sell" => phrase(language, "Sell").to_string(),
        _ => fallback.to_string(),
    }
}

pub(crate) fn icon_group_label(language: TelegramLanguage, key: &str, fallback: &str) -> String {
    match key {
        "checks" => phrase(language, "Checks").to_string(),
        "levels" => phrase(language, "Metric levels").to_string(),
        "status" => t(language, TextKey::StatusIcons).to_string(),
        "flow" => t(language, TextKey::FlowIcons).to_string(),
        "shapes" => phrase(language, "Shapes").to_string(),
        "arrows" => phrase(language, "Arrows").to_string(),
        _ => fallback.to_string(),
    }
}

#[cfg(test)]
#[path = "i18n/tests.rs"]
mod tests;
