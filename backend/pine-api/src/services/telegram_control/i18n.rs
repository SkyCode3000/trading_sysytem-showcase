use serde_json::Value;

use super::ui_preferences::TelegramLanguage;

const TELEGRAM_UI_KEY: &str = "telegram_ui";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TextKey {
    Ai,
    AiHistory,
    AiPrompts,
    AiRouting,
    Back,
    BotList,
    BotTrades,
    Bots,
    Card,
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
    Full,
    GroupSafety,
    InputValues,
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
    Speech,
    Stats,
    Strategies,
    StrategyList,
    StrategyScreens,
    Time,
    TimeUnits,
    Timeframes,
    TradingPairs,
    Units,
    Voice,
}

#[derive(Debug, Clone, Copy)]
struct TextEntry {
    en: &'static str,
    ru: &'static str,
}

impl TextKey {
    fn entry(self) -> TextEntry {
        match self {
            Self::Ai => TextEntry {
                en: "AI", ru: "ИИ"
            },
            Self::AiHistory => TextEntry {
                en: "AI history",
                ru: "История ИИ",
            },
            Self::AiPrompts => TextEntry {
                en: "AI prompts",
                ru: "Запросы ИИ",
            },
            Self::AiRouting => TextEntry {
                en: "AI routing",
                ru: "Маршрутизация ИИ",
            },
            Self::Back => TextEntry {
                en: "Back",
                ru: "Назад",
            },
            Self::BotList => TextEntry {
                en: "Bot list",
                ru: "Список ботов",
            },
            Self::BotTrades => TextEntry {
                en: "Bot trades",
                ru: "Сделки бота",
            },
            Self::Bots => TextEntry {
                en: "Bots",
                ru: "Боты",
            },
            Self::Card => TextEntry {
                en: "Card",
                ru: "Карточка",
            },
            Self::ChartTheme => TextEntry {
                en: "Chart theme",
                ru: "Тема графика",
            },
            Self::ChatCleanup => TextEntry {
                en: "Chat cleanup",
                ru: "Очистка чата",
            },
            Self::Cleanup => TextEntry {
                en: "Cleanup",
                ru: "Очистка",
            },
            Self::Compile => TextEntry {
                en: "Compile",
                ru: "Собрать",
            },
            Self::Confirm => TextEntry {
                en: "Confirm",
                ru: "Подтвердить",
            },
            Self::Default => TextEntry {
                en: "Default",
                ru: "По умолчанию",
            },
            Self::Dark => TextEntry {
                en: "Dark",
                ru: "Темная",
            },
            Self::DisplayMode => TextEntry {
                en: "Display mode",
                ru: "Режим отображения",
            },
            Self::English => TextEntry {
                en: "English",
                ru: "Английский",
            },
            Self::ExchangeTime => TextEntry {
                en: "Exchange time",
                ru: "Время биржи",
            },
            Self::Files => TextEntry {
                en: "Files",
                ru: "Файлы",
            },
            Self::Full => TextEntry {
                en: "Full",
                ru: "Полный",
            },
            Self::GroupSafety => TextEntry {
                en: "Group safety",
                ru: "Безопасность групп",
            },
            Self::InputValues => TextEntry {
                en: "Input values",
                ru: "Ввод значений",
            },
            Self::Keyboard => TextEntry {
                en: "Keyboard",
                ru: "Клавиатура",
            },
            Self::Language => TextEntry {
                en: "Language",
                ru: "Язык",
            },
            Self::LargeNumbers => TextEntry {
                en: "Large numbers",
                ru: "Большие числа",
            },
            Self::Light => TextEntry {
                en: "Light",
                ru: "Светлая",
            },
            Self::LocalTime => TextEntry {
                en: "Local time",
                ru: "Местное время",
            },
            Self::Market => TextEntry {
                en: "Market",
                ru: "Рынок",
            },
            Self::Messages => TextEntry {
                en: "Messages",
                ru: "Сообщения",
            },
            Self::Money => TextEntry {
                en: "Money",
                ru: "Деньги",
            },
            Self::NewCard => TextEntry {
                en: "New Card",
                ru: "Новая карточка",
            },
            Self::Notifications => TextEntry {
                en: "Notifications",
                ru: "Уведомления",
            },
            Self::NumberFormat => TextEntry {
                en: "Number format",
                ru: "Формат чисел",
            },
            Self::Numbers => TextEntry {
                en: "Numbers",
                ru: "Числа",
            },
            Self::Off => TextEntry {
                en: "Off",
                ru: "Выкл",
            },
            Self::On => TextEntry {
                en: "On",
                ru: "Вкл",
            },
            Self::Pagination => TextEntry {
                en: "Pagination",
                ru: "Пагинация",
            },
            Self::Percent => TextEntry {
                en: "Percent",
                ru: "Проценты",
            },
            Self::PercentFormat => TextEntry {
                en: "Percent format",
                ru: "Формат процентов",
            },
            Self::PositionUnits => TextEntry {
                en: "Position units",
                ru: "Единицы позиции",
            },
            Self::Russian => TextEntry {
                en: "Russian",
                ru: "Русский",
            },
            Self::Settings => TextEntry {
                en: "Settings",
                ru: "Настройки",
            },
            Self::Short => TextEntry {
                en: "Short",
                ru: "Короткий",
            },
            Self::Smart => TextEntry {
                en: "Smart",
                ru: "Умный",
            },
            Self::Speech => TextEntry {
                en: "Speech",
                ru: "Речь",
            },
            Self::Stats => TextEntry {
                en: "Stats",
                ru: "Статистика",
            },
            Self::Strategies => TextEntry {
                en: "Strategies",
                ru: "Стратегии",
            },
            Self::StrategyList => TextEntry {
                en: "Strategy list",
                ru: "Список стратегий",
            },
            Self::StrategyScreens => TextEntry {
                en: "Strategy",
                ru: "Экраны стратегий",
            },
            Self::Time => TextEntry {
                en: "Time",
                ru: "Время",
            },
            Self::TimeUnits => TextEntry {
                en: "Time units",
                ru: "Единицы времени",
            },
            Self::Timeframes => TextEntry {
                en: "Timeframes",
                ru: "Таймфреймы",
            },
            Self::TradingPairs => TextEntry {
                en: "Trading pairs",
                ru: "Торговые пары",
            },
            Self::Units => TextEntry {
                en: "Units",
                ru: "Единицы",
            },
            Self::Voice => TextEntry {
                en: "Voice",
                ru: "Голос",
            },
        }
    }
}

pub(crate) fn t(language: TelegramLanguage, key: TextKey) -> &'static str {
    let entry = key.entry();
    match language {
        TelegramLanguage::English => entry.en,
        TelegramLanguage::Russian => entry.ru,
    }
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
        "strategies" => t(language, TextKey::Strategies).to_string(),
        "bots" => t(language, TextKey::Bots).to_string(),
        "market" => t(language, TextKey::Market).to_string(),
        "stats" => t(language, TextKey::Stats).to_string(),
        "settings" => t(language, TextKey::Settings).to_string(),
        "new_card" => t(language, TextKey::NewCard).to_string(),
        _ => fallback.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn reads_language_from_nested_telegram_ui_payload() {
        let params = json!({ "telegram_ui": { "language": "ru" } });

        assert_eq!(language_from_params(&params), TelegramLanguage::Russian);
    }

    #[test]
    fn localizes_common_reply_keyboard_labels() {
        assert_eq!(
            reply_keyboard_label(TelegramLanguage::Russian, "settings", "Settings"),
            "Настройки"
        );
    }
}
