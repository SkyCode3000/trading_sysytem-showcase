use crate::repositories::ai_gateway_run_repo::AiGatewayRunRecord;
use crate::services::telegram_control::display_preferences::{
    display_screen_label, TelegramDisplayPreferences, DISPLAY_SCREEN_OPTIONS,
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
    ];
    for (screen, label) in DISPLAY_SCREEN_OPTIONS {
        let mode = preferences.mode_for_screen(screen);
        lines.push(format!("{label}: {}", html_code(mode.label())));
    }
    lines.extend([
        String::new(),
        "Card edits the active panel.".to_string(),
        "Messages keeps a readable chat history.".to_string(),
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
