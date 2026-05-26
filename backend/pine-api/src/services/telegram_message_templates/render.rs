use std::collections::{BTreeSet, HashMap};

use serde_json::{json, Value};

use crate::error::ApiError;

use super::constants::{
    DEFAULT_PARSE_MODE, DEFAULT_TEMPLATE_KIND, MAX_BUTTONS, MAX_PHOTO_CAPTION_CHARS,
    MAX_RENDERED_CHARS,
};
use super::types::{
    TelegramMessageTemplateButton, TelegramRenderedMessagePreview, TemplateDefinition,
};
use super::validation::{normalize_body, validate_settings};

pub fn render_template_preview_for_signal(
    body: &str,
    buttons: Vec<TelegramMessageTemplateButton>,
    sample_data: &Value,
) -> Result<TelegramRenderedMessagePreview, ApiError> {
    let template = draft_definition_for_signal(body, buttons, json!({}))?;
    render_template(&template, sample_data)
}

pub(super) fn draft_definition_for_signal(
    body: &str,
    buttons: Vec<TelegramMessageTemplateButton>,
    settings: Value,
) -> Result<TemplateDefinition, ApiError> {
    validate_settings(&settings)?;
    Ok(TemplateDefinition {
        preset_key: None,
        name: "Custom signal template".to_string(),
        description: String::new(),
        template_kind: DEFAULT_TEMPLATE_KIND.to_string(),
        body: normalize_body(body)?,
        parse_mode: DEFAULT_PARSE_MODE.to_string(),
        buttons,
        settings,
        is_default: false,
        is_enabled: true,
        is_builtin: false,
    })
}

pub(super) fn render_template(
    template: &TemplateDefinition,
    sample_data: &Value,
) -> Result<TelegramRenderedMessagePreview, ApiError> {
    let values = flatten_sample(sample_data);
    let mut unknown = BTreeSet::new();
    let text = render_body(&template.body, &values, &mut unknown);
    if text.chars().count() > MAX_RENDERED_CHARS {
        return Err(ApiError::invalid_request(format!(
            "Rendered Telegram message is longer than {MAX_RENDERED_CHARS} characters."
        )));
    }
    let has_photo = template_has_chart_snapshot(template);
    if has_photo && text.chars().count() > MAX_PHOTO_CAPTION_CHARS {
        return Err(ApiError::invalid_request(format!(
            "Rendered Telegram photo caption is longer than {MAX_PHOTO_CAPTION_CHARS} characters. Disable chart snapshot or shorten the template."
        )));
    }

    let mut warnings = unknown
        .into_iter()
        .map(|key| format!("Unknown macro: {key}"))
        .collect::<Vec<_>>();
    if text.contains("Trade executed") {
        warnings.push(
            "Message says trade executed; keep Telegram signal delivery separate from execution."
                .to_string(),
        );
    }

    Ok(TelegramRenderedMessagePreview {
        character_count: text.chars().count(),
        text,
        parse_mode: template.parse_mode.clone(),
        buttons: template.buttons.clone(),
        has_photo,
        warnings,
        telegram_limits: json!({
            "message_text": MAX_RENDERED_CHARS,
            "buttons": MAX_BUTTONS,
            "photo_caption": MAX_PHOTO_CAPTION_CHARS,
            "parse_modes": ["plain", "markdown", "html"],
        }),
    })
}

fn template_has_chart_snapshot(template: &TemplateDefinition) -> bool {
    template
        .settings
        .get("include_chart_snapshot")
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

fn render_body(
    body: &str,
    values: &HashMap<String, String>,
    unknown: &mut BTreeSet<String>,
) -> String {
    let mut rendered = String::with_capacity(body.len());
    let mut rest = body;
    while let Some(start) = rest.find("{{") {
        let (before, after_start) = rest.split_at(start);
        rendered.push_str(before);
        let after_start = &after_start[2..];
        let Some(end) = after_start.find("}}") else {
            rendered.push_str("{{");
            rendered.push_str(after_start);
            return rendered;
        };
        let key = after_start[..end].trim();
        if let Some(value) = values.get(key) {
            rendered.push_str(value);
        } else {
            unknown.insert(key.to_string());
            rendered.push_str("{{");
            rendered.push_str(key);
            rendered.push_str("}}");
        }
        rest = &after_start[end + 2..];
    }
    rendered.push_str(rest);
    rendered
}

fn flatten_sample(sample: &Value) -> HashMap<String, String> {
    let mut values = HashMap::new();
    if let Some(object) = sample.as_object() {
        for (key, value) in object {
            values.insert(key.clone(), value_to_string(value));
        }
    }
    values
}

fn value_to_string(value: &Value) -> String {
    match value {
        Value::Null => String::new(),
        Value::String(value) => value.clone(),
        Value::Number(value) => value.to_string(),
        Value::Bool(value) => value.to_string(),
        Value::Array(_) | Value::Object(_) => value.to_string(),
    }
}
