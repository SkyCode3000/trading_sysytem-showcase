use std::collections::HashSet;

use tokio::sync::mpsc;
use tracing::warn;

use crate::state::AppState;

use super::inbound::process_queued_webhook_update;
use super::types::TelegramControlUpdate;

const TELEGRAM_CONTROL_WEBHOOK_QUEUE_CAPACITY: usize = 256;

#[derive(Clone)]
pub struct TelegramControlWebhookQueue {
    sender: mpsc::Sender<TelegramControlUpdate>,
}

impl TelegramControlWebhookQueue {
    pub fn new() -> (Self, mpsc::Receiver<TelegramControlUpdate>) {
        let (sender, receiver) = mpsc::channel(TELEGRAM_CONTROL_WEBHOOK_QUEUE_CAPACITY);
        (Self { sender }, receiver)
    }

    pub fn try_enqueue(
        &self,
        update: TelegramControlUpdate,
    ) -> Result<(), mpsc::error::TrySendError<TelegramControlUpdate>> {
        self.sender.try_send(update)
    }

    pub fn start(&self, state: AppState, mut receiver: mpsc::Receiver<TelegramControlUpdate>) {
        tokio::spawn(async move {
            while let Some(update) = receiver.recv().await {
                let mut batch = vec![update];
                while let Ok(update) = receiver.try_recv() {
                    batch.push(update);
                }
                for update in coalesce_superseded_updates(batch) {
                    let update_id = update.update_id;
                    if let Err(error) = process_queued_webhook_update(&state, update).await {
                        warn!(
                            "Telegram Control queued webhook update {} failed: {}",
                            update_id, error.message
                        );
                    }
                }
            }
        });
    }
}

fn coalesce_superseded_updates(updates: Vec<TelegramControlUpdate>) -> Vec<TelegramControlUpdate> {
    if updates.len() <= 1 {
        return updates;
    }
    let mut seen = HashSet::new();
    let mut kept = Vec::with_capacity(updates.len());
    for update in updates.into_iter().rev() {
        if let Some(key) = supersedable_callback_key(&update) {
            if !seen.insert(key) {
                continue;
            }
        }
        kept.push(update);
    }
    kept.reverse();
    kept
}

fn supersedable_callback_key(update: &TelegramControlUpdate) -> Option<String> {
    let callback = update.callback_query.as_ref()?;
    let data = callback.data.as_deref()?.trim();
    if !is_supersedable_callback(data) {
        return None;
    }
    let message = callback.message.as_ref()?;
    Some(format!(
        "{}:{}:{}",
        message.chat.id,
        message.message_id,
        supersedable_callback_group(data)
    ))
}

fn is_supersedable_callback(data: &str) -> bool {
    supersedable_callback_group(data) == "strategy_render"
}

fn supersedable_callback_group(data: &str) -> String {
    if data.starts_with("tgctl:chart:")
        || data.starts_with("tgctl:status:")
        || data.starts_with("tgctl:trades:")
        || data.starts_with("tgctl:params:")
    {
        return "strategy_render".to_string();
    }
    "other".to_string()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::services::telegram_control::types::{
        TelegramControlCallbackQuery, TelegramControlChat, TelegramControlMessage,
    };

    #[test]
    fn coalesces_rapid_strategy_render_callbacks_for_same_card() {
        let updates = vec![
            callback_update(1, 10, "tgctl:chart:script:BTCUSDT:1m"),
            callback_update(2, 10, "tgctl:chart:script:BTCUSDT:5m"),
            callback_update(3, 10, "tgctl:chart:script:BTCUSDT:15m"),
        ];

        let kept = coalesce_superseded_updates(updates);

        assert_eq!(kept.len(), 1);
        assert_eq!(kept[0].update_id, 3);
    }

    #[test]
    fn keeps_text_and_different_message_callbacks_ordered() {
        let updates = vec![
            callback_update(1, 10, "tgctl:chart:script:BTCUSDT:1m"),
            text_update(2, "hello"),
            callback_update(3, 11, "tgctl:chart:script:BTCUSDT:5m"),
        ];

        let kept = coalesce_superseded_updates(updates);

        assert_eq!(
            kept.iter()
                .map(|update| update.update_id)
                .collect::<Vec<_>>(),
            vec![1, 2, 3]
        );
    }

    #[test]
    fn keeps_param_adjustments_because_they_are_user_steps() {
        let updates = vec![
            callback_update(1, 10, "tgctl:pinc:1"),
            callback_update(2, 10, "tgctl:pinc:1"),
            callback_update(3, 10, "tgctl:chart:script:BTCUSDT:1h"),
        ];

        let kept = coalesce_superseded_updates(updates);

        assert_eq!(
            kept.iter()
                .map(|update| update.update_id)
                .collect::<Vec<_>>(),
            vec![1, 2, 3]
        );
    }

    fn callback_update(update_id: i64, message_id: i64, data: &str) -> TelegramControlUpdate {
        TelegramControlUpdate {
            update_id,
            message: None,
            callback_query: Some(TelegramControlCallbackQuery {
                id: format!("callback-{update_id}"),
                from: None,
                data: Some(data.to_string()),
                message: Some(message(message_id, None)),
            }),
            bot_token_override: None,
        }
    }

    fn text_update(update_id: i64, text: &str) -> TelegramControlUpdate {
        TelegramControlUpdate {
            update_id,
            message: Some(message(update_id * 10, Some(text))),
            callback_query: None,
            bot_token_override: None,
        }
    }

    fn message(message_id: i64, text: Option<&str>) -> TelegramControlMessage {
        TelegramControlMessage {
            message_id,
            chat: TelegramControlChat {
                id: json!(42),
                kind: "private".to_string(),
                title: None,
                username: None,
            },
            from: None,
            text: text.map(ToOwned::to_owned),
            document: None,
            voice: None,
        }
    }
}
