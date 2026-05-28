use crate::notification_types::NotificationSettingsResponse;
use crate::repositories::ai_gateway_run_repo::AiGatewayRunRecord;
use crate::services::telegram_control::{
    display_preferences::{TelegramDisplayPreferences, DISPLAY_SCREEN_OPTIONS},
    ui_preferences::{TelegramUiPreferences, PAGINATION_LIST_OPTIONS},
    TelegramControlSettingsResponse,
};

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
) -> String {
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
        let time = run.created_at.format("%m-%d %H:%M UTC");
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
            html_code(&time.to_string()),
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
    let mut lines = vec![
        html_bold("Pagination"),
        String::new(),
        "Choose how many rows each Telegram list shows per page.".to_string(),
        "Each list has its own value, so mobile and desktop cards can stay comfortable."
            .to_string(),
        String::new(),
    ];
    for option in PAGINATION_LIST_OPTIONS {
        lines.push(format!(
            "{} - {} rows",
            html_bold(option.label),
            html_code(&preferences.page_size(option.key).to_string())
        ));
    }
    lines.push("Use - and + below to tune the list you care about.".to_string());
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_chart_theme_settings_result(
    preferences: &TelegramUiPreferences,
) -> String {
    [
        html_bold("Chart theme"),
        String::new(),
        format!(
            "{} - renders Telegram chart snapshots with the dark TradingView skin.",
            html_bold("Dark")
        ),
        String::new(),
        format!(
            "{} - renders Telegram chart snapshots with the light TradingView skin.",
            html_bold("Light")
        ),
        String::new(),
        format!("Current: {}", html_code(preferences.chart_theme.label())),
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
    response: &TelegramControlSettingsResponse,
    notice: Option<&str>,
) -> String {
    let settings = &response.settings;
    let modes = if settings.allowed_ai_modes.is_empty() {
        "-".to_string()
    } else {
        settings.allowed_ai_modes.join(", ")
    };
    let mut lines = vec![html_bold("AI preferences")];
    if let Some(notice) = notice {
        lines.extend([String::new(), html_escape(notice)]);
    }
    lines.extend([
        String::new(),
        format!("AI: {}", html_code(on_off(settings.ai_enabled))),
        format!("Allowed modes: {}", html_code(&modes)),
        format!(
            "Context memory: {}",
            html_code(&format!("{}h", settings.context_ttl_hours))
        ),
        format!(
            "Group safety: {}",
            html_code(if settings.group_chats_read_only {
                "read-only"
            } else {
                "write confirmations allowed"
            })
        ),
        String::new(),
        "AI can route natural text to Telegram screens and answer questions when enabled."
            .to_string(),
    ]);
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_voice_settings_result(
    response: &TelegramControlSettingsResponse,
    notice: Option<&str>,
) -> String {
    let settings = &response.settings;
    let speech = &response.speech;
    let mut lines = vec![html_bold("Voice")];
    if let Some(notice) = notice {
        lines.extend([String::new(), html_escape(notice)]);
    }
    lines.extend([
        String::new(),
        format!(
            "Voice commands: {}",
            html_code(on_off(settings.voice_enabled))
        ),
        format!("AI routing: {}", html_code(on_off(settings.ai_enabled))),
        format!("Speech engine: {}", html_code(on_off(speech.ready))),
        format!("Provider: {}", html_code(&speech.provider)),
        format!("Model: {}", html_code(&speech.model)),
        format!(
            "Limits: {}",
            html_code(&format!(
                "{}s, {} MB",
                speech.max_duration_seconds,
                speech.max_bytes / 1_048_576
            ))
        ),
        String::new(),
        html_escape(&speech.message),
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

fn on_off(value: bool) -> &'static str {
    if value {
        "On"
    } else {
        "Off"
    }
}
