use serde_json::Value;

use crate::services::ai::intent::AiSourceRef;

use super::types::TelegramControlUpdate;

pub(super) fn source_refs_for_message(chat_id: &str, message_id: i64) -> Vec<AiSourceRef> {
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

pub(super) fn normalize_chat_id(value: &Value) -> String {
    value
        .as_i64()
        .map(|id| id.to_string())
        .or_else(|| value.as_str().map(ToOwned::to_owned))
        .unwrap_or_else(|| value.to_string())
}

pub(super) fn chat_id_for_update(update: &TelegramControlUpdate) -> Option<String> {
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
