use crate::notification_types::NotificationSettingsResponse;
use crate::repositories::ai_gateway_run_repo::AiGatewayRunRecord;
use crate::services::telegram_control::{
    display_preferences::{TelegramDisplayPreferences, DISPLAY_SCREEN_OPTIONS},
    ui_preferences::{TelegramUiPreferences, CLEANUP_OPTIONS},
    TelegramControlSettingsResponse,
};

use super::super::formatting::TelegramFormatContext;
use super::super::helpers::truncate_text;
use super::{html_bold, html_code, html_escape};

pub(in crate::services::telegram_control_commands) fn render_display_settings_result(
    _preferences: &TelegramDisplayPreferences,
) -> String {
    let lines = vec![
        html_bold("Display mode"),
        String::new(),
        display_mode_description(
            "Card",
            "updates the active control card, keeping settings and dashboards tidy.",
        ),
        String::new(),
        display_mode_description(
            "Messages",
            "sends each result as a separate chat message when history matters.",
        ),
        String::new(),
        display_mode_description(
            "Smart",
            "uses cards for control screens and messages for AI/history.",
        ),
        String::new(),
        "Settings screens always stay in Card mode so changes edit the same panel.".to_string(),
        String::new(),
        format!(
            "Use the buttons below to choose a mode for {} screens.",
            DISPLAY_SCREEN_OPTIONS
                .iter()
                .map(|(_, label)| *label)
                .collect::<Vec<_>>()
                .join(", ")
        ),
    ];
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
    _preferences: &TelegramUiPreferences,
) -> String {
    html_bold("Pagination")
}

pub(in crate::services::telegram_control_commands) fn render_chart_theme_settings_result(
    _preferences: &TelegramUiPreferences,
) -> String {
    html_bold("Chart theme")
}

pub(in crate::services::telegram_control_commands) fn render_cleanup_settings_result(
    _preferences: &TelegramUiPreferences,
) -> String {
    [
        html_bold("Chat cleanup"),
        String::new(),
        display_mode_description(
            "Cleanup",
            "removes selected user messages after the bot has processed them.",
        ),
        String::new(),
        display_mode_description(
            "Input values",
            "cleans one-off values such as parameter edits and manual list entries.",
        ),
        String::new(),
        display_mode_description(
            "Files",
            "cleans uploaded text files after strategy import finishes.",
        ),
        String::new(),
        display_mode_description(
            "AI prompts",
            "cleans natural-language questions and routing prompts after a reply.",
        ),
        String::new(),
        format!(
            "Use the rows below to choose what should disappear from the chat. Categories: {}.",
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
    _preferences: &TelegramUiPreferences,
) -> String {
    html_bold("Keyboard")
}

pub(in crate::services::telegram_control_commands) fn render_time_settings_result(
    _preferences: &TelegramUiPreferences,
) -> String {
    html_bold("Time")
}

pub(in crate::services::telegram_control_commands) fn render_language_settings_result(
    _preferences: &TelegramUiPreferences,
) -> String {
    html_bold("Language")
}

pub(in crate::services::telegram_control_commands) fn render_number_format_settings_result(
    _preferences: &TelegramUiPreferences,
) -> String {
    [
        html_bold("Number format"),
        String::new(),
        display_mode_description("Full", "1 250 000"),
        String::new(),
        display_mode_description("Short", "1.25M"),
        String::new(),
        display_mode_description("Compact RU", "1,25 млн"),
        String::new(),
        display_mode_description(
            "Smart",
            "small values stay full, large values are shortened.",
        ),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_percent_settings_result(
    _preferences: &TelegramUiPreferences,
) -> String {
    [
        html_bold("Percent format"),
        String::new(),
        display_mode_description("Style", "+2.45%, 2.45 %, +2,45%, or 2.45 pct."),
        String::new(),
        display_mode_description("Precision", "0, 1, 2, 3, or auto per percent type."),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_units_settings_result(
    _preferences: &TelegramUiPreferences,
) -> String {
    [
        html_bold("Units"),
        String::new(),
        display_mode_description("Money", "USDT or $."),
        String::new(),
        display_mode_description("Time units", "min/h/d or м/ч/д."),
        String::new(),
        display_mode_description("Large numbers", "K/M/B or тыс/млн/млрд."),
        String::new(),
        display_mode_description("Position units", "Lots, Contracts, or Coins."),
    ]
    .join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_display_mode_updated_result(
    _preferences: &TelegramDisplayPreferences,
    _screen: &str,
) -> String {
    let lines = vec![
        html_bold("Display mode updated"),
        String::new(),
        display_mode_description(
            "Card",
            "updates the active control card, keeping settings and dashboards tidy.",
        ),
        String::new(),
        display_mode_description(
            "Messages",
            "sends each result as a separate chat message when history matters.",
        ),
        String::new(),
        display_mode_description(
            "Smart",
            "uses cards for control screens and messages for AI/history.",
        ),
        String::new(),
        "Settings screens always stay in Card mode so changes edit the same panel.".to_string(),
    ];
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_ai_preferences_result(
    _response: &TelegramControlSettingsResponse,
    notice: Option<&str>,
) -> String {
    let mut lines = vec![html_bold("AI")];
    if let Some(notice) = notice {
        lines.extend([String::new(), html_escape(notice)]);
    }
    lines.extend([
        String::new(),
        display_mode_description(
            "AI",
            "turns natural-language control and answers on or off for Telegram.",
        ),
        String::new(),
        display_mode_description(
            "Group safety",
            "keeps group chats read-only or allows guarded confirmations.",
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
) -> String {
    let mut lines = vec![html_bold("Voice")];
    if let Some(notice) = notice {
        lines.extend([String::new(), html_escape(notice)]);
    }
    lines.extend([
        String::new(),
        display_mode_description(
            "Voice",
            "lets voice notes control Telegram screens and actions.",
        ),
        String::new(),
        display_mode_description(
            "AI routing",
            "passes recognized speech into the same natural command router.",
        ),
        String::new(),
        display_mode_description(
            "Speech",
            "shows whether the transcription engine is ready for voice messages.",
        ),
    ]);
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_notification_settings_result(
    _settings: &NotificationSettingsResponse,
    _current_chat_id: &str,
    notice: Option<&str>,
) -> String {
    let mut lines = vec![html_bold("Notifications")];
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
