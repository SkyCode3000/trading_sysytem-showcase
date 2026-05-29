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
    FlowIcons,
    Automation,
    Formats,
    Full,
    Good,
    GroupSafety,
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
            Self::FlowIcons => TextEntry {
                en: "Flow icons",
                ru: "Иконки действий",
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
            Self::Good => TextEntry {
                en: "Good",
                ru: "Хорошо",
            },
            Self::GroupSafety => TextEntry {
                en: "Group safety",
                ru: "Безопасность групп",
            },
            Self::IconNavigationCheck => TextEntry {
                en: "Navigation check",
                ru: "Галочка вкладки",
            },
            Self::IconOptionCheck => TextEntry {
                en: "Option check",
                ru: "Галочка пункта",
            },
            Self::IconPairCheck => TextEntry {
                en: "Pair check",
                ru: "Галочка пары",
            },
            Self::IconTimeframeCheck => TextEntry {
                en: "Timeframe check",
                ru: "Галочка таймфрейма",
            },
            Self::IconArrowPair => TextEntry {
                en: "Arrow pair",
                ru: "Пара стрелок",
            },
            Self::Icons => TextEntry {
                en: "Icons",
                ru: "Иконки",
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
            Self::Stopped => TextEntry {
                en: "Stopped",
                ru: "Остановлен",
            },
            Self::Strong => TextEntry {
                en: "Strong",
                ru: "Сильно",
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
            Self::StatusIcons => TextEntry {
                en: "Status icons",
                ru: "Иконки статуса",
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
            Self::Weak => TextEntry {
                en: "Weak",
                ru: "Слабо",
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

pub(crate) fn phrase(language: TelegramLanguage, english: &'static str) -> &'static str {
    if language == TelegramLanguage::English {
        return english;
    }
    RU_PHRASES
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
        "strategies" => t(language, TextKey::Strategies).to_string(),
        "bots" => t(language, TextKey::Bots).to_string(),
        "market" => t(language, TextKey::Chart).to_string(),
        "stats" => t(language, TextKey::Stats).to_string(),
        "settings" => t(language, TextKey::Settings).to_string(),
        "new_card" => t(language, TextKey::NewCard).to_string(),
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
        en: "Tiny values",
        ru: "Малые значения",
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
        en: "Unknown Telegram icon setting.",
        ru: "Неизвестная настройка иконки Telegram.",
    },
    PhraseEntry {
        en: "Unknown Telegram icon choice.",
        ru: "Неизвестная иконка Telegram.",
    },
    PhraseEntry {
        en: "Preparing voice message transcription.",
        ru: "Готовлю распознавание голосового сообщения.",
    },
    PhraseEntry {
        en: "Model `{model}` is not available in the local cache yet, so the first download will start now. This is a one-time setup: the first run can take a few minutes, then responses will be faster.",
        ru: "Модель `{model}` еще не найдена в локальном кеше, поэтому сейчас начнется первая загрузка. Это одноразовая процедура: первый запуск может занять несколько минут, дальше ответы будут быстрее.",
    },
    PhraseEntry {
        en: "Understood",
        ru: "Понял",
    },
    PhraseEntry {
        en: "I could not run this as a command.",
        ru: "Не смог выполнить это как команду.",
    },
    PhraseEntry {
        en: "I can open Market, Strategies, Bots, or answer with text.",
        ru: "Могу открыть Market, Strategies, Bots или ответить текстом.",
    },
    PhraseEntry {
        en: "Try: Control, Strategies, Bots, or Market.",
        ru: "Попробуй: Control, Strategies, Bots или Market.",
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
    PhraseEntry {
        en: "Mixed",
        ru: "Смешанно",
    },
    PhraseEntry {
        en: "Pending",
        ru: "В ожидании",
    },
    PhraseEntry {
        en: "Error",
        ru: "Ошибка",
    },
    PhraseEntry {
        en: "Buy",
        ru: "Покупка",
    },
    PhraseEntry {
        en: "Sell",
        ru: "Продажа",
    },
    PhraseEntry {
        en: "Checks",
        ru: "Галочки",
    },
    PhraseEntry {
        en: "Metric levels",
        ru: "Уровни метрик",
    },
    PhraseEntry {
        en: "Shapes",
        ru: "Формы",
    },
    PhraseEntry {
        en: "Arrows",
        ru: "Стрелки",
    },
    PhraseEntry {
        en: "Numeric controls",
        ru: "Числовые кнопки",
    },
    PhraseEntry {
        en: "Icon settings",
        ru: "Настройки иконок",
    },
    PhraseEntry {
        en: "Icon picker",
        ru: "Выбор иконки",
    },
    PhraseEntry {
        en: "customizes checkmarks, navigation marks, status dots, trade icons, and metric-level symbols.",
        ru: "настраивает галочки, метки навигации, статусы, иконки сделок и уровни метрик.",
    },
    PhraseEntry {
        en: "opens a grouped emoji grid for each UI role.",
        ru: "открывает сгруппированную сетку эмодзи для каждой роли интерфейса.",
    },
    PhraseEntry {
        en: "Choose a role below, then select an emoji from a grouped grid.",
        ru: "Выбери роль ниже, затем выбери эмодзи из сгруппированной сетки.",
    },
    PhraseEntry {
        en: "Select an emoji for",
        ru: "Выбери эмодзи для",
    },
    PhraseEntry {
        en: "Use the group buttons to switch the 5-column emoji grid.",
        ru: "Кнопки групп переключают сетку эмодзи в 5 колонок.",
    },
    PhraseEntry {
        en: "chooses whether numeric parameter buttons use + - or the selected arrow pair.",
        ru: "выбирает, показывать ли в числовых параметрах + - или выбранную пару стрелок.",
    },
    PhraseEntry {
        en: "Use arrow pairs for select-style controls.",
        ru: "Пары стрелок используются в селектах и похожих контролах.",
    },
    PhraseEntry {
        en: "chooses how each Telegram screen behaves when it is opened or refreshed.",
        ru: "выбирает, как каждый экран Telegram ведет себя при открытии и обновлении.",
    },
    PhraseEntry {
        en: "updates the active control card, keeping settings and dashboards tidy.",
        ru: "обновляет текущую карточку управления и не засоряет чат.",
    },
    PhraseEntry {
        en: "sends each result as a separate chat message when history matters.",
        ru: "отправляет каждый результат отдельным сообщением, когда важна история.",
    },
    PhraseEntry {
        en: "uses cards for control screens and messages for AI/history.",
        ru: "использует карточки для управления и сообщения для ИИ/истории.",
    },
    PhraseEntry {
        en: "Settings screens always stay in Card mode so changes edit the same panel.",
        ru: "Экраны настроек всегда остаются в режиме карточки, чтобы изменения обновляли ту же панель.",
    },
    PhraseEntry {
        en: "Use the buttons below to choose a mode for",
        ru: "Кнопками ниже выбери режим для",
    },
    PhraseEntry {
        en: "controls card, message, and smart display behavior.",
        ru: "управляет режимом карточек, отдельных сообщений и smart-логикой.",
    },
    PhraseEntry {
        en: "chooses dark or light chart snapshots.",
        ru: "выбирает темную или светлую тему снимков графика.",
    },
    PhraseEntry {
        en: "customizes the reply keyboard under the message field.",
        ru: "настраивает клавиатуру под строкой ввода.",
    },
    PhraseEntry {
        en: "chooses local, UTC, or exchange time on Telegram cards.",
        ru: "выбирает локальное, UTC или биржевое время в карточках Telegram.",
    },
    PhraseEntry {
        en: "sets how many rows each paged list shows.",
        ru: "задает, сколько строк показывать в списках с пагинацией.",
    },
    PhraseEntry {
        en: "sets global quick pair buttons for chart screens.",
        ru: "задает быстрые кнопки торговых пар для экранов графиков.",
    },
    PhraseEntry {
        en: "sets global quick interval buttons for chart screens.",
        ru: "задает быстрые кнопки таймфреймов для экранов графиков.",
    },
    PhraseEntry {
        en: "chooses full, short, compact, or smart number display.",
        ru: "выбирает полный, короткий, компактный или умный формат чисел.",
    },
    PhraseEntry {
        en: "sets percent style and precision for each metric type.",
        ru: "задает стиль и точность процентов для каждого типа метрик.",
    },
    PhraseEntry {
        en: "chooses money, time, large-number, and position suffixes.",
        ru: "выбирает суффиксы денег, времени, больших чисел и позиции.",
    },
    PhraseEntry {
        en: "controls alert delivery and Telegram noise limits.",
        ru: "управляет доставкой уведомлений и защитой от шума.",
    },
    PhraseEntry {
        en: "controls natural-language routing and AI answers.",
        ru: "управляет маршрутизацией и ответами ИИ на естественном языке.",
    },
    PhraseEntry {
        en: "controls voice commands and speech recognition status.",
        ru: "управляет голосовыми командами и статусом распознавания речи.",
    },
    PhraseEntry {
        en: "opens recent AI answers and routed commands.",
        ru: "открывает последние ответы ИИ и маршрутизированные команды.",
    },
    PhraseEntry {
        en: "removes selected user inputs after processing.",
        ru: "удаляет выбранные пользовательские вводы после обработки.",
    },
    PhraseEntry {
        en: "Choose a settings group.",
        ru: "Выбери группу настроек.",
    },
    PhraseEntry {
        en: "controls how many rows appear on one Telegram page before Next/Prev.",
        ru: "управляет количеством строк на одной странице Telegram до кнопок Next/Prev.",
    },
    PhraseEntry {
        en: "sets the page size for every strategy list.",
        ru: "задает размер страницы для всех списков стратегий.",
    },
    PhraseEntry {
        en: "sets the page size for the bot list.",
        ru: "задает размер страницы для списка ботов.",
    },
    PhraseEntry {
        en: "sets how many bot fills are shown at once.",
        ru: "задает, сколько исполнений бота показывать за раз.",
    },
    PhraseEntry {
        en: "sets how many backtest trades are shown at once.",
        ru: "задает, сколько сделок бэктеста показывать за раз.",
    },
    PhraseEntry {
        en: "sets how many AI history rows are shown at once.",
        ru: "задает, сколько строк истории ИИ показывать за раз.",
    },
    PhraseEntry {
        en: "chooses how chart images are rendered in Telegram.",
        ru: "выбирает, как изображения графиков рендерятся в Telegram.",
    },
    PhraseEntry {
        en: "uses a dark chart palette for dark Telegram themes.",
        ru: "использует темную палитру графика для темной темы Telegram.",
    },
    PhraseEntry {
        en: "uses a light chart palette for bright screens and screenshots.",
        ru: "использует светлую палитру графика для светлых экранов и снимков.",
    },
    PhraseEntry {
        en: "Preview",
        ru: "Превью",
    },
    PhraseEntry {
        en: "shows a cached chart example so this settings page opens instantly.",
        ru: "показывает пример из кэша, чтобы страница настроек открывалась сразу.",
    },
    PhraseEntry {
        en: "removes selected user messages after the bot has processed them.",
        ru: "удаляет выбранные сообщения пользователя после обработки ботом.",
    },
    PhraseEntry {
        en: "cleans one-off values such as parameter edits and manual list entries.",
        ru: "чистит разовые значения: правки параметров и ручной ввод списков.",
    },
    PhraseEntry {
        en: "cleans uploaded text files after strategy import finishes.",
        ru: "удаляет загруженные текстовые файлы после импорта стратегии.",
    },
    PhraseEntry {
        en: "cleans natural-language questions and routing prompts after a reply.",
        ru: "чистит вопросы к ИИ и текстовые команды после ответа.",
    },
    PhraseEntry {
        en: "Commands",
        ru: "Команды",
    },
    PhraseEntry {
        en: "cleans direct command messages after the command is handled.",
        ru: "чистит прямые команды после выполнения.",
    },
    PhraseEntry {
        en: "cleans voice notes after transcription and routing.",
        ru: "чистит голосовые сообщения после распознавания и маршрутизации.",
    },
    PhraseEntry {
        en: "Use the rows below to choose what should disappear from the chat. Categories:",
        ru: "Кнопками ниже выбери, что удалять из чата. Категории:",
    },
    PhraseEntry {
        en: "chooses which reply keyboard buttons appear under the message field.",
        ru: "выбирает, какие кнопки клавиатуры показывать под строкой ввода.",
    },
    PhraseEntry {
        en: "Enabled buttons",
        ru: "Включенные кнопки",
    },
    PhraseEntry {
        en: "checked rows stay visible in the Telegram reply keyboard.",
        ru: "строки с галочкой остаются видимыми в клавиатуре Telegram.",
    },
    PhraseEntry {
        en: "Order",
        ru: "Порядок",
    },
    PhraseEntry {
        en: "arrow buttons move items up or down without changing their meaning.",
        ru: "стрелки перемещают пункты вверх или вниз без изменения их смысла.",
    },
    PhraseEntry {
        en: "opens another card for the current workspace flow when history is useful.",
        ru: "открывает еще одну карточку текущего сценария, когда нужна история.",
    },
    PhraseEntry {
        en: "chooses the time basis used in Telegram cards and lists.",
        ru: "выбирает основу времени для карточек и списков Telegram.",
    },
    PhraseEntry {
        en: "shows timestamps in the user's local time zone.",
        ru: "показывает время в локальном часовом поясе пользователя.",
    },
    PhraseEntry {
        en: "shows exchange-neutral timestamps for audits and logs.",
        ru: "показывает нейтральное UTC-время для аудита и логов.",
    },
    PhraseEntry {
        en: "uses the market/exchange time basis where available.",
        ru: "использует биржевую основу времени там, где она доступна.",
    },
    PhraseEntry {
        en: "switches Telegram card text, inline buttons, and reply keyboard labels.",
        ru: "переключает текст карточек, inline-кнопки и клавиатуру Telegram.",
    },
    PhraseEntry {
        en: "uses Russian wording for the Telegram control interface.",
        ru: "использует русский язык для Telegram-интерфейса управления.",
    },
    PhraseEntry {
        en: "uses English wording for the Telegram control interface.",
        ru: "использует английский язык для Telegram-интерфейса управления.",
    },
    PhraseEntry {
        en: "controls how large and small numeric values are displayed.",
        ru: "управляет отображением больших и малых числовых значений.",
    },
    PhraseEntry {
        en: "small values stay full, large values are shortened.",
        ru: "малые значения показываются полностью, большие сокращаются.",
    },
    PhraseEntry {
        en: "controls percent signs, spacing, commas, and precision per metric type.",
        ru: "управляет знаками процентов, пробелами, запятыми и точностью по типам метрик.",
    },
    PhraseEntry {
        en: "+2.45%, 2.45 %, +2,45%, or 2.45 pct.",
        ru: "+2.45%, 2.45 %, +2,45% или 2.45 pct.",
    },
    PhraseEntry {
        en: "Metric type",
        ru: "Тип метрики",
    },
    PhraseEntry {
        en: "keeps separate rules for PnL, winrate, drawdown, commission, and tiny values.",
        ru: "хранит отдельные правила для PnL, winrate, drawdown, комиссии и малых значений.",
    },
    PhraseEntry {
        en: "0, 1, 2, 3, or auto per percent type.",
        ru: "0, 1, 2, 3 или auto отдельно для каждого типа процентов.",
    },
    PhraseEntry {
        en: "controls suffixes used in Telegram cards and metric rows.",
        ru: "управляет суффиксами в карточках Telegram и строках метрик.",
    },
    PhraseEntry {
        en: "turns natural-language control and answers on or off for Telegram.",
        ru: "включает или выключает управление и ответы на естественном языке.",
    },
    PhraseEntry {
        en: "keeps group chats read-only or allows guarded confirmations.",
        ru: "оставляет группы в режиме чтения или разрешает подтверждения.",
    },
    PhraseEntry {
        en: "chooses which AI actions are available: routing, answers, explanations, summaries, and drafts.",
        ru: "выбирает доступные действия ИИ: маршрутизацию, ответы, объяснения, сводки и черновики.",
    },
    PhraseEntry {
        en: "sets how long recent Telegram context remains useful for follow-up requests.",
        ru: "задает, как долго контекст Telegram полезен для уточняющих запросов.",
    },
    PhraseEntry {
        en: "lets voice notes control Telegram screens and actions.",
        ru: "позволяет голосовыми сообщениями управлять экранами и действиями.",
    },
    PhraseEntry {
        en: "passes recognized speech into the same natural command router.",
        ru: "передает распознанную речь в тот же роутер команд.",
    },
    PhraseEntry {
        en: "shows whether the transcription engine is ready for voice messages.",
        ru: "показывает, готов ли движок распознавания речи.",
    },
    PhraseEntry {
        en: "choose whether alerts stay in the app, go to Telegram, or both.",
        ru: "выбирают, остаются ли уведомления в приложении, уходят в Telegram или в оба канала.",
    },
    PhraseEntry {
        en: "keeps repeated Telegram alerts from flooding the chat.",
        ru: "не дает повторяющимся уведомлениям засорять чат.",
    },
    PhraseEntry {
        en: "switch broad operational alert categories on or off.",
        ru: "включают или выключают крупные категории операционных уведомлений.",
    },
    PhraseEntry {
        en: "choose the interface language.",
        ru: "выбор языка интерфейса.",
    },
    PhraseEntry {
        en: "display mode, chart theme, keyboard, time, icons, and pagination.",
        ru: "режим отображения, тема графика, клавиатура, время, иконки и пагинация.",
    },
    PhraseEntry {
        en: "trading pairs and timeframes for chart screens.",
        ru: "торговые пары и таймфреймы для экранов графиков.",
    },
    PhraseEntry {
        en: "numbers, percent style, and units.",
        ru: "числа, формат процентов и единицы.",
    },
    PhraseEntry {
        en: "notifications, AI, voice, AI history, and chat cleanup.",
        ru: "уведомления, ИИ, голос, история ИИ и очистка чата.",
    },
    PhraseEntry {
        en: "sets global quick pair buttons for Chart and strategy chart screens.",
        ru: "задает быстрые кнопки торговых пар для Chart и графиков стратегий.",
    },
    PhraseEntry {
        en: "Selected pairs",
        ru: "Выбранные пары",
    },
    PhraseEntry {
        en: "stay visible as buttons and are marked with a checkmark.",
        ru: "остаются видимыми как кнопки и отмечаются галочкой.",
    },
    PhraseEntry {
        en: "Add / remove",
        ru: "Добавить / удалить",
    },
    PhraseEntry {
        en: "changes the global list without tying it to a strategy.",
        ru: "меняет общий список без привязки к стратегии.",
    },
    PhraseEntry {
        en: "sets global quick interval buttons for Chart and strategy chart screens.",
        ru: "задает быстрые кнопки интервалов для Chart и графиков стратегий.",
    },
    PhraseEntry {
        en: "Selected timeframes",
        ru: "Выбранные таймфреймы",
    },
    PhraseEntry {
        en: "Global list",
        ru: "Общий список",
    },
    PhraseEntry {
        en: "applies to chart screens, not to a specific strategy.",
        ru: "применяется к экранам графиков, а не к конкретной стратегии.",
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
