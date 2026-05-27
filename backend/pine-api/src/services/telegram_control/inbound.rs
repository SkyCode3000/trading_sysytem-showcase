use std::time::Instant;

use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::telegram_control_context_repo::{
    TelegramControlContextRecord, TelegramControlContextRepository,
};
use crate::repositories::telegram_control_inbound_repo::{
    CompleteTelegramControlInboundEventParams, CreateTelegramControlInboundEventParams,
    TelegramControlInboundEventRecord, TelegramControlInboundRepository,
    TelegramControlRateLimitRepository,
};
use crate::services::ai::intent::{AiContextScope, AiIntentMode, AiIntentResult, AiSurface};
use crate::services::control_input::{
    ai_intent_reply_text, resolve_control_input, resolve_speech_command_input,
    ControlInputDecision, ControlInputRequest, SpeechCommandInput,
};
use crate::services::integration_events::telegram_update_to_inbound_event;
use crate::services::speech_transcription::{
    check_transcription_health, transcribe_audio, transcription_audit_preview, SpeechAudioSource,
    SpeechTranscriptionInput, SpeechTranscriptionResult,
};
use crate::services::telegram_control_commands::{
    execute_ai_intent_command, execute_telegram_command_from_origin, parse_telegram_callback,
    parse_telegram_command, TelegramCommandOrigin, TelegramControlCommandPreview,
    TelegramParsedCommand,
};
use crate::state::AppState;

use super::ai_preview::preview_ai_gateway_request;
use super::auth::{
    load_user_settings, telegram_control_allowed_for_profile, validate_webhook_secret,
};
use super::delivery::{
    deliver_webhook_reply, send_voice_model_download_notice, send_voice_processing_action,
};
use super::helpers::{chat_id_for_update, normalize_chat_id, source_refs_for_message};
use super::settings::{ai_mode_allowed, parse_telegram_control_settings, TelegramControlSettings};
use super::types::{
    TelegramControlInboundKind, TelegramControlInboundPreviewRequest,
    TelegramControlInboundPreviewResponse, TelegramControlMessage, TelegramControlUpdate,
    TelegramControlVoicePreview, TelegramControlWebhookResponse,
};
use super::voice::{
    map_telegram_download_error, speech_error_reply_text, telegram_file_name,
    telegram_voice_mime_type,
};

#[derive(Debug, Clone, Default)]
struct VoiceProcessingTimings {
    download_ms: Option<u64>,
    model_notice_ms: Option<u64>,
    queue_wait_ms: Option<u64>,
    transcription_ms: Option<u64>,
    ai_ms: Option<u64>,
    command_ms: Option<u64>,
    total_ms: Option<u64>,
}

impl VoiceProcessingTimings {
    fn finish(mut self, started_at: Instant) -> Self {
        self.total_ms = Some(elapsed_ms(started_at));
        self
    }

    fn to_value(&self) -> Value {
        json!({
            "download_ms": self.download_ms,
            "model_notice_ms": self.model_notice_ms,
            "queue_wait_ms": self.queue_wait_ms,
            "transcription_ms": self.transcription_ms,
            "ai_ms": self.ai_ms,
            "command_ms": self.command_ms,
            "total_ms": self.total_ms,
        })
    }
}

pub async fn preview_inbound_update(
    state: &AppState,
    user_id: Uuid,
    req: TelegramControlInboundPreviewRequest,
) -> Result<TelegramControlInboundPreviewResponse, ApiError> {
    let update_id = req.update.update_id;

    if let Some(message) = req.update.message {
        return preview_inbound_message(
            state,
            user_id,
            update_id,
            message,
            req.synthetic_voice_transcript,
            req.synthetic_voice_language,
        )
        .await;
    }

    if let Some(callback) = req.update.callback_query {
        let data = callback.data.clone();
        if let (Some(data), Some(message)) = (data.as_deref(), callback.message.as_ref()) {
            if let Some(command) = parse_telegram_callback(data) {
                let chat_id = normalize_chat_id(&message.chat.id);
                let command = execute_telegram_command_from_origin(
                    state,
                    user_id,
                    update_id,
                    &chat_id,
                    message,
                    TelegramCommandOrigin::Callback,
                    command,
                )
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
    let started_at = Instant::now();
    validate_webhook_secret(
        state.telegram_config().control_webhook_secret.as_deref(),
        provided_secret,
    )?;
    enqueue_webhook_update(state, update, started_at).await
}

pub(super) async fn process_queued_webhook_update(
    state: &AppState,
    update: TelegramControlUpdate,
) -> Result<TelegramControlWebhookResponse, ApiError> {
    process_webhook_update(state, update, Instant::now()).await
}

async fn enqueue_webhook_update(
    state: &AppState,
    update: TelegramControlUpdate,
    started_at: Instant,
) -> Result<TelegramControlWebhookResponse, ApiError> {
    let update_id = update.update_id;
    let chat_id = chat_id_for_update(&update);
    let Some(chat_id) = chat_id else {
        return Ok(TelegramControlWebhookResponse {
            accepted: true,
            status: "ignored",
            update_id,
            chat_id: None,
            user_id: None,
            processing_ms: elapsed_ms(started_at),
            preview: None,
            message: Some("Telegram update does not include a supported chat context.".to_string()),
        });
    };

    let event_kind = inbound_event_kind(&update);
    let message_id = inbound_message_id(&update);
    let text_preview = inbound_text_preview(&update);
    let inbound_event =
        telegram_update_to_inbound_event(&update, Some(chat_id.clone()), text_preview.clone());
    let audit_payload = inbound_event.payload_preview();
    let inbound_repo = TelegramControlInboundRepository::new(state.db().pool().clone());
    let audit = inbound_repo
        .create_or_get(CreateTelegramControlInboundEventParams {
            user_id: None,
            chat_id: Some(&chat_id),
            update_id,
            message_id,
            event_kind,
            status: "queued",
            text_preview: text_preview.as_deref(),
            payload_preview: &audit_payload,
        })
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    if audit.finished_at.is_some() {
        return Ok(TelegramControlWebhookResponse {
            accepted: true,
            status: "duplicate",
            update_id,
            chat_id: Some(chat_id),
            user_id: audit.user_id,
            processing_ms: elapsed_ms(started_at),
            preview: None,
            message: Some("Telegram update was already processed.".to_string()),
        });
    }

    if !matches!(audit.status.as_str(), "received" | "queued") {
        return Ok(TelegramControlWebhookResponse {
            accepted: true,
            status: "duplicate_processing",
            update_id,
            chat_id: Some(chat_id),
            user_id: audit.user_id,
            processing_ms: elapsed_ms(started_at),
            preview: None,
            message: Some("Telegram update is already queued or being processed.".to_string()),
        });
    }

    if let Err(error) = state.telegram_control_webhook_queue().try_enqueue(update) {
        let message = format!("Telegram Control webhook queue is full: {error}");
        complete_inbound_audit(
            &inbound_repo,
            audit.id,
            audit.user_id,
            "queue_full",
            None,
            Some(&message),
        )
        .await?;
        return Ok(TelegramControlWebhookResponse {
            accepted: false,
            status: "queue_full",
            update_id,
            chat_id: Some(chat_id),
            user_id: audit.user_id,
            processing_ms: elapsed_ms(started_at),
            preview: None,
            message: Some(message),
        });
    }

    Ok(TelegramControlWebhookResponse {
        accepted: true,
        status: "queued",
        update_id,
        chat_id: Some(chat_id),
        user_id: audit.user_id,
        processing_ms: elapsed_ms(started_at),
        preview: None,
        message: Some("Telegram update queued for background processing.".to_string()),
    })
}

async fn process_webhook_update(
    state: &AppState,
    update: TelegramControlUpdate,
    started_at: Instant,
) -> Result<TelegramControlWebhookResponse, ApiError> {
    let update_id = update.update_id;
    let chat_id = chat_id_for_update(&update);
    let Some(chat_id) = chat_id else {
        return Ok(TelegramControlWebhookResponse {
            accepted: true,
            status: "ignored",
            update_id,
            chat_id: None,
            user_id: None,
            processing_ms: elapsed_ms(started_at),
            preview: None,
            message: Some("Telegram update does not include a supported chat context.".to_string()),
        });
    };
    let event_kind = inbound_event_kind(&update);
    let message_id = inbound_message_id(&update);
    let text_preview = inbound_text_preview(&update);
    let inbound_event =
        telegram_update_to_inbound_event(&update, Some(chat_id.clone()), text_preview.clone());
    let audit_payload = inbound_event.payload_preview();
    let inbound_repo = TelegramControlInboundRepository::new(state.db().pool().clone());
    let audit = inbound_repo
        .create_or_get(CreateTelegramControlInboundEventParams {
            user_id: None,
            chat_id: Some(&chat_id),
            update_id,
            message_id,
            event_kind,
            status: "received",
            text_preview: text_preview.as_deref(),
            payload_preview: &audit_payload,
        })
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if audit.finished_at.is_some() {
        return Ok(TelegramControlWebhookResponse {
            accepted: true,
            status: "duplicate",
            update_id,
            chat_id: Some(chat_id),
            user_id: audit.user_id,
            processing_ms: elapsed_ms(started_at),
            preview: None,
            message: Some("Telegram update was already processed.".to_string()),
        });
    }
    let Some(audit) = inbound_repo
        .mark_processing_if_received(audit.id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Ok(TelegramControlWebhookResponse {
            accepted: true,
            status: "duplicate_processing",
            update_id,
            chat_id: Some(chat_id),
            user_id: audit.user_id,
            processing_ms: elapsed_ms(started_at),
            preview: None,
            message: Some("Telegram update is already being processed.".to_string()),
        });
    };

    let Some(profile) = state
        .user_repo()
        .find_profile_by_telegram_chat_id(&chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        complete_inbound_audit(&inbound_repo, audit.id, None, "unlinked_chat", None, None).await?;
        return Ok(TelegramControlWebhookResponse {
            accepted: true,
            status: "unlinked_chat",
            update_id,
            chat_id: Some(chat_id),
            user_id: None,
            processing_ms: elapsed_ms(started_at),
            preview: None,
            message: Some("Telegram chat is not linked to a Stratix user.".to_string()),
        });
    };

    if !telegram_control_allowed_for_profile(&profile, &chat_id) {
        complete_inbound_audit(
            &inbound_repo,
            audit.id,
            Some(profile.user_id),
            "disabled",
            None,
            None,
        )
        .await?;
        return Ok(TelegramControlWebhookResponse {
            accepted: true,
            status: "disabled",
            update_id,
            chat_id: Some(chat_id),
            user_id: Some(profile.user_id),
            processing_ms: elapsed_ms(started_at),
            preview: None,
            message: Some("Telegram control is disabled for this linked chat.".to_string()),
        });
    }

    let user_id = profile.user_id;
    let rate_limit = TelegramControlRateLimitRepository::new(state.db().pool().clone())
        .check_and_increment(
            user_id,
            &chat_id,
            event_kind,
            inbound_rate_limit(event_kind),
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if !rate_limit.allowed {
        let message = format!(
            "Telegram Control rate limit exceeded for {event_kind}: {}/{} per minute.",
            rate_limit.count, rate_limit.limit
        );
        complete_inbound_audit(
            &inbound_repo,
            audit.id,
            Some(user_id),
            "rate_limited",
            None,
            Some(&message),
        )
        .await?;
        return Ok(TelegramControlWebhookResponse {
            accepted: true,
            status: "rate_limited",
            update_id,
            chat_id: Some(chat_id),
            user_id: Some(user_id),
            processing_ms: elapsed_ms(started_at),
            preview: None,
            message: Some(message),
        });
    }
    if event_kind == "voice" {
        send_voice_processing_action(state, &chat_id, &profile.settings).await;
    }
    let processing_result = async {
        let preview = preview_inbound_update(
            state,
            user_id,
            TelegramControlInboundPreviewRequest {
                update,
                synthetic_voice_transcript: None,
                synthetic_voice_language: None,
            },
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
        Ok::<_, ApiError>(preview)
    }
    .await;

    let preview = match processing_result {
        Ok(preview) => preview,
        Err(error) => {
            let message = error.message.clone();
            complete_inbound_audit(
                &inbound_repo,
                audit.id,
                Some(user_id),
                "failed",
                None,
                Some(&message),
            )
            .await?;
            return Err(error);
        }
    };
    complete_inbound_audit(
        &inbound_repo,
        audit.id,
        Some(user_id),
        "processed",
        Some(&preview),
        None,
    )
    .await?;

    Ok(TelegramControlWebhookResponse {
        accepted: true,
        status: "processed",
        update_id,
        chat_id: Some(chat_id),
        user_id: Some(user_id),
        processing_ms: elapsed_ms(started_at),
        preview: Some(preview),
        message: None,
    })
}

async fn preview_inbound_message(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    message: TelegramControlMessage,
    synthetic_voice_transcript: Option<String>,
    synthetic_voice_language: Option<String>,
) -> Result<TelegramControlInboundPreviewResponse, ApiError> {
    let chat_id = normalize_chat_id(&message.chat.id);
    let user_settings = load_user_settings(state, user_id).await?;
    let control_settings = parse_telegram_control_settings(&user_settings);
    if !control_settings.enabled {
        return Ok(TelegramControlInboundPreviewResponse {
            update_id,
            chat_id: Some(chat_id),
            message_id: Some(message.message_id),
            kind: TelegramControlInboundKind::Ignored,
            text: message.text.clone(),
            reply_text: Some("Telegram Control is disabled for this workspace.".to_string()),
            command: None,
            ai: None,
            voice: None,
        });
    }

    if let Some(text) = message
        .text
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        if !text.starts_with('/') {
            if let Some(command) =
                pending_exact_param_command(state, user_id, &chat_id, text).await?
            {
                let command = execute_telegram_command_from_origin(
                    state,
                    user_id,
                    update_id,
                    &chat_id,
                    &message,
                    TelegramCommandOrigin::Text,
                    command,
                )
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
        }
        let decision = resolve_control_input(
            telegram_text_control_request(update_id, &chat_id, &message, text),
            parse_telegram_command,
        )?;
        return resolve_text_decision(
            state,
            user_id,
            update_id,
            &chat_id,
            &message,
            &control_settings,
            decision,
        )
        .await;
    }

    if let Some(voice) = message.voice.as_ref() {
        let voice_started_at = Instant::now();
        let mut voice_timings = VoiceProcessingTimings::default();
        if !control_settings.voice_enabled {
            return Ok(TelegramControlInboundPreviewResponse {
                update_id,
                chat_id: Some(chat_id),
                message_id: Some(message.message_id),
                kind: TelegramControlInboundKind::Voice,
                text: None,
                reply_text: Some(
                    "Voice control is disabled for this workspace. Send a text command or enable voice in Telegram Control settings."
                        .to_string(),
                ),
                command: None,
                ai: None,
                voice: Some(TelegramControlVoicePreview {
                    file_id: voice.file_id.clone(),
                    duration_seconds: voice.duration,
                    mime_type: voice.mime_type.clone(),
                    file_size: voice.file_size,
                    file_path: None,
                    transcription: None,
                    error: Some("voice_disabled".to_string()),
                    timings_ms: Some(voice_timings.finish(voice_started_at).to_value()),
                    next_step: "voice_disabled",
                }),
            });
        }
        if let Some(transcript) = synthetic_voice_result(
            &message,
            synthetic_voice_transcript,
            synthetic_voice_language,
        ) {
            let transcript_preview = transcript.clone();
            voice_timings.transcription_ms = Some(0);
            let decision = resolve_speech_command_input(
                SpeechCommandInput {
                    control: telegram_voice_control_request(
                        update_id,
                        &chat_id,
                        &message,
                        &transcript,
                    ),
                    transcript,
                },
                parse_telegram_command,
            )?;
            return resolve_voice_decision(
                state,
                user_id,
                update_id,
                &chat_id,
                &message,
                voice.file_size,
                transcript_preview,
                &control_settings,
                decision,
                voice_started_at,
                voice_timings,
            )
            .await;
        }
        let download_started_at = Instant::now();
        let downloaded = state
            .notification_service()
            .download_telegram_file(&user_settings, None, &voice.file_id)
            .await
            .map_err(map_telegram_download_error)?;
        voice_timings.download_ms = Some(elapsed_ms(download_started_at));
        let notice_started_at = Instant::now();
        maybe_send_voice_model_download_notice(state, user_id, update_id, &chat_id, &user_settings)
            .await;
        voice_timings.model_notice_ms = Some(elapsed_ms(notice_started_at));
        let queue_started_at = Instant::now();
        let permit = match state.speech_transcription_semaphore().try_acquire_owned() {
            Ok(permit) => permit,
            Err(_) => {
                voice_timings.queue_wait_ms = Some(elapsed_ms(queue_started_at));
                let error = crate::services::speech_transcription::SpeechTranscriptionError::Busy {
                    max_concurrent: state.speech_config().max_concurrent,
                };
                return Ok(TelegramControlInboundPreviewResponse {
                    update_id,
                    chat_id: Some(chat_id),
                    message_id: Some(message.message_id),
                    kind: TelegramControlInboundKind::Voice,
                    text: None,
                    reply_text: Some(speech_error_reply_text(&error)),
                    command: None,
                    ai: None,
                    voice: Some(TelegramControlVoicePreview {
                        file_id: voice.file_id.clone(),
                        duration_seconds: voice.duration,
                        mime_type: voice.mime_type.clone(),
                        file_size: voice.file_size.or(downloaded.file_size),
                        file_path: None,
                        transcription: None,
                        error: Some(error.to_string()),
                        timings_ms: Some(voice_timings.finish(voice_started_at).to_value()),
                        next_step: "transcription_busy",
                    }),
                });
            }
        };
        voice_timings.queue_wait_ms = Some(elapsed_ms(queue_started_at));
        let transcription_started_at = Instant::now();
        let transcript = match transcribe_audio(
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
        {
            Ok(transcript) => {
                voice_timings.transcription_ms = Some(elapsed_ms(transcription_started_at));
                transcript
            }
            Err(error) => {
                voice_timings.transcription_ms = Some(elapsed_ms(transcription_started_at));
                return Ok(TelegramControlInboundPreviewResponse {
                    update_id,
                    chat_id: Some(chat_id),
                    message_id: Some(message.message_id),
                    kind: TelegramControlInboundKind::Voice,
                    text: None,
                    reply_text: Some(speech_error_reply_text(&error)),
                    command: None,
                    ai: None,
                    voice: Some(TelegramControlVoicePreview {
                        file_id: voice.file_id.clone(),
                        duration_seconds: voice.duration,
                        mime_type: voice.mime_type.clone(),
                        file_size: voice.file_size.or(downloaded.file_size),
                        file_path: None,
                        transcription: None,
                        error: Some(error.to_string()),
                        timings_ms: Some(voice_timings.finish(voice_started_at).to_value()),
                        next_step: "transcription_error",
                    }),
                });
            }
        };
        drop(permit);
        let transcript_preview = transcript.clone();
        let decision = resolve_speech_command_input(
            SpeechCommandInput {
                control: telegram_voice_control_request(update_id, &chat_id, &message, &transcript),
                transcript,
            },
            parse_telegram_command,
        )?;
        return resolve_voice_decision(
            state,
            user_id,
            update_id,
            &chat_id,
            &message,
            downloaded.file_size,
            transcript_preview,
            &control_settings,
            decision,
            voice_started_at,
            voice_timings,
        )
        .await;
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

async fn maybe_send_voice_model_download_notice(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    settings: &Value,
) {
    let config = state.speech_config();
    if !config.enabled {
        return;
    }

    let health = check_transcription_health(config).await;
    if !health.ready
        || health.default_model_loaded == Some(true)
        || health.default_model_cached != Some(false)
    {
        return;
    }

    send_voice_model_download_notice(state, user_id, chat_id, update_id, settings, &config.model)
        .await;
}

fn synthetic_voice_result(
    message: &TelegramControlMessage,
    synthetic_voice_transcript: Option<String>,
    synthetic_voice_language: Option<String>,
) -> Option<SpeechTranscriptionResult> {
    let text = synthetic_voice_transcript?.trim().to_string();
    if text.is_empty() {
        return None;
    }
    Some(SpeechTranscriptionResult {
        text,
        language: synthetic_voice_language
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty()),
        duration_seconds: message
            .voice
            .as_ref()
            .and_then(|voice| voice.duration)
            .map(|value| value as f64),
        provider: "synthetic_preview".to_string(),
        model: None,
        source: SpeechAudioSource::TelegramVoice,
    })
}

async fn complete_inbound_audit(
    repo: &TelegramControlInboundRepository,
    id: Uuid,
    user_id: Option<Uuid>,
    status: &'static str,
    preview: Option<&TelegramControlInboundPreviewResponse>,
    error_message: Option<&str>,
) -> Result<TelegramControlInboundEventRecord, ApiError> {
    let command_preview = preview
        .and_then(|preview| preview.command.as_ref())
        .map(serde_json::to_value)
        .transpose()
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let ai_preview = preview
        .and_then(|preview| preview.ai.as_ref())
        .map(serde_json::to_value)
        .transpose()
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let voice_preview = preview
        .and_then(|preview| preview.voice.as_ref())
        .map(redacted_voice_audit_preview);

    repo.complete(CompleteTelegramControlInboundEventParams {
        id,
        user_id,
        status,
        command_preview: command_preview.as_ref(),
        ai_preview: ai_preview.as_ref(),
        voice_preview: voice_preview.as_ref(),
        error_message,
    })
    .await
    .map_err(|error| ApiError::internal(error.to_string()))
}

pub(super) fn redacted_voice_audit_preview(voice: &TelegramControlVoicePreview) -> Value {
    json!({
        "file_id_preview": redacted_preview(&voice.file_id, 32),
        "duration_seconds": voice.duration_seconds,
        "mime_type": voice.mime_type.as_deref(),
        "file_size": voice.file_size,
        "transcription": voice.transcription.as_ref().map(transcription_audit_preview),
        "error": voice.error.as_ref().map(|error| redacted_preview(error, 240)),
        "timings_ms": voice.timings_ms.as_ref(),
        "next_step": voice.next_step,
    })
}

pub(super) fn inbound_event_kind(update: &TelegramControlUpdate) -> &'static str {
    if update.callback_query.is_some() {
        return "callback";
    }
    if update
        .message
        .as_ref()
        .and_then(|message| message.voice.as_ref())
        .is_some()
    {
        return "voice";
    }
    if update
        .message
        .as_ref()
        .and_then(|message| message.text.as_ref())
        .is_some()
    {
        return "text";
    }
    "ignored"
}

pub(super) fn inbound_rate_limit(event_kind: &str) -> i32 {
    match event_kind {
        "voice" => 8,
        "callback" => 60,
        "text" => 30,
        _ => 20,
    }
}

fn elapsed_ms(started_at: Instant) -> u64 {
    started_at.elapsed().as_millis().min(u128::from(u64::MAX)) as u64
}

fn inbound_message_id(update: &TelegramControlUpdate) -> Option<i64> {
    update
        .message
        .as_ref()
        .map(|message| message.message_id)
        .or_else(|| {
            update
                .callback_query
                .as_ref()
                .and_then(|callback| callback.message.as_ref())
                .map(|message| message.message_id)
        })
}

pub(super) fn inbound_text_preview(update: &TelegramControlUpdate) -> Option<String> {
    let text = update
        .message
        .as_ref()
        .and_then(|message| message.text.as_deref())
        .or_else(|| {
            update
                .callback_query
                .as_ref()
                .and_then(|callback| callback.data.as_deref())
        })?;
    Some(redacted_preview(text, 240))
}

pub(super) fn redacted_preview(value: &str, max_chars: usize) -> String {
    let sanitized = value
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .replace("bot_token", "bot_[redacted]");
    sanitized.chars().take(max_chars).collect()
}

async fn pending_exact_param_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    value: &str,
) -> Result<Option<TelegramParsedCommand>, ApiError> {
    let context = TelegramControlContextRepository::new(state.db().pool().clone())
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let Some(context) = context else {
        return Ok(None);
    };
    let pending = context
        .last_result_summary
        .pointer("/params/pending_input")
        .and_then(Value::as_object);
    let Some(pending) = pending else {
        return Ok(None);
    };
    match pending.get("kind").and_then(Value::as_str) {
        Some("strategy_param_exact") => {
            let Some(param_index) = pending
                .get("param_index")
                .and_then(Value::as_u64)
                .map(|value| value as usize)
            else {
                return Ok(None);
            };
            Ok(Some(TelegramParsedCommand::StrategyParamSetExact {
                param_index,
                value: value.to_string(),
            }))
        }
        Some("strategy_market_symbols") => Ok(Some(TelegramParsedCommand::StrategyMarketListSet {
            list: "symbols".to_string(),
            value: value.to_string(),
        })),
        Some("strategy_market_symbol_add") => {
            Ok(Some(TelegramParsedCommand::StrategyMarketSymbolAdd {
                value: value.to_string(),
            }))
        }
        Some("strategy_market_timeframes") => {
            Ok(Some(TelegramParsedCommand::StrategyMarketListSet {
                list: "timeframes".to_string(),
                value: value.to_string(),
            }))
        }
        _ => Ok(None),
    }
}

async fn resolve_text_decision(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message: &TelegramControlMessage,
    control_settings: &TelegramControlSettings,
    decision: ControlInputDecision<
        crate::services::telegram_control_commands::TelegramParsedCommand,
    >,
) -> Result<TelegramControlInboundPreviewResponse, ApiError> {
    match decision {
        ControlInputDecision::Command { text, command } => {
            let command = execute_telegram_command_from_origin(
                state,
                user_id,
                update_id,
                chat_id,
                message,
                TelegramCommandOrigin::Text,
                command,
            )
            .await?;
            let reply_text = command.reply_text.clone();
            Ok(TelegramControlInboundPreviewResponse {
                update_id,
                chat_id: Some(chat_id.to_string()),
                message_id: Some(message.message_id),
                kind: TelegramControlInboundKind::Text,
                text: Some(text),
                reply_text: Some(reply_text),
                command: Some(command),
                ai: None,
                voice: None,
            })
        }
        ControlInputDecision::Ai { text, request } => {
            if !control_settings.ai_enabled || !ai_mode_allowed(control_settings, "route") {
                return Ok(TelegramControlInboundPreviewResponse {
                    update_id,
                    chat_id: Some(chat_id.to_string()),
                    message_id: Some(message.message_id),
                    kind: TelegramControlInboundKind::Text,
                    text: Some(text),
                    reply_text: Some(
                        "Telegram AI routing is disabled for this workspace. Use /help for deterministic commands."
                            .to_string(),
                    ),
                    command: None,
                    ai: None,
                    voice: None,
                });
            }
            let request = enrich_ai_request_with_context(state, user_id, chat_id, request).await?;
            let ai = preview_ai_gateway_request(state, user_id, request).await?;
            let (reply_text, command) =
                resolve_ai_reply(state, user_id, update_id, &chat_id, message, &ai.intent).await?;
            Ok(TelegramControlInboundPreviewResponse {
                update_id,
                chat_id: Some(chat_id.to_string()),
                message_id: Some(message.message_id),
                kind: TelegramControlInboundKind::Text,
                text: Some(text),
                reply_text,
                command,
                ai: Some(ai),
                voice: None,
            })
        }
    }
}

async fn resolve_voice_decision(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message: &TelegramControlMessage,
    downloaded_file_size: Option<u64>,
    transcript: crate::services::speech_transcription::SpeechTranscriptionResult,
    control_settings: &TelegramControlSettings,
    decision: ControlInputDecision<
        crate::services::telegram_control_commands::TelegramParsedCommand,
    >,
    voice_started_at: Instant,
    mut timings: VoiceProcessingTimings,
) -> Result<TelegramControlInboundPreviewResponse, ApiError> {
    match decision {
        ControlInputDecision::Command { text, command } => {
            let command_started_at = Instant::now();
            let command = execute_telegram_command_from_origin(
                state,
                user_id,
                update_id,
                chat_id,
                message,
                TelegramCommandOrigin::Voice,
                command,
            )
            .await?;
            timings.command_ms = Some(elapsed_ms(command_started_at));
            let reply_text = voice_reply_text(&transcript, &command.reply_text);
            let next_step = voice_next_step_for_command(&command, "command");
            let timings = timings.finish(voice_started_at);
            Ok(TelegramControlInboundPreviewResponse {
                update_id,
                chat_id: Some(chat_id.to_string()),
                message_id: Some(message.message_id),
                kind: TelegramControlInboundKind::Voice,
                text: Some(text),
                reply_text: Some(reply_text),
                command: Some(command),
                ai: None,
                voice: Some(voice_preview(
                    message,
                    downloaded_file_size,
                    transcript,
                    next_step,
                    Some(timings),
                )),
            })
        }
        ControlInputDecision::Ai { text, request } => {
            if !control_settings.ai_enabled || !ai_mode_allowed(control_settings, "route") {
                let timings = timings.finish(voice_started_at);
                return Ok(TelegramControlInboundPreviewResponse {
                    update_id,
                    chat_id: Some(chat_id.to_string()),
                    message_id: Some(message.message_id),
                    kind: TelegramControlInboundKind::Voice,
                    text: Some(text),
                    reply_text: Some(voice_reply_text(
                        &transcript,
                        "Telegram AI routing is disabled for this workspace. Use a deterministic command.",
                    )),
                    command: None,
                    ai: None,
                    voice: Some(voice_preview(
                        message,
                        downloaded_file_size,
                        transcript,
                        "ai_disabled",
                        Some(timings),
                    )),
                });
            }
            let request = enrich_ai_request_with_context(state, user_id, chat_id, request).await?;
            let ai_started_at = Instant::now();
            let ai = match preview_ai_gateway_request(state, user_id, request).await {
                Ok(ai) => {
                    timings.ai_ms = Some(elapsed_ms(ai_started_at));
                    ai
                }
                Err(error) => {
                    timings.ai_ms = Some(elapsed_ms(ai_started_at));
                    let timings = timings.finish(voice_started_at);
                    return Ok(TelegramControlInboundPreviewResponse {
                        update_id,
                        chat_id: Some(chat_id.to_string()),
                        message_id: Some(message.message_id),
                        kind: TelegramControlInboundKind::Voice,
                        text: Some(text),
                        reply_text: Some(voice_reply_text(
                            &transcript,
                            &format!(
                                "AI routing failed: {}. Try a deterministic command like /strategies, /bots or /help.",
                                error.message
                            ),
                        )),
                        command: None,
                        ai: None,
                        voice: Some(voice_preview(
                            message,
                            downloaded_file_size,
                            transcript,
                            "ai_error",
                            Some(timings),
                        )),
                    });
                }
            };
            let command_started_at = Instant::now();
            let (reply_text, command) =
                resolve_ai_reply(state, user_id, update_id, &chat_id, message, &ai.intent).await?;
            timings.command_ms = Some(elapsed_ms(command_started_at));
            let reply_text = reply_text.map(|text| voice_reply_text(&transcript, &text));
            let next_step = command
                .as_ref()
                .map(|command| voice_next_step_for_command(command, "ai_preview"))
                .unwrap_or("ai_preview");
            let timings = timings.finish(voice_started_at);
            Ok(TelegramControlInboundPreviewResponse {
                update_id,
                chat_id: Some(chat_id.to_string()),
                message_id: Some(message.message_id),
                kind: TelegramControlInboundKind::Voice,
                text: Some(text),
                reply_text,
                command,
                ai: Some(ai),
                voice: Some(voice_preview(
                    message,
                    downloaded_file_size,
                    transcript,
                    next_step,
                    Some(timings),
                )),
            })
        }
    }
}

async fn enrich_ai_request_with_context(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    mut request: crate::services::ai::intent::AiGatewayRequest,
) -> Result<crate::services::ai::intent::AiGatewayRequest, ApiError> {
    let repo = TelegramControlContextRepository::new(state.db().pool().clone());
    let context = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    request.safe_context = Some(telegram_ai_safe_context(
        request.safe_context.take(),
        context.as_ref(),
    ));
    Ok(request)
}

pub(super) fn telegram_ai_safe_context(
    existing: Option<Value>,
    context: Option<&TelegramControlContextRecord>,
) -> Value {
    json!({
        "request": existing,
        "telegram_control_context": context.map(|context| json!({
            "last_command": context.last_command.as_deref(),
            "last_message_id": context.last_message_id,
            "last_strategy_id": context.last_strategy_id.map(|id| id.to_string()),
            "last_bot_id": context.last_bot_id.map(|id| id.to_string()),
            "last_ops_job_id": context.last_ops_job_id.map(|id| id.to_string()),
            "locale": context.locale.as_deref(),
            "last_result_summary": context.last_result_summary.clone(),
        })),
    })
}

fn telegram_text_control_request(
    update_id: i64,
    chat_id: &str,
    message: &TelegramControlMessage,
    text: &str,
) -> ControlInputRequest {
    ControlInputRequest {
        text: text.to_string(),
        surface: AiSurface::Telegram,
        mode: AiIntentMode::Route,
        context_scope: AiContextScope::PublicSafe,
        conversation_id: None,
        request_id: Some(format!("telegram-update-{update_id}")),
        source_refs: source_refs_for_message(chat_id, message.message_id),
        safe_context: Some(json!({
            "telegram": {
                "update_id": update_id,
                "chat_id": chat_id,
                "message_id": message.message_id,
                "chat_type": message.chat.kind,
            }
        })),
    }
}

fn telegram_voice_control_request(
    update_id: i64,
    chat_id: &str,
    message: &TelegramControlMessage,
    transcript: &crate::services::speech_transcription::SpeechTranscriptionResult,
) -> ControlInputRequest {
    let voice = message.voice.as_ref();
    ControlInputRequest {
        text: transcript.text.clone(),
        surface: AiSurface::Telegram,
        mode: AiIntentMode::Route,
        context_scope: AiContextScope::PublicSafe,
        conversation_id: None,
        request_id: Some(format!("telegram-update-{update_id}-voice")),
        source_refs: source_refs_for_message(chat_id, message.message_id),
        safe_context: Some(json!({
            "telegram": {
                "update_id": update_id,
                "chat_id": chat_id,
                "message_id": message.message_id,
                "chat_type": message.chat.kind,
                "voice_file_id": voice.map(|voice| &voice.file_id),
                "voice_file_unique_id": voice.and_then(|voice| voice.file_unique_id.as_ref()),
            },
            "speech": {
                "provider": &transcript.provider,
                "model": &transcript.model,
                "language": &transcript.language,
                "duration_seconds": transcript.duration_seconds,
            }
        })),
    }
}

fn voice_preview(
    message: &TelegramControlMessage,
    downloaded_file_size: Option<u64>,
    transcript: crate::services::speech_transcription::SpeechTranscriptionResult,
    next_step: &'static str,
    timings: Option<VoiceProcessingTimings>,
) -> TelegramControlVoicePreview {
    let voice = message
        .voice
        .as_ref()
        .expect("voice preview requires voice");
    TelegramControlVoicePreview {
        file_id: voice.file_id.clone(),
        duration_seconds: voice.duration,
        mime_type: voice.mime_type.clone(),
        file_size: voice.file_size.or(downloaded_file_size),
        file_path: None,
        transcription: Some(transcript),
        error: None,
        timings_ms: timings.map(|timings| timings.to_value()),
        next_step,
    }
}

fn voice_reply_text(
    transcript: &crate::services::speech_transcription::SpeechTranscriptionResult,
    reply_text: &str,
) -> String {
    let transcript_preview = redacted_preview(&transcript.text, 180);
    if transcript_preview.is_empty() {
        return reply_text.to_string();
    }
    format!("Распознал: {transcript_preview}\n\n{reply_text}")
}

fn voice_next_step_for_command(
    command: &TelegramControlCommandPreview,
    default_step: &'static str,
) -> &'static str {
    match command.status.as_str() {
        "confirmation_required" => "confirmation_required",
        "confirmation_blocked" => "confirmation_blocked",
        _ => default_step,
    }
}

async fn resolve_ai_reply(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message: &TelegramControlMessage,
    intent: &AiIntentResult,
) -> Result<(Option<String>, Option<TelegramControlCommandPreview>), ApiError> {
    if let Some(command) =
        execute_ai_intent_command(state, user_id, update_id, chat_id, message, intent).await?
    {
        let reply_text = command.reply_text.clone();
        return Ok((Some(reply_text), Some(command)));
    }
    Ok((ai_intent_reply_text(intent), None))
}
