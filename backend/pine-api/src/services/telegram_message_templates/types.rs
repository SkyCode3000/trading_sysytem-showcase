use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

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
pub(super) struct TemplateDefinition {
    pub(super) preset_key: Option<&'static str>,
    pub(super) name: String,
    pub(super) description: String,
    pub(super) template_kind: String,
    pub(super) body: String,
    pub(super) parse_mode: String,
    pub(super) buttons: Vec<TelegramMessageTemplateButton>,
    pub(super) settings: Value,
    pub(super) is_default: bool,
    pub(super) is_enabled: bool,
    pub(super) is_builtin: bool,
}
