use std::cmp::Reverse;

use serde_json::Value;

use crate::delivery::DeliveryButton;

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
            Self::Chart => TextEntry {
                en: "Chart",
                ru: "График",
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
        "market" => t(language, TextKey::Chart).to_string(),
        "stats" => t(language, TextKey::Stats).to_string(),
        "settings" => t(language, TextKey::Settings).to_string(),
        "new_card" => t(language, TextKey::NewCard).to_string(),
        _ => fallback.to_string(),
    }
}

#[derive(Debug, Clone, Copy)]
struct PhraseEntry {
    en: &'static str,
    ru: &'static str,
}

const RU_PHRASES: &[PhraseEntry] = &[
    PhraseEntry {
        en: "Telegram Control",
        ru: "Telegram Control",
    },
    PhraseEntry {
        en: "Control keyboard ready.",
        ru: "Клавиатура управления готова.",
    },
    PhraseEntry {
        en: "Keyboard updated.",
        ru: "Клавиатура обновлена.",
    },
    PhraseEntry {
        en: "Use the buttons below for the main flow.",
        ru: "Используйте кнопки ниже для основных действий.",
    },
    PhraseEntry {
        en: "Command reference is available in /help.",
        ru: "Справка по командам доступна в /help.",
    },
    PhraseEntry {
        en: "No bots found.",
        ru: "Боты не найдены.",
    },
    PhraseEntry {
        en: "No strategies found.",
        ru: "Стратегии не найдены.",
    },
    PhraseEntry {
        en: "No bot fills recorded yet.",
        ru: "Исполнений по боту пока нет.",
    },
    PhraseEntry {
        en: "No closed trades are available for this backtest.",
        ru: "Закрытых сделок для этого бэктеста пока нет.",
    },
    PhraseEntry {
        en: "No closed trades are available for analysis.",
        ru: "Закрытых сделок для анализа пока нет.",
    },
    PhraseEntry {
        en: "Open a bot from the buttons below.",
        ru: "Откройте бота кнопкой ниже.",
    },
    PhraseEntry {
        en: "Open a strategy from the buttons below.",
        ru: "Откройте стратегию кнопкой ниже.",
    },
    PhraseEntry {
        en: "Send one pair to add, for example: BTCUSDT",
        ru: "Отправьте одну пару, например: BTCUSDT",
    },
    PhraseEntry {
        en: "Send a non-empty pair, for example: BTCUSDT",
        ru: "Отправьте непустую пару, например: BTCUSDT",
    },
    PhraseEntry {
        en: "Send the exact value for this parameter.",
        ru: "Отправьте точное значение для этого параметра.",
    },
    PhraseEntry {
        en: "Send a Pine Script text chunk.",
        ru: "Отправьте фрагмент текста Pine Script.",
    },
    PhraseEntry {
        en: "Send a text file with Pine Script.",
        ru: "Отправьте текстовый файл с Pine Script.",
    },
    PhraseEntry {
        en: "Input canceled.",
        ru: "Ввод отменен.",
    },
    PhraseEntry {
        en: "Command needs a strategy script_id.",
        ru: "Команде нужен идентификатор стратегии.",
    },
    PhraseEntry {
        en: "Unknown Telegram command",
        ru: "Неизвестная команда Telegram",
    },
    PhraseEntry {
        en: "Use /help for available commands.",
        ru: "Доступные команды можно посмотреть через /help.",
    },
    PhraseEntry {
        en: "This Telegram Control command group is disabled for this workspace.",
        ru: "Эта группа команд Telegram Control выключена для рабочего пространства.",
    },
    PhraseEntry {
        en: "Group chats are read-only for Telegram Control.",
        ru: "В групповых чатах Telegram Control работает только на чтение.",
    },
    PhraseEntry {
        en: "Use a private linked chat for write actions.",
        ru: "Для действий с изменениями используйте привязанный личный чат.",
    },
    PhraseEntry {
        en: "Strategy visuals are unavailable",
        ru: "Визуализация стратегии недоступна",
    },
    PhraseEntry {
        en: "Market fallback failed",
        ru: "Резервный рыночный график не построился",
    },
    PhraseEntry {
        en: "No OHLCV bars were returned for this market.",
        ru: "По этому рынку не пришли свечи OHLCV.",
    },
    PhraseEntry {
        en: "Market quote",
        ru: "Котировка",
    },
    PhraseEntry {
        en: "Market price",
        ru: "Цена рынка",
    },
    PhraseEntry {
        en: "Market candles",
        ru: "Рыночные свечи",
    },
    PhraseEntry {
        en: "Market chart",
        ru: "График",
    },
    PhraseEntry {
        en: "Market digest",
        ru: "Обзор рынка",
    },
    PhraseEntry {
        en: "Symbol search",
        ru: "Поиск пары",
    },
    PhraseEntry {
        en: "24h ticker",
        ru: "Тикер 24ч",
    },
    PhraseEntry {
        en: "Trading bots",
        ru: "Торговые боты",
    },
    PhraseEntry {
        en: "Recent strategies",
        ru: "Последние стратегии",
    },
    PhraseEntry {
        en: "Strategy chart",
        ru: "График стратегии",
    },
    PhraseEntry {
        en: "Strategy details",
        ru: "Детали стратегии",
    },
    PhraseEntry {
        en: "Strategy trades",
        ru: "Сделки стратегии",
    },
    PhraseEntry {
        en: "Strategy explain",
        ru: "Объяснение стратегии",
    },
    PhraseEntry {
        en: "Market settings",
        ru: "Настройки рынка",
    },
    PhraseEntry {
        en: "Display mode",
        ru: "Режим отображения",
    },
    PhraseEntry {
        en: "Chat cleanup",
        ru: "Очистка чата",
    },
    PhraseEntry {
        en: "Chart theme",
        ru: "Тема графика",
    },
    PhraseEntry {
        en: "Number format",
        ru: "Формат чисел",
    },
    PhraseEntry {
        en: "Percent format",
        ru: "Формат процентов",
    },
    PhraseEntry {
        en: "Trading pairs",
        ru: "Торговые пары",
    },
    PhraseEntry {
        en: "Timeframes",
        ru: "Таймфреймы",
    },
    PhraseEntry {
        en: "AI preferences",
        ru: "ИИ",
    },
    PhraseEntry {
        en: "AI history",
        ru: "История ИИ",
    },
    PhraseEntry {
        en: "AI prompts",
        ru: "Запросы ИИ",
    },
    PhraseEntry {
        en: "AI routing",
        ru: "Маршрутизация ИИ",
    },
    PhraseEntry {
        en: "Input values",
        ru: "Ввод значений",
    },
    PhraseEntry {
        en: "Group safety",
        ru: "Безопасность групп",
    },
    PhraseEntry {
        en: "Large numbers",
        ru: "Большие числа",
    },
    PhraseEntry {
        en: "Position units",
        ru: "Единицы позиции",
    },
    PhraseEntry {
        en: "Time units",
        ru: "Единицы времени",
    },
    PhraseEntry {
        en: "Local time",
        ru: "Местное время",
    },
    PhraseEntry {
        en: "Exchange time",
        ru: "Время биржи",
    },
    PhraseEntry {
        en: "Create new bot",
        ru: "Создать бота",
    },
    PhraseEntry {
        en: "Start Bot",
        ru: "Запустить бота",
    },
    PhraseEntry {
        en: "Stop Bot",
        ru: "Остановить бота",
    },
    PhraseEntry {
        en: "Create Bot",
        ru: "Создать бота",
    },
    PhraseEntry {
        en: "Import text",
        ru: "Импорт текстом",
    },
    PhraseEntry {
        en: "Import file",
        ru: "Импорт файлом",
    },
    PhraseEntry {
        en: "Scan status",
        ru: "Статус скана",
    },
    PhraseEntry {
        en: "Run status",
        ru: "Статус запуска",
    },
    PhraseEntry {
        en: "Latest run",
        ru: "Последний запуск",
    },
    PhraseEntry {
        en: "Best candidate",
        ru: "Лучший кандидат",
    },
    PhraseEntry {
        en: "Linked bots",
        ru: "Связанные боты",
    },
    PhraseEntry {
        en: "Next useful actions",
        ru: "Следующие полезные действия",
    },
    PhraseEntry {
        en: "Portfolio risk",
        ru: "Риск портфеля",
    },
    PhraseEntry {
        en: "Workspace stats",
        ru: "Статистика рабочей области",
    },
    PhraseEntry {
        en: "Risk and efficiency",
        ru: "Риск и эффективность",
    },
    PhraseEntry {
        en: "Trades analysis",
        ru: "Анализ сделок",
    },
    PhraseEntry {
        en: "Performance",
        ru: "Результативность",
    },
    PhraseEntry {
        en: "Session",
        ru: "Сессия",
    },
    PhraseEntry {
        en: "Settings",
        ru: "Настройки",
    },
    PhraseEntry {
        en: "Strategies",
        ru: "Стратегии",
    },
    PhraseEntry {
        en: "Strategy",
        ru: "Стратегия",
    },
    PhraseEntry {
        en: "Bots",
        ru: "Боты",
    },
    PhraseEntry {
        en: "Bot",
        ru: "Бот",
    },
    PhraseEntry {
        en: "Market",
        ru: "Рынок",
    },
    PhraseEntry {
        en: "Stats",
        ru: "Статистика",
    },
    PhraseEntry {
        en: "Chart",
        ru: "График",
    },
    PhraseEntry {
        en: "Details",
        ru: "Детали",
    },
    PhraseEntry {
        en: "Trades",
        ru: "Сделки",
    },
    PhraseEntry {
        en: "Params",
        ru: "Парам.",
    },
    PhraseEntry {
        en: "Parameters",
        ru: "Параметры",
    },
    PhraseEntry {
        en: "Status",
        ru: "Статус",
    },
    PhraseEntry {
        en: "Fill",
        ru: "Сделки",
    },
    PhraseEntry {
        en: "Fills",
        ru: "Исполнения",
    },
    PhraseEntry {
        en: "Refresh",
        ru: "Обновить",
    },
    PhraseEntry {
        en: "Back",
        ru: "Назад",
    },
    PhraseEntry {
        en: "Prev",
        ru: "Назад",
    },
    PhraseEntry {
        en: "Next",
        ru: "Далее",
    },
    PhraseEntry {
        en: "Run",
        ru: "Запустить",
    },
    PhraseEntry {
        en: "Confirm",
        ru: "Подтвердить",
    },
    PhraseEntry {
        en: "Cancel",
        ru: "Отмена",
    },
    PhraseEntry {
        en: "Compile",
        ru: "Собрать",
    },
    PhraseEntry {
        en: "Optimizer",
        ru: "Оптимизатор",
    },
    PhraseEntry {
        en: "Overview",
        ru: "Обзор",
    },
    PhraseEntry {
        en: "Risk",
        ru: "Риск",
    },
    PhraseEntry {
        en: "Voice",
        ru: "Голос",
    },
    PhraseEntry {
        en: "Speech",
        ru: "Речь",
    },
    PhraseEntry {
        en: "Keyboard",
        ru: "Клавиатура",
    },
    PhraseEntry {
        en: "Language",
        ru: "Язык",
    },
    PhraseEntry {
        en: "Notifications",
        ru: "Уведомления",
    },
    PhraseEntry {
        en: "Pagination",
        ru: "Пагинация",
    },
    PhraseEntry {
        en: "Cleanup",
        ru: "Очистка",
    },
    PhraseEntry {
        en: "Numbers",
        ru: "Числа",
    },
    PhraseEntry {
        en: "Units",
        ru: "Единицы",
    },
    PhraseEntry {
        en: "Files",
        ru: "Файлы",
    },
    PhraseEntry {
        en: "Money",
        ru: "Деньги",
    },
    PhraseEntry {
        en: "Default",
        ru: "По умолчанию",
    },
    PhraseEntry {
        en: "Card",
        ru: "Карточка",
    },
    PhraseEntry {
        en: "Messages",
        ru: "Сообщения",
    },
    PhraseEntry {
        en: "Smart",
        ru: "Умный",
    },
    PhraseEntry {
        en: "Dark",
        ru: "Темная",
    },
    PhraseEntry {
        en: "Light",
        ru: "Светлая",
    },
    PhraseEntry {
        en: "English",
        ru: "Английский",
    },
    PhraseEntry {
        en: "Russian",
        ru: "Русский",
    },
    PhraseEntry {
        en: "On",
        ru: "Вкл",
    },
    PhraseEntry {
        en: "Off",
        ru: "Выкл",
    },
    PhraseEntry {
        en: "Ready",
        ru: "Готово",
    },
    PhraseEntry {
        en: "Not ready",
        ru: "Не готово",
    },
    PhraseEntry {
        en: "Read-only",
        ru: "Только чтение",
    },
    PhraseEntry {
        en: "This chat",
        ru: "Этот чат",
    },
    PhraseEntry {
        en: "Other chat",
        ru: "Другой чат",
    },
    PhraseEntry {
        en: "Use this chat",
        ru: "Использовать этот чат",
    },
    PhraseEntry {
        en: "No bot",
        ru: "Нет бота",
    },
    PhraseEntry {
        en: "Full",
        ru: "Полный",
    },
    PhraseEntry {
        en: "Short",
        ru: "Короткий",
    },
    PhraseEntry {
        en: "Compact RU",
        ru: "Компактный RU",
    },
    PhraseEntry {
        en: "Min",
        ru: "Мин",
    },
    PhraseEntry {
        en: "Max",
        ru: "Макс",
    },
    PhraseEntry {
        en: "Exchange",
        ru: "Биржа",
    },
    PhraseEntry {
        en: "Price",
        ru: "Цена",
    },
    PhraseEntry {
        en: "Move",
        ru: "Движение",
    },
    PhraseEntry {
        en: "Trend",
        ru: "Тренд",
    },
    PhraseEntry {
        en: "Bid/ask",
        ru: "Бид/аск",
    },
    PhraseEntry {
        en: "Spread",
        ru: "Спред",
    },
    PhraseEntry {
        en: "Volume",
        ru: "Объем",
    },
    PhraseEntry {
        en: "Volatility",
        ru: "Волатильность",
    },
    PhraseEntry {
        en: "Fetched",
        ru: "Обновлено",
    },
    PhraseEntry {
        en: "Last",
        ru: "Последняя",
    },
    PhraseEntry {
        en: "Open",
        ru: "Открытие",
    },
    PhraseEntry {
        en: "High",
        ru: "Макс.",
    },
    PhraseEntry {
        en: "Low",
        ru: "Мин.",
    },
    PhraseEntry {
        en: "Range",
        ru: "Диапазон",
    },
    PhraseEntry {
        en: "Source",
        ru: "Источник",
    },
    PhraseEntry {
        en: "Freshness",
        ru: "Свежесть",
    },
    PhraseEntry {
        en: "Runtime",
        ru: "Работа",
    },
    PhraseEntry {
        en: "Net",
        ru: "Итог",
    },
    PhraseEntry {
        en: "Position",
        ru: "Позиция",
    },
    PhraseEntry {
        en: "Realized",
        ru: "Реализ.",
    },
    PhraseEntry {
        en: "Unrealized",
        ru: "Нереализ.",
    },
    PhraseEntry {
        en: "Avg",
        ru: "Средняя",
    },
    PhraseEntry {
        en: "Execution",
        ru: "Исполнение",
    },
    PhraseEntry {
        en: "Orders",
        ru: "Ордера",
    },
    PhraseEntry {
        en: "Fees",
        ru: "Комиссии",
    },
    PhraseEntry {
        en: "Bars",
        ru: "Свечи",
    },
    PhraseEntry {
        en: "Query",
        ru: "Запрос",
    },
    PhraseEntry {
        en: "Matches",
        ru: "Совпадения",
    },
    PhraseEntry {
        en: "Sources",
        ru: "Источники",
    },
    PhraseEntry {
        en: "current",
        ru: "актуально",
    },
    PhraseEntry {
        en: "degraded",
        ru: "устарело",
    },
    PhraseEntry {
        en: "unknown",
        ru: "неизвестно",
    },
    PhraseEntry {
        en: "running",
        ru: "запущен",
    },
    PhraseEntry {
        en: "stopped",
        ru: "остановлен",
    },
    PhraseEntry {
        en: "starting",
        ru: "запускается",
    },
    PhraseEntry {
        en: "stopping",
        ru: "останавливается",
    },
];

pub(crate) fn translate_text(language: TelegramLanguage, text: &str) -> String {
    if language == TelegramLanguage::English {
        return text.to_string();
    }
    let mut output = text.to_string();
    let mut order = (0..RU_PHRASES.len()).collect::<Vec<_>>();
    order.sort_by_key(|index| Reverse(RU_PHRASES[*index].en.len()));
    for index in order {
        let entry = RU_PHRASES[index];
        output = replace_phrase(&output, entry.en, entry.ru);
    }
    output
}

pub(crate) fn translate_buttons(
    language: TelegramLanguage,
    buttons: &[DeliveryButton],
) -> Vec<DeliveryButton> {
    if language == TelegramLanguage::English {
        return buttons.to_vec();
    }
    buttons
        .iter()
        .map(|button| DeliveryButton {
            label: translate_button_label(language, &button.label),
            url: button.url.clone(),
            callback_data: button.callback_data.clone(),
        })
        .collect()
}

fn translate_button_label(language: TelegramLanguage, label: &str) -> String {
    let mut translated = translate_text(language, label);
    if let Some(rest) = translated.strip_prefix("\u{2713} ") {
        translated = format!("\u{2713} {rest}");
    }
    translated
}

fn replace_phrase(text: &str, needle: &str, replacement: &str) -> String {
    if needle.is_empty() || !text.contains(needle) {
        return text.to_string();
    }
    let mut result = String::with_capacity(text.len());
    let mut last = 0;
    for (index, _) in text.match_indices(needle) {
        let end = index + needle.len();
        if is_phrase_boundary(text, index, end) {
            result.push_str(&text[last..index]);
            result.push_str(replacement);
            last = end;
        }
    }
    if last == 0 {
        return text.to_string();
    }
    result.push_str(&text[last..]);
    result
}

fn is_phrase_boundary(text: &str, start: usize, end: usize) -> bool {
    let before = text[..start].chars().next_back();
    let after = text[end..].chars().next();
    !before.is_some_and(is_boundary_word_char) && !after.is_some_and(is_boundary_word_char)
}

fn is_boundary_word_char(value: char) -> bool {
    value.is_ascii_alphanumeric() || matches!(value, '_' | '/')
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

    #[test]
    fn translates_common_telegram_text_without_mid_word_replacements() {
        let translated = translate_text(
            TelegramLanguage::Russian,
            "Market chart\n\nBTCUSDT / 1h\nOne Entry Per Chart Candle Off\nPrice: 1.2",
        );

        assert!(translated.contains("График"));
        assert!(translated.contains("One Entry Per"));
        assert!(translated.contains("Выкл"));
        assert!(translated.contains("Цена"));
    }

    #[test]
    fn translates_inline_buttons() {
        let buttons = vec![DeliveryButton::callback(
            "Refresh",
            "tgctl:mchart:BTCUSDT:1h",
        )];
        let translated = translate_buttons(TelegramLanguage::Russian, &buttons);

        assert_eq!(translated[0].label, "Обновить");
        assert_eq!(
            translated[0].callback_data.as_deref(),
            Some("tgctl:mchart:BTCUSDT:1h")
        );
    }
}
