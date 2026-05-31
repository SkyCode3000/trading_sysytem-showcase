use super::*;

pub(super) struct PendingTextCommand {
    pub(super) command: TelegramParsedCommand,
    pub(super) prompt_message_id: Option<i64>,
    pub(super) target_message_id: Option<i64>,
    pub(super) cleanup_prompt_message: bool,
    pub(super) cleanup_category: &'static str,
}

impl PendingTextCommand {
    pub(super) fn cleanup_message_ids(&self, user_message_id: i64) -> Vec<i64> {
        let mut ids = Vec::new();
        if self.cleanup_prompt_message {
            if let Some(prompt_message_id) = self.prompt_message_id {
                ids.push(prompt_message_id);
            }
        }
        ids.push(user_message_id);
        ids
    }
}

pub(super) async fn pending_exact_param_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    value: &str,
) -> Result<Option<PendingTextCommand>, ApiError> {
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
    let prompt_message_id = pending.get("prompt_message_id").and_then(Value::as_i64);
    let pending_kind = pending.get("kind").and_then(Value::as_str);
    let target_message_id = if matches!(pending_kind, Some("strategy_import_text")) {
        None
    } else {
        pending
            .get("target_message_id")
            .and_then(Value::as_i64)
            .or(context.last_message_id)
    };
    if pending_input_expired(pending) {
        return Ok(Some(PendingTextCommand {
            command: TelegramParsedCommand::CancelPendingInput,
            prompt_message_id,
            target_message_id: None,
            cleanup_prompt_message: true,
            cleanup_category:
                crate::services::telegram_control::ui_preferences::CLEANUP_INPUT_VALUES,
        }));
    }
    let command = match pending_kind {
        Some("strategy_param_exact") => {
            let Some(param_index) = pending
                .get("param_index")
                .and_then(Value::as_u64)
                .map(|value| value as usize)
            else {
                return Ok(None);
            };
            TelegramParsedCommand::StrategyParamSetExact {
                param_index,
                value: value.to_string(),
            }
        }
        Some("strategy_market_symbols") => TelegramParsedCommand::StrategyMarketListSet {
            list: "symbols".to_string(),
            value: value.to_string(),
        },
        Some("strategy_market_symbol_add") => TelegramParsedCommand::StrategyMarketSymbolAdd {
            value: value.to_string(),
        },
        Some("strategy_market_timeframes") => TelegramParsedCommand::StrategyMarketListSet {
            list: "timeframes".to_string(),
            value: value.to_string(),
        },
        Some("pagination_page_size") => {
            let Some(list) = pending.get("list").and_then(Value::as_str) else {
                return Ok(None);
            };
            TelegramParsedCommand::PaginationPageSizeSetExact {
                list: list.to_string(),
                value: value.to_string(),
            }
        }
        Some("keyboard_button_label") => {
            let Some(key) = pending.get("key").and_then(Value::as_str) else {
                return Ok(None);
            };
            TelegramParsedCommand::KeyboardButtonRenameSubmit {
                key: key.to_string(),
                value: value.to_string(),
            }
        }
        Some("strategy_import_text") => TelegramParsedCommand::StrategyImportTextAppend {
            value: value.to_string(),
        },
        _ => return Ok(None),
    };
    Ok(Some(PendingTextCommand {
        command,
        prompt_message_id,
        target_message_id,
        cleanup_prompt_message: !matches!(pending_kind, Some("strategy_import_text")),
        cleanup_category: crate::services::telegram_control::ui_preferences::CLEANUP_INPUT_VALUES,
    }))
}

pub(super) async fn pending_document_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<Option<PendingTextCommand>, ApiError> {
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
    if pending.get("kind").and_then(Value::as_str) != Some("strategy_import_file") {
        return Ok(None);
    }
    let prompt_message_id = pending.get("prompt_message_id").and_then(Value::as_i64);
    let target_message_id = None;
    if pending_input_expired(pending) {
        return Ok(Some(PendingTextCommand {
            command: TelegramParsedCommand::CancelPendingInput,
            prompt_message_id,
            target_message_id: None,
            cleanup_prompt_message: true,
            cleanup_category: crate::services::telegram_control::ui_preferences::CLEANUP_FILES,
        }));
    }
    Ok(Some(PendingTextCommand {
        command: TelegramParsedCommand::StrategyImportFileSubmit,
        prompt_message_id,
        target_message_id,
        cleanup_prompt_message: true,
        cleanup_category: crate::services::telegram_control::ui_preferences::CLEANUP_FILES,
    }))
}

pub(super) async fn resolve_text_decision(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message: &TelegramControlMessage,
    control_settings: &TelegramControlSettings,
    language: TelegramLanguage,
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
            let ai = match preview_ai_gateway_request(state, user_id, request).await {
                Ok(ai) => ai,
                Err(error) => {
                    let reply_text = friendly_ai_error_reply(language, &error.message);
                    return Ok(TelegramControlInboundPreviewResponse {
                        update_id,
                        chat_id: Some(chat_id.to_string()),
                        message_id: Some(message.message_id),
                        kind: TelegramControlInboundKind::Text,
                        text: Some(text),
                        reply_text: Some(reply_text.clone()),
                        command: Some(friendly_ai_error_command(reply_text)),
                        ai: None,
                        voice: None,
                    });
                }
            };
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

pub(super) async fn resolve_voice_decision(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message: &TelegramControlMessage,
    downloaded_file_size: Option<u64>,
    transcript: crate::services::speech_transcription::SpeechTranscriptionResult,
    control_settings: &TelegramControlSettings,
    language: TelegramLanguage,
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
            let reply_text = voice_command_reply_text(language, &transcript, &command.reply_text);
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
                    reply_text: Some(voice_command_reply_text(
                        language,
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
                    let reply_text = voice_command_reply_text(
                        language,
                        &transcript,
                        &friendly_ai_error_reply(language, &error.message),
                    );
                    return Ok(TelegramControlInboundPreviewResponse {
                        update_id,
                        chat_id: Some(chat_id.to_string()),
                        message_id: Some(message.message_id),
                        kind: TelegramControlInboundKind::Voice,
                        text: Some(text),
                        reply_text: Some(reply_text.clone()),
                        command: Some(friendly_ai_error_command(reply_text)),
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
            let reply_text = reply_text.map(|text| {
                if command.is_some() {
                    voice_command_reply_text(language, &transcript, &text)
                } else {
                    voice_answer_reply_text(&text)
                }
            });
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

pub(super) async fn enrich_ai_request_with_context(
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
            "active_message_id": context.active_message_id,
            "active_screen": context.active_screen.as_deref(),
            "active_entity_type": context.active_entity_type.as_deref(),
            "active_script_id": context.active_script_id.map(|id| id.to_string()),
            "active_bot_id": context.active_bot_id.map(|id| id.to_string()),
            "active_symbol": context.active_symbol.as_deref(),
            "active_timeframe": context.active_timeframe.as_deref(),
            "active_page": context.active_page,
            "active_view": context.active_view.as_deref(),
            "active_route_version": context.active_route_version,
            "reply_keyboard_version": context.reply_keyboard_version.as_deref(),
            "pending_input": context.pending_input.clone(),
            "pending_input_expires_at": context.pending_input_expires_at.map(|value| value.to_rfc3339()),
            "locale": context.locale.as_deref(),
            "last_result_summary": context.last_result_summary.clone(),
        })),
    })
}

pub(super) async fn stale_callback_message_id(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    callback_message_id: i64,
) -> Result<Option<i64>, ApiError> {
    let repo = TelegramControlContextRepository::new(state.db().pool().clone());
    let context = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let active_message_id = context.and_then(|context| context.active_message_id);
    Ok(
        callback_message_is_stale(active_message_id, callback_message_id)
            .then_some(callback_message_id),
    )
}

pub(crate) fn callback_message_is_stale(
    active_message_id: Option<i64>,
    callback_message_id: i64,
) -> bool {
    active_message_id.is_some_and(|active_message_id| active_message_id != callback_message_id)
}

pub(crate) fn pending_input_expired(pending: &serde_json::Map<String, Value>) -> bool {
    let Some(expires_at) = pending.get("expires_at").and_then(Value::as_str) else {
        return false;
    };
    DateTime::parse_from_rfc3339(expires_at)
        .map(|expires_at| expires_at.with_timezone(&Utc) <= Utc::now())
        .unwrap_or(true)
}

pub(super) fn pending_input_expires_at(pending_input: &Value) -> Option<DateTime<Utc>> {
    pending_input
        .get("expires_at")
        .and_then(Value::as_str)
        .and_then(|expires_at| DateTime::parse_from_rfc3339(expires_at).ok())
        .map(|expires_at| expires_at.with_timezone(&Utc))
}

pub(super) fn telegram_text_control_request(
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

pub(super) fn telegram_voice_control_request(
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

pub(super) fn voice_preview(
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

pub(crate) fn voice_command_reply_text(
    language: TelegramLanguage,
    transcript: &crate::services::speech_transcription::SpeechTranscriptionResult,
    reply_text: &str,
) -> String {
    let transcript_preview = redacted_preview(&transcript.text, 120);
    if transcript_preview.is_empty() {
        return reply_text.to_string();
    }
    format!(
        "{}: {transcript_preview}\n\n{reply_text}",
        phrase(language, "Understood")
    )
}

pub(crate) fn voice_answer_reply_text(reply_text: &str) -> String {
    reply_text.trim().to_string()
}

pub(crate) fn friendly_ai_error_reply(language: TelegramLanguage, _error: &str) -> String {
    [
        phrase(language, "I could not run this as a command."),
        phrase(
            language,
            "I can open Market, Strategies, Bots, or answer with text.",
        ),
        phrase(language, "Try: Control, Strategies, Bots, or Market."),
    ]
    .join("\n")
}

fn friendly_ai_error_command(reply_text: String) -> TelegramControlCommandPreview {
    TelegramControlCommandPreview {
        command: "friendly_ai_error".to_string(),
        status: "unsupported".to_string(),
        capability_id: None,
        params: json!({"screen": "friendly_ai_error"}),
        reply_text,
        buttons: Vec::new(),
        photo: Some(telegram_menu_photo()),
        ops: None,
    }
}

pub(super) fn voice_next_step_for_command(
    command: &TelegramControlCommandPreview,
    default_step: &'static str,
) -> &'static str {
    match command.status.as_str() {
        "confirmation_required" => "confirmation_required",
        "confirmation_blocked" => "confirmation_blocked",
        _ => default_step,
    }
}

pub(super) async fn resolve_ai_reply(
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
