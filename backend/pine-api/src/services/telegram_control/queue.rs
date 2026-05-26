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
                let update_id = update.update_id;
                if let Err(error) = process_queued_webhook_update(&state, update).await {
                    warn!(
                        "Telegram Control queued webhook update {} failed: {}",
                        update_id, error.message
                    );
                }
            }
        });
    }
}
