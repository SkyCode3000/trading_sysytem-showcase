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
                en: "AI", ru: "ИИ"
            },
            Self::About => TextEntry {
                en: "About",
                ru: "О проекте",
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
            Self::Hints => TextEntry {
                en: "Hints",
                ru: "\u{041F}\u{043E}\u{0434}\u{0441}\u{043A}\u{0430}\u{0437}\u{043A}\u{0438}",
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
