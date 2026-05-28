use crate::notification_types::NotificationSettingsResponse;
use crate::repositories::ai_gateway_run_repo::AiGatewayRunRecord;
use crate::services::telegram_control::{
    display_preferences::{
        display_screen_label, TelegramDisplayPreferences, DISPLAY_SCREEN_OPTIONS,
    },
    TelegramControlSettingsResponse,
};

use super::super::helpers::truncate_text;
use super::{html_bold, html_code, html_escape};

pub(in crate::services::telegram_control_commands) fn render_display_settings_result(
    preferences: &TelegramDisplayPreferences,
) -> String {
    let mut lines = vec![
        html_bold("Display mode"),
        String::new(),
        format!("Default: {}", html_code(preferences.default_mode.label())),
        String::new(),
        html_bold("Screens"),
    ];
    for (screen, label) in DISPLAY_SCREEN_OPTIONS {
        let mode = preferences.mode_for_screen(screen);
        lines.push(format!("{label}: {}", html_code(mode.label())));
    }
    lines.extend([
        String::new(),
        "Card edits the active panel.".to_string(),
        String::new(),
        "Messages keeps a readable chat history.".to_string(),
        String::new(),
        "Smart uses messages for AI/history and cards for control screens.".to_string(),
    ]);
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
    for (index, run) in runs.iter().take(10).enumerate() {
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
        if index + 1 < runs.len().min(10) {
            lines.push(String::new());
        }
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_display_mode_updated_result(
    preferences: &TelegramDisplayPreferences,
    screen: &str,
) -> String {
    let label = display_screen_label(screen);
    let mode = preferences.mode_for_screen(screen);
    [
        html_bold("Display mode updated"),
        String::new(),
        format!("{label}: {}", html_code(mode.label())),
        String::new(),
        "Use the buttons below to adjust another screen.".to_string(),
    ]
    .join("\n")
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
    settings: &NotificationSettingsResponse,
    current_chat_id: &str,
    notice: Option<&str>,
) -> String {
    let telegram_chat = settings.channels.telegram_chat_id.as_deref();
    let chat_label = match telegram_chat {
        Some(chat_id) if chat_id == current_chat_id => "this chat",
        Some(_) => "another chat",
        None => "not linked",
    };
    let telegram_status = if settings.channels.telegram_available {
        format!(
            "{} ({chat_label}, {})",
            on_off(settings.channels.telegram_enabled),
            source_label(&settings.channels.telegram_source)
        )
    } else {
        "Not configured".to_string()
    };

    let mut lines = vec![html_bold("Notifications")];
    if let Some(notice) = notice {
        lines.extend([String::new(), html_escape(notice)]);
    }
    lines.extend([
        String::new(),
        html_bold("Channels"),
        format!(
            "{}: {}",
            html_bold("In app"),
            html_code(on_off(settings.channels.in_app_enabled))
        ),
        format!("{}: {}", html_bold("Telegram"), html_code(&telegram_status)),
        format!(
            "{}: {}",
            html_bold("Spam guard"),
            html_code(&notification_frequency_label(
                settings.frequency.telegram_dedupe_window_seconds
            ))
        ),
        String::new(),
        html_bold("Groups"),
        format!(
            "{}: {}",
            html_bold("Compile"),
            html_code(on_off(settings.groups.script_compile_enabled))
        ),
        format!(
            "{}: {}",
            html_bold("Optimizer"),
            html_code(on_off(settings.groups.optimizer_enabled))
        ),
        format!(
            "{}: {}",
            html_bold("Bot status"),
            html_code(on_off(settings.groups.bot_status_enabled))
        ),
        String::new(),
        html_bold("Compile events"),
        event_line("Queued", settings.events.script_compile_queued_enabled),
        event_line("Started", settings.events.script_compile_started_enabled),
        event_line(
            "Completed",
            settings.events.script_compile_completed_enabled,
        ),
        event_line("Failed", settings.events.script_compile_failed_enabled),
        String::new(),
        html_bold("Optimizer events"),
        event_line("Queued", settings.events.optimizer_queued_enabled),
        event_line("Started", settings.events.optimizer_started_enabled),
        event_line("Canceling", settings.events.optimizer_canceling_enabled),
        event_line("Completed", settings.events.optimizer_completed_enabled),
        event_line("Failed", settings.events.optimizer_failed_enabled),
        event_line("Canceled", settings.events.optimizer_canceled_enabled),
        String::new(),
        html_bold("Bot events"),
        event_line("Running", settings.events.bot_running_enabled),
        event_line("Stopped", settings.events.bot_stopped_enabled),
        event_line("Error", settings.events.bot_error_enabled),
    ]);
    lines.join("\n")
}

fn on_off(value: bool) -> &'static str {
    if value {
        "On"
    } else {
        "Off"
    }
}

fn event_line(label: &str, enabled: bool) -> String {
    format!("{label}: {}", html_code(on_off(enabled)))
}

fn notification_frequency_label(seconds: i32) -> String {
    match seconds {
        0 => "Off".to_string(),
        value if value % 3600 == 0 => format!("{}h dedupe", value / 3600),
        value if value % 60 == 0 => format!("{}m dedupe", value / 60),
        value => format!("{value}s dedupe"),
    }
}

fn source_label(value: &str) -> &'static str {
    match value {
        "personal_bot" => "personal bot",
        "workspace_default" => "workspace bot",
        "not_configured" => "no bot",
        _ => "bot",
    }
}
