use serde_json::Value;
use sqlx::postgres::PgPool;
use tracing::warn;
use uuid::Uuid;

use crate::config::TelegramConfig;
use crate::repositories::outbound_delivery_repo::{
    CompleteOutboundDeliveryEventParams, CreateOutboundDeliveryEventParams,
    OutboundDeliveryRepository,
};
use crate::telegram_settings::parse_telegram_settings;

mod providers;
mod types;

use providers::telegram::TelegramDeliveryClient;
pub(crate) use providers::telegram::{
    TelegramBotProfile, TelegramChatProfile, TelegramSendError, TelegramSendOutcome,
};
#[allow(unused_imports)]
pub use types::{
    DeliveryAudit, DeliveryChannel, DeliveryDestination, DeliveryDestinationKind, DeliveryPayload,
    DeliveryRequest, DeliveryResult, DeliveryStatus,
};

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

    pub(crate) async fn verify_telegram_bot(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
    ) -> Result<TelegramBotProfile, TelegramSendError> {
        let bot_token = self.resolve_telegram_bot_token_override(settings, bot_token_override);
        self.telegram.get_me(bot_token.as_deref()).await
    }

    pub(crate) async fn inspect_telegram_chat(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
        chat_id: &str,
    ) -> Result<TelegramChatProfile, TelegramSendError> {
        let bot_token = self.resolve_telegram_bot_token_override(settings, bot_token_override);
        self.telegram.get_chat(bot_token.as_deref(), chat_id).await
    }

    pub(crate) async fn send_telegram_setup_text_test(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
        chat_id: &str,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        let bot_token = self.resolve_telegram_bot_token_override(settings, bot_token_override);
        self.telegram
            .send_message(
                bot_token.as_deref(),
                chat_id,
                "Stratix Telegram setup test.\nDelivery only. This is not a trading signal.",
            )
            .await
    }

    pub(crate) async fn send_telegram_setup_photo_test(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
        chat_id: &str,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        let bot_token = self.resolve_telegram_bot_token_override(settings, bot_token_override);
        self.telegram
            .send_photo_bytes(
                bot_token.as_deref(),
                chat_id,
                ONE_PIXEL_PNG.to_vec(),
                "stratix-telegram-photo-test.png",
                "Stratix Telegram photo permission test. Not a trading signal.",
            )
            .await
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
        self.send_telegram_destination_message_with_audit(
            pool,
            settings,
            user_id,
            DeliveryDestinationKind::Chat,
            chat_id,
            text,
            ctx,
        )
        .await
    }

    pub async fn send_telegram_destination_message_with_audit(
        &self,
        pool: &PgPool,
        settings: &Value,
        user_id: Uuid,
        destination_kind: DeliveryDestinationKind,
        destination_ref: &str,
        text: &str,
        ctx: DeliveryAuditContext<'_>,
    ) -> Result<(), String> {
        let result = self
            .deliver(
                pool,
                settings,
                DeliveryRequest::telegram_text_to_destination(
                    user_id,
                    destination_kind,
                    destination_ref,
                    text,
                    DeliveryAudit {
                        event_kind: ctx.event_kind.to_string(),
                        source_kind: ctx.source_kind.map(ToOwned::to_owned),
                        source_id: ctx.source_id.map(ToOwned::to_owned),
                        correlation_id: ctx.correlation_id.map(ToOwned::to_owned),
                        idempotency_key: ctx.idempotency_key.map(ToOwned::to_owned),
                    },
                ),
            )
            .await?;
        if result.is_sent() {
            Ok(())
        } else {
            Err(result
                .error_message
                .unwrap_or_else(|| "Delivery failed.".to_string()))
        }
    }

    pub async fn deliver(
        &self,
        pool: &PgPool,
        settings: &Value,
        request: DeliveryRequest,
    ) -> Result<DeliveryResult, String> {
        let repo = OutboundDeliveryRepository::new(pool.clone());
        if let Some(idempotency_key) = request.idempotency_key.as_deref() {
            if let Some(existing) = repo
                .find_latest_by_idempotency(
                    request.user_id,
                    request.channel.as_str(),
                    &request.destination.reference,
                    idempotency_key,
                )
                .await
                .map_err(|error| error.to_string())?
            {
                return Ok(DeliveryResult {
                    event_id: existing.id,
                    status: DeliveryStatus::from_str(&existing.status),
                    attempt_count: existing.attempt_count,
                    provider_status: existing.provider_status,
                    provider_response: existing.provider_response.unwrap_or(Value::Null),
                    error_message: existing.error_message,
                    latency_ms: existing.latency_ms,
                });
            }
        }
        let payload_preview = request.payload.preview();
        let payload_hash = request.payload.hash();
        let record = repo
            .create_queued(CreateOutboundDeliveryEventParams {
                user_id: request.user_id,
                channel: request.channel.as_str(),
                destination_kind: request.destination.kind.as_str(),
                destination_ref: &request.destination.reference,
                event_kind: &request.event_kind,
                source_kind: request.source_kind.as_deref(),
                source_id: request.source_id.as_deref(),
                correlation_id: request.correlation_id.as_deref(),
                idempotency_key: request.idempotency_key.as_deref(),
                payload_hash: &payload_hash,
                payload_preview: &payload_preview,
            })
            .await
            .map_err(|error| error.to_string())?;

        let result = match request.channel {
            DeliveryChannel::Telegram => self.deliver_telegram(settings, &request).await,
        };
        let completion = match result {
            Ok(provider) => (
                DeliveryStatus::Sent,
                provider.provider_status,
                provider.provider_response,
                None,
                Some(provider.latency_ms),
            ),
            Err(error) => (
                DeliveryStatus::Failed,
                error.provider_status,
                error.provider_response,
                Some(error.message),
                Some(error.latency_ms),
            ),
        };

        let (status, provider_status, provider_response, error_message, latency_ms) = completion;
        let complete_result = repo
            .complete(CompleteOutboundDeliveryEventParams {
                id: record.id,
                status: status.as_str(),
                attempt_count: 1,
                provider_status,
                provider_response: Some(&provider_response),
                error_message: error_message.as_deref(),
                latency_ms,
            })
            .await;
        if let Err(error) = complete_result {
            warn!(
                delivery_event_id = %record.id,
                error = %error,
                "Failed to complete outbound delivery event"
            );
        }

        Ok(DeliveryResult {
            event_id: record.id,
            status,
            attempt_count: 1,
            provider_status,
            provider_response,
            error_message,
            latency_ms,
        })
    }

    async fn deliver_telegram(
        &self,
        settings: &Value,
        request: &DeliveryRequest,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        let Some(text) = request.payload.as_text() else {
            return Err(TelegramSendError {
                message: "Telegram delivery requires a text payload.".to_string(),
                provider_status: None,
                provider_response: Value::Null,
                latency_ms: 0,
            });
        };
        let bot_token = self.resolve_telegram_bot_token(settings);
        self.telegram
            .send_message(bot_token.as_deref(), &request.destination.reference, text)
            .await
    }

    fn resolve_telegram_bot_token(&self, settings: &Value) -> Option<String> {
        self.resolve_telegram_bot_token_override(settings, None)
    }

    fn resolve_telegram_bot_token_override(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
    ) -> Option<String> {
        if let Some(token) = bot_token_override
            .map(str::trim)
            .filter(|value| !value.is_empty())
        {
            return Some(token.to_string());
        }
        parse_telegram_settings(settings)
            .bot_token
            .or_else(|| self.telegram.default_bot_token())
            .filter(|value| !value.trim().is_empty())
    }
}

const ONE_PIXEL_PNG: &[u8] = &[
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0,
    0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 63, 0, 5,
    254, 2, 254, 167, 53, 129, 132, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
];
