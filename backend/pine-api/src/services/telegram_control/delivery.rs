use serde_json::Value;
use uuid::Uuid;

use crate::delivery::{
    DeliveryAuditContext, DeliveryPayload, DeliveryReplyKeyboard, DeliveryTelegramEditMode,
};
use crate::error::ApiError;
use crate::state::AppState;

use super::display_preferences::{force_new_message_for_preview, load_display_preferences};
use super::i18n::{language_from_params, phrase, translate_buttons, translate_text};
use super::types::TelegramControlInboundPreviewResponse;
use super::ui_preferences::{load_ui_preferences, TelegramLanguage, TelegramUiPreferences};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(super) struct TelegramControlDeliveryOutcome {
    pub(super) provider_message_id: Option<i64>,
}

pub(super) const CONTROL_REPLY_KEYBOARD_VERSION: &str = "control-v4";
pub(super) const CANCEL_REPLY_KEYBOARD_VERSION: &str = "cancel-v1";

pub(super) async fn deliver_webhook_reply(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    update_id: i64,
    preview: &TelegramControlInboundPreviewResponse,
    settings: &Value,
) -> Result<TelegramControlDeliveryOutcome, ApiError> {
    let Some(reply_text) = preview
        .reply_text
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return Ok(TelegramControlDeliveryOutcome::default());
    };

    let source_id = update_id.to_string();
    let idempotency_key = format!(
        "telegram-control-reply-{update_id}-{}",
        preview.message_id.unwrap_or_default()
    );
    let display_preferences = load_display_preferences(state, user_id, chat_id).await?;
    let ui_preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let control_keyboard =
        DeliveryReplyKeyboard::control_with_rows(ui_preferences.reply_keyboard_rows());
    let language = ui_preferences.language;
    let reply_text = translate_text(language, reply_text);
    let force_new_message = force_new_message_for_preview(&display_preferences, preview);
    let payload = webhook_reply_payload(
        preview,
        &reply_text,
        force_new_message,
        &control_keyboard,
        language,
    );
    let mut delivery = state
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
    if !delivery.is_sent() && !force_new_message && should_edit_existing_message(preview) {
        if let Some(caption_payload) = callback_caption_edit_payload(preview, &reply_text, language)
        {
            let caption_idempotency_key = format!("{idempotency_key}-caption-fallback");
            delivery = state
                .notification_service()
                .send_telegram_payload_destination(
                    state.db().pool(),
                    settings,
                    user_id,
                    "chat",
                    chat_id,
                    caption_payload,
                    DeliveryAuditContext {
                        event_kind: "telegram_control_reply",
                        source_kind: Some("telegram_control"),
                        source_id: Some(&source_id),
                        correlation_id: Some(&source_id),
                        idempotency_key: Some(&caption_idempotency_key),
                    },
                )
                .await
                .map_err(ApiError::internal)?;
        }
    }
    if !delivery.is_sent() && !force_new_message && should_edit_existing_message(preview) {
        let fallback_payload =
            webhook_reply_payload(preview, &reply_text, true, &control_keyboard, language);
        let fallback_idempotency_key = format!("{idempotency_key}-new-message-fallback");
        delivery = state
            .notification_service()
            .send_telegram_payload_destination(
                state.db().pool(),
                settings,
                user_id,
                "chat",
                chat_id,
                fallback_payload,
                DeliveryAuditContext {
                    event_kind: "telegram_control_reply",
                    source_kind: Some("telegram_control"),
                    source_id: Some(&source_id),
                    correlation_id: Some(&source_id),
                    idempotency_key: Some(&fallback_idempotency_key),
                },
            )
            .await
            .map_err(ApiError::internal)?;
    }
    if delivery.is_sent() {
        Ok(TelegramControlDeliveryOutcome {
            provider_message_id: delivery
                .provider_message_id
                .as_deref()
                .and_then(|value| value.parse::<i64>().ok()),
        })
    } else {
        Err(ApiError::internal(delivery.error_message.unwrap_or_else(
            || "Telegram control reply delivery failed.".to_string(),
        )))
    }
}

pub(super) async fn send_control_reply_keyboard(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    update_id: i64,
    settings: &Value,
) -> Result<TelegramControlDeliveryOutcome, ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let language = preferences.language;
    let reply_keyboard_version = control_reply_keyboard_version(&preferences);
    let reply_keyboard =
        DeliveryReplyKeyboard::control_with_rows(preferences.reply_keyboard_rows());
    let source_id = update_id.to_string();
    let idempotency_key = format!("telegram-control-keyboard-{update_id}-{reply_keyboard_version}");
    let delivery = state
        .notification_service()
        .send_telegram_payload_destination(
            state.db().pool(),
            settings,
            user_id,
            "chat",
            chat_id,
            DeliveryPayload::text_with_reply_keyboard(
                translate_text(language, "Keyboard updated."),
                reply_keyboard,
            ),
            DeliveryAuditContext {
                event_kind: "telegram_control_reply_keyboard",
                source_kind: Some("telegram_control"),
                source_id: Some(&source_id),
                correlation_id: Some(&source_id),
                idempotency_key: Some(&idempotency_key),
            },
        )
        .await
        .map_err(ApiError::internal)?;
    if !delivery.is_sent() {
        tracing::warn!(
            chat_id,
            error = delivery.error_message.as_deref().unwrap_or("unknown"),
            "Failed to send Telegram Control reply keyboard"
        );
        return Ok(TelegramControlDeliveryOutcome::default());
    }
    let provider_message_id = delivery
        .provider_message_id
        .as_deref()
        .and_then(|value| value.parse::<i64>().ok());
    if let Some(message_id) = provider_message_id {
        if let Err(error) = state
            .notification_service()
            .delete_telegram_message(settings, chat_id, message_id)
            .await
        {
            tracing::warn!(
                chat_id,
                message_id,
                error = %error.message,
                "Failed to delete Telegram Control reply keyboard refresh message"
            );
        }
    }
    Ok(TelegramControlDeliveryOutcome {
        provider_message_id,
    })
}

pub(super) async fn load_control_reply_keyboard(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<(DeliveryReplyKeyboard, String), ApiError> {
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let version = control_reply_keyboard_version(&preferences);
    Ok((
        DeliveryReplyKeyboard::control_with_rows(preferences.reply_keyboard_rows()),
        version,
    ))
}

pub(super) fn control_reply_keyboard_version(preferences: &TelegramUiPreferences) -> String {
    format!(
        "{}:{}:{}",
        CONTROL_REPLY_KEYBOARD_VERSION,
        preferences.language.as_str(),
        preferences.reply_keyboard.version_signature()
    )
}

fn webhook_reply_payload(
    preview: &TelegramControlInboundPreviewResponse,
    reply_text: &str,
    force_new_message: bool,
    control_keyboard: &DeliveryReplyKeyboard,
    language: TelegramLanguage,
) -> DeliveryPayload {
    let Some(command) = preview.command.as_ref() else {
        return DeliveryPayload::text(reply_text);
    };
    let has_buttons = !command.buttons.is_empty();
    let photo = command.photo.clone();
    let buttons = translate_buttons(language, &command.buttons);
    if command.params.get("pending_input").is_some() {
        return DeliveryPayload::text_with_reply_keyboard(
            reply_text,
            DeliveryReplyKeyboard::cancel_with_label(translate_text(language, "Cancel")),
        );
    }
    if command.params.get("reply_keyboard").and_then(Value::as_str) == Some("control") {
        return DeliveryPayload::text_with_reply_keyboard(reply_text, control_keyboard.clone());
    }
    if !has_buttons && photo.is_none() {
        return DeliveryPayload::text(reply_text);
    }
    let parse_mode = telegram_control_parse_mode(reply_text);
    if !force_new_message {
        if let Some(message_id) = preview
            .message_id
            .filter(|_| should_edit_existing_message(preview))
        {
            if let Some(photo) = photo.clone() {
                return DeliveryPayload::telegram_card_media_edit_formatted(
                    reply_text,
                    buttons.clone(),
                    photo,
                    message_id,
                    parse_mode,
                );
            }
            return DeliveryPayload::telegram_card_edit_formatted(
                reply_text,
                buttons.clone(),
                message_id,
                DeliveryTelegramEditMode::Text,
                parse_mode,
            );
        }
    }
    DeliveryPayload::telegram_card_formatted(reply_text, buttons, photo, parse_mode)
}

fn callback_caption_edit_payload(
    preview: &TelegramControlInboundPreviewResponse,
    reply_text: &str,
    language: TelegramLanguage,
) -> Option<DeliveryPayload> {
    let command = preview.command.as_ref()?;
    if command.photo.is_some()
        || command.buttons.is_empty()
        || command.params.get("pending_input").is_some()
    {
        return None;
    }
    let message_id = preview
        .message_id
        .filter(|_| should_edit_existing_message(preview))?;
    Some(DeliveryPayload::telegram_card_edit_formatted(
        reply_text,
        translate_buttons(language, &command.buttons),
        message_id,
        DeliveryTelegramEditMode::Caption,
        telegram_control_parse_mode(reply_text),
    ))
}

fn should_edit_existing_message(preview: &TelegramControlInboundPreviewResponse) -> bool {
    (matches!(
        preview.kind,
        super::types::TelegramControlInboundKind::Callback
    ) || explicit_reply_edit_message(preview))
        && preview.message_id.is_some()
        && !preview
            .command
            .as_ref()
            .is_some_and(|command| command.params.get("pending_input").is_some())
}

fn explicit_reply_edit_message(preview: &TelegramControlInboundPreviewResponse) -> bool {
    preview.command.as_ref().is_some_and(|command| {
        command
            .params
            .get("reply_edit_message_id")
            .and_then(Value::as_i64)
            .is_some()
    })
}

fn telegram_control_parse_mode(text: &str) -> Option<String> {
    ["<b>", "<i>", "<u>", "<s>", "<code>", "<pre>"]
        .iter()
        .any(|tag| text.contains(tag))
        .then(|| "HTML".to_string())
}

pub(super) async fn send_voice_processing_action(
    state: &AppState,
    chat_id: &str,
    settings: &Value,
) {
    if let Err(error) = state
        .notification_service()
        .send_telegram_chat_action(settings, chat_id, "typing")
        .await
    {
        tracing::warn!(
            "Failed to send Telegram voice processing chat action for chat {chat_id}: {}",
            error.message
        );
    }
}

pub(super) async fn answer_callback_query(
    state: &AppState,
    settings: &Value,
    callback_query_id: &str,
) {
    if let Err(error) = state
        .notification_service()
        .answer_telegram_callback_query(settings, callback_query_id)
        .await
    {
        tracing::warn!(
            callback_query_id,
            error = %error.message,
            "Failed to answer Telegram callback query"
        );
    }
}

pub(super) async fn send_voice_model_download_notice(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    update_id: i64,
    settings: &Value,
    model: &str,
) {
    let language = language_from_params(settings);
    let message = format!(
        "{}\n\n{}",
        phrase(language, "Preparing voice message transcription."),
        phrase(
            language,
            "Model `{model}` is not available in the local cache yet, so the first download will start now. This is a one-time setup: the first run can take a few minutes, then responses will be faster.",
        )
        .replace("{model}", model)
    );
    let source_id = update_id.to_string();
    let idempotency_key = format!("telegram-control-voice-model-download-{update_id}");
    let result = state
        .notification_service()
        .send_telegram_payload_destination(
            state.db().pool(),
            settings,
            user_id,
            "chat",
            chat_id,
            DeliveryPayload::text(&message),
            DeliveryAuditContext {
                event_kind: "telegram_control_voice_model_download_notice",
                source_kind: Some("telegram_control"),
                source_id: Some(&source_id),
                correlation_id: Some(&source_id),
                idempotency_key: Some(&idempotency_key),
            },
        )
        .await;
    if let Err(error) = result {
        tracing::warn!(
            "Failed to send Telegram voice model download notice for chat {chat_id}: {error}"
        );
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use crate::delivery::{DeliveryButton, DeliveryPhoto};
    use crate::services::telegram_control::types::{
        TelegramControlInboundKind, TelegramControlInboundPreviewResponse,
    };
    use crate::services::telegram_control_commands::TelegramControlCommandPreview;

    use super::*;

    #[test]
    fn control_reply_keyboard_version_refreshes_cached_russian_keyboards() {
        let preferences = TelegramUiPreferences {
            language: TelegramLanguage::Russian,
            ..TelegramUiPreferences::default()
        };

        assert!(control_reply_keyboard_version(&preferences).starts_with("control-v4:ru:"));
    }

    #[test]
    fn callback_chart_reply_edits_media_in_same_message() {
        let preview = callback_preview(Some(DeliveryPhoto {
            bytes_base64: "aGVsbG8=".to_string(),
            filename: "chart.png".to_string(),
        }));

        let payload = webhook_reply_payload(
            &preview,
            "Strategy chart",
            false,
            &DeliveryReplyKeyboard::control(),
            TelegramLanguage::English,
        );

        let edit = payload.telegram_edit().expect("edit target");
        assert_eq!(edit.message_id, 42);
        assert_eq!(edit.mode, DeliveryTelegramEditMode::Media);
        assert!(payload.photo().is_some());
    }

    #[test]
    fn callback_text_reply_edits_text_in_same_message() {
        let preview = callback_preview(None);

        let payload = webhook_reply_payload(
            &preview,
            "Strategy status",
            false,
            &DeliveryReplyKeyboard::control(),
            TelegramLanguage::English,
        );

        let edit = payload.telegram_edit().expect("edit target");
        assert_eq!(edit.message_id, 42);
        assert_eq!(edit.mode, DeliveryTelegramEditMode::Text);
        assert!(payload.photo().is_none());
    }

    #[test]
    fn forced_fallback_sends_new_card() {
        let preview = callback_preview(Some(DeliveryPhoto {
            bytes_base64: "aGVsbG8=".to_string(),
            filename: "chart.png".to_string(),
        }));

        let payload = webhook_reply_payload(
            &preview,
            "Strategy chart",
            true,
            &DeliveryReplyKeyboard::control(),
            TelegramLanguage::English,
        );

        assert!(payload.telegram_edit().is_none());
        assert!(payload.photo().is_some());
    }

    #[test]
    fn callback_pending_input_sends_new_message() {
        let mut preview = callback_preview(None);
        preview.command.as_mut().expect("command").params["pending_input"] =
            json!({ "kind": "strategy_param_exact" });

        let payload = webhook_reply_payload(
            &preview,
            "Send the exact value.",
            false,
            &DeliveryReplyKeyboard::control(),
            TelegramLanguage::English,
        );

        assert!(payload.telegram_edit().is_none());
        assert_eq!(
            payload
                .reply_keyboard()
                .expect("reply keyboard")
                .rows
                .as_slice(),
            &[vec!["Cancel".to_string()]]
        );
    }

    #[test]
    fn text_reply_can_restore_control_keyboard() {
        let mut preview = callback_preview(None);
        let command = preview.command.as_mut().expect("command");
        command.buttons.clear();
        command.params = json!({ "reply_keyboard": "control" });

        let payload = webhook_reply_payload(
            &preview,
            "Input canceled.",
            false,
            &DeliveryReplyKeyboard::control(),
            TelegramLanguage::English,
        );

        assert!(payload.telegram_edit().is_none());
        assert_eq!(
            payload
                .reply_keyboard()
                .expect("reply keyboard")
                .rows
                .as_slice(),
            &[
                vec![
                    "Strategies".to_string(),
                    "Bots".to_string(),
                    "Market".to_string()
                ],
                vec![
                    "Stats".to_string(),
                    "Settings".to_string(),
                    "New Card".to_string()
                ]
            ]
        );
    }

    #[test]
    fn callback_text_reply_can_fallback_to_caption_edit() {
        let preview = callback_preview(None);

        let payload =
            callback_caption_edit_payload(&preview, "Settings", TelegramLanguage::English)
                .expect("caption fallback payload");

        let edit = payload.telegram_edit().expect("edit target");
        assert_eq!(edit.message_id, 42);
        assert_eq!(edit.mode, DeliveryTelegramEditMode::Caption);
        assert!(payload.photo().is_none());
    }

    fn callback_preview(photo: Option<DeliveryPhoto>) -> TelegramControlInboundPreviewResponse {
        TelegramControlInboundPreviewResponse {
            update_id: 100,
            chat_id: Some("1000".to_string()),
            message_id: Some(42),
            kind: TelegramControlInboundKind::Callback,
            text: Some("tgctl:chart:12345678-1234-1234-1234-123456789abc".to_string()),
            reply_text: Some("Strategy chart".to_string()),
            command: Some(TelegramControlCommandPreview {
                command: "chart".to_string(),
                status: "succeeded".to_string(),
                capability_id: Some("strategy.status".to_string()),
                params: json!({"script_id": "12345678-1234-1234-1234-123456789abc"}),
                reply_text: "Strategy chart".to_string(),
                buttons: vec![DeliveryButton::callback(
                    "Refresh",
                    "tgctl:chart:12345678-1234-1234-1234-123456789abc",
                )],
                photo,
                ops: None,
            }),
            ai: None,
            voice: None,
        }
    }
}
