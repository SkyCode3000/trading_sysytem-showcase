use serde_json::json;
use uuid::Uuid;

use crate::error::ApiError;
use crate::services::ai::intent::{AiIntentMode, AiIntentResult};
use crate::services::speech_transcription::{
    transcribe_audio, SpeechAudioSource, SpeechTranscriptionInput,
};
use crate::services::telegram_control_commands::{
    execute_ai_intent_command, execute_telegram_command, parse_telegram_callback,
    parse_telegram_command, TelegramControlCommandPreview,
};
use crate::state::AppState;

use super::ai_preview::preview_ai;
use super::auth::{
    load_user_settings, telegram_control_allowed_for_profile, validate_webhook_secret,
};
use super::delivery::deliver_webhook_reply;
use super::helpers::{chat_id_for_update, normalize_chat_id, source_refs_for_message};
use super::types::{
    TelegramControlAiPreviewRequest, TelegramControlInboundKind,
    TelegramControlInboundPreviewRequest, TelegramControlInboundPreviewResponse,
    TelegramControlMessage, TelegramControlUpdate, TelegramControlVoicePreview,
    TelegramControlWebhookResponse,
};
use super::voice::{
    map_speech_error, map_telegram_download_error, telegram_file_name, telegram_voice_mime_type,
};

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

pub(super) fn ai_intent_reply_text(intent: &AiIntentResult) -> Option<String> {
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
