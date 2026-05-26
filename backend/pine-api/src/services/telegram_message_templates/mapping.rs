use crate::repositories::telegram_message_template_repo::TelegramMessageTemplateRecord;

use super::types::{TelegramMessageTemplateResponse, TemplateDefinition};

pub(super) fn record_response(
    record: TelegramMessageTemplateRecord,
) -> TelegramMessageTemplateResponse {
    let buttons = serde_json::from_value(record.buttons.clone()).unwrap_or_default();
    TelegramMessageTemplateResponse {
        id: Some(record.id.to_string()),
        preset_key: None,
        name: record.name,
        description: record.description,
        template_kind: record.template_kind,
        body: record.body,
        parse_mode: record.parse_mode,
        buttons,
        settings: record.settings,
        is_default: record.is_default,
        is_enabled: record.is_enabled,
        is_builtin: false,
        created_at: Some(record.created_at.timestamp_millis()),
        updated_at: Some(record.updated_at.timestamp_millis()),
    }
}

pub(super) fn definition_response(template: TemplateDefinition) -> TelegramMessageTemplateResponse {
    TelegramMessageTemplateResponse {
        id: None,
        preset_key: template.preset_key.map(ToOwned::to_owned),
        name: template.name,
        description: template.description,
        template_kind: template.template_kind,
        body: template.body,
        parse_mode: template.parse_mode,
        buttons: template.buttons,
        settings: template.settings,
        is_default: template.is_default,
        is_enabled: template.is_enabled,
        is_builtin: template.is_builtin,
        created_at: None,
        updated_at: None,
    }
}

pub(super) fn record_definition(record: TelegramMessageTemplateRecord) -> TemplateDefinition {
    TemplateDefinition {
        preset_key: None,
        name: record.name,
        description: record.description,
        template_kind: record.template_kind,
        body: record.body,
        parse_mode: record.parse_mode,
        buttons: serde_json::from_value(record.buttons).unwrap_or_default(),
        settings: record.settings,
        is_default: record.is_default,
        is_enabled: record.is_enabled,
        is_builtin: false,
    }
}
