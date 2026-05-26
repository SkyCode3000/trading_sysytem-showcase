use serde_json::json;

use super::constants::{DEFAULT_TEMPLATE_KIND, MAX_PHOTO_CAPTION_CHARS};
use super::presets::{builtin_presets, sample_data};
use super::render::{draft_definition_for_signal, render_template};
use super::types::{TelegramMessageTemplateButton, TelegramMessageTemplatePreviewRequest};
use super::validation::normalize_buttons;
use super::{apply_preview_overrides, render_template_preview_for_signal};

#[test]
fn custom_template_renders_known_macros() {
    let preview = render_template_preview_for_signal(
        "{{symbol}} {{signal}} {{delivery_notice}}",
        vec![],
        &sample_data(DEFAULT_TEMPLATE_KIND),
    )
    .expect("preview");

    assert!(preview.text.contains("BTCUSDT LONG"));
    assert!(preview
        .text
        .contains("Signal delivered, not trade executed."));
    assert!(preview.warnings.is_empty());
}

#[test]
fn custom_template_reports_unknown_macros() {
    let preview = render_template_preview_for_signal(
        "{{unknown_macro}}",
        vec![],
        &sample_data(DEFAULT_TEMPLATE_KIND),
    )
    .expect("preview");

    assert_eq!(preview.text, "{{unknown_macro}}");
    assert_eq!(preview.warnings, vec!["Unknown macro: unknown_macro"]);
}

#[test]
fn custom_template_rejects_relative_button_urls() {
    let result = normalize_buttons(vec![TelegramMessageTemplateButton {
        label: "Open".to_string(),
        url: "/relative".to_string(),
    }]);

    assert!(result.is_err());
}

#[test]
fn custom_template_preview_exposes_chart_photo_flag() {
    let template = draft_definition_for_signal(
        "{{symbol}}",
        vec![],
        json!({"include_chart_snapshot": true}),
    )
    .expect("template");
    let preview = render_template(&template, &sample_data(DEFAULT_TEMPLATE_KIND)).expect("preview");

    assert!(preview.has_photo);
}

#[test]
fn builtin_signal_presets_use_visible_html_formatting() {
    for preset in builtin_presets() {
        assert_eq!(preset.parse_mode, "html");
        assert!(
            preset.body.contains("<b>") && preset.body.contains("</b>"),
            "preset {} should expose bold Telegram tags in the editor",
            preset.name
        );
        assert!(
            preset.body.chars().any(|ch| !ch.is_ascii()),
            "preset {} should include tasteful emoji accents",
            preset.name
        );
    }
}

#[test]
fn preview_overrides_preset_body_for_live_editor() {
    let mut template = builtin_presets()
        .into_iter()
        .find(|preset| preset.preset_key == Some("signal_compact"))
        .expect("preset");

    apply_preview_overrides(
        &mut template,
        TelegramMessageTemplatePreviewRequest {
            template_id: None,
            preset_key: None,
            name: None,
            template_kind: None,
            body: Some("Draft {{symbol}}".to_string()),
            parse_mode: None,
            buttons: Some(vec![]),
            settings: Some(json!({"include_chart_snapshot": false})),
            sample_data: None,
        },
    )
    .expect("overrides");
    let preview = render_template(&template, &sample_data(DEFAULT_TEMPLATE_KIND)).expect("preview");

    assert_eq!(preview.text, "Draft BTCUSDT");
    assert!(!preview.has_photo);
}

#[test]
fn chart_caption_templates_enforce_telegram_photo_caption_limit() {
    let body = format!(
        "{{{{symbol}}}}\n{}",
        "x".repeat(MAX_PHOTO_CAPTION_CHARS + 1)
    );
    let template =
        draft_definition_for_signal(&body, vec![], json!({"include_chart_snapshot": true}))
            .expect("template");
    let error = render_template(&template, &sample_data(DEFAULT_TEMPLATE_KIND))
        .expect_err("caption should be rejected before provider send");

    assert!(error
        .message
        .contains("photo caption is longer than 1024 characters"));
}
