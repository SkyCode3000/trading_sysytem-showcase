use crate::notification_types::NotificationSettingsResponse;
use crate::repositories::ai_gateway_run_repo::AiGatewayRunRecord;
use crate::services::telegram_control::ui_preferences::TelegramLanguage;
use crate::services::telegram_control::{
    display_preferences::{TelegramDisplayPreferences, DISPLAY_SCREEN_OPTIONS},
    i18n::{icon_group_label, icon_option_label, phrase, t, TextKey},
    ui_preferences::{TelegramUiPreferences, CLEANUP_OPTIONS, ICON_OPTIONS, ICON_PALETTE_GROUPS},
    TelegramControlSettingsResponse,
};

use super::super::formatting::TelegramFormatContext;
use super::super::helpers::truncate_text;
use super::{html_bold, html_code, html_escape};

pub(in crate::services::telegram_control_commands) fn render_display_settings_result(
    _preferences: &TelegramDisplayPreferences,
    language: TelegramLanguage,
    hints_enabled: bool,
) -> String {
    if !hints_enabled {
        return html_bold(t(language, TextKey::DisplayMode));
    }
    let lines = vec![
        html_bold(t(language, TextKey::DisplayMode)),
        String::new(),
        display_mode_description(
            t(language, TextKey::DisplayMode),
            phrase(
                language,
                "chooses how each Telegram screen behaves when it is opened or refreshed.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Card),
            phrase(
                language,
                "updates the active control card, keeping settings and dashboards tidy.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Messages),
            phrase(
                language,
                "sends each result as a separate chat message when history matters.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Smart),
            phrase(
                language,
                "uses cards for control screens and messages for AI/history.",
            ),
        ),
        String::new(),
        phrase(
            language,
            "Settings screens always stay in Card mode so changes edit the same panel.",
        )
        .to_string(),
        String::new(),
        format!(
            "{} {}.",
            phrase(language, "Use the buttons below to choose a mode for"),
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
    hints_enabled: bool,
) -> String {
    let (title, items): (&str, Vec<(&str, &str)>) = match group {
        "interface" => (
            t(language, TextKey::Interface),
            vec![
                (
                    t(language, TextKey::DisplayMode),
                    phrase(language, "controls card, message, and smart display behavior."),
                ),
                (
                    t(language, TextKey::ChartTheme),
                    phrase(language, "chooses dark or light chart snapshots."),
                ),
                (
                    t(language, TextKey::Keyboard),
                    phrase(language, "customizes the reply keyboard under the message field."),
                ),
                (
                    t(language, TextKey::Icons),
                    phrase(
                        language,
                        "customizes checkmarks, navigation marks, status dots, trade icons, and metric-level symbols.",
                    ),
                ),
                (
                    t(language, TextKey::Time),
                    phrase(language, "chooses local, UTC, or exchange time on Telegram cards."),
                ),
                (
                    t(language, TextKey::Pagination),
                    phrase(language, "sets how many rows each paged list shows."),
                ),
            ],
        ),
        "market" => (
            t(language, TextKey::Market),
            vec![
                (
                    t(language, TextKey::TradingPairs),
                    phrase(language, "sets global quick pair buttons for chart screens."),
                ),
                (
                    t(language, TextKey::Timeframes),
                    phrase(language, "sets global quick interval buttons for chart screens."),
                ),
            ],
        ),
        "formats" => (
            t(language, TextKey::Formats),
            vec![
                (
                    t(language, TextKey::Numbers),
                    phrase(language, "chooses full, short, compact, or smart number display."),
                ),
                (
                    t(language, TextKey::Percent),
                    phrase(language, "sets percent style and precision for each metric type."),
                ),
                (
                    t(language, TextKey::Units),
                    phrase(language, "chooses money, time, large-number, and position suffixes."),
                ),
            ],
        ),
        "automation" => (
            t(language, TextKey::Automation),
            vec![
                (
                    t(language, TextKey::Notifications),
                    phrase(language, "controls alert delivery and Telegram noise limits."),
                ),
                (
                    t(language, TextKey::Ai),
                    phrase(language, "controls natural-language routing and AI answers."),
                ),
                (
                    t(language, TextKey::Voice),
                    phrase(language, "controls voice commands and speech recognition status."),
                ),
                (
                    t(language, TextKey::AiHistory),
                    phrase(language, "opens recent AI answers and routed commands."),
                ),
                (
                    t(language, TextKey::ChatCleanup),
                    phrase(language, "removes selected user inputs after processing."),
                ),
            ],
        ),
        _ => (t(language, TextKey::Settings), Vec::new()),
    };
    let mut lines = vec![html_bold(title), String::new()];
    if items.is_empty() {
        lines.push(phrase(language, "Choose a settings group.").to_string());
    } else if !hints_enabled {
        lines.truncate(1);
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
    settings_description_for_preferences(
        preferences,
        t(language, TextKey::Pagination),
        &[
            (
                t(language, TextKey::Pagination),
                phrase(
                    language,
                    "controls how many rows appear on one Telegram page before Next/Prev.",
                ),
            ),
            (
                t(language, TextKey::StrategyList),
                phrase(language, "sets the page size for every strategy list."),
            ),
            (
                t(language, TextKey::BotList),
                phrase(language, "sets the page size for the bot list."),
            ),
            (
                t(language, TextKey::BotTrades),
                phrase(language, "sets how many bot fills are shown at once."),
            ),
            (
                phrase(language, "Strategy trades"),
                phrase(language, "sets how many backtest trades are shown at once."),
            ),
            (
                t(language, TextKey::AiHistory),
                phrase(language, "sets how many AI history rows are shown at once."),
            ),
        ],
    )
}

pub(in crate::services::telegram_control_commands) fn render_chart_theme_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    settings_description_for_preferences(
        preferences,
        t(language, TextKey::ChartTheme),
        &[
            (
                t(language, TextKey::ChartTheme),
                phrase(
                    language,
                    "chooses how chart images are rendered in Telegram.",
                ),
            ),
            (
                t(language, TextKey::Dark),
                phrase(
                    language,
                    "uses a dark chart palette for dark Telegram themes.",
                ),
            ),
            (
                t(language, TextKey::Light),
                phrase(
                    language,
                    "uses a light chart palette for bright screens and screenshots.",
                ),
            ),
            (
                phrase(language, "Preview"),
                phrase(
                    language,
                    "shows a cached chart example so this settings page opens instantly.",
                ),
            ),
        ],
    )
}

pub(in crate::services::telegram_control_commands) fn render_cleanup_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    if !preferences.hints_enabled {
        return html_bold(t(language, TextKey::ChatCleanup));
    }
    [
        html_bold(t(language, TextKey::ChatCleanup)),
        String::new(),
        display_mode_description(
            t(language, TextKey::Cleanup),
            phrase(
                language,
                "removes selected user messages after the bot has processed them.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::InputValues),
            phrase(
                language,
                "cleans one-off values such as parameter edits and manual list entries.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Files),
            phrase(
                language,
                "cleans uploaded text files after strategy import finishes.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::AiPrompts),
            phrase(
                language,
                "cleans natural-language questions and routing prompts after a reply.",
            ),
        ),
        String::new(),
        display_mode_description(
            phrase(language, "Commands"),
            phrase(
                language,
                "cleans direct command messages after the command is handled.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Voice),
            phrase(
                language,
                "cleans voice notes after transcription and routing.",
            ),
        ),
        String::new(),
        format!(
            "{} {}.",
            phrase(
                language,
                "Use the rows below to choose what should disappear from the chat. Categories:"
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
    if !preferences.hints_enabled {
        return html_bold(t(language, TextKey::Keyboard));
    }
    settings_description_for_preferences(
        preferences,
        t(language, TextKey::Keyboard),
        &[
            (
                t(language, TextKey::Keyboard),
                phrase(
                    language,
                    "chooses which reply keyboard buttons appear under the message field.",
                ),
            ),
            (
                phrase(language, "Selection"),
                phrase(
                    language,
                    "tap one or several rows to show edit and delete actions.",
                ),
            ),
            (
                phrase(language, "Order"),
                phrase(
                    language,
                    "arrow buttons move items up or down without changing their meaning.",
                ),
            ),
            (
                t(language, TextKey::NewCard),
                phrase(
                    language,
                    "opens another card for the current workspace flow when history is useful.",
                ),
            ),
        ],
    )
}

pub(in crate::services::telegram_control_commands) fn render_keyboard_button_edit_result(
    language: TelegramLanguage,
    label: &str,
    source: &str,
    source_picker: bool,
) -> String {
    if source_picker {
        return [
            html_bold(phrase(language, "Source")),
            String::new(),
            html_escape(phrase(
                language,
                "Choose what this reply keyboard button should open.",
            )),
        ]
        .join("\n");
    }
    [
        html_bold(phrase(language, "Edit")),
        String::new(),
        format!(
            "{} {}",
            html_bold(phrase(language, "Name")),
            html_escape(label)
        ),
        format!(
            "{} {}",
            html_bold(phrase(language, "Source")),
            html_escape(source)
        ),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_keyboard_add_sources_result(
    language: TelegramLanguage,
) -> String {
    [
        html_bold(phrase(language, "Add")),
        String::new(),
        html_escape(phrase(
            language,
            "Choose one or more screens to add to the reply keyboard.",
        )),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_settings_about_result(
    language: TelegramLanguage,
) -> String {
    [
        html_bold(t(language, TextKey::About)),
        String::new(),
        format!(
            "{} {}",
            html_bold(phrase(language, "Developer")),
            html_escape("@sky_fx")
        ),
        format!(
            "{} {}",
            html_bold(phrase(language, "Telegram")),
            html_escape("https://t.me/sky_fx")
        ),
        String::new(),
        html_escape(phrase(
            language,
            "Pine Control is developed for fast strategy research, bot supervision, chart review and Telegram operations.",
        )),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_icon_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    settings_description_for_preferences(
        preferences,
        t(language, TextKey::Icons),
        &[
            (
                t(language, TextKey::Icons),
                phrase(
                    language,
                    "customizes checkmarks, navigation marks, status dots, trade icons, and metric-level symbols.",
                ),
            ),
            (
                phrase(language, "Icon picker"),
                phrase(language, "opens a grouped emoji grid for each UI role."),
            ),
            (
                phrase(language, "Numeric controls"),
                phrase(
                    language,
                    "chooses whether numeric parameter buttons use + - or the selected arrow pair.",
                ),
            ),
            (
                t(language, TextKey::IconArrowPair),
                phrase(language, "Use arrow pairs for select-style controls."),
            ),
        ],
    )
}

pub(in crate::services::telegram_control_commands) fn render_icon_picker_result(
    preferences: &TelegramUiPreferences,
    key: &str,
    group: &str,
) -> String {
    let language = preferences.language;
    if !preferences.hints_enabled {
        return html_bold(phrase(language, "Icon picker"));
    }
    let option = ICON_OPTIONS
        .iter()
        .find(|option| option.callback_key == key || option.key == key)
        .unwrap_or(&ICON_OPTIONS[0]);
    let group = ICON_PALETTE_GROUPS
        .iter()
        .find(|candidate| candidate.callback_key == group || candidate.key == group)
        .unwrap_or(&ICON_PALETTE_GROUPS[0]);
    [
        html_bold(phrase(language, "Icon picker")),
        String::new(),
        display_mode_description(
            &format!(
                "{} {}",
                phrase(language, "Select an emoji for"),
                icon_option_label(language, option.key, option.label)
            ),
            preferences.icons.icon(option.key),
        ),
        String::new(),
        display_mode_description(
            &icon_group_label(language, group.key, group.label),
            phrase(
                language,
                "Use the group buttons to switch the 5-column emoji grid.",
            ),
        ),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_time_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    settings_description_for_preferences(
        preferences,
        t(language, TextKey::Time),
        &[
            (
                t(language, TextKey::Time),
                phrase(
                    language,
                    "chooses the time basis used in Telegram cards and lists.",
                ),
            ),
            (
                t(language, TextKey::LocalTime),
                phrase(language, "shows timestamps in the user's local time zone."),
            ),
            (
                "UTC",
                phrase(
                    language,
                    "shows exchange-neutral timestamps for audits and logs.",
                ),
            ),
            (
                t(language, TextKey::ExchangeTime),
                phrase(
                    language,
                    "uses the market/exchange time basis where available.",
                ),
            ),
        ],
    )
}

pub(in crate::services::telegram_control_commands) fn render_language_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    settings_description_for_preferences(
        preferences,
        t(language, TextKey::Language),
        &[
            (
                t(language, TextKey::Language),
                phrase(
                    language,
                    "switches Telegram card text, inline buttons, and reply keyboard labels.",
                ),
            ),
            (
                t(language, TextKey::Russian),
                phrase(
                    language,
                    "uses Russian wording for the Telegram control interface.",
                ),
            ),
            (
                t(language, TextKey::English),
                phrase(
                    language,
                    "uses English wording for the Telegram control interface.",
                ),
            ),
        ],
    )
}

pub(in crate::services::telegram_control_commands) fn render_number_format_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    if !preferences.hints_enabled {
        return html_bold(t(language, TextKey::NumberFormat));
    }
    [
        html_bold(t(language, TextKey::NumberFormat)),
        String::new(),
        display_mode_description(
            t(language, TextKey::NumberFormat),
            phrase(
                language,
                "controls how large and small numeric values are displayed.",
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
            phrase(
                language,
                "small values stay full, large values are shortened.",
            ),
        ),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_percent_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    if !preferences.hints_enabled {
        return html_bold(t(language, TextKey::PercentFormat));
    }
    [
        html_bold(t(language, TextKey::PercentFormat)),
        String::new(),
        display_mode_description(
            t(language, TextKey::PercentFormat),
            phrase(
                language,
                "controls percent signs, spacing, commas, and precision per metric type.",
            ),
        ),
        String::new(),
        display_mode_description(
            phrase(language, "Style"),
            phrase(language, "+2.45%, 2.45 %, +2,45%, or 2.45 pct."),
        ),
        String::new(),
        display_mode_description(
            phrase(language, "Metric type"),
            phrase(
                language,
                "keeps separate rules for PnL, winrate, drawdown, commission, and tiny values.",
            ),
        ),
        String::new(),
        display_mode_description(
            phrase(language, "Precision"),
            phrase(language, "0, 1, 2, 3, or auto per percent type."),
        ),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_units_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    let language = preferences.language;
    if !preferences.hints_enabled {
        return html_bold(t(language, TextKey::Units));
    }
    [
        html_bold(t(language, TextKey::Units)),
        String::new(),
        display_mode_description(
            t(language, TextKey::Units),
            phrase(
                language,
                "controls suffixes used in Telegram cards and metric rows.",
            ),
        ),
        String::new(),
        display_mode_description(t(language, TextKey::Money), phrase(language, "USDT or $.")),
        String::new(),
        display_mode_description(
            t(language, TextKey::TimeUnits),
            phrase(language, "min/h/d or м/ч/д."),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::LargeNumbers),
            phrase(language, "K/M/B or тыс/млн/млрд."),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::PositionUnits),
            phrase(language, "Lots, Contracts, or Coins."),
        ),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_display_mode_updated_result(
    _preferences: &TelegramDisplayPreferences,
    language: TelegramLanguage,
    hints_enabled: bool,
    _screen: &str,
) -> String {
    if !hints_enabled {
        return html_bold(phrase(language, "Display mode updated"));
    }
    let lines = vec![
        html_bold(phrase(language, "Display mode updated")),
        String::new(),
        display_mode_description(
            t(language, TextKey::Card),
            phrase(
                language,
                "updates the active control card, keeping settings and dashboards tidy.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Messages),
            phrase(
                language,
                "sends each result as a separate chat message when history matters.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Smart),
            phrase(
                language,
                "uses cards for control screens and messages for AI/history.",
            ),
        ),
        String::new(),
        phrase(
            language,
            "Settings screens always stay in Card mode so changes edit the same panel.",
        )
        .to_string(),
    ];
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_ai_preferences_result(
    _response: &TelegramControlSettingsResponse,
    notice: Option<&str>,
    language: TelegramLanguage,
    hints_enabled: bool,
) -> String {
    let mut lines = vec![html_bold(t(language, TextKey::Ai))];
    if let Some(notice) = notice {
        lines.extend([String::new(), html_escape(notice)]);
    }
    if !hints_enabled {
        return lines.join("\n");
    }
    lines.extend([
        String::new(),
        display_mode_description(
            t(language, TextKey::Ai),
            phrase(language, "turns natural-language control and answers on or off for Telegram."),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::GroupSafety),
            phrase(language, "keeps group chats read-only or allows guarded confirmations."),
        ),
        String::new(),
        display_mode_description(
            phrase(language, "Modes"),
            phrase(language, "chooses which AI actions are available: routing, answers, explanations, summaries, and drafts."),
        ),
        String::new(),
        display_mode_description(
            phrase(language, "Memory"),
            phrase(language, "sets how long recent Telegram context remains useful for follow-up requests."),
        ),
    ]);
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_voice_settings_result(
    _response: &TelegramControlSettingsResponse,
    notice: Option<&str>,
    language: TelegramLanguage,
    hints_enabled: bool,
) -> String {
    let mut lines = vec![html_bold(t(language, TextKey::Voice))];
    if let Some(notice) = notice {
        lines.extend([String::new(), html_escape(notice)]);
    }
    if !hints_enabled {
        return lines.join("\n");
    }
    lines.extend([
        String::new(),
        display_mode_description(
            t(language, TextKey::Voice),
            phrase(
                language,
                "lets voice notes control Telegram screens and actions.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::AiRouting),
            phrase(
                language,
                "passes recognized speech into the same natural command router.",
            ),
        ),
        String::new(),
        display_mode_description(
            t(language, TextKey::Speech),
            phrase(
                language,
                "shows whether the transcription engine is ready for voice messages.",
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
    hints_enabled: bool,
) -> String {
    let mut lines = vec![html_bold(t(language, TextKey::Notifications))];
    if let Some(notice) = notice {
        lines.extend([String::new(), html_escape(notice)]);
    }
    if !hints_enabled {
        return lines.join("\n");
    }
    lines.extend([
        String::new(),
        display_mode_description(
            phrase(language, "Channels"),
            phrase(
                language,
                "choose whether alerts stay in the app, go to Telegram, or both.",
            ),
        ),
        String::new(),
        display_mode_description(
            phrase(language, "Spam guard"),
            phrase(
                language,
                "keeps repeated Telegram alerts from flooding the chat.",
            ),
        ),
        String::new(),
        display_mode_description(
            phrase(language, "Groups"),
            phrase(
                language,
                "switch broad operational alert categories on or off.",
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

fn settings_description_for_preferences(
    preferences: &TelegramUiPreferences,
    title: &str,
    rows: &[(&str, &str)],
) -> String {
    if !preferences.hints_enabled {
        return html_bold(title);
    }
    settings_description(title, rows)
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
        "commands" => phrase(language, "Commands"),
        "voice" => t(language, TextKey::Voice),
        _ => fallback,
    }
}

fn display_mode_description(label: &str, description: &str) -> String {
    format!("{} - {}", html_bold(label), html_escape(description))
}
