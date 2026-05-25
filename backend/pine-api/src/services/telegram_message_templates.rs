use std::collections::{BTreeSet, HashMap};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::error::ErrorKind;
use uuid::Uuid;

use crate::delivery::{DeliveryAuditContext, DeliveryButton, DeliveryPayload, DeliveryPhoto};
use crate::error::ApiError;
use crate::notification_types::parse_notification_preferences;
use crate::repositories::telegram_message_template_repo::{
    CreateTelegramMessageTemplateParams, TelegramMessageTemplateRecord,
    TelegramMessageTemplateRepository, UpdateTelegramMessageTemplateParams,
};
use crate::repositories::user_repo::UserRepository;
use crate::services::chart_snapshots;
use crate::state::AppState;

const DEFAULT_TEMPLATE_KIND: &str = "signal_card";
const DEFAULT_PARSE_MODE: &str = "plain";
const DELIVERY_NOTICE: &str = "Signal delivered, not trade executed.";
const MAX_TEMPLATE_BODY_CHARS: usize = 3200;
const MAX_RENDERED_CHARS: usize = 4096;
const MAX_PHOTO_CAPTION_CHARS: usize = 1024;
const MAX_BUTTONS: usize = 100;

#[derive(Debug, Deserialize, Default)]
pub struct TelegramMessageTemplatesQuery {
    pub template_kind: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateTelegramMessageTemplateRequest {
    pub name: String,
    pub description: Option<String>,
    pub template_kind: Option<String>,
    pub body: String,
    pub parse_mode: Option<String>,
    pub buttons: Option<Vec<TelegramMessageTemplateButton>>,
    pub settings: Option<Value>,
    pub is_default: Option<bool>,
    pub is_enabled: Option<bool>,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateTelegramMessageTemplateRequest {
    pub name: Option<String>,
    pub description: Option<String>,
    pub body: Option<String>,
    pub parse_mode: Option<String>,
    pub buttons: Option<Vec<TelegramMessageTemplateButton>>,
    pub settings: Option<Value>,
    pub is_default: Option<bool>,
    pub is_enabled: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct TelegramMessageTemplatePreviewRequest {
    pub template_id: Option<Uuid>,
    pub preset_key: Option<String>,
    pub name: Option<String>,
    pub template_kind: Option<String>,
    pub body: Option<String>,
    pub parse_mode: Option<String>,
    pub buttons: Option<Vec<TelegramMessageTemplateButton>>,
    pub settings: Option<Value>,
    pub sample_data: Option<Value>,
}

#[derive(Debug, Deserialize)]
pub struct TelegramMessageTemplateTestSendRequest {
    #[serde(flatten)]
    pub preview: TelegramMessageTemplatePreviewRequest,
    pub chat_id: Option<String>,
    pub chart_snapshot_base64: Option<String>,
    pub chart_snapshot_filename: Option<String>,
    pub chart_render_payload: Option<Value>,
}

#[derive(Debug, Serialize)]
pub struct TelegramMessageTemplatesResponse {
    pub templates: Vec<TelegramMessageTemplateResponse>,
    pub presets: Vec<TelegramMessageTemplateResponse>,
    pub macros: Vec<TelegramTemplateMacro>,
}

#[derive(Debug, Serialize)]
pub struct TelegramMessageTemplateMutationResponse {
    pub template: TelegramMessageTemplateResponse,
}

#[derive(Debug, Serialize)]
pub struct TelegramMessageTemplatePreviewResponse {
    pub preview: TelegramRenderedMessagePreview,
    pub template: TelegramMessageTemplateResponse,
    pub macros: Vec<TelegramTemplateMacro>,
}

#[derive(Debug, Serialize)]
pub struct TelegramMessageTemplateTestSendResponse {
    pub delivered: bool,
    pub preview: TelegramRenderedMessagePreview,
}

#[derive(Debug, Serialize, Clone)]
pub struct TelegramMessageTemplateResponse {
    pub id: Option<String>,
    pub preset_key: Option<String>,
    pub name: String,
    pub description: String,
    pub template_kind: String,
    pub body: String,
    pub parse_mode: String,
    pub buttons: Vec<TelegramMessageTemplateButton>,
    pub settings: Value,
    pub is_default: bool,
    pub is_enabled: bool,
    pub is_builtin: bool,
    pub created_at: Option<i64>,
    pub updated_at: Option<i64>,
}

#[derive(Debug, Deserialize, Serialize, Clone, PartialEq, Eq)]
pub struct TelegramMessageTemplateButton {
    pub label: String,
    pub url: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct TelegramRenderedMessagePreview {
    pub text: String,
    pub parse_mode: String,
    pub buttons: Vec<TelegramMessageTemplateButton>,
    pub has_photo: bool,
    pub character_count: usize,
    pub warnings: Vec<String>,
    pub telegram_limits: Value,
}

#[derive(Debug, Serialize, Clone)]
pub struct TelegramTemplateMacro {
    pub key: String,
    pub label: String,
    pub sample: String,
}

#[derive(Debug, Clone)]
struct TemplateDefinition {
    preset_key: Option<&'static str>,
    name: String,
    description: String,
    template_kind: String,
    body: String,
    parse_mode: String,
    buttons: Vec<TelegramMessageTemplateButton>,
    settings: Value,
    is_default: bool,
    is_enabled: bool,
    is_builtin: bool,
}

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
        .map(|button| DeliveryButton {
            label: button.label.clone(),
            url: button.url.clone(),
        })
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

pub fn render_template_preview_for_signal(
    body: &str,
    buttons: Vec<TelegramMessageTemplateButton>,
    sample_data: &Value,
) -> Result<TelegramRenderedMessagePreview, ApiError> {
    let template = draft_definition_for_signal(body, buttons, json!({}))?;
    render_template(&template, sample_data)
}

fn draft_definition_for_signal(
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

fn render_template(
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

fn sample_data(template_kind: &str) -> Value {
    match template_kind {
        "bot_status" => json!({
            "bot_name": "BTC Trend Bot",
            "bot_status": "running",
            "symbol": "BTCUSDT",
            "timeframe": "15m",
            "mode": "paper",
            "delivery_notice": DELIVERY_NOTICE,
        }),
        "optimizer" => json!({
            "strategy_name": "Breakout v12",
            "optimizer_status": "completed",
            "best_score": "1.42",
            "run_id": "opt_01J",
            "delivery_notice": DELIVERY_NOTICE,
        }),
        _ => json!({
            "symbol": "BTCUSDT",
            "timeframe": "15m",
            "signal": "LONG",
            "strategy_name": "Breakout v12",
            "price": "68120.5",
            "signal_time": "2026-05-25 10:40 UTC",
            "mode": "paper",
            "confidence": "0.82",
            "confidence_percent": "82.0%",
            "notes": "Momentum confirmed",
            "signal_id": "sig_01J",
            "delivery_notice": DELIVERY_NOTICE,
        }),
    }
}

fn builtin_presets() -> Vec<TemplateDefinition> {
    vec![
        TemplateDefinition {
            preset_key: Some("signal_compact"),
            name: "Signal compact".to_string(),
            description: "HTML formatted signal caption for chart-first Telegram posts."
                .to_string(),
            template_kind: DEFAULT_TEMPLATE_KIND.to_string(),
            body: [
                "📈 <b>{{symbol}} / {{timeframe}}</b>",
                "🎯 <b>Signal:</b> <code>{{signal}}</code>",
                "<b>Strategy:</b> {{strategy_name}}",
                "<b>Price:</b> <code>{{price}}</code>",
                "<b>Signal ID:</b> <code>{{signal_id}}</code>",
                "",
                "{{delivery_notice}}",
            ]
            .join("\n"),
            parse_mode: "html".to_string(),
            buttons: vec![],
            settings: json!({"preset": true, "include_chart_snapshot": true}),
            is_default: true,
            is_enabled: true,
            is_builtin: true,
        },
        TemplateDefinition {
            preset_key: Some("signal_detailed"),
            name: "Signal detailed".to_string(),
            description: "HTML formatted channel post with strategy context, mode and notes."
                .to_string(),
            template_kind: DEFAULT_TEMPLATE_KIND.to_string(),
            body: [
                "📊 <b>{{symbol}} / {{timeframe}}</b>",
                "🎯 <b>Signal:</b> <code>{{signal}}</code>",
                "<b>Strategy:</b> {{strategy_name}}",
                "<b>Price:</b> <code>{{price}}</code>",
                "<b>Time:</b> {{signal_time}}",
                "<b>Mode:</b> <i>{{mode}}</i>",
                "<b>Confidence:</b> <code>{{confidence_percent}}</code>",
                "<b>Notes:</b> <i>{{notes}}</i>",
                "<b>Signal ID:</b> <code>{{signal_id}}</code>",
                "",
                "{{delivery_notice}}",
            ]
            .join("\n"),
            parse_mode: "html".to_string(),
            buttons: vec![],
            settings: json!({"preset": true, "include_chart_snapshot": true}),
            is_default: false,
            is_enabled: true,
            is_builtin: true,
        },
        TemplateDefinition {
            preset_key: Some("signal_urgent"),
            name: "Signal urgent".to_string(),
            description: "HTML formatted high visibility card for critical destinations."
                .to_string(),
            template_kind: DEFAULT_TEMPLATE_KIND.to_string(),
            body: [
                "⚡ <b>URGENT SIGNAL</b>",
                "<b>{{symbol}} / {{timeframe}}</b>",
                "🎯 <b>Signal:</b> <code>{{signal}}</code>",
                "<b>Strategy:</b> {{strategy_name}}",
                "<b>Price:</b> <code>{{price}}</code>",
                "<b>Time:</b> {{signal_time}}",
                "",
                "{{delivery_notice}}",
            ]
            .join("\n"),
            parse_mode: "html".to_string(),
            buttons: vec![],
            settings: json!({"preset": true, "severity": "critical", "include_chart_snapshot": true}),
            is_default: false,
            is_enabled: true,
            is_builtin: true,
        },
    ]
}

fn default_custom_body() -> &'static str {
    "{{symbol}} / {{timeframe}}\nSignal: {{signal}}\nStrategy: {{strategy_name}}\nPrice: {{price}}\nSignal ID: {{signal_id}}\nDelivery: sent\n{{delivery_notice}}"
}

fn supported_macros() -> Vec<TelegramTemplateMacro> {
    [
        ("symbol", "Symbol", "BTCUSDT"),
        ("timeframe", "Timeframe", "15m"),
        ("signal", "Signal direction", "LONG"),
        ("strategy_name", "Strategy name", "Breakout v12"),
        ("price", "Signal price", "68120.5"),
        ("signal_time", "Signal time", "2026-05-25 10:40 UTC"),
        ("mode", "Mode", "paper"),
        ("confidence_percent", "Confidence", "82.0%"),
        ("notes", "Notes", "Momentum confirmed"),
        ("signal_id", "Signal ID", "sig_01J"),
        ("delivery_notice", "Delivery notice", DELIVERY_NOTICE),
    ]
    .into_iter()
    .map(|(key, label, sample)| TelegramTemplateMacro {
        key: key.to_string(),
        label: label.to_string(),
        sample: sample.to_string(),
    })
    .collect()
}

fn record_response(record: TelegramMessageTemplateRecord) -> TelegramMessageTemplateResponse {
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

fn definition_response(template: TemplateDefinition) -> TelegramMessageTemplateResponse {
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

fn record_definition(record: TelegramMessageTemplateRecord) -> TemplateDefinition {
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

fn normalize_body(value: &str) -> Result<String, ApiError> {
    let body = normalize_required("body", value)?;
    if body.chars().count() > MAX_TEMPLATE_BODY_CHARS {
        return Err(ApiError::invalid_request(format!(
            "Telegram template body cannot be longer than {MAX_TEMPLATE_BODY_CHARS} characters."
        )));
    }
    Ok(body)
}

fn normalize_buttons(
    buttons: Vec<TelegramMessageTemplateButton>,
) -> Result<Vec<TelegramMessageTemplateButton>, ApiError> {
    if buttons.len() > MAX_BUTTONS {
        return Err(ApiError::invalid_request(format!(
            "Telegram templates can have at most {MAX_BUTTONS} buttons."
        )));
    }

    buttons
        .into_iter()
        .map(|button| {
            let label = normalize_required("button.label", &button.label)?;
            let url = normalize_required("button.url", &button.url)?;
            if !is_absolute_url(&url) {
                return Err(ApiError::invalid_request(
                    "Telegram template button URLs must be absolute.".to_string(),
                ));
            }
            Ok(TelegramMessageTemplateButton { label, url })
        })
        .collect()
}

fn validate_template_kind(value: &str) -> Result<(), ApiError> {
    match value {
        "signal_card" | "bot_status" | "optimizer" | "manual_test" => Ok(()),
        _ => Err(ApiError::invalid_request(format!(
            "Unsupported Telegram template kind: {value}"
        ))),
    }
}

fn validate_parse_mode(value: &str) -> Result<(), ApiError> {
    match value {
        "plain" | "markdown" | "html" => Ok(()),
        _ => Err(ApiError::invalid_request(format!(
            "Unsupported Telegram parse mode: {value}"
        ))),
    }
}

fn telegram_parse_mode(value: &str) -> Option<&'static str> {
    match value {
        "html" => Some("html"),
        "markdown" => Some("markdown"),
        _ => None,
    }
}

fn validate_settings(value: &Value) -> Result<(), ApiError> {
    if value.is_object() {
        Ok(())
    } else {
        Err(ApiError::invalid_request(
            "Telegram template settings must be a JSON object.".to_string(),
        ))
    }
}

fn normalize_required(field: &str, value: &str) -> Result<String, ApiError> {
    optional_trim(Some(value))
        .ok_or_else(|| ApiError::invalid_request(format!("{field} cannot be empty.")))
}

fn optional_trim(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

fn is_absolute_url(value: &str) -> bool {
    value.starts_with("https://") || value.starts_with("http://")
}

fn repo(state: &AppState) -> TelegramMessageTemplateRepository {
    TelegramMessageTemplateRepository::new(state.db().pool().clone())
}

fn map_write_error(error: sqlx::Error) -> ApiError {
    if let sqlx::Error::Database(db_error) = &error {
        if db_error.kind() == ErrorKind::UniqueViolation {
            return ApiError::conflict("Telegram message template already exists.");
        }
        if db_error.kind() == ErrorKind::CheckViolation {
            return ApiError::invalid_request(db_error.message().to_string());
        }
    }
    ApiError::internal(error.to_string())
}

impl From<TelegramMessageTemplateButton> for DeliveryButton {
    fn from(value: TelegramMessageTemplateButton) -> Self {
        Self {
            label: value.label,
            url: value.url,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
        let preview =
            render_template(&template, &sample_data(DEFAULT_TEMPLATE_KIND)).expect("preview");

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
        let preview =
            render_template(&template, &sample_data(DEFAULT_TEMPLATE_KIND)).expect("preview");

        assert_eq!(preview.text, "Draft BTCUSDT");
        assert!(!preview.has_photo);
    }

    #[test]
    fn chart_caption_templates_enforce_telegram_photo_caption_limit() {
        let body = format!("{{{{symbol}}}}\n{}", "x".repeat(MAX_PHOTO_CAPTION_CHARS + 1));
        let template = draft_definition_for_signal(
            &body,
            vec![],
            json!({"include_chart_snapshot": true}),
        )
        .expect("template");
        let error = render_template(&template, &sample_data(DEFAULT_TEMPLATE_KIND))
            .expect_err("caption should be rejected before provider send");

        assert!(
            error
                .message
                .contains("photo caption is longer than 1024 characters")
        );
    }
}
