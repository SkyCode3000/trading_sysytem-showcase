use serde_json::Value;
use uuid::Uuid;

use crate::delivery::{DeliveryAuditContext, DeliveryPayload};
use crate::error::ApiError;
use crate::state::AppState;

use super::types::TelegramControlInboundPreviewResponse;

pub(super) async fn deliver_webhook_reply(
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
        .and_then(|command| {
            let has_buttons = !command.buttons.is_empty();
            let photo = command.photo.clone();
            (has_buttons || photo.is_some())
                .then(|| DeliveryPayload::telegram_card(reply_text, command.buttons.clone(), photo))
        })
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

pub(super) async fn send_voice_model_download_notice(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    update_id: i64,
    settings: &Value,
    model: &str,
) {
    let message = format!(
        "Готовлю распознавание голосового сообщения.\n\nМодель `{model}` ещё не найдена в локальном кеше, поэтому сейчас начнётся первая загрузка. Это одноразовая процедура: первый запуск может занять несколько минут, дальше ответы будут быстрее."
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
