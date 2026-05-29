use crate::notification_types::NotificationSettingsResponse;
use crate::repositories::ai_gateway_run_repo::AiGatewayRunRecord;
use crate::services::telegram_control::ui_preferences::TelegramLanguage;
use crate::services::telegram_control::{
    display_preferences::{TelegramDisplayPreferences, DISPLAY_SCREEN_OPTIONS},
    i18n::{t, TextKey},
    ui_preferences::{TelegramUiPreferences, CLEANUP_OPTIONS},
    TelegramControlSettingsResponse,
};

use super::super::formatting::TelegramFormatContext;
use super::super::helpers::truncate_text;
use super::{html_bold, html_code, html_escape};

pub(in crate::services::telegram_control_commands) fn render_display_settings_result(
    _preferences: &TelegramDisplayPreferences,
    language: TelegramLanguage,
) -> String {
    let lines = vec![
        html_bold(t(language, TextKey::DisplayMode)),
        String::new(),
        display_mode_description(
            t(language, TextKey::DisplayMode),
            localized(
                language,
                "chooses how each Telegram screen behaves when it is opened or refreshed.",
                "выбирает, как каждый экран Telegram ведет себя при открытии и обновлении.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Card),
            localized(
                language,
                "updates the active control card, keeping settings and dashboards tidy.",
                "обновляет текущую карточку управления и не засоряет чат.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Messages),
            localized(
                language,
                "sends each result as a separate chat message when history matters.",
                "отправляет каждый результат отдельным сообщением, когда важна история.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Smart),
            localized(
                language,
                "uses cards for control screens and messages for AI/history.",
                "использует карточки для управления и сообщения для ИИ/истории.",
            ),
        ),
        String::new(),
        localized(
            language,
            "Settings screens always stay in Card mode so changes edit the same panel.",
            "Экраны настроек всегда остаются в режиме карточки, чтобы изменения обновляли ту же панель.",
        )
        .to_string(),
        String::new(),
        format!(
            "{} {}.",
            localized(language, "Use the buttons below to choose a mode for", "Кнопками ниже выбери режим для"),
            DISPLAY_SCREEN_OPTIONS
                .iter()
                .map(|(screen, label)| display_screen_name(language, screen, label))
                .collect::<Vec<_>>()
                .join(", ")
        ),
    ];
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_settings_group_result(
    group: &str,
    language: TelegramLanguage,
) -> String {
    let (title, items): (&str, Vec<(&str, &str)>) = match group {
        "interface" => (
            t(language, TextKey::Interface),
            vec![
                (
                    t(language, TextKey::DisplayMode),
                    localized(
                        language,
                        "controls card, message, and smart display behavior.",
                        "управляет режимом карточек, отдельных сообщений и smart-логикой.",
                    ),
                ),
                (
                    t(language, TextKey::ChartTheme),
                    localized(
                        language,
                        "chooses dark or light chart snapshots.",
                        "выбирает темную или светлую тему снимков графика.",
                    ),
                ),
                (
                    t(language, TextKey::Keyboard),
                    localized(
                        language,
                        "customizes the reply keyboard under the message field.",
                        "настраивает клавиатуру под строкой ввода.",
                    ),
                ),
                (
                    t(language, TextKey::Time),
                    localized(
                        language,
                        "chooses local, UTC, or exchange time on Telegram cards.",
                        "выбирает локальное, UTC или биржевое время в карточках Telegram.",
                    ),
                ),
                (
                    t(language, TextKey::Pagination),
                    localized(
                        language,
                        "sets how many rows each paged list shows.",
                        "задает, сколько строк показывать в списках с пагинацией.",
                    ),
                ),
            ],
        ),
        "market" => (
            t(language, TextKey::Market),
            vec![
                (
                    t(language, TextKey::TradingPairs),
                    localized(
                        language,
                        "sets global quick pair buttons for chart screens.",
                        "задает быстрые кнопки торговых пар для экранов графиков.",
                    ),
                ),
                (
                    t(language, TextKey::Timeframes),
                    localized(
                        language,
                        "sets global quick interval buttons for chart screens.",
                        "задает быстрые кнопки таймфреймов для экранов графиков.",
                    ),
                ),
            ],
        ),
        "formats" => (
            t(language, TextKey::Formats),
            vec![
                (
                    t(language, TextKey::Numbers),
                    localized(
                        language,
                        "chooses full, short, compact, or smart number display.",
                        "выбирает полный, короткий, компактный или умный формат чисел.",
                    ),
                ),
                (
                    t(language, TextKey::Percent),
                    localized(
                        language,
                        "sets percent style and precision for each metric type.",
                        "задает стиль и точность процентов для каждого типа метрик.",
                    ),
                ),
                (
                    t(language, TextKey::Units),
                    localized(
                        language,
                        "chooses money, time, large-number, and position suffixes.",
                        "выбирает суффиксы денег, времени, больших чисел и позиции.",
                    ),
                ),
            ],
        ),
        "automation" => (
            t(language, TextKey::Automation),
            vec![
                (
                    t(language, TextKey::Notifications),
                    localized(
                        language,
                        "controls alert delivery and Telegram noise limits.",
                        "управляет доставкой уведомлений и защитой от шума.",
                    ),
                ),
                (
                    t(language, TextKey::Ai),
                    localized(
                        language,
                        "controls natural-language routing and AI answers.",
                        "управляет маршрутизацией и ответами ИИ на естественном языке.",
                    ),
                ),
                (
                    t(language, TextKey::Voice),
                    localized(
                        language,
                        "controls voice commands and speech recognition status.",
                        "управляет голосовыми командами и статусом распознавания речи.",
                    ),
                ),
                (
                    t(language, TextKey::AiHistory),
                    localized(
                        language,
                        "opens recent AI answers and routed commands.",
                        "открывает последние ответы ИИ и маршрутизированные команды.",
                    ),
                ),
                (
                    t(language, TextKey::ChatCleanup),
                    localized(
                        language,
                        "removes selected user inputs after processing.",
                        "удаляет выбранные пользовательские вводы после обработки.",
                    ),
                ),
            ],
        ),
        _ => (t(language, TextKey::Settings), Vec::new()),
    };
    let mut lines = vec![html_bold(title), String::new()];
    if items.is_empty() {
        lines.push(
            localized(
                language,
                "Choose a settings group.",
                "Выбери группу настроек.",
            )
            .to_string(),
        );
    } else {
        lines.extend(settings_description_rows(&items));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_ai_history_result(
    runs: &[AiGatewayRunRecord],
    preferences: &TelegramUiPreferences,
) -> String {
    let fmt = TelegramFormatContext::from_preferences(preferences);
    if runs.is_empty() {
        return [
            html_bold("AI history"),
            String::new(),
            "No Telegram AI requests yet.".to_string(),
            "When AI answers or routes a command, it will appear here.".to_string(),
        ]
        .join("\n");
    }

    let mut lines = vec![html_bold("AI history"), String::new()];
    for (index, run) in runs.iter().enumerate() {
        let number = index + 1;
        let time = fmt.datetime(run.created_at);
        let target = run
            .proposed_capability_id
            .as_deref()
            .or(run.intent_mode.as_deref())
            .unwrap_or(run.task.as_str());
        let latency = run
            .latency_ms
            .map(|value| format!("{value} ms"))
            .unwrap_or_else(|| "-".to_string());
        let preview = run
            .redacted_preview
            .as_deref()
            .or(run.error.as_deref())
            .map(|value| truncate_text(value, 110))
            .unwrap_or_else(|| "-".to_string());
        lines.push(format!(
            "{}. {} {}",
            number,
            html_code(&time),
            html_bold(&run.status)
        ));
        lines.push(format!(
            "{} • {} • {}",
            html_escape(target),
            html_escape(&run.source),
            html_escape(&latency)
        ));
        lines.push(html_escape(&preview));
        if index + 1 < runs.len() {
            lines.push(String::new());
        }
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_pagination_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    settings_description(
        t(language, TextKey::Pagination),
        &[
            (
                t(language, TextKey::Pagination),
                localized(
                    language,
                    "controls how many rows appear on one Telegram page before Next/Prev.",
                    "управляет количеством строк на одной странице Telegram до кнопок Next/Prev.",
                ),
            ),
            (
                t(language, TextKey::StrategyList),
                localized(
                    language,
                    "sets the page size for every strategy list.",
                    "задает размер страницы для всех списков стратегий.",
                ),
            ),
            (
                t(language, TextKey::BotList),
                localized(
                    language,
                    "sets the page size for the bot list.",
                    "задает размер страницы для списка ботов.",
                ),
            ),
            (
                t(language, TextKey::BotTrades),
                localized(
                    language,
                    "sets how many bot fills are shown at once.",
                    "задает, сколько исполнений бота показывать за раз.",
                ),
            ),
            (
                localized(language, "Strategy trades", "Сделки стратегии"),
                localized(
                    language,
                    "sets how many backtest trades are shown at once.",
                    "задает, сколько сделок бэктеста показывать за раз.",
                ),
            ),
            (
                t(language, TextKey::AiHistory),
                localized(
                    language,
                    "sets how many AI history rows are shown at once.",
                    "задает, сколько строк истории ИИ показывать за раз.",
                ),
            ),
        ],
    )
}

pub(in crate::services::telegram_control_commands) fn render_chart_theme_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    settings_description(
        t(language, TextKey::ChartTheme),
        &[
            (
                t(language, TextKey::ChartTheme),
                localized(
                    language,
                    "chooses how chart images are rendered in Telegram.",
                    "выбирает, как изображения графиков рендерятся в Telegram.",
                ),
            ),
            (
                t(language, TextKey::Dark),
                localized(
                    language,
                    "uses a dark chart palette for dark Telegram themes.",
                    "использует темную палитру графика для темной темы Telegram.",
                ),
            ),
            (
                t(language, TextKey::Light),
                localized(
                    language,
                    "uses a light chart palette for bright screens and screenshots.",
                    "использует светлую палитру графика для светлых экранов и снимков.",
                ),
            ),
            (
                localized(language, "Preview", "Превью"),
                localized(
                    language,
                    "shows a cached chart example so this settings page opens instantly.",
                    "показывает пример из кэша, чтобы страница настроек открывалась сразу.",
                ),
            ),
        ],
    )
}

pub(in crate::services::telegram_control_commands) fn render_cleanup_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    [
        html_bold(t(language, TextKey::ChatCleanup)),
        String::new(),
        display_mode_description(
            t(language, TextKey::Cleanup),
            localized(
                language,
                "removes selected user messages after the bot has processed them.",
                "удаляет выбранные сообщения пользователя после обработки ботом.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::InputValues),
            localized(
                language,
                "cleans one-off values such as parameter edits and manual list entries.",
                "чистит разовые значения: правки параметров и ручной ввод списков.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Files),
            localized(
                language,
                "cleans uploaded text files after strategy import finishes.",
                "удаляет загруженные текстовые файлы после импорта стратегии.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::AiPrompts),
            localized(
                language,
                "cleans natural-language questions and routing prompts after a reply.",
                "чистит вопросы к ИИ и текстовые команды после ответа.",
            ),
        ),
        String::new(),
        display_mode_description(
            localized(language, "Commands", "Команды"),
            localized(
                language,
                "cleans direct command messages after the command is handled.",
                "чистит прямые команды после выполнения.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Voice),
            localized(
                language,
                "cleans voice notes after transcription and routing.",
                "чистит голосовые сообщения после распознавания и маршрутизации.",
            ),
        ),
        String::new(),
        format!(
            "{} {}.",
            localized(
                language,
                "Use the rows below to choose what should disappear from the chat. Categories:",
                "Кнопками ниже выбери, что удалять из чата. Категории:"
            ),
            CLEANUP_OPTIONS
                .iter()
                .map(|option| cleanup_option_name(language, option.key, option.label))
                .collect::<Vec<_>>()
                .join(", ")
        ),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_keyboard_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    settings_description(
        t(language, TextKey::Keyboard),
        &[
            (
                t(language, TextKey::Keyboard),
                localized(
                    language,
                    "chooses which reply keyboard buttons appear under the message field.",
                    "выбирает, какие кнопки клавиатуры показывать под строкой ввода.",
                ),
            ),
            (
                localized(language, "Enabled buttons", "Включенные кнопки"),
                localized(
                    language,
                    "checked rows stay visible in the Telegram reply keyboard.",
                    "строки с галочкой остаются видимыми в клавиатуре Telegram.",
                ),
            ),
            (
                localized(language, "Order", "Порядок"),
                localized(
                    language,
                    "arrow buttons move items up or down without changing their meaning.",
                    "стрелки перемещают пункты вверх или вниз без изменения их смысла.",
                ),
            ),
            (
                t(language, TextKey::NewCard),
                localized(
                    language,
                    "opens another card for the current workspace flow when history is useful.",
                    "открывает еще одну карточку текущего сценария, когда нужна история.",
                ),
            ),
        ],
    )
}

pub(in crate::services::telegram_control_commands) fn render_time_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    settings_description(
        t(language, TextKey::Time),
        &[
            (
                t(language, TextKey::Time),
                localized(
                    language,
                    "chooses the time basis used in Telegram cards and lists.",
                    "выбирает основу времени для карточек и списков Telegram.",
                ),
            ),
            (
                t(language, TextKey::LocalTime),
                localized(
                    language,
                    "shows timestamps in the user's local time zone.",
                    "показывает время в локальном часовом поясе пользователя.",
                ),
            ),
            (
                "UTC",
                localized(
                    language,
                    "shows exchange-neutral timestamps for audits and logs.",
                    "показывает нейтральное UTC-время для аудита и логов.",
                ),
            ),
            (
                t(language, TextKey::ExchangeTime),
                localized(
                    language,
                    "uses the market/exchange time basis where available.",
                    "использует биржевую основу времени там, где она доступна.",
                ),
            ),
        ],
    )
}

pub(in crate::services::telegram_control_commands) fn render_language_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    settings_description(
        t(language, TextKey::Language),
        &[
            (
                t(language, TextKey::Language),
                localized(
                    language,
                    "switches Telegram card text, inline buttons, and reply keyboard labels.",
                    "переключает текст карточек, inline-кнопки и клавиатуру Telegram.",
                ),
            ),
            (
                t(language, TextKey::Russian),
                localized(
                    language,
                    "uses Russian wording for the Telegram control interface.",
                    "использует русский язык для Telegram-интерфейса управления.",
                ),
            ),
            (
                t(language, TextKey::English),
                localized(
                    language,
                    "uses English wording for the Telegram control interface.",
                    "использует английский язык для Telegram-интерфейса управления.",
                ),
            ),
        ],
    )
}

pub(in crate::services::telegram_control_commands) fn render_number_format_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    [
        html_bold(t(language, TextKey::NumberFormat)),
        String::new(),
        display_mode_description(
            t(language, TextKey::NumberFormat),
            localized(
                language,
                "controls how large and small numeric values are displayed.",
                "управляет отображением больших и малых числовых значений.",
            ),
        ),
        String::new(),
        display_mode_description(t(language, TextKey::Full), "1 250 000"),
        String::new(),
        display_mode_description(t(language, TextKey::Short), "1.25M"),
        String::new(),
        display_mode_description("Compact RU", "1,25 млн"),
        String::new(),
        display_mode_description(
            t(language, TextKey::Smart),
            localized(
                language,
                "small values stay full, large values are shortened.",
                "малые значения показываются полностью, большие сокращаются.",
            ),
        ),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_percent_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    [
        html_bold(t(language, TextKey::PercentFormat)),
        String::new(),
        display_mode_description(
            t(language, TextKey::PercentFormat),
            localized(
                language,
                "controls percent signs, spacing, commas, and precision per metric type.",
                "управляет знаками процентов, пробелами, запятыми и точностью по типам метрик.",
            ),
        ),
        String::new(),
        display_mode_description(
            localized(language, "Style", "Стиль"),
            localized(
                language,
                "+2.45%, 2.45 %, +2,45%, or 2.45 pct.",
                "+2.45%, 2.45 %, +2,45% или 2.45 pct.",
            ),
        ),
        String::new(),
        display_mode_description(
            localized(language, "Metric type", "Тип метрики"),
            localized(
                language,
                "keeps separate rules for PnL, winrate, drawdown, commission, and tiny values.",
                "хранит отдельные правила для PnL, winrate, drawdown, комиссии и малых значений.",
            ),
        ),
        String::new(),
        display_mode_description(
            localized(language, "Precision", "Точность"),
            localized(
                language,
                "0, 1, 2, 3, or auto per percent type.",
                "0, 1, 2, 3 или auto отдельно для каждого типа процентов.",
            ),
        ),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_units_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    [
        html_bold(t(language, TextKey::Units)),
        String::new(),
        display_mode_description(
            t(language, TextKey::Units),
            localized(
                language,
                "controls suffixes used in Telegram cards and metric rows.",
                "управляет суффиксами в карточках Telegram и строках метрик.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Money),
            localized(language, "USDT or $.", "USDT или $."),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::TimeUnits),
            localized(language, "min/h/d or м/ч/д.", "min/h/d или м/ч/д."),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::LargeNumbers),
            localized(
                language,
                "K/M/B or тыс/млн/млрд.",
                "K/M/B или тыс/млн/млрд.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::PositionUnits),
            localized(
                language,
                "Lots, Contracts, or Coins.",
                "Lots, Contracts или Coins.",
            ),
        ),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_display_mode_updated_result(
    _preferences: &TelegramDisplayPreferences,
    language: TelegramLanguage,
    _screen: &str,
) -> String {
    let lines = vec![
        html_bold(localized(
            language,
            "Display mode updated",
            "Режим отображения обновлен",
        )),
        String::new(),
        display_mode_description(
            t(language, TextKey::Card),
            localized(
                language,
                "updates the active control card, keeping settings and dashboards tidy.",
                "обновляет текущую карточку управления и не засоряет чат.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Messages),
            localized(
                language,
                "sends each result as a separate chat message when history matters.",
                "отправляет каждый результат отдельным сообщением, когда важна история.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Smart),
            localized(
                language,
                "uses cards for control screens and messages for AI/history.",
                "использует карточки для управления и сообщения для ИИ/истории.",
            ),
        ),
        String::new(),
        localized(
            language,
            "Settings screens always stay in Card mode so changes edit the same panel.",
            "Экраны настроек всегда остаются в режиме карточки, чтобы изменения обновляли ту же панель.",
        )
        .to_string(),
    ];
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_ai_preferences_result(
    _response: &TelegramControlSettingsResponse,
    notice: Option<&str>,
    language: TelegramLanguage,
) -> String {
    let mut lines = vec![html_bold(t(language, TextKey::Ai))];
    if let Some(notice) = notice {
        lines.extend([String::new(), html_escape(notice)]);
    }
    lines.extend([
        String::new(),
        display_mode_description(
            t(language, TextKey::Ai),
            localized(
                language,
                "turns natural-language control and answers on or off for Telegram.",
                "включает или выключает управление и ответы на естественном языке.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::GroupSafety),
            localized(
                language,
                "keeps group chats read-only or allows guarded confirmations.",
                "оставляет группы в режиме чтения или разрешает подтверждения.",
            ),
        ),
        String::new(),
        display_mode_description(
            localized(language, "Modes", "Режимы"),
            localized(
                language,
                "chooses which AI actions are available: routing, answers, explanations, summaries, and drafts.",
                "выбирает доступные действия ИИ: маршрутизацию, ответы, объяснения, сводки и черновики.",
            ),
        ),
        String::new(),
        display_mode_description(
            localized(language, "Memory", "Память"),
            localized(
                language,
                "sets how long recent Telegram context remains useful for follow-up requests.",
                "задает, как долго контекст Telegram полезен для уточняющих запросов.",
            ),
        ),
    ]);
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_voice_settings_result(
    _response: &TelegramControlSettingsResponse,
    notice: Option<&str>,
    language: TelegramLanguage,
) -> String {
    let mut lines = vec![html_bold(t(language, TextKey::Voice))];
    if let Some(notice) = notice {
        lines.extend([String::new(), html_escape(notice)]);
    }
    lines.extend([
        String::new(),
        display_mode_description(
            t(language, TextKey::Voice),
            localized(
                language,
                "lets voice notes control Telegram screens and actions.",
                "позволяет голосовыми сообщениями управлять экранами и действиями.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::AiRouting),
            localized(
                language,
                "passes recognized speech into the same natural command router.",
                "передает распознанную речь в тот же роутер команд.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Speech),
            localized(
                language,
                "shows whether the transcription engine is ready for voice messages.",
                "показывает, готов ли движок распознавания речи.",
            ),
        ),
    ]);
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_notification_settings_result(
    _settings: &NotificationSettingsResponse,
    _current_chat_id: &str,
    notice: Option<&str>,
    language: TelegramLanguage,
) -> String {
    let mut lines = vec![html_bold(t(language, TextKey::Notifications))];
    if let Some(notice) = notice {
        lines.extend([String::new(), html_escape(notice)]);
    }
    lines.extend([
        String::new(),
        display_mode_description(
            localized(language, "Channels", "Каналы"),
            localized(
                language,
                "choose whether alerts stay in the app, go to Telegram, or both.",
                "выбирают, остаются ли уведомления в приложении, уходят в Telegram или в оба канала.",
            ),
        ),
        String::new(),
        display_mode_description(
            localized(language, "Spam guard", "Защита от спама"),
            localized(
                language,
                "keeps repeated Telegram alerts from flooding the chat.",
                "не дает повторяющимся уведомлениям засорять чат.",
            ),
        ),
        String::new(),
        display_mode_description(
            localized(language, "Groups", "Группы"),
            localized(
                language,
                "switch broad operational alert categories on or off.",
                "включают или выключают крупные категории операционных уведомлений.",
            ),
        ),
    ]);
    lines.join("\n")
}

fn settings_description(title: &str, rows: &[(&str, &str)]) -> String {
    let mut lines = vec![html_bold(title), String::new()];
    lines.extend(settings_description_rows(rows));
    lines.join("\n")
}

fn settings_description_rows(rows: &[(&str, &str)]) -> Vec<String> {
    let mut lines = Vec::new();
    for (index, (label, description)) in rows.iter().enumerate() {
        if index > 0 {
            lines.push(String::new());
        }
        lines.push(display_mode_description(label, description));
    }
    lines
}

fn display_screen_name(
    language: TelegramLanguage,
    screen: &str,
    fallback: &'static str,
) -> &'static str {
    if language == TelegramLanguage::English {
        return fallback;
    }
    match screen {
        "strategy" => t(language, TextKey::StrategyScreens),
        "bot" => t(language, TextKey::Bots),
        "market" => t(language, TextKey::Market),
        "stats" => t(language, TextKey::Stats),
        "ai" => t(language, TextKey::AiHistory),
        _ => fallback,
    }
}

fn cleanup_option_name(
    language: TelegramLanguage,
    key: &str,
    fallback: &'static str,
) -> &'static str {
    if language == TelegramLanguage::English {
        return fallback;
    }
    match key {
        "input_values" => t(language, TextKey::InputValues),
        "files" => t(language, TextKey::Files),
        "ai_prompts" => t(language, TextKey::AiPrompts),
        "commands" => "Команды",
        "voice" => t(language, TextKey::Voice),
        _ => fallback,
    }
}

fn display_mode_description(label: &str, description: &str) -> String {
    format!("{} - {}", html_bold(label), html_escape(description))
}

fn localized(
    language: TelegramLanguage,
    english: &'static str,
    russian: &'static str,
) -> &'static str {
    if language == TelegramLanguage::Russian {
        russian
    } else {
        english
    }
}
