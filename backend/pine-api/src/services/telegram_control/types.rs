use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::services::ai::envelope::AiResponseEnvelope;
use crate::services::ai::intent::{AiIntentResult, AiSourceRef};
use crate::services::speech_transcription::SpeechTranscriptionResult;
use crate::services::telegram_control_commands::TelegramControlCommandPreview;

#[derive(Debug, Deserialize)]
pub struct TelegramControlAiPreviewRequest {
    pub text: String,
    #[serde(default)]
    pub mode: Option<String>,
    #[serde(default)]
    pub context_scope: Option<String>,
    #[serde(default)]
    pub conversation_id: Option<Uuid>,
    #[serde(default)]
    pub request_id: Option<String>,
    #[serde(default)]
    pub source_refs: Vec<AiSourceRef>,
    #[serde(default)]
    pub safe_context: Option<Value>,
}

#[derive(Debug, Deserialize)]
pub struct TelegramControlInboundPreviewRequest {
    pub update: TelegramControlUpdate,
    #[serde(default)]
    pub synthetic_voice_transcript: Option<String>,
    #[serde(default)]
    pub synthetic_voice_language: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TelegramControlUpdate {
    pub update_id: i64,
    #[serde(default)]
    pub message: Option<TelegramControlMessage>,
    #[serde(default)]
    pub callback_query: Option<TelegramControlCallbackQuery>,
    #[serde(skip)]
    pub(crate) bot_token_override: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TelegramControlMessage {
    pub message_id: i64,
    pub chat: TelegramControlChat,
    #[serde(default)]
    pub from: Option<TelegramControlUser>,
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default)]
    pub voice: Option<TelegramControlVoice>,
    #[serde(default)]
    pub document: Option<TelegramControlDocument>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TelegramControlChat {
    pub id: Value,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub username: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TelegramControlUser {
    pub id: i64,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default)]
    pub first_name: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TelegramControlVoice {
    pub file_id: String,
    #[serde(default)]
    pub file_unique_id: Option<String>,
    #[serde(default)]
    pub duration: Option<u64>,
    #[serde(default)]
    pub mime_type: Option<String>,
    #[serde(default)]
    pub file_size: Option<u64>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TelegramControlCallbackQuery {
    pub id: String,
    #[serde(default)]
    pub from: Option<TelegramControlUser>,
    #[serde(default)]
    pub data: Option<String>,
    #[serde(default)]
    pub message: Option<TelegramControlMessage>,
}

#[derive(Debug, Serialize)]
pub struct TelegramControlAiPreviewResponse {
    pub source: &'static str,
    pub intent: AiIntentResult,
    pub envelope: AiResponseEnvelope,
    pub audit: TelegramControlAiAuditMetadata,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TelegramControlDocument {
    pub file_id: String,
    #[serde(default)]
    pub file_unique_id: Option<String>,
    #[serde(default)]
    pub file_name: Option<String>,
    #[serde(default)]
    pub mime_type: Option<String>,
    #[serde(default)]
    pub file_size: Option<u64>,
}

#[derive(Debug, Serialize)]
pub struct TelegramControlAiAuditMetadata {
    pub surface: &'static str,
    pub task: &'static str,
    pub request_id: Option<String>,
    pub conversation_id: Option<Uuid>,
    pub context_hash: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct TelegramControlInboundPreviewResponse {
    pub update_id: i64,
    pub chat_id: Option<String>,
    pub message_id: Option<i64>,
    pub kind: TelegramControlInboundKind,
    pub text: Option<String>,
    pub reply_text: Option<String>,
    pub command: Option<TelegramControlCommandPreview>,
    pub ai: Option<TelegramControlAiPreviewResponse>,
    pub voice: Option<TelegramControlVoicePreview>,
}

#[derive(Debug, Serialize)]
pub struct TelegramControlWebhookResponse {
    pub accepted: bool,
    pub status: &'static str,
    pub update_id: i64,
    pub chat_id: Option<String>,
    pub user_id: Option<Uuid>,
    pub processing_ms: u64,
    pub preview: Option<TelegramControlInboundPreviewResponse>,
    pub message: Option<String>,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TelegramControlInboundKind {
    Text,
    Voice,
    File,
    Callback,
    Ignored,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct TelegramControlVoicePreview {
    pub file_id: String,
    pub duration_seconds: Option<u64>,
    pub mime_type: Option<String>,
    pub file_size: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub transcription: Option<SpeechTranscriptionResult>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub timings_ms: Option<Value>,
    pub next_step: &'static str,
}
