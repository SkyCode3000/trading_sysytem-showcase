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
                .map(|(_, label)| *label)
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
    let (title, items) = match group {
        "interface" => (
            t(language, TextKey::Interface),
            vec![
                t(language, TextKey::DisplayMode),
                t(language, TextKey::ChartTheme),
                t(language, TextKey::Keyboard),
                t(language, TextKey::Time),
                t(language, TextKey::Pagination),
            ],
        ),
        "market" => (
            t(language, TextKey::Market),
            vec![
                t(language, TextKey::TradingPairs),
                t(language, TextKey::Timeframes),
            ],
        ),
        "formats" => (
            t(language, TextKey::Formats),
            vec![
                t(language, TextKey::Numbers),
                t(language, TextKey::Percent),
                t(language, TextKey::Units),
            ],
        ),
        "automation" => (
            t(language, TextKey::Automation),
            vec![
                t(language, TextKey::Notifications),
                t(language, TextKey::Ai),
                t(language, TextKey::Voice),
                t(language, TextKey::AiHistory),
                t(language, TextKey::ChatCleanup),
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
        lines.push(html_escape(&items.join(" • ")));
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
    html_bold(t(preferences.language, TextKey::Pagination))
}

pub(in crate::services::telegram_control_commands) fn render_chart_theme_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    html_bold(t(preferences.language, TextKey::ChartTheme))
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
        format!(
            "{} {}.",
            localized(
                language,
                "Use the rows below to choose what should disappear from the chat. Categories:",
                "Кнопками ниже выбери, что удалять из чата. Категории:"
            ),
            CLEANUP_OPTIONS
                .iter()
                .map(|option| option.label)
                .collect::<Vec<_>>()
                .join(", ")
        ),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_keyboard_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    html_bold(t(preferences.language, TextKey::Keyboard))
}

pub(in crate::services::telegram_control_commands) fn render_time_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    html_bold(t(preferences.language, TextKey::Time))
}

pub(in crate::services::telegram_control_commands) fn render_language_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    html_bold(t(preferences.language, TextKey::Language))
}

pub(in crate::services::telegram_control_commands) fn render_number_format_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    [
        html_bold(t(language, TextKey::NumberFormat)),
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
            localized(language, "Style", "Стиль"),
            "+2.45%, 2.45 %, +2,45%, or 2.45 pct.",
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
        display_mode_description(t(language, TextKey::Money), "USDT or $."),
        String::new(),
        display_mode_description("Time units", "min/h/d or м/ч/д."),
        String::new(),
        display_mode_description("Large numbers", "K/M/B or тыс/млн/млрд."),
        String::new(),
        display_mode_description(
            t(language, TextKey::PositionUnits),
            "Lots, Contracts, or Coins.",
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
            "Modes",
            "chooses which AI actions are available: routing, answers, explanations, summaries, and drafts.",
        ),
        String::new(),
        display_mode_description(
            "Memory",
            "sets how long recent Telegram context remains useful for follow-up requests.",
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
            "Channels",
            "choose whether alerts stay in the app, go to Telegram, or both.",
        ),
        String::new(),
        display_mode_description(
            "Spam guard",
            "keeps repeated Telegram alerts from flooding the chat.",
        ),
        String::new(),
        display_mode_description(
            "Groups",
            "switch broad operational alert categories on or off.",
        ),
    ]);
    lines.join("\n")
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
