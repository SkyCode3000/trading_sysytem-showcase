use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::postgres::PgPool;
use tracing::warn;
use uuid::Uuid;

use crate::config::TelegramConfig;
use crate::repositories::outbound_delivery_repo::{
    CompleteOutboundDeliveryEventParams, CreateOutboundDeliveryEventParams,
    OutboundDeliveryRepository,
};
use crate::telegram_settings::parse_telegram_settings;

mod telegram;

use telegram::TelegramDeliveryClient;

#[derive(Clone)]
pub struct DeliveryService {
    telegram: TelegramDeliveryClient,
}

pub struct DeliveryAuditContext<'a> {
    pub event_kind: &'a str,
    pub source_kind: Option<&'a str>,
    pub source_id: Option<&'a str>,
    pub correlation_id: Option<&'a str>,
    pub idempotency_key: Option<&'a str>,
}

impl DeliveryService {
    pub fn new(telegram: TelegramConfig) -> Self {
        Self {
            telegram: TelegramDeliveryClient::new(telegram),
        }
    }

    pub fn telegram_available(&self) -> bool {
        self.telegram.default_bot_available()
    }

    pub fn telegram_available_for_settings(&self, settings: &Value) -> bool {
        self.resolve_telegram_bot_token(settings).is_some()
    }

    pub fn telegram_source_for_settings(&self, settings: &Value) -> String {
        let telegram = parse_telegram_settings(settings);
        if telegram.bot_token.is_some() {
            "personal_bot".to_string()
        } else if self.telegram_available() {
            "workspace_default".to_string()
        } else {
            "not_configured".to_string()
        }
    }

    pub async fn send_telegram_message_with_audit(
        &self,
        pool: &PgPool,
        settings: &Value,
        user_id: Uuid,
        chat_id: &str,
        text: &str,
        ctx: DeliveryAuditContext<'_>,
    ) -> Result<(), String> {
        let repo = OutboundDeliveryRepository::new(pool.clone());
        let payload_preview = telegram_payload_preview(text);
        let payload_hash = telegram_payload_hash(text);
        let record = repo
            .create_queued(CreateOutboundDeliveryEventParams {
                user_id,
                channel: "telegram",
                destination_kind: "chat",
                destination_ref: chat_id,
                event_kind: ctx.event_kind,
                source_kind: ctx.source_kind,
                source_id: ctx.source_id,
                correlation_id: ctx.correlation_id,
                idempotency_key: ctx.idempotency_key,
                payload_hash: &payload_hash,
                payload_preview: &payload_preview,
            })
            .await
            .map_err(|error| error.to_string())?;

        let bot_token = self.resolve_telegram_bot_token(settings);
        match self
            .telegram
            .send_message(bot_token.as_deref(), chat_id, text)
            .await
        {
            Ok(outcome) => {
                let complete_result = repo
                    .complete(CompleteOutboundDeliveryEventParams {
                        id: record.id,
                        status: "sent",
                        attempt_count: 1,
                        provider_status: outcome.provider_status,
                        provider_response: Some(&outcome.provider_response),
                        error_message: None,
                        latency_ms: Some(outcome.latency_ms),
                    })
                    .await;
                if let Err(error) = complete_result {
                    warn!(
                        delivery_event_id = %record.id,
                        error = %error,
                        "Failed to mark Telegram delivery event as sent"
                    );
                }
                Ok(())
            }
            Err(error) => {
                let complete_result = repo
                    .complete(CompleteOutboundDeliveryEventParams {
                        id: record.id,
                        status: "failed",
                        attempt_count: 1,
                        provider_status: error.provider_status,
                        provider_response: Some(&error.provider_response),
                        error_message: Some(&error.message),
                        latency_ms: Some(error.latency_ms),
                    })
                    .await;
                if let Err(update_error) = complete_result {
                    warn!(
                        delivery_event_id = %record.id,
                        error = %update_error,
                        "Failed to mark Telegram delivery event as failed"
                    );
                }
                Err(error.message)
            }
        }
    }

    fn resolve_telegram_bot_token(&self, settings: &Value) -> Option<String> {
        parse_telegram_settings(settings)
            .bot_token
            .or_else(|| self.telegram.default_bot_token())
            .filter(|value| !value.trim().is_empty())
    }
}

fn telegram_payload_hash(text: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(text.as_bytes());
    hex::encode(hasher.finalize())
}

fn telegram_payload_preview(text: &str) -> Value {
    json!({
        "text": truncate_preview(text, 512),
    })
}

fn truncate_preview(value: &str, max_chars: usize) -> String {
    let mut chars = value.chars();
    let preview: String = chars.by_ref().take(max_chars).collect();
    if chars.next().is_some() {
        format!("{preview}...")
    } else {
        preview
    }
}
