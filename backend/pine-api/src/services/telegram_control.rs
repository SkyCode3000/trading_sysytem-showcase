use axum::http::StatusCode;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use pine_ir::{ErrorCode, ErrorMetadata};

use crate::delivery::{DeliveryAuditContext, DeliveryPayload};
use crate::error::ApiError;
use crate::services::ai::gateway::{
    build_intent_messages, local_intent_fallback, parse_intent_result, validate_intent_result,
};
use crate::services::ai::intent::{
    AiContextScope, AiGatewayRequest, AiIntentMode, AiIntentResult, AiSourceRef, AiSurface,
};
use crate::services::ai::{self as ai_service, OpenRouterChatCompletionRequest};
use crate::services::speech_transcription::{
    transcribe_audio, SpeechAudioSource, SpeechTranscriptionError, SpeechTranscriptionInput,
    SpeechTranscriptionResult,
};
use crate::services::telegram_control_commands::{
    execute_ai_intent_command, execute_telegram_command, parse_telegram_callback,
    parse_telegram_command, TelegramControlCommandPreview,
};
use crate::state::AppState;
use crate::{
    notification_types::parse_notification_preferences, repositories::user_repo::UserProfileRecord,
};

const DEFAULT_AI_MAX_TOKENS: u32 = 700;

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
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TelegramControlUpdate {
    pub update_id: i64,
    #[serde(default)]
    pub message: Option<TelegramControlMessage>,
    #[serde(default)]
    pub callback_query: Option<TelegramControlCallbackQuery>,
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
    pub preview: Option<TelegramControlInboundPreviewResponse>,
    pub message: Option<String>,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TelegramControlInboundKind {
    Text,
    Voice,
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
    pub next_step: &'static str,
}

pub async fn preview_ai(
    state: &AppState,
    user_id: Uuid,
    req: TelegramControlAiPreviewRequest,
) -> Result<TelegramControlAiPreviewResponse, ApiError> {
    let gateway_request = request_to_gateway(req)?;

    if let Some(intent) = local_intent_fallback(&gateway_request) {
        validate_intent_result(AiSurface::Telegram, &intent)
            .map_err(|error| ApiError::invalid_request(error.to_string()))?;
        return Ok(TelegramControlAiPreviewResponse {
            source: "local_fallback",
            intent,
        });
    }

    let settings = ai_service::get_settings(state, user_id).await?;
    let token = settings.openrouter_token.ok_or_else(|| {
        ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::ApiInvalidRequest,
            "AI is not configured. Set OpenRouter token in AI settings, or use deterministic Telegram commands.",
            ErrorMetadata::default(),
        )
    })?;
    let model = settings
        .selected_model
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| {
            ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                ErrorCode::ApiInvalidRequest,
                "AI model is not selected. Choose a model in AI settings before using Telegram AI.",
                ErrorMetadata::default(),
            )
        })?;

    let context = gateway_request_context(&gateway_request);
    let messages = build_intent_messages(&gateway_request, context);
    let completion = ai_service::complete_chat(
        &token,
        OpenRouterChatCompletionRequest {
            model,
            messages,
            tools: None,
            max_tokens: Some(DEFAULT_AI_MAX_TOKENS),
        },
    )
    .await?;
    let intent = parse_intent_result(&completion.content)
        .map_err(|error| ApiError::invalid_request(format!("Invalid AI intent JSON: {error}")))?;
    validate_intent_result(AiSurface::Telegram, &intent)
        .map_err(|error| ApiError::invalid_request(error.to_string()))?;

    Ok(TelegramControlAiPreviewResponse {
        source: "ai_gateway",
        intent,
    })
}

pub async fn preview_inbound_update(
    state: &AppState,
    user_id: Uuid,
    req: TelegramControlInboundPreviewRequest,
) -> Result<TelegramControlInboundPreviewResponse, ApiError> {
    let update_id = req.update.update_id;

    if let Some(message) = req.update.message {
        return preview_inbound_message(state, user_id, update_id, message).await;
    }

    if let Some(callback) = req.update.callback_query {
        let data = callback.data.clone();
        if let (Some(data), Some(message)) = (data.as_deref(), callback.message.as_ref()) {
            if let Some(command) = parse_telegram_callback(data) {
                let chat_id = normalize_chat_id(&message.chat.id);
                let command =
                    execute_telegram_command(state, user_id, update_id, &chat_id, message, command)
                        .await?;
                let reply_text = command.reply_text.clone();
                return Ok(TelegramControlInboundPreviewResponse {
                    update_id,
                    chat_id: Some(chat_id),
                    message_id: Some(message.message_id),
                    kind: TelegramControlInboundKind::Callback,
                    text: Some(data.to_string()),
                    reply_text: Some(reply_text),
                    command: Some(command),
                    ai: None,
                    voice: None,
                });
            }
        }
        let chat_id = callback
            .message
            .as_ref()
            .map(|message| normalize_chat_id(&message.chat.id));
        return Ok(TelegramControlInboundPreviewResponse {
            update_id,
            chat_id,
            message_id: callback.message.as_ref().map(|message| message.message_id),
            kind: TelegramControlInboundKind::Callback,
            text: data,
            reply_text: None,
            command: None,
            ai: None,
            voice: None,
        });
    }

    Ok(TelegramControlInboundPreviewResponse {
        update_id,
        chat_id: None,
        message_id: None,
        kind: TelegramControlInboundKind::Ignored,
        text: None,
        reply_text: None,
        command: None,
        ai: None,
        voice: None,
    })
}

pub async fn handle_webhook_update(
    state: &AppState,
    provided_secret: Option<&str>,
    update: TelegramControlUpdate,
) -> Result<TelegramControlWebhookResponse, ApiError> {
    validate_webhook_secret(
        state.telegram_config().control_webhook_secret.as_deref(),
        provided_secret,
    )?;

    let update_id = update.update_id;
    let chat_id = chat_id_for_update(&update);
    let Some(chat_id) = chat_id else {
        return Ok(TelegramControlWebhookResponse {
            accepted: true,
            status: "ignored",
            update_id,
            chat_id: None,
            user_id: None,
            preview: None,
            message: Some("Telegram update does not include a supported chat context.".to_string()),
        });
    };

    let Some(profile) = state
        .user_repo()
        .find_profile_by_telegram_chat_id(&chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Ok(TelegramControlWebhookResponse {
            accepted: true,
            status: "unlinked_chat",
            update_id,
            chat_id: Some(chat_id),
            user_id: None,
            preview: None,
            message: Some("Telegram chat is not linked to a Stratix user.".to_string()),
        });
    };

    if !telegram_control_allowed_for_profile(&profile, &chat_id) {
        return Ok(TelegramControlWebhookResponse {
            accepted: true,
            status: "disabled",
            update_id,
            chat_id: Some(chat_id),
            user_id: Some(profile.user_id),
            preview: None,
            message: Some("Telegram control is disabled for this linked chat.".to_string()),
        });
    }

    let user_id = profile.user_id;
    let preview = preview_inbound_update(
        state,
        user_id,
        TelegramControlInboundPreviewRequest { update },
    )
    .await?;
    deliver_webhook_reply(
        state,
        user_id,
        &chat_id,
        update_id,
        &preview,
        &profile.settings,
    )
    .await?;

    Ok(TelegramControlWebhookResponse {
        accepted: true,
        status: "processed",
        update_id,
        chat_id: Some(chat_id),
        user_id: Some(user_id),
        preview: Some(preview),
        message: None,
    })
}

async fn preview_inbound_message(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message: TelegramControlMessage,
) -> Result<TelegramControlInboundPreviewResponse, ApiError> {
    let chat_id = normalize_chat_id(&message.chat.id);

    if let Some(text) = message
        .text
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        if let Some(command) = parse_telegram_command(text) {
            let command =
                execute_telegram_command(state, user_id, update_id, &chat_id, &message, command)
                    .await?;
            let reply_text = command.reply_text.clone();
            return Ok(TelegramControlInboundPreviewResponse {
                update_id,
                chat_id: Some(chat_id),
                message_id: Some(message.message_id),
                kind: TelegramControlInboundKind::Text,
                text: Some(text.to_string()),
                reply_text: Some(reply_text),
                command: Some(command),
                ai: None,
                voice: None,
            });
        }

        let ai = preview_ai(
            state,
            user_id,
            TelegramControlAiPreviewRequest {
                text: text.to_string(),
                mode: Some("route".to_string()),
                context_scope: Some("public_safe".to_string()),
                conversation_id: None,
                request_id: Some(format!("telegram-update-{update_id}")),
                source_refs: source_refs_for_message(&chat_id, message.message_id),
                safe_context: Some(json!({
                    "telegram": {
                        "update_id": update_id,
                        "chat_id": chat_id,
                        "message_id": message.message_id,
                        "chat_type": message.chat.kind,
                    }
                })),
            },
        )
        .await?;
        let (reply_text, command) =
            resolve_ai_reply(state, user_id, update_id, message.message_id, &ai.intent).await?;

        return Ok(TelegramControlInboundPreviewResponse {
            update_id,
            chat_id: Some(chat_id),
            message_id: Some(message.message_id),
            kind: TelegramControlInboundKind::Text,
            text: Some(text.to_string()),
            reply_text,
            command,
            ai: Some(ai),
            voice: None,
        });
    }

    if let Some(voice) = message.voice.as_ref() {
        let downloaded = state
            .notification_service()
            .download_telegram_file(
                &load_user_settings(state, user_id).await?,
                None,
                &voice.file_id,
            )
            .await
            .map_err(map_telegram_download_error)?;
        let transcript = transcribe_audio(
            state.speech_config(),
            SpeechTranscriptionInput {
                file_name: telegram_file_name(&downloaded.file_path),
                bytes: downloaded.bytes,
                duration_seconds: voice.duration,
                mime_type: voice
                    .mime_type
                    .clone()
                    .or_else(|| telegram_voice_mime_type(&downloaded.file_path)),
                language: None,
                source: SpeechAudioSource::TelegramVoice,
            },
        )
        .await
        .map_err(map_speech_error)?;
        let ai_text = transcript.text.clone();
        if let Some(command) = parse_telegram_command(&ai_text) {
            let command =
                execute_telegram_command(state, user_id, update_id, &chat_id, &message, command)
                    .await?;
            let reply_text = command.reply_text.clone();
            return Ok(TelegramControlInboundPreviewResponse {
                update_id,
                chat_id: Some(chat_id),
                message_id: Some(message.message_id),
                kind: TelegramControlInboundKind::Voice,
                text: Some(ai_text),
                reply_text: Some(reply_text),
                command: Some(command),
                ai: None,
                voice: Some(TelegramControlVoicePreview {
                    file_id: voice.file_id.clone(),
                    duration_seconds: voice.duration,
                    mime_type: voice.mime_type.clone(),
                    file_size: voice.file_size.or(downloaded.file_size),
                    file_path: Some(downloaded.file_path),
                    transcription: Some(transcript),
                    next_step: "command",
                }),
            });
        }
        let ai = preview_ai(
            state,
            user_id,
            TelegramControlAiPreviewRequest {
                text: ai_text.clone(),
                mode: Some("route".to_string()),
                context_scope: Some("public_safe".to_string()),
                conversation_id: None,
                request_id: Some(format!("telegram-update-{update_id}-voice")),
                source_refs: source_refs_for_message(&chat_id, message.message_id),
                safe_context: Some(json!({
                    "telegram": {
                        "update_id": update_id,
                        "chat_id": chat_id,
                        "message_id": message.message_id,
                        "chat_type": message.chat.kind,
                        "voice_file_id": &voice.file_id,
                        "voice_file_unique_id": &voice.file_unique_id,
                    },
                    "speech": {
                        "provider": &transcript.provider,
                        "model": &transcript.model,
                        "language": &transcript.language,
                        "duration_seconds": transcript.duration_seconds,
                    }
                })),
            },
        )
        .await?;
        let (reply_text, command) =
            resolve_ai_reply(state, user_id, update_id, message.message_id, &ai.intent).await?;

        return Ok(TelegramControlInboundPreviewResponse {
            update_id,
            chat_id: Some(chat_id),
            message_id: Some(message.message_id),
            kind: TelegramControlInboundKind::Voice,
            text: Some(ai_text),
            reply_text,
            command,
            ai: Some(ai),
            voice: Some(TelegramControlVoicePreview {
                file_id: voice.file_id.clone(),
                duration_seconds: voice.duration,
                mime_type: voice.mime_type.clone(),
                file_size: voice.file_size.or(downloaded.file_size),
                file_path: Some(downloaded.file_path),
                transcription: Some(transcript),
                next_step: "ai_preview",
            }),
        });
    }

    Ok(TelegramControlInboundPreviewResponse {
        update_id,
        chat_id: Some(chat_id),
        message_id: Some(message.message_id),
        kind: TelegramControlInboundKind::Ignored,
        text: None,
        reply_text: None,
        command: None,
        ai: None,
        voice: None,
    })
}

async fn resolve_ai_reply(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message_id: i64,
    intent: &AiIntentResult,
) -> Result<(Option<String>, Option<TelegramControlCommandPreview>), ApiError> {
    if let Some(command) =
        execute_ai_intent_command(state, user_id, update_id, message_id, intent).await?
    {
        let reply_text = command.reply_text.clone();
        return Ok((Some(reply_text), Some(command)));
    }
    Ok((ai_intent_reply_text(intent), None))
}

fn ai_intent_reply_text(intent: &AiIntentResult) -> Option<String> {
    intent
        .answer
        .as_deref()
        .or_else(|| {
            matches!(
                intent.mode,
                AiIntentMode::Clarify | AiIntentMode::Refuse | AiIntentMode::Answer
            )
            .then_some(intent.redacted_preview.as_str())
        })
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

async fn deliver_webhook_reply(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    update_id: i64,
    preview: &TelegramControlInboundPreviewResponse,
    settings: &Value,
) -> Result<(), ApiError> {
    let Some(reply_text) = preview
        .reply_text
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return Ok(());
    };

    let source_id = update_id.to_string();
    let idempotency_key = format!(
        "telegram-control-reply-{update_id}-{}",
        preview.message_id.unwrap_or_default()
    );
    let payload = preview
        .command
        .as_ref()
        .map(|command| command.buttons.clone())
        .filter(|buttons| !buttons.is_empty())
        .map(|buttons| DeliveryPayload::telegram_card(reply_text, buttons, None))
        .unwrap_or_else(|| DeliveryPayload::text(reply_text));
    let delivery = state
        .notification_service()
        .send_telegram_payload_destination(
            state.db().pool(),
            settings,
            user_id,
            "chat",
            chat_id,
            payload,
            DeliveryAuditContext {
                event_kind: "telegram_control_reply",
                source_kind: Some("telegram_control"),
                source_id: Some(&source_id),
                correlation_id: Some(&source_id),
                idempotency_key: Some(&idempotency_key),
            },
        )
        .await
        .map_err(ApiError::internal)?;
    if delivery.is_sent() {
        Ok(())
    } else {
        Err(ApiError::internal(delivery.error_message.unwrap_or_else(
            || "Telegram control reply delivery failed.".to_string(),
        )))
    }
}

fn request_to_gateway(req: TelegramControlAiPreviewRequest) -> Result<AiGatewayRequest, ApiError> {
    let text = req.text.trim().to_string();
    if text.is_empty() {
        return Err(ApiError::invalid_request("text is required"));
    }

    Ok(AiGatewayRequest {
        surface: AiSurface::Telegram,
        mode: parse_mode(req.mode.as_deref())?,
        text,
        context_scope: parse_context_scope(req.context_scope.as_deref())?,
        conversation_id: req.conversation_id,
        request_id: req.request_id,
        source_refs: req.source_refs,
        safe_context: req.safe_context,
    })
}

fn source_refs_for_message(chat_id: &str, message_id: i64) -> Vec<AiSourceRef> {
    vec![
        AiSourceRef {
            kind: "telegram_chat".to_string(),
            id: chat_id.to_string(),
            label: None,
        },
        AiSourceRef {
            kind: "telegram_message".to_string(),
            id: message_id.to_string(),
            label: None,
        },
    ]
}

fn normalize_chat_id(value: &Value) -> String {
    value
        .as_i64()
        .map(|id| id.to_string())
        .or_else(|| value.as_str().map(ToOwned::to_owned))
        .unwrap_or_else(|| value.to_string())
}

fn chat_id_for_update(update: &TelegramControlUpdate) -> Option<String> {
    update
        .message
        .as_ref()
        .map(|message| normalize_chat_id(&message.chat.id))
        .or_else(|| {
            update.callback_query.as_ref().and_then(|callback| {
                callback
                    .message
                    .as_ref()
                    .map(|message| normalize_chat_id(&message.chat.id))
            })
        })
}

fn telegram_control_allowed_for_profile(profile: &UserProfileRecord, chat_id: &str) -> bool {
    let preferences = parse_notification_preferences(&profile.settings);
    preferences.telegram_enabled && preferences.telegram_chat_id.as_deref() == Some(chat_id)
}

fn validate_webhook_secret(
    configured_secret: Option<&str>,
    provided_secret: Option<&str>,
) -> Result<(), ApiError> {
    let Some(expected) = configured_secret
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return Err(ApiError::invalid_request(
            "Telegram control webhook secret is not configured.",
        ));
    };
    let Some(provided) = provided_secret
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return Err(ApiError::unauthorized(
            "Telegram control webhook secret is required.",
        ));
    };
    if !constant_time_eq(expected.as_bytes(), provided.as_bytes()) {
        return Err(ApiError::unauthorized(
            "Telegram control webhook secret is invalid.",
        ));
    }
    Ok(())
}

fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    let mut diff = left.len() ^ right.len();
    let max_len = left.len().max(right.len());
    for index in 0..max_len {
        let left_byte = left.get(index).copied().unwrap_or(0);
        let right_byte = right.get(index).copied().unwrap_or(0);
        diff |= (left_byte ^ right_byte) as usize;
    }
    diff == 0
}

fn gateway_request_context(request: &AiGatewayRequest) -> Value {
    json!({
        "surface": request.surface.as_str(),
        "context_scope": request.context_scope.as_str(),
        "source_refs": request.source_refs,
        "provided": request.safe_context,
    })
}

async fn load_user_settings(state: &AppState, user_id: Uuid) -> Result<Value, ApiError> {
    let profile = state
        .user_repo()
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(profile
        .map(|profile| profile.settings)
        .unwrap_or_else(|| Value::Object(Default::default())))
}

fn telegram_file_name(file_path: &str) -> String {
    file_path
        .rsplit('/')
        .next()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("telegram-voice.ogg")
        .to_string()
}

fn telegram_voice_mime_type(file_path: &str) -> Option<String> {
    match file_path
        .rsplit('.')
        .next()
        .map(str::to_ascii_lowercase)
        .as_deref()
    {
        Some("ogg") | Some("oga") => Some("audio/ogg".to_string()),
        Some("mp3") => Some("audio/mpeg".to_string()),
        Some("m4a") => Some("audio/mp4".to_string()),
        Some("wav") => Some("audio/wav".to_string()),
        _ => None,
    }
}

fn map_telegram_download_error(error: crate::delivery::TelegramSendError) -> ApiError {
    if error.provider_status.is_none()
        && error
            .message
            .to_ascii_lowercase()
            .contains("bot token is not configured")
    {
        return ApiError::invalid_request(error.message);
    }

    ApiError::new(
        StatusCode::BAD_GATEWAY,
        ErrorCode::ApiDataProvider,
        format!("Telegram voice download failed: {}", error.message),
        ErrorMetadata::default(),
    )
}

fn map_speech_error(error: SpeechTranscriptionError) -> ApiError {
    match error {
        SpeechTranscriptionError::Disabled
        | SpeechTranscriptionError::TooLarge { .. }
        | SpeechTranscriptionError::TooLong { .. }
        | SpeechTranscriptionError::UnsupportedProvider { .. } => {
            ApiError::invalid_request(error.to_string())
        }
        SpeechTranscriptionError::ProviderRequest(_)
        | SpeechTranscriptionError::InvalidResponse(_) => ApiError::new(
            StatusCode::BAD_GATEWAY,
            ErrorCode::ApiDataProvider,
            error.to_string(),
            ErrorMetadata::default(),
        ),
    }
}

fn parse_mode(value: Option<&str>) -> Result<AiIntentMode, ApiError> {
    match value
        .unwrap_or("route")
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "answer" => Ok(AiIntentMode::Answer),
        "summarize" => Ok(AiIntentMode::Summarize),
        "explain" => Ok(AiIntentMode::Explain),
        "route" => Ok(AiIntentMode::Route),
        "draft" => Ok(AiIntentMode::Draft),
        "clarify" => Ok(AiIntentMode::Clarify),
        "refuse" => Ok(AiIntentMode::Refuse),
        other => Err(ApiError::invalid_request(format!(
            "unsupported AI mode: {other}"
        ))),
    }
}

fn parse_context_scope(value: Option<&str>) -> Result<AiContextScope, ApiError> {
    match value
        .unwrap_or("public_safe")
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "public_safe" | "public" => Ok(AiContextScope::PublicSafe),
        "user_private" | "user" => Ok(AiContextScope::UserPrivate),
        "owner_private" | "owner" => Ok(AiContextScope::OwnerPrivate),
        other => Err(ApiError::invalid_request(format!(
            "unsupported AI context scope: {other}"
        ))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_text_request_to_telegram_gateway_request() {
        let request = request_to_gateway(TelegramControlAiPreviewRequest {
            text: " покажи ботов ".to_string(),
            mode: Some("route".to_string()),
            context_scope: None,
            conversation_id: None,
            request_id: Some("request-1".to_string()),
            source_refs: Vec::new(),
            safe_context: None,
        })
        .unwrap();

        assert_eq!(request.surface, AiSurface::Telegram);
        assert_eq!(request.mode, AiIntentMode::Route);
        assert_eq!(request.context_scope, AiContextScope::PublicSafe);
        assert_eq!(request.text, "покажи ботов");
    }

    #[test]
    fn ai_intent_reply_text_uses_answer_or_clarification_preview() {
        let answer = AiIntentResult::answer("  Ready.  ", vec![]);
        assert_eq!(ai_intent_reply_text(&answer).as_deref(), Some("Ready."));

        let clarify = AiIntentResult::clarify("Which bot?");
        assert_eq!(
            ai_intent_reply_text(&clarify).as_deref(),
            Some("Which bot?")
        );

        let route = AiIntentResult::route("bot.list", json!({}), 0.9, false, "bots");
        assert_eq!(ai_intent_reply_text(&route), None);
    }

    #[test]
    fn rejects_blank_text() {
        let error = request_to_gateway(TelegramControlAiPreviewRequest {
            text: "  ".to_string(),
            mode: None,
            context_scope: None,
            conversation_id: None,
            request_id: None,
            source_refs: Vec::new(),
            safe_context: None,
        })
        .unwrap_err();

        assert!(error.message.contains("text is required"));
    }

    #[test]
    fn rejects_unknown_mode() {
        let error = parse_mode(Some("execute")).unwrap_err();

        assert!(error.message.contains("unsupported AI mode"));
    }

    #[test]
    fn normalizes_numeric_and_string_chat_ids() {
        assert_eq!(normalize_chat_id(&json!(-100123)), "-100123");
        assert_eq!(normalize_chat_id(&json!("@channel")), "@channel");
    }

    #[test]
    fn deserializes_voice_update() {
        let update: TelegramControlUpdate = serde_json::from_value(json!({
            "update_id": 42,
            "message": {
                "message_id": 7,
                "chat": {"id": 123, "type": "private"},
                "voice": {
                    "file_id": "file-1",
                    "duration": 3,
                    "mime_type": "audio/ogg",
                    "file_size": 100
                }
            }
        }))
        .unwrap();

        let message = update.message.unwrap();
        assert_eq!(normalize_chat_id(&message.chat.id), "123");
        assert_eq!(message.voice.unwrap().file_id, "file-1");
    }

    #[test]
    fn source_refs_include_chat_and_message() {
        let refs = source_refs_for_message("123", 7);

        assert_eq!(refs.len(), 2);
        assert_eq!(refs[0].kind, "telegram_chat");
        assert_eq!(refs[0].id, "123");
        assert_eq!(refs[1].kind, "telegram_message");
        assert_eq!(refs[1].id, "7");
    }

    #[test]
    fn webhook_secret_accepts_matching_value() {
        validate_webhook_secret(Some("secret"), Some("secret")).unwrap();
    }

    #[test]
    fn webhook_secret_rejects_missing_or_mismatched_value() {
        assert!(validate_webhook_secret(Some("secret"), None)
            .unwrap_err()
            .message
            .contains("required"));
        assert!(validate_webhook_secret(Some("secret"), Some("wrong"))
            .unwrap_err()
            .message
            .contains("invalid"));
    }

    #[test]
    fn chat_id_for_update_reads_message_and_callback_message() {
        let message_update = TelegramControlUpdate {
            update_id: 1,
            message: Some(TelegramControlMessage {
                message_id: 2,
                chat: TelegramControlChat {
                    id: json!(123),
                    kind: "private".to_string(),
                    title: None,
                    username: None,
                },
                from: None,
                text: Some("/bots".to_string()),
                voice: None,
            }),
            callback_query: None,
        };
        assert_eq!(chat_id_for_update(&message_update).as_deref(), Some("123"));

        let callback_update = TelegramControlUpdate {
            update_id: 1,
            message: None,
            callback_query: Some(TelegramControlCallbackQuery {
                id: "callback-1".to_string(),
                from: None,
                data: Some("confirm".to_string()),
                message: message_update.message,
            }),
        };
        assert_eq!(chat_id_for_update(&callback_update).as_deref(), Some("123"));
    }

    #[test]
    fn telegram_voice_file_name_uses_path_basename() {
        assert_eq!(
            telegram_file_name("voice/file_123.oga"),
            "file_123.oga".to_string()
        );
        assert_eq!(telegram_file_name(""), "telegram-voice.ogg".to_string());
    }

    #[test]
    fn telegram_voice_mime_type_infers_common_audio_extensions() {
        assert_eq!(
            telegram_voice_mime_type("voice/file_123.oga").as_deref(),
            Some("audio/ogg")
        );
        assert_eq!(
            telegram_voice_mime_type("voice/file_123.MP3").as_deref(),
            Some("audio/mpeg")
        );
        assert_eq!(telegram_voice_mime_type("voice/file_123.bin"), None);
    }
}
