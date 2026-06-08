use serde_json::{json, Value};
use uuid::Uuid;

use crate::delivery::{DeliveryAuditContext, DeliveryButton, DeliveryPayload, DeliveryPhoto};
use crate::error::ApiError;
use crate::notification_types::parse_notification_preferences;
use crate::repositories::telegram_message_template_repo::{
    CreateTelegramMessageTemplateParams, UpdateTelegramMessageTemplateParams,
};
use crate::repositories::user_repo::UserRepository;
use crate::services::chart_snapshots;
use crate::services::query::{
    optional_trimmed_owned as optional_trim, required_trimmed as normalize_required,
};
use crate::state::AppState;

mod constants;
mod mapping;
mod presets;
mod render;
mod storage;
mod types;
mod validation;

use constants::{DEFAULT_PARSE_MODE, DEFAULT_TEMPLATE_KIND};
use mapping::{definition_response, record_definition, record_response};
use presets::{builtin_presets, default_custom_body, sample_data, supported_macros};
use render::render_template;
use storage::{map_write_error, repo};
use types::TemplateDefinition;
#[allow(unused_imports)]
pub use types::{
    CreateTelegramMessageTemplateRequest, TelegramMessageTemplateButton,
    TelegramMessageTemplateMutationResponse, TelegramMessageTemplatePreviewRequest,
    TelegramMessageTemplatePreviewResponse, TelegramMessageTemplateResponse,
    TelegramMessageTemplateTestSendRequest, TelegramMessageTemplateTestSendResponse,
    TelegramMessageTemplatesQuery, TelegramMessageTemplatesResponse,
    TelegramRenderedMessagePreview, TelegramTemplateMacro, UpdateTelegramMessageTemplateRequest,
};
use validation::{
    normalize_body, normalize_buttons, telegram_parse_mode, validate_parse_mode, validate_settings,
    validate_template_kind,
};

pub async fn list(
    state: &AppState,
    user_id: Uuid,
    query: TelegramMessageTemplatesQuery,
) -> Result<TelegramMessageTemplatesResponse, ApiError> {
    let template_kind = optional_trim(query.template_kind.as_deref())
        .unwrap_or_else(|| DEFAULT_TEMPLATE_KIND.to_string());
    validate_template_kind(&template_kind)?;

    let records = repo(state)
        .list_for_user(user_id, Some(&template_kind))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(TelegramMessageTemplatesResponse {
        templates: records.into_iter().map(record_response).collect(),
        presets: builtin_presets()
            .into_iter()
            .filter(|template| template.template_kind == template_kind)
            .map(definition_response)
            .collect(),
        macros: supported_macros(),
    })
}

pub async fn create(
    state: &AppState,
    user_id: Uuid,
    req: CreateTelegramMessageTemplateRequest,
) -> Result<TelegramMessageTemplateMutationResponse, ApiError> {
    let name = normalize_required("name", &req.name)?;
    let description = optional_trim(req.description.as_deref()).unwrap_or_default();
    let template_kind = optional_trim(req.template_kind.as_deref())
        .unwrap_or_else(|| DEFAULT_TEMPLATE_KIND.to_string());
    let parse_mode =
        optional_trim(req.parse_mode.as_deref()).unwrap_or_else(|| DEFAULT_PARSE_MODE.to_string());
    let body = normalize_body(&req.body)?;
    let buttons = normalize_buttons(req.buttons.unwrap_or_default())?;
    let settings = req.settings.unwrap_or_else(|| json!({}));

    validate_template_kind(&template_kind)?;
    validate_parse_mode(&parse_mode)?;
    validate_settings(&settings)?;

    let template = repo(state)
        .create(CreateTelegramMessageTemplateParams {
            user_id,
            name: &name,
            description: &description,
            template_kind: &template_kind,
            body: &body,
            parse_mode: &parse_mode,
            buttons: &serde_json::to_value(&buttons).unwrap_or_else(|_| json!([])),
            settings: &settings,
            is_default: req.is_default.unwrap_or(false),
            is_enabled: req.is_enabled.unwrap_or(true),
        })
        .await
        .map_err(map_write_error)?;

    Ok(TelegramMessageTemplateMutationResponse {
        template: record_response(template),
    })
}

pub async fn update(
    state: &AppState,
    user_id: Uuid,
    template_id: Uuid,
    req: UpdateTelegramMessageTemplateRequest,
) -> Result<TelegramMessageTemplateMutationResponse, ApiError> {
    let name = req
        .name
        .as_deref()
        .map(|value| normalize_required("name", value))
        .transpose()?;
    let description = req
        .description
        .as_deref()
        .map(|value| optional_trim(Some(value)).unwrap_or_default());
    let body = req.body.as_deref().map(normalize_body).transpose()?;
    let parse_mode = req
        .parse_mode
        .as_deref()
        .map(|value| normalize_required("parse_mode", value))
        .transpose()?;
    if let Some(value) = parse_mode.as_deref() {
        validate_parse_mode(value)?;
    }
    let buttons = req.buttons.map(normalize_buttons).transpose()?;
    let settings = req.settings;
    if let Some(settings) = settings.as_ref() {
        validate_settings(settings)?;
    }

    let template = repo(state)
        .update(
            user_id,
            template_id,
            UpdateTelegramMessageTemplateParams {
                name,
                description,
                body,
                parse_mode,
                buttons: buttons.map(|buttons| serde_json::to_value(buttons).unwrap_or(json!([]))),
                settings,
                is_default: req.is_default,
                is_enabled: req.is_enabled,
            },
        )
        .await
        .map_err(map_write_error)?
        .ok_or_else(|| ApiError::not_found("Telegram message template not found"))?;

    Ok(TelegramMessageTemplateMutationResponse {
        template: record_response(template),
    })
}

pub async fn delete(state: &AppState, user_id: Uuid, template_id: Uuid) -> Result<(), ApiError> {
    let deleted = repo(state)
        .delete_for_user(user_id, template_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if !deleted {
        return Err(ApiError::not_found("Telegram message template not found"));
    }
    Ok(())
}

pub async fn preview(
    state: &AppState,
    user_id: Uuid,
    req: TelegramMessageTemplatePreviewRequest,
) -> Result<TelegramMessageTemplatePreviewResponse, ApiError> {
    let sample_override = req.sample_data.clone();
    let template = resolve_template(state, user_id, req).await?;
    let sample = sample_override.unwrap_or_else(|| sample_data(template.template_kind.as_str()));
    let rendered = render_template(&template, &sample)?;
    Ok(TelegramMessageTemplatePreviewResponse {
        preview: rendered,
        template: definition_response(template),
        macros: supported_macros(),
    })
}

pub async fn send_test_preview(
    state: &AppState,
    user_id: Uuid,
    req: TelegramMessageTemplateTestSendRequest,
) -> Result<TelegramMessageTemplateTestSendResponse, ApiError> {
    let chat_id_override = optional_trim(req.chat_id.as_deref());
    let chart_snapshot_base64 = optional_trim(req.chart_snapshot_base64.as_deref());
    let chart_snapshot_filename = optional_trim(req.chart_snapshot_filename.as_deref())
        .unwrap_or_else(|| "pine-telegram-preview.png".to_string());
    let chart_render_payload = req.chart_render_payload.clone();
    let chart_sample = req
        .preview
        .sample_data
        .clone()
        .unwrap_or_else(|| sample_data(DEFAULT_TEMPLATE_KIND));
    let rendered = preview(state, user_id, req.preview).await?.preview;

    let profile = UserRepository::new(state.db().pool().clone())
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;
    let preferences = parse_notification_preferences(&profile.settings);
    let chat_id = chat_id_override
        .or(preferences.telegram_chat_id)
        .ok_or_else(|| ApiError::invalid_request("Telegram chat_id is not configured."))?;

    let photo = resolve_test_photo(
        chart_snapshot_base64,
        chart_render_payload,
        rendered.has_photo,
        &chart_snapshot_filename,
        &chart_sample,
    )
    .await?;
    let buttons = rendered
        .buttons
        .iter()
        .map(|button| DeliveryButton::url(button.label.clone(), button.url.clone()))
        .collect::<Vec<_>>();
    let payload = DeliveryPayload::telegram_card_formatted(
        rendered.text.clone(),
        buttons,
        photo,
        telegram_parse_mode(rendered.parse_mode.as_str()).map(ToOwned::to_owned),
    );

    state
        .notification_service()
        .send_telegram_payload_destination(
            state.db().pool(),
            &profile.settings,
            user_id,
            "chat",
            &chat_id,
            payload,
            DeliveryAuditContext {
                event_kind: "telegram_template_test",
                source_kind: Some("telegram_template"),
                source_id: None,
                correlation_id: None,
                idempotency_key: None,
            },
        )
        .await
        .map_err(ApiError::invalid_request)?;

    Ok(TelegramMessageTemplateTestSendResponse {
        delivered: true,
        preview: rendered,
    })
}

async fn resolve_test_photo(
    chart_snapshot_base64: Option<String>,
    chart_render_payload: Option<Value>,
    should_include_photo: bool,
    filename: &str,
    chart_sample: &Value,
) -> Result<Option<DeliveryPhoto>, ApiError> {
    if let Some(bytes_base64) = chart_snapshot_base64 {
        return Ok(Some(DeliveryPhoto {
            bytes_base64,
            filename: filename.to_string(),
        }));
    }
    if !should_include_photo {
        return Ok(None);
    }

    let bytes_base64 = match chart_render_payload {
        Some(payload) => chart_snapshots::render_chart_payload_base64(payload).await?,
        None => chart_snapshots::render_sample_signal_chart_base64(chart_sample).await?,
    };
    Ok(Some(DeliveryPhoto {
        bytes_base64,
        filename: filename.to_string(),
    }))
}

async fn resolve_template(
    state: &AppState,
    user_id: Uuid,
    req: TelegramMessageTemplatePreviewRequest,
) -> Result<TemplateDefinition, ApiError> {
    let mut template = if let Some(template_id) = req.template_id {
        let record = repo(state)
            .get_for_user(user_id, template_id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
            .ok_or_else(|| ApiError::not_found("Telegram message template not found"))?;
        record_definition(record)
    } else if let Some(preset_key) = optional_trim(req.preset_key.as_deref()) {
        if let Some(preset) = builtin_presets()
            .into_iter()
            .find(|preset| preset.preset_key == Some(preset_key.as_str()))
        {
            preset
        } else {
            return Err(ApiError::invalid_request(format!(
                "Unknown Telegram message template preset: {preset_key}"
            )));
        }
    } else {
        TemplateDefinition {
            preset_key: None,
            name: "Draft".to_string(),
            description: "Unsaved draft".to_string(),
            template_kind: DEFAULT_TEMPLATE_KIND.to_string(),
            body: default_custom_body().to_string(),
            parse_mode: DEFAULT_PARSE_MODE.to_string(),
            buttons: vec![],
            settings: json!({}),
            is_default: false,
            is_enabled: true,
            is_builtin: false,
        }
    };

    apply_preview_overrides(&mut template, req)?;
    validate_template_kind(&template.template_kind)?;
    validate_parse_mode(&template.parse_mode)?;
    Ok(template)
}

fn apply_preview_overrides(
    template: &mut TemplateDefinition,
    req: TelegramMessageTemplatePreviewRequest,
) -> Result<(), ApiError> {
    if let Some(name) = optional_trim(req.name.as_deref()) {
        template.name = name;
    }
    if let Some(template_kind) = optional_trim(req.template_kind.as_deref()) {
        template.template_kind = template_kind;
    }
    if let Some(body) = req.body.as_deref() {
        template.body = normalize_body(body)?;
    }
    if let Some(parse_mode) = optional_trim(req.parse_mode.as_deref()) {
        template.parse_mode = parse_mode;
    }
    if let Some(buttons) = req.buttons {
        template.buttons = normalize_buttons(buttons)?;
    }
    if let Some(settings) = req.settings {
        validate_settings(&settings)?;
        template.settings = settings;
    }
    template.preset_key = None;
    template.is_default = false;
    template.is_enabled = true;
    template.is_builtin = false;
    Ok(())
}

pub fn render_template_preview_for_signal(
    body: &str,
    buttons: Vec<TelegramMessageTemplateButton>,
    sample_data: &Value,
) -> Result<TelegramRenderedMessagePreview, ApiError> {
    let template = render::draft_definition_for_signal(body, buttons, json!({}))?;
    render::render_template(&template, sample_data)
}

#[cfg(test)]
mod tests;
