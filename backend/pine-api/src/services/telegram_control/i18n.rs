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
    Automation,
    Formats,
    Full,
    GroupSafety,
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
            Self::Automation => TextEntry {
                en: "Automation",
                ru: "Автоматизация",
            },
            Self::Formats => TextEntry {
                en: "Formats",
                ru: "Форматы",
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
            Self::Interface => TextEntry {
                en: "Interface",
                ru: "Интерфейс",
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
        en: "Stratix Telegram Control",
        ru: "Stratix Telegram Control",
    },
    PhraseEntry {
        en: "AI workspace for strategy charts, market context, bots and operational control.",
        ru: "AI-рабочее пространство для графиков стратегий, рыночного контекста, ботов и операционного контроля.",
    },
    PhraseEntry {
        en: "Use the buttons below for the main flow. Command reference is available in /help.",
        ru: "Используйте кнопки ниже для основных действий. Справка по командам доступна в /help.",
    },
    PhraseEntry {
        en: "Core",
        ru: "Основное",
    },
    PhraseEntry {
        en: "Safety",
        ru: "Безопасность",
    },
    PhraseEntry {
        en: "/strategies [limit] [query] - saved strategies",
        ru: "/strategies [limit] [query] - сохраненные стратегии",
    },
    PhraseEntry {
        en: "/status <script_id> - strategy health and decision",
        ru: "/status <script_id> - состояние стратегии и решение",
    },
    PhraseEntry {
        en: "/chart <script_id> [symbol] [tf] - rendered strategy market chart",
        ru: "/chart <script_id> [symbol] [tf] - график рынка для стратегии",
    },
    PhraseEntry {
        en: "/params <script_id> - strategy parameters",
        ru: "/params <script_id> - параметры стратегии",
    },
    PhraseEntry {
        en: "/optimizer <script_id> - latest optimizer scope/result",
        ru: "/optimizer <script_id> - последний охват и результат оптимизатора",
    },
    PhraseEntry {
        en: "/explain <script_id> - concise strategy explanation",
        ru: "/explain <script_id> - короткое объяснение стратегии",
    },
    PhraseEntry {
        en: "/bots [limit] - trading bots",
        ru: "/bots [limit] - торговые боты",
    },
    PhraseEntry {
        en: "/stats - workspace summary",
        ru: "/stats - сводка рабочего пространства",
    },
    PhraseEntry {
        en: "/settings - Telegram display, chart and alert settings",
        ru: "/settings - настройки отображения, графика и уведомлений Telegram",
    },
    PhraseEntry {
        en: "/notifications - alert delivery settings",
        ru: "/notifications - настройки доставки уведомлений",
    },
    PhraseEntry {
        en: "/ai_settings - AI routing preferences",
        ru: "/ai_settings - настройки маршрутизации ИИ",
    },
    PhraseEntry {
        en: "/voice - voice command settings",
        ru: "/voice - настройки голосовых команд",
    },
    PhraseEntry {
        en: "/ai_history [limit] - recent Telegram AI requests",
        ru: "/ai_history [limit] - последние запросы Telegram AI",
    },
    PhraseEntry {
        en: "/price <symbol> - price, bid/ask, 24h change",
        ru: "/price <symbol> - цена, bid/ask и изменение за 24ч",
    },
    PhraseEntry {
        en: "/quote <symbol> - bid/ask and spread",
        ru: "/quote <symbol> - bid/ask и спред",
    },
    PhraseEntry {
        en: "/ticker <symbol> - 24h range, volume, volatility",
        ru: "/ticker <symbol> - диапазон, объем и волатильность за 24ч",
    },
    PhraseEntry {
        en: "/symbol_search <query> - find market symbols",
        ru: "/symbol_search <query> - найти рыночные пары",
    },
    PhraseEntry {
        en: "/scan_status <script_id> - optimizer/certification status",
        ru: "/scan_status <script_id> - статус оптимизатора и сертификации",
    },
    PhraseEntry {
        en: "/scan_run <script_id> - request optimizer scan",
        ru: "/scan_run <script_id> - запустить проверку оптимизатора",
    },
    PhraseEntry {
        en: "/bot_start <script_id> [bot_id] - request bot start",
        ru: "/bot_start <script_id> [bot_id] - запросить запуск бота",
    },
    PhraseEntry {
        en: "/bot_stop <script_id> [bot_id] - request bot stop",
        ru: "/bot_stop <script_id> [bot_id] - запросить остановку бота",
    },
    PhraseEntry {
        en: "/confirm <token> - execute confirmed action",
        ru: "/confirm <token> - выполнить подтвержденное действие",
    },
    PhraseEntry {
        en: "/clear or /new - clear chat context",
        ru: "/clear или /new - очистить контекст чата",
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
        en: "No strategies found. Import or create a strategy first.",
        ru: "Стратегии не найдены. Сначала импортируйте или создайте стратегию.",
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
        en: "Send at least one value separated by commas.",
        ru: "Отправьте хотя бы одно значение, разделяя значения запятыми.",
    },
    PhraseEntry {
        en: "Send another pair.",
        ru: "Отправьте другую пару.",
    },
    PhraseEntry {
        en: "Pair was not found.",
        ru: "Пара не найдена.",
    },
    PhraseEntry {
        en: "Pair not found.",
        ru: "Пара не найдена.",
    },
    PhraseEntry {
        en: "was not found",
        ru: "не найдена",
    },
    PhraseEntry {
        en: "This message was empty. Send Pine code, or press Compile when all parts are added.",
        ru: "Сообщение пустое. Отправьте Pine-код или нажмите «Собрать», когда добавите все части.",
    },
    PhraseEntry {
        en: "Added part. Current import has",
        ru: "Часть добавлена. В текущем импорте",
    },
    PhraseEntry {
        en: "lines",
        ru: "строк",
    },
    PhraseEntry {
        en: "Send another part or press Compile.",
        ru: "Отправьте следующую часть или нажмите «Собрать».",
    },
    PhraseEntry {
        en: "Send a text file with Pine strategy code. The extension can be anything; the content must be readable text.",
        ru: "Отправьте текстовый файл с Pine-кодом стратегии. Расширение может быть любым, главное чтобы содержимое читалось как текст.",
    },
    PhraseEntry {
        en: "Send a text file with Pine strategy code.",
        ru: "Отправьте текстовый файл с Pine-кодом стратегии.",
    },
    PhraseEntry {
        en: "I could not download this file from Telegram. Try sending it again.",
        ru: "Не удалось скачать файл из Telegram. Попробуйте отправить его ещё раз.",
    },
    PhraseEntry {
        en: "This file is too large for Telegram import. Send a smaller text file.",
        ru: "Файл слишком большой для импорта из Telegram. Отправьте текстовый файл поменьше.",
    },
    PhraseEntry {
        en: "This file is not readable as text. Send the Pine code as a plain text file.",
        ru: "Файл не читается как текст. Отправьте Pine-код обычным текстовым файлом.",
    },
    PhraseEntry {
        en: "The script is empty. Send Pine code first.",
        ru: "Скрипт пустой. Сначала отправьте Pine-код.",
    },
    PhraseEntry {
        en: "I could not compile this Pine script. Check that the copied code is complete, then try again.",
        ru: "Не удалось собрать Pine-скрипт. Проверьте, что код скопирован полностью, затем попробуйте ещё раз.",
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
        en: "Telegram Control is disabled for this workspace.",
        ru: "Telegram Control выключен для этого рабочего пространства.",
    },
    PhraseEntry {
        en: "Telegram AI is disabled for this workspace. Use deterministic commands from /help.",
        ru: "Telegram AI выключен для этого рабочего пространства. Используйте обычные команды из /help.",
    },
    PhraseEntry {
        en: "This Telegram AI task is disabled by workspace policy.",
        ru: "Эта задача Telegram AI выключена политикой рабочего пространства.",
    },
    PhraseEntry {
        en: "AI is not configured. Set OpenRouter token in AI settings, or use deterministic Telegram commands.",
        ru: "ИИ не настроен. Укажите токен OpenRouter в настройках ИИ или используйте обычные команды Telegram.",
    },
    PhraseEntry {
        en: "AI model is not selected. Choose a model in AI settings before using Telegram AI.",
        ru: "Модель ИИ не выбрана. Выберите модель в настройках ИИ перед использованием Telegram AI.",
    },
    PhraseEntry {
        en: "Voice control is disabled for this workspace. Send a text command or enable voice in Telegram Control settings.",
        ru: "Голосовое управление выключено для этого рабочего пространства. Отправьте текстовую команду или включите голос в настройках Telegram Control.",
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
        en: "No Telegram Control context is available yet. Run a concrete command first, for example /strategies, /bots, or /status <script_id>.",
        ru: "Контекста Telegram Control пока нет. Сначала выполните конкретную команду, например /strategies, /bots или /status <script_id>.",
    },
    PhraseEntry {
        en: "Open strategy params first.",
        ru: "Сначала откройте параметры стратегии.",
    },
    PhraseEntry {
        en: "This parameter is unavailable. Open Params again.",
        ru: "Этот параметр недоступен. Откройте параметры ещё раз.",
    },
    PhraseEntry {
        en: "This parameter has no stable input id.",
        ru: "У этого параметра нет стабильного идентификатора ввода.",
    },
    PhraseEntry {
        en: "No editable parameter grid is stored for this strategy yet.",
        ru: "Для этой стратегии пока не сохранена сетка редактируемых параметров.",
    },
    PhraseEntry {
        en: "Choose one of the available values:",
        ru: "Выберите одно из доступных значений:",
    },
    PhraseEntry {
        en: "Send true/false, yes/no, on/off, or 1/0.",
        ru: "Отправьте true/false, yes/no, on/off или 1/0.",
    },
    PhraseEntry {
        en: "Send a color as #RRGGBB, for example #4CAF50.",
        ru: "Отправьте цвет в формате #RRGGBB, например #4CAF50.",
    },
    PhraseEntry {
        en: "Send a numeric value, for example 12.5.",
        ru: "Отправьте числовое значение, например 12.5.",
    },
    PhraseEntry {
        en: "Send a finite numeric value.",
        ru: "Отправьте конечное числовое значение.",
    },
    PhraseEntry {
        en: "Send an integer value for this parameter.",
        ru: "Отправьте целое число для этого параметра.",
    },
    PhraseEntry {
        en: "Send a valid numeric value.",
        ru: "Отправьте корректное числовое значение.",
    },
    PhraseEntry {
        en: "Value is below the minimum:",
        ru: "Значение ниже минимума:",
    },
    PhraseEntry {
        en: "Value is above the maximum:",
        ru: "Значение выше максимума:",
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
        en: "Interface",
        ru: "Интерфейс",
    },
    PhraseEntry {
        en: "Formats",
        ru: "Форматы",
    },
    PhraseEntry {
        en: "Automation",
        ru: "Автоматизация",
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
        en: "Create paper bot",
        ru: "Создать бота",
    },
    PhraseEntry {
        en: "Run paper",
        ru: "Запустить бота",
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
        en: "Risk notes",
        ru: "Заметки по риску",
    },
    PhraseEntry {
        en: "Trades analysis",
        ru: "Анализ сделок",
    },
    PhraseEntry {
        en: "Check next: Worst trades, Losses filter, then Params sensitivity.",
        ru: "Дальше проверьте худшие сделки, фильтр убытков и чувствительность параметров.",
    },
    PhraseEntry {
        en: "Worst trades",
        ru: "Худшие сделки",
    },
    PhraseEntry {
        en: "Losses filter",
        ru: "Фильтр убытков",
    },
    PhraseEntry {
        en: "Params sensitivity",
        ru: "Чувствительность параметров",
    },
    PhraseEntry {
        en: "Chart image is unavailable",
        ru: "Изображение графика недоступно",
    },
    PhraseEntry {
        en: "Chart note",
        ru: "Заметка по графику",
    },
    PhraseEntry {
        en: "Run-up / DD",
        ru: "Рост / просадка",
    },
    PhraseEntry {
        en: "Markets",
        ru: "Рынки",
    },
    PhraseEntry {
        en: "Market slots",
        ru: "Рыночные слоты",
    },
    PhraseEntry {
        en: "Performance",
        ru: "Результативность",
    },
    PhraseEntry {
        en: "Backtest",
        ru: "Бэктест",
    },
    PhraseEntry {
        en: "Winrate",
        ru: "Винрейт",
    },
    PhraseEntry {
        en: "Drawdown",
        ru: "Просадка",
    },
    PhraseEntry {
        en: "Commission",
        ru: "Комиссия",
    },
    PhraseEntry {
        en: "Short Mode",
        ru: "Шорт-режим",
    },
    PhraseEntry {
        en: "Entry Offset %",
        ru: "Смещение входа %",
    },
    PhraseEntry {
        en: "Exit Offset %",
        ru: "Смещение выхода %",
    },
    PhraseEntry {
        en: "Binding Mode",
        ru: "Режим привязки",
    },
    PhraseEntry {
        en: "One Entry Per Chart Candle",
        ru: "Один вход на свечу графика",
    },
    PhraseEntry {
        en: "Stop Loss %",
        ru: "Стоп-лосс %",
    },
    PhraseEntry {
        en: "Time Stop Minutes",
        ru: "Тайм-стоп, минуты",
    },
    PhraseEntry {
        en: "Close-Based Stop",
        ru: "Стоп по закрытию",
    },
    PhraseEntry {
        en: "Session",
        ru: "Сессия",
    },
    PhraseEntry {
        en: "Add pair",
        ru: "Добавить пару",
    },
    PhraseEntry {
        en: "Add Pair",
        ru: "Добавить пару",
    },
    PhraseEntry {
        en: "Add Pait",
        ru: "Добавить пару",
    },
    PhraseEntry {
        en: "Remove pair",
        ru: "Удалить пару",
    },
    PhraseEntry {
        en: "Reset pairs",
        ru: "Сбросить пары",
    },
    PhraseEntry {
        en: "Reset timeframes",
        ru: "Сбросить таймфреймы",
    },
    PhraseEntry {
        en: "Open positions",
        ru: "Открытые позиции",
    },
    PhraseEntry {
        en: "Open bot",
        ru: "Открыть бота",
    },
    PhraseEntry {
        en: "Imported strategy",
        ru: "Импортированная стратегия",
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
        en: "Send",
        ru: "Отправить",
    },
    PhraseEntry {
        en: "Test",
        ru: "Тест",
    },
    PhraseEntry {
        en: "Add",
        ru: "Добавить",
    },
    PhraseEntry {
        en: "Remove",
        ru: "Удалить",
    },
    PhraseEntry {
        en: "Reset",
        ru: "Сбросить",
    },
    PhraseEntry {
        en: "Delete",
        ru: "Удалить",
    },
    PhraseEntry {
        en: "Stop",
        ru: "Остановить",
    },
    PhraseEntry {
        en: "Start",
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
        en: "Quote",
        ru: "Котировка",
    },
    PhraseEntry {
        en: "24h",
        ru: "24ч",
    },
    PhraseEntry {
        en: "All",
        ru: "Все",
    },
    PhraseEntry {
        en: "Best",
        ru: "Лучшие",
    },
    PhraseEntry {
        en: "Worst",
        ru: "Худшие",
    },
    PhraseEntry {
        en: "Wins",
        ru: "Прибыльные",
    },
    PhraseEntry {
        en: "Losses",
        ru: "Убыточные",
    },
    PhraseEntry {
        en: "Analyze",
        ru: "Анализ",
    },
    PhraseEntry {
        en: "Route",
        ru: "Маршрут",
    },
    PhraseEntry {
        en: "Answer",
        ru: "Ответ",
    },
    PhraseEntry {
        en: "Explain",
        ru: "Объяснить",
    },
    PhraseEntry {
        en: "Summarize",
        ru: "Сводка",
    },
    PhraseEntry {
        en: "Draft",
        ru: "Черновик",
    },
    PhraseEntry {
        en: "Modes",
        ru: "Режимы",
    },
    PhraseEntry {
        en: "Memory",
        ru: "Память",
    },
    PhraseEntry {
        en: "Channels",
        ru: "Каналы",
    },
    PhraseEntry {
        en: "Spam guard",
        ru: "Защита от спама",
    },
    PhraseEntry {
        en: "Groups",
        ru: "Группы",
    },
    PhraseEntry {
        en: "In app",
        ru: "В приложении",
    },
    PhraseEntry {
        en: "Bot status",
        ru: "Статус бота",
    },
    PhraseEntry {
        en: "Bot status alerts",
        ru: "Уведомления о статусе бота",
    },
    PhraseEntry {
        en: "Style",
        ru: "Стиль",
    },
    PhraseEntry {
        en: "style",
        ru: "стиль",
    },
    PhraseEntry {
        en: "Precision",
        ru: "Точность",
    },
    PhraseEntry {
        en: "precision",
        ru: "точность",
    },
    PhraseEntry {
        en: "tiny values",
        ru: "малые значения",
    },
    PhraseEntry {
        en: "USDT or $.",
        ru: "USDT или $.",
    },
    PhraseEntry {
        en: "min/h/d or м/ч/д.",
        ru: "min/h/d или м/ч/д.",
    },
    PhraseEntry {
        en: "K/M/B or тыс/млн/млрд.",
        ru: "K/M/B или тыс/млн/млрд.",
    },
    PhraseEntry {
        en: "Lots, Contracts, or Coins.",
        ru: "Лоты, контракты или монеты.",
    },
    PhraseEntry {
        en: "No Telegram AI requests yet.",
        ru: "Запросов Telegram AI пока нет.",
    },
    PhraseEntry {
        en: "When AI answers or routes a command, it will appear here.",
        ru: "Когда ИИ ответит или перенаправит команду, запись появится здесь.",
    },
    PhraseEntry {
        en: "Display mode updated",
        ru: "Режим отображения обновлен",
    },
    PhraseEntry {
        en: "Telegram notifications now use this chat.",
        ru: "Уведомления Telegram теперь приходят в этот чат.",
    },
    PhraseEntry {
        en: "Notification spam guard updated.",
        ru: "Защита уведомлений от спама обновлена.",
    },
    PhraseEntry {
        en: "Test notification sent.",
        ru: "Тестовое уведомление отправлено.",
    },
    PhraseEntry {
        en: "Test failed:",
        ru: "Тест не прошел:",
    },
    PhraseEntry {
        en: "updated.",
        ru: "обновлено.",
    },
    PhraseEntry {
        en: "Send rows per page for",
        ru: "Отправьте количество строк на страницу для",
    },
    PhraseEntry {
        en: "Send a whole number for",
        ru: "Отправьте целое число для",
    },
    PhraseEntry {
        en: "Unknown display screen.",
        ru: "Неизвестный экран отображения.",
    },
    PhraseEntry {
        en: "Unknown display mode.",
        ru: "Неизвестный режим отображения.",
    },
    PhraseEntry {
        en: "Unknown pagination setting.",
        ru: "Неизвестная настройка пагинации.",
    },
    PhraseEntry {
        en: "Unknown chart theme.",
        ru: "Неизвестная тема графика.",
    },
    PhraseEntry {
        en: "Unknown time setting.",
        ru: "Неизвестная настройка времени.",
    },
    PhraseEntry {
        en: "Unknown language setting.",
        ru: "Неизвестная настройка языка.",
    },
    PhraseEntry {
        en: "Unknown number format.",
        ru: "Неизвестный формат чисел.",
    },
    PhraseEntry {
        en: "Unknown percent style.",
        ru: "Неизвестный стиль процентов.",
    },
    PhraseEntry {
        en: "Unknown percent precision.",
        ru: "Неизвестная точность процентов.",
    },
    PhraseEntry {
        en: "Unknown notification setting.",
        ru: "Неизвестная настройка уведомлений.",
    },
    PhraseEntry {
        en: "Best trades",
        ru: "Лучшие сделки",
    },
    PhraseEntry {
        en: "Wins/losses:",
        ru: "Прибыльные/убыточные:",
    },
    PhraseEntry {
        en: "Best:",
        ru: "Лучшая:",
    },
    PhraseEntry {
        en: "Worst:",
        ru: "Худшая:",
    },
    PhraseEntry {
        en: "Max trade DD:",
        ru: "Макс. просадка сделки:",
    },
    PhraseEntry {
        en: "Max drawdown",
        ru: "Макс. просадка",
    },
    PhraseEntry {
        en: "Best / worst trade",
        ru: "Лучшая / худшая сделка",
    },
    PhraseEntry {
        en: "Send an exact value as the next message.",
        ru: "Отправьте точное значение следующим сообщением.",
    },
    PhraseEntry {
        en: "Exchange:",
        ru: "Биржа:",
    },
    PhraseEntry {
        en: "Price:",
        ru: "Цена:",
    },
    PhraseEntry {
        en: "Volume:",
        ru: "Объем:",
    },
    PhraseEntry {
        en: "Bid/ask:",
        ru: "Бид/аск:",
    },
    PhraseEntry {
        en: "Spread:",
        ru: "Спред:",
    },
    PhraseEntry {
        en: "Fetched:",
        ru: "Обновлено:",
    },
    PhraseEntry {
        en: "Last:",
        ru: "Последняя:",
    },
    PhraseEntry {
        en: "Change",
        ru: "Изменение",
    },
    PhraseEntry {
        en: "Range:",
        ru: "Диапазон:",
    },
    PhraseEntry {
        en: "Open:",
        ru: "Открытие:",
    },
    PhraseEntry {
        en: "Bars:",
        ru: "Свечи:",
    },
    PhraseEntry {
        en: "Source:",
        ru: "Источник:",
    },
    PhraseEntry {
        en: "Move:",
        ru: "Движение:",
    },
    PhraseEntry {
        en: "Mid:",
        ru: "Средняя:",
    },
    PhraseEntry {
        en: "No digest is available.",
        ru: "Обзор пока недоступен.",
    },
    PhraseEntry {
        en: "No market symbols found for",
        ru: "Рыночные пары не найдены для",
    },
    PhraseEntry {
        en: "Freshness:",
        ru: "Актуальность:",
    },
    PhraseEntry {
        en: "old news rejected.",
        ru: "старые новости отклонены.",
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
        en: "Pair",
        ru: "Пара",
    },
    PhraseEntry {
        en: "Closest",
        ru: "Ближайшие",
    },
    PhraseEntry {
        en: "Details",
        ru: "Детали",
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
            "Chartreuse\nMarket chart\n\nBTCUSDT / 1h\nOne Entry Per Chart Candle Off\nPrice: 1.2",
        );

        assert!(translated.contains("Chartreuse"));
        assert!(translated.contains("График"));
        assert!(!translated.contains("One Entry Per Chart Candle"));
        assert!(translated.contains("Выкл"));
        assert!(translated.contains("Цена"));
    }

    #[test]
    fn translates_inline_buttons() {
        let buttons = vec![
            DeliveryButton::callback("Refresh", "tgctl:mchart:BTCUSDT:1h"),
            DeliveryButton::callback("Add pair", "tgctl:msadd"),
            DeliveryButton::callback("Remove", "tgctl:msrm:SOLUSDT"),
            DeliveryButton::callback("Create paper bot", "tgctl:bcreate"),
        ];
        let translated = translate_buttons(TelegramLanguage::Russian, &buttons);

        assert_eq!(translated[0].label, "Обновить");
        assert_eq!(translated[1].label, "Добавить пару");
        assert_eq!(translated[2].label, "Удалить");
        assert_eq!(translated[3].label, "Создать бота");
        assert_eq!(
            translated[0].callback_data.as_deref(),
            Some("tgctl:mchart:BTCUSDT:1h")
        );
    }

    #[test]
    fn translates_short_control_button_labels() {
        let labels = [
            "Quote",
            "24h",
            "All",
            "Best",
            "Worst",
            "Wins",
            "Losses",
            "Analyze",
            "Route",
            "Answer",
            "Explain",
            "Summarize",
            "Draft",
            "Memory",
            "Interface",
            "Formats",
            "Automation",
            "In app",
            "Spam guard",
            "Bot status",
            "Send",
            "Test",
        ];
        let buttons = labels
            .iter()
            .map(|label| DeliveryButton::callback(*label, format!("tgctl:test:{label}")))
            .collect::<Vec<_>>();
        let translated = translate_buttons(TelegramLanguage::Russian, &buttons);

        for (original, translated) in labels.iter().zip(translated.iter()) {
            assert_ne!(translated.label, *original, "{original} was not translated");
            assert_eq!(
                translated.callback_data.as_deref(),
                Some(format!("tgctl:test:{original}").as_str())
            );
        }
    }

    #[test]
    fn translates_market_settings_and_import_status_text() {
        let translated = translate_text(
            TelegramLanguage::Russian,
            "Pair SOLUSDT was not found.\nClosest: BTCUSDT\n\nSend another pair.",
        );

        assert!(!translated.contains("Pair"));
        assert!(!translated.contains("Closest"));
        assert!(!translated.contains("Send another pair"));
        assert!(translated.contains("Пара SOLUSDT не найдена"));
        assert!(translated.contains("Ближайшие"));
    }

    #[test]
    fn translates_help_market_and_settings_text() {
        let translated = translate_text(
            TelegramLanguage::Russian,
            "No Telegram AI requests yet.\nWhen AI answers or routes a command, it will appear here.\nExchange: binance spot\nBid/ask: 1 / 2\nFetched: now\n/quote <symbol> - bid/ask and spread",
        );

        for hole in [
            "No Telegram AI requests yet.",
            "When AI answers",
            "Exchange:",
            "Bid/ask:",
            "Fetched:",
            "bid/ask and spread",
        ] {
            assert!(
                !translated.contains(hole),
                "{hole} was still present in {translated}"
            );
        }
    }
}
