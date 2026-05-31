use axum::http::StatusCode;
use serde_json::json;

use crate::services::ai::intent::{AiContextScope, AiIntentMode, AiIntentResult, AiSurface};
use crate::services::control_input::ai_intent_reply_text;

use super::ai_preview::{parse_mode, request_to_gateway};
use super::auth::validate_webhook_secret;
use super::helpers::{chat_id_for_update, normalize_chat_id, source_refs_for_message};
use super::inbound::{
    callback_message_is_stale, friendly_ai_error_reply, inbound_event_kind, inbound_rate_limit,
    inbound_text_preview, pending_input_expired, preview_uses_explicit_reply_edit,
    redacted_preview, redacted_voice_audit_preview, should_send_voice_processing_action,
    strategy_import_auto_submit_metadata, voice_answer_reply_text, voice_command_reply_text,
};
use super::settings::TelegramControlSettings;
use super::types::{
    TelegramControlAiPreviewRequest, TelegramControlCallbackQuery, TelegramControlChat,
    TelegramControlInboundKind, TelegramControlInboundPreviewRequest,
    TelegramControlInboundPreviewResponse, TelegramControlMessage, TelegramControlUpdate,
    TelegramControlVoicePreview,
};
use super::ui_preferences::TelegramLanguage;
use super::voice::{
    map_speech_error, speech_error_reply_text, telegram_file_name, telegram_voice_mime_type,
};
use crate::services::speech_transcription::{
    SpeechAudioSource, SpeechTranscriptionError, SpeechTranscriptionResult,
};
use crate::services::telegram_control_commands::TelegramControlCommandPreview;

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
fn explicit_reply_edit_preview_marks_existing_card_target() {
    let preview = TelegramControlInboundPreviewResponse {
        update_id: 1,
        chat_id: Some("42".to_string()),
        message_id: Some(77),
        kind: TelegramControlInboundKind::Text,
        text: Some("1.5".to_string()),
        reply_text: Some("Params updated".to_string()),
        command: Some(TelegramControlCommandPreview {
            command: "params".to_string(),
            status: "succeeded".to_string(),
            capability_id: Some("strategy.params".to_string()),
            params: json!({
                "reply_edit_message_id": 77,
                "cleanup_message_ids": [88, 89],
                "cleanup_category": "input_values"
            }),
            reply_text: "Params updated".to_string(),
            buttons: Vec::new(),
            photo: None,
            ops: None,
        }),
        ai: None,
        voice: None,
    };

    assert!(preview_uses_explicit_reply_edit(&preview));
}

#[test]
fn strategy_import_auto_submit_waits_for_non_empty_revision() {
    let preview = TelegramControlInboundPreviewResponse {
        update_id: 1,
        chat_id: Some("42".to_string()),
        message_id: Some(77),
        kind: TelegramControlInboundKind::Text,
        text: Some("//@version=5".to_string()),
        reply_text: None,
        command: Some(TelegramControlCommandPreview {
            command: "strategy_import_text".to_string(),
            status: "succeeded".to_string(),
            capability_id: None,
            params: json!({
                "pending_input": {
                    "kind": "strategy_import_text",
                    "chunks": ["//@version=5"],
                    "session_id": "session-1",
                    "revision": 3,
                    "auto_submit": true,
                    "auto_submit_after_ms": 2500
                }
            }),
            reply_text: String::new(),
            buttons: Vec::new(),
            photo: None,
            ops: None,
        }),
        ai: None,
        voice: None,
    };

    assert_eq!(
        strategy_import_auto_submit_metadata(&preview),
        Some(("session-1".to_string(), 3, 2500))
    );
}

#[test]
fn strategy_import_auto_submit_requires_enabled_non_empty_chunks() {
    let mut preview = TelegramControlInboundPreviewResponse {
        update_id: 1,
        chat_id: Some("42".to_string()),
        message_id: Some(77),
        kind: TelegramControlInboundKind::Text,
        text: Some("//@version=5".to_string()),
        reply_text: None,
        command: Some(TelegramControlCommandPreview {
            command: "strategy_import_text".to_string(),
            status: "succeeded".to_string(),
            capability_id: None,
            params: json!({
                "pending_input": {
                    "kind": "strategy_import_text",
                    "chunks": [],
                    "session_id": "session-1",
                    "revision": 3,
                    "auto_submit": true,
                    "auto_submit_after_ms": 2500
                }
            }),
            reply_text: String::new(),
            buttons: Vec::new(),
            photo: None,
            ops: None,
        }),
        ai: None,
        voice: None,
    };

    assert_eq!(strategy_import_auto_submit_metadata(&preview), None);

    preview.command.as_mut().unwrap().params["pending_input"] = json!({
        "kind": "strategy_import_text",
        "chunks": ["//@version=5"],
        "session_id": "session-1",
        "revision": 3,
        "auto_submit": false,
        "auto_submit_after_ms": 2500
    });

    assert_eq!(strategy_import_auto_submit_metadata(&preview), None);
}

#[test]
fn ai_errors_are_rendered_as_user_friendly_fallbacks() {
    let reply = friendly_ai_error_reply(
        TelegramLanguage::Russian,
        "AI proposed unknown capability: ops.debug",
    );

    assert!(reply.contains("Не смог выполнить"));
    assert!(reply.contains("Strategies"));
    assert!(!reply.contains("unknown capability"));
    assert!(!reply.contains("ops.debug"));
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
fn pending_input_expiry_is_enforced_when_present() {
    let expired = json!({
        "kind": "strategy_param_exact",
        "expires_at": "2026-01-01T00:00:00Z"
    });
    assert!(pending_input_expired(expired.as_object().expect("object")));

    let active = json!({
        "kind": "strategy_param_exact",
        "expires_at": "2999-01-01T00:00:00Z"
    });
    assert!(!pending_input_expired(active.as_object().expect("object")));

    let legacy = json!({ "kind": "strategy_param_exact" });
    assert!(!pending_input_expired(legacy.as_object().expect("object")));
}

#[test]
fn callback_stale_guard_compares_active_message_id() {
    assert!(!callback_message_is_stale(None, 10));
    assert!(!callback_message_is_stale(Some(10), 10));
    assert!(callback_message_is_stale(Some(11), 10));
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
fn voice_processing_action_is_limited_to_long_voice_work() {
    let enabled = TelegramControlSettings {
        voice_enabled: true,
        ..TelegramControlSettings::default()
    };
    let disabled = TelegramControlSettings {
        voice_enabled: false,
        ..TelegramControlSettings::default()
    };

    assert!(!should_send_voice_processing_action(
        &voice_update(Some(3)),
        &enabled
    ));
    assert!(should_send_voice_processing_action(
        &voice_update(Some(4)),
        &enabled
    ));
    assert!(should_send_voice_processing_action(
        &voice_update(None),
        &enabled
    ));
    assert!(!should_send_voice_processing_action(
        &voice_update(Some(30)),
        &disabled
    ));
}

#[test]
fn deserializes_synthetic_voice_preview_request() {
    let request: TelegramControlInboundPreviewRequest = serde_json::from_value(json!({
        "synthetic_voice_transcript": "/help",
        "synthetic_voice_language": "en",
        "update": {
            "update_id": 42,
            "message": {
                "message_id": 7,
                "chat": {"id": 123, "type": "private"},
                "voice": {"file_id": "preview-voice", "duration": 3}
            }
        }
    }))
    .unwrap();

    assert_eq!(request.synthetic_voice_transcript.as_deref(), Some("/help"));
    assert_eq!(request.synthetic_voice_language.as_deref(), Some("en"));
    assert!(request.update.message.unwrap().voice.is_some());
}

fn voice_update(duration: Option<u64>) -> TelegramControlUpdate {
    let mut voice = json!({
        "file_id": "voice-1",
        "mime_type": "audio/ogg"
    });
    if let Some(duration) = duration {
        voice["duration"] = json!(duration);
    }
    serde_json::from_value(json!({
        "update_id": 42,
        "message": {
            "message_id": 7,
            "chat": {"id": 123, "type": "private"},
            "voice": voice
        }
    }))
    .unwrap()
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
            document: None,
            voice: None,
        }),
        callback_query: None,
        bot_token_override: None,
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
        bot_token_override: None,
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

#[test]
fn speech_errors_are_mapped_to_actionable_voice_replies() {
    let reply = speech_error_reply_text(&SpeechTranscriptionError::Disabled);
    assert!(reply.contains("send a text command"));

    let reply = speech_error_reply_text(&SpeechTranscriptionError::TooLong {
        actual_seconds: 120,
        max_seconds: 60,
    });
    assert!(reply.contains("too long"));

    let busy = SpeechTranscriptionError::Busy { max_concurrent: 2 };
    let reply = speech_error_reply_text(&busy);
    assert!(reply.contains("busy"));
    assert_eq!(map_speech_error(busy).status, StatusCode::BAD_REQUEST);
}

#[test]
fn voice_replies_keep_transcript_only_when_it_helps() {
    let transcript = SpeechTranscriptionResult {
        text: "switch to BTC 1h".to_string(),
        language: Some("en".to_string()),
        duration_seconds: Some(2.0),
        provider: "mock".to_string(),
        model: Some("mock".to_string()),
        source: SpeechAudioSource::TelegramVoice,
    };

    let command_reply =
        voice_command_reply_text(TelegramLanguage::Russian, &transcript, "Chart opened.");
    assert!(command_reply.contains("Понял: switch to BTC 1h"));
    assert!(command_reply.contains("Chart opened."));

    let answer_reply = voice_answer_reply_text("SOLUSDT is 150.00.");
    assert_eq!(answer_reply, "SOLUSDT is 150.00.");
    assert!(!answer_reply.contains("switch to BTC 1h"));
}

#[test]
fn inbound_audit_helpers_redact_and_classify_updates() {
    let update = TelegramControlUpdate {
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
            text: Some("/start bot_token secret".to_string()),
            document: None,
            voice: None,
        }),
        callback_query: None,
        bot_token_override: None,
    };

    assert_eq!(inbound_event_kind(&update), "text");
    assert_eq!(
        inbound_text_preview(&update).as_deref(),
        Some("/start bot_[redacted] secret")
    );
    assert_eq!(redacted_preview("a   b   c", 3), "a b");
    assert!(inbound_rate_limit("voice") < inbound_rate_limit("text"));
}

#[test]
fn voice_audit_preview_omits_file_path_and_bounds_transcript() {
    let voice = TelegramControlVoicePreview {
        file_id: "telegram-file-id-with-sensitive-tail".to_string(),
        duration_seconds: Some(3),
        mime_type: Some("audio/ogg".to_string()),
        file_size: Some(128),
        file_path: Some("voice/private/path/file.oga".to_string()),
        transcription: Some(SpeechTranscriptionResult {
            text: "run bot_token now".to_string(),
            language: Some("en".to_string()),
            duration_seconds: Some(2.8),
            provider: "mock".to_string(),
            model: Some("mock".to_string()),
            source: SpeechAudioSource::TelegramVoice,
        }),
        error: None,
        timings_ms: Some(serde_json::json!({
            "download_ms": 10,
            "transcription_ms": 20,
            "total_ms": 45
        })),
        next_step: "command",
    };

    let preview = redacted_voice_audit_preview(&voice);

    assert!(preview.get("file_path").is_none());
    assert_eq!(
        preview
            .get("transcription")
            .and_then(|value| value.get("text_preview"))
            .and_then(serde_json::Value::as_str),
        Some("run bot_[redacted] now")
    );
    assert_eq!(
        preview
            .get("timings_ms")
            .and_then(|value| value.get("total_ms"))
            .and_then(serde_json::Value::as_i64),
        Some(45)
    );
}
