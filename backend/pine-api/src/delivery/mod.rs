use chrono::{DateTime, Duration, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use tracing::warn;
use uuid::Uuid;

use base64::Engine;

use crate::config::TelegramConfig;
use crate::repositories::outbound_delivery_repo::{
    CompleteOutboundDeliveryEventParams, CreateOutboundDeliveryEventParams,
    OutboundDeliveryRepository,
};
use crate::telegram_settings::{effective_bot_source, normalize_bot_mode, parse_telegram_settings};

mod providers;
mod types;

use providers::telegram::TelegramDeliveryClient;
pub(crate) use providers::telegram::{
    TelegramBotProfile, TelegramBotUpdate, TelegramChatProfile, TelegramDownloadedFile,
    TelegramSendError, TelegramSendOutcome,
};
#[allow(unused_imports)]
pub use types::{
    DeliveryAudit, DeliveryButton, DeliveryButtonLayoutHint, DeliveryChannel, DeliveryDestination,
    DeliveryDestinationKind, DeliveryEditTarget, DeliveryPayload, DeliveryPhoto,
    DeliveryReplyKeyboard, DeliveryRequest, DeliveryResult, DeliveryStatus,
    DeliveryTelegramEditMode,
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

const DEFAULT_MAX_DELIVERY_ATTEMPTS: i32 = 3;
const BASE_RETRY_DELAY_SECONDS: i64 = 30;
const MAX_RETRY_DELAY_SECONDS: i64 = 15 * 60;

impl DeliveryService {
    pub fn new(telegram: TelegramConfig) -> Self {
        Self {
            telegram: TelegramDeliveryClient::new(telegram),
        }
    }

    pub fn telegram_available(&self) -> bool {
        self.telegram.default_bot_available()
    }

    pub fn telegram_default_bot_token(&self) -> Option<String> {
        self.telegram.default_bot_token()
    }

    pub fn set_telegram_default_bot_token_override(&self, token: Option<String>) {
        self.telegram.set_default_bot_token_override(token);
    }

    pub fn telegram_available_for_settings(&self, settings: &Value) -> bool {
        self.resolve_telegram_bot_token(settings).is_some()
    }

    pub fn telegram_source_for_settings(&self, settings: &Value) -> String {
        let telegram = parse_telegram_settings(settings);
        let personal_bot_configured = telegram.bot_token.is_some();
        effective_bot_source(
            normalize_bot_mode(telegram.bot_mode.as_deref()).as_str(),
            personal_bot_configured,
            self.telegram_available(),
        )
        .to_string()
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

    pub(crate) async fn poll_telegram_updates(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
    ) -> Result<Vec<TelegramBotUpdate>, TelegramSendError> {
        let bot_token = self.resolve_telegram_bot_token_override(settings, bot_token_override);
        self.telegram.get_updates(bot_token.as_deref()).await
    }

    pub(crate) async fn download_telegram_file(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
        file_id: &str,
    ) -> Result<TelegramDownloadedFile, TelegramSendError> {
        let bot_token = self.resolve_telegram_bot_token_override(settings, bot_token_override);
        self.telegram
            .download_file(bot_token.as_deref(), file_id)
            .await
    }

    pub(crate) async fn send_telegram_chat_action(
        &self,
        settings: &Value,
        chat_id: &str,
        action: &str,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        let bot_token = self.resolve_telegram_bot_token(settings);
        self.telegram
            .send_chat_action(bot_token.as_deref(), chat_id, action)
            .await
    }

    pub(crate) async fn delete_telegram_message(
        &self,
        settings: &Value,
        chat_id: &str,
        message_id: i64,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        let bot_token = self.resolve_telegram_bot_token(settings);
        self.telegram
            .delete_message(bot_token.as_deref(), chat_id, message_id)
            .await
    }

    pub(crate) async fn answer_telegram_callback_query(
        &self,
        settings: &Value,
        callback_query_id: &str,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        let bot_token = self.resolve_telegram_bot_token(settings);
        self.telegram
            .answer_callback_query(bot_token.as_deref(), callback_query_id, None)
            .await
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

    pub(crate) async fn send_telegram_payload_direct(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
        chat_id: &str,
        payload: DeliveryPayload,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        let request = DeliveryRequest {
            user_id: Uuid::nil(),
            channel: DeliveryChannel::Telegram,
            destination: DeliveryDestination::telegram(DeliveryDestinationKind::Chat, chat_id),
            payload,
            event_kind: "telegram_direct".to_string(),
            source_kind: None,
            source_id: None,
            correlation_id: None,
            idempotency_key: None,
        };
        self.deliver_telegram_with_override(settings, bot_token_override, &request)
            .await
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
                    provider_message_id: existing.provider_message_id,
                    provider_response: existing.provider_response.unwrap_or(Value::Null),
                    error_message: existing.error_message,
                    latency_ms: existing.latency_ms,
                });
            }
        }
        let payload_preview = request.payload.preview();
        let payload = request.payload.to_json();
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
                payload: &payload,
                max_attempts: DEFAULT_MAX_DELIVERY_ATTEMPTS,
            })
            .await
            .map_err(|error| error.to_string())?;

        self.attempt_record_delivery(&repo, settings, record, request, 1)
            .await
    }

    pub async fn retry_outbound_event(
        &self,
        pool: &PgPool,
        settings: &Value,
        record: crate::repositories::outbound_delivery_repo::OutboundDeliveryEventRecord,
    ) -> Result<DeliveryResult, String> {
        let request = request_from_record(&record)?;
        let repo = OutboundDeliveryRepository::new(pool.clone());
        self.attempt_record_delivery(
            &repo,
            settings,
            record.clone(),
            request,
            record.attempt_count + 1,
        )
        .await
    }

    async fn attempt_record_delivery(
        &self,
        repo: &OutboundDeliveryRepository,
        settings: &Value,
        record: crate::repositories::outbound_delivery_repo::OutboundDeliveryEventRecord,
        request: DeliveryRequest,
        attempt_count: i32,
    ) -> Result<DeliveryResult, String> {
        let result = match request.channel {
            DeliveryChannel::Telegram => self.deliver_telegram(settings, &request).await,
        };
        let completion = match result {
            Ok(provider) => DeliveryCompletion {
                status: DeliveryStatus::Sent,
                provider_status: provider.provider_status,
                provider_message_id: provider.provider_message_id,
                provider_response: provider.provider_response,
                error_message: None,
                latency_ms: Some(provider.latency_ms),
                retryable: false,
                next_attempt_at: None,
            },
            Err(error) => {
                let retryable = is_retryable_telegram_error(
                    error.provider_status,
                    &error.message,
                    &error.provider_response,
                );
                let can_retry = retryable && attempt_count < record.max_attempts;
                DeliveryCompletion {
                    status: if can_retry {
                        DeliveryStatus::Retrying
                    } else {
                        DeliveryStatus::Failed
                    },
                    provider_status: error.provider_status,
                    provider_message_id: None,
                    provider_response: error.provider_response.clone(),
                    error_message: Some(error.message),
                    latency_ms: Some(error.latency_ms),
                    retryable,
                    next_attempt_at: can_retry.then(|| {
                        next_retry_at(
                            attempt_count,
                            error.provider_status,
                            &error.provider_response,
                        )
                    }),
                }
            }
        };

        let complete_result = repo
            .complete(CompleteOutboundDeliveryEventParams {
                id: record.id,
                status: completion.status.as_str(),
                attempt_count,
                provider_status: completion.provider_status,
                provider_message_id: completion.provider_message_id.as_deref(),
                provider_response: Some(&completion.provider_response),
                error_message: completion.error_message.as_deref(),
                latency_ms: completion.latency_ms,
                retryable: completion.retryable,
                next_attempt_at: completion.next_attempt_at,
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
            status: completion.status,
            attempt_count,
            provider_status: completion.provider_status,
            provider_message_id: completion.provider_message_id,
            provider_response: completion.provider_response,
            error_message: completion.error_message,
            latency_ms: completion.latency_ms,
        })
    }

    async fn deliver_telegram(
        &self,
        settings: &Value,
        request: &DeliveryRequest,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        self.deliver_telegram_with_override(settings, None, request)
            .await
    }

    async fn deliver_telegram_with_override(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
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
        let bot_token = self.resolve_telegram_bot_token_override(settings, bot_token_override);
        let reply_markup = request
            .payload
            .reply_keyboard()
            .map(telegram_reply_keyboard_markup)
            .or_else(|| telegram_reply_markup(request.payload.buttons()));
        let parse_mode = request.payload.parse_mode();
        if let Some(edit) = request.payload.telegram_edit() {
            return match edit.mode {
                DeliveryTelegramEditMode::Text => {
                    self.telegram
                        .edit_message_text_with_markup(
                            bot_token.as_deref(),
                            &request.destination.reference,
                            edit.message_id,
                            text,
                            reply_markup.as_ref(),
                            parse_mode,
                        )
                        .await
                }
                DeliveryTelegramEditMode::Caption => {
                    self.telegram
                        .edit_message_caption_with_markup(
                            bot_token.as_deref(),
                            &request.destination.reference,
                            edit.message_id,
                            text,
                            reply_markup.as_ref(),
                            parse_mode,
                        )
                        .await
                }
                DeliveryTelegramEditMode::Media => {
                    let Some(photo) = request.payload.photo() else {
                        return Err(TelegramSendError {
                            message: "Telegram media edit requires a photo payload.".to_string(),
                            provider_status: None,
                            provider_response: Value::Null,
                            latency_ms: 0,
                        });
                    };
                    let photo_bytes = match base64::engine::general_purpose::STANDARD
                        .decode(photo.bytes_base64.as_bytes())
                    {
                        Ok(bytes) => bytes,
                        Err(error) => {
                            return Err(TelegramSendError {
                                message: format!(
                                    "Telegram card photo is not valid base64: {error}"
                                ),
                                provider_status: None,
                                provider_response: Value::Null,
                                latency_ms: 0,
                            });
                        }
                    };
                    self.telegram
                        .edit_message_photo_with_markup(
                            bot_token.as_deref(),
                            &request.destination.reference,
                            edit.message_id,
                            photo_bytes,
                            &photo.filename,
                            text,
                            reply_markup.as_ref(),
                            parse_mode,
                        )
                        .await
                }
            };
        }
        if let Some(photo) = request.payload.photo() {
            let photo_bytes = match base64::engine::general_purpose::STANDARD
                .decode(photo.bytes_base64.as_bytes())
            {
                Ok(bytes) => bytes,
                Err(error) => {
                    return Err(TelegramSendError {
                        message: format!("Telegram card photo is not valid base64: {error}"),
                        provider_status: None,
                        provider_response: Value::Null,
                        latency_ms: 0,
                    });
                }
            };
            return self
                .telegram
                .send_photo_bytes_with_markup(
                    bot_token.as_deref(),
                    &request.destination.reference,
                    photo_bytes,
                    &photo.filename,
                    text,
                    reply_markup.as_ref(),
                    parse_mode,
                )
                .await;
        }
        self.telegram
            .send_message_with_markup(
                bot_token.as_deref(),
                &request.destination.reference,
                text,
                reply_markup.as_ref(),
                parse_mode,
            )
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
        let telegram = parse_telegram_settings(settings);
        let bot_mode = normalize_bot_mode(telegram.bot_mode.as_deref());
        match bot_mode.as_str() {
            "workspace_default" => self.telegram.default_bot_token(),
            "personal_bot" => telegram.bot_token,
            _ => telegram
                .bot_token
                .or_else(|| self.telegram.default_bot_token()),
        }
        .filter(|value| !value.trim().is_empty())
    }
}

struct DeliveryCompletion {
    status: DeliveryStatus,
    provider_status: Option<i32>,
    provider_message_id: Option<String>,
    provider_response: Value,
    error_message: Option<String>,
    latency_ms: Option<i64>,
    retryable: bool,
    next_attempt_at: Option<DateTime<Utc>>,
}

fn request_from_record(
    record: &crate::repositories::outbound_delivery_repo::OutboundDeliveryEventRecord,
) -> Result<DeliveryRequest, String> {
    let channel = DeliveryChannel::from_str(&record.channel)
        .ok_or_else(|| format!("Unsupported delivery channel: {}", record.channel))?;
    let destination_kind = DeliveryDestinationKind::from_str(&record.destination_kind)
        .ok_or_else(|| format!("Unsupported destination kind: {}", record.destination_kind))?;
    let payload = DeliveryPayload::from_json(&record.payload)
        .ok_or_else(|| "Delivery retry payload is missing or unsupported.".to_string())?;
    Ok(DeliveryRequest {
        user_id: record.user_id,
        channel,
        destination: DeliveryDestination::telegram(
            destination_kind,
            record.destination_ref.clone(),
        ),
        payload,
        event_kind: record.event_kind.clone(),
        source_kind: record.source_kind.clone(),
        source_id: record.source_id.clone(),
        correlation_id: record.correlation_id.clone(),
        idempotency_key: record.idempotency_key.clone(),
    })
}

fn is_retryable_telegram_error(
    provider_status: Option<i32>,
    message: &str,
    provider_response: &Value,
) -> bool {
    if retry_after_seconds(provider_response).is_some() {
        return true;
    }
    matches!(provider_status, None | Some(429) | Some(500..=599))
        || message.to_ascii_lowercase().contains("timeout")
        || message.to_ascii_lowercase().contains("connection")
}

fn next_retry_at(
    attempt_count: i32,
    provider_status: Option<i32>,
    provider_response: &Value,
) -> DateTime<Utc> {
    let delay_seconds = retry_after_seconds(provider_response)
        .or_else(|| (provider_status == Some(429)).then_some(60))
        .unwrap_or_else(|| retry_delay_seconds(attempt_count));
    Utc::now() + Duration::seconds(delay_seconds)
}

fn retry_after_seconds(provider_response: &Value) -> Option<i64> {
    provider_response
        .get("parameters")
        .and_then(|value| value.get("retry_after"))
        .and_then(Value::as_i64)
        .filter(|value| *value > 0)
}

fn retry_delay_seconds(attempt_count: i32) -> i64 {
    let exponent = (attempt_count.saturating_sub(1) as u32).min(6);
    (BASE_RETRY_DELAY_SECONDS * 2_i64.pow(exponent)).min(MAX_RETRY_DELAY_SECONDS)
}

fn telegram_reply_markup(buttons: &[DeliveryButton]) -> Option<Value> {
    let mut rows = Vec::new();
    let mut row = Vec::new();
    let mut row_layout = TelegramButtonLayout::Normal;
    for source_button in buttons {
        let Some(button) = telegram_inline_button(source_button) else {
            continue;
        };
        let layout = telegram_button_layout(source_button, &button);
        if !row.is_empty() && row_layout != layout {
            rows.push(Value::Array(std::mem::take(&mut row)));
        }
        row_layout = layout;
        if layout == TelegramButtonLayout::Full {
            if !row.is_empty() {
                rows.push(Value::Array(std::mem::take(&mut row)));
            }
            rows.push(serde_json::json!([button]));
            continue;
        }
        row.push(button);
        if row.len() == layout.max_buttons_per_row() {
            rows.push(Value::Array(std::mem::take(&mut row)));
        }
    }
    if !row.is_empty() {
        rows.push(Value::Array(row));
    }
    if rows.is_empty() {
        None
    } else {
        Some(serde_json::json!({ "inline_keyboard": rows }))
    }
}

fn telegram_reply_keyboard_markup(keyboard: &DeliveryReplyKeyboard) -> Value {
    serde_json::json!({
        "keyboard": &keyboard.rows,
        "resize_keyboard": keyboard.resize_keyboard,
        "is_persistent": keyboard.is_persistent,
        "one_time_keyboard": keyboard.one_time_keyboard,
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TelegramButtonLayout {
    Normal,
    Navigation,
    Market,
    Param,
    ParamBool,
    ParamText,
    PairManage,
    SettingsPair,
    SelectOption,
    TradeView,
    IconGrid,
    Pagination,
    Timeframe,
    MenuNav,
    Full,
}

impl TelegramButtonLayout {
    fn max_buttons_per_row(self) -> usize {
        match self {
            Self::Navigation => 4,
            Self::Param => 4,
            Self::ParamBool => 2,
            Self::ParamText => 2,
            Self::PairManage => 3,
            Self::SettingsPair => 2,
            Self::SelectOption => 3,
            Self::TradeView => 3,
            Self::IconGrid => 5,
            Self::Pagination => 2,
            Self::Market | Self::Timeframe => 3,
            Self::MenuNav => 1,
            Self::Normal => 3,
            Self::Full => 1,
        }
    }
}

impl From<DeliveryButtonLayoutHint> for TelegramButtonLayout {
    fn from(value: DeliveryButtonLayoutHint) -> Self {
        match value {
            DeliveryButtonLayoutHint::Normal => Self::Normal,
            DeliveryButtonLayoutHint::Navigation => Self::Navigation,
            DeliveryButtonLayoutHint::Market => Self::Market,
            DeliveryButtonLayoutHint::Param => Self::Param,
            DeliveryButtonLayoutHint::ParamBool => Self::ParamBool,
            DeliveryButtonLayoutHint::ParamText => Self::ParamText,
            DeliveryButtonLayoutHint::PairManage => Self::PairManage,
            DeliveryButtonLayoutHint::SettingsPair => Self::SettingsPair,
            DeliveryButtonLayoutHint::SelectOption => Self::SelectOption,
            DeliveryButtonLayoutHint::TradeView => Self::TradeView,
            DeliveryButtonLayoutHint::IconGrid => Self::IconGrid,
            DeliveryButtonLayoutHint::Pagination => Self::Pagination,
            DeliveryButtonLayoutHint::Timeframe => Self::Timeframe,
            DeliveryButtonLayoutHint::MenuNav => Self::MenuNav,
            DeliveryButtonLayoutHint::Full => Self::Full,
        }
    }
}

fn telegram_button_layout(source_button: &DeliveryButton, button: &Value) -> TelegramButtonLayout {
    if let Some(layout) = source_button.layout {
        return layout.into();
    }
    let Some(label) = button.get("text").and_then(Value::as_str) else {
        return TelegramButtonLayout::Normal;
    };
    let label_len = label.chars().count();
    if label_len > 24 {
        return TelegramButtonLayout::Full;
    }
    if is_menu_navigation_button(button) {
        return TelegramButtonLayout::MenuNav;
    }
    if is_single_column_settings_button(button) {
        return TelegramButtonLayout::Full;
    }
    if is_settings_pair_button(button) {
        return TelegramButtonLayout::SettingsPair;
    }
    if is_icon_grid_button(button) {
        return TelegramButtonLayout::IconGrid;
    }
    if is_full_row_control_button(button) {
        return TelegramButtonLayout::Full;
    }
    if is_chart_market_button(button, label) {
        return TelegramButtonLayout::Market;
    }
    if is_chart_timeframe_button(button, label) {
        return TelegramButtonLayout::Timeframe;
    }
    if is_market_timeframe_settings_button(button) {
        return TelegramButtonLayout::Timeframe;
    }
    if is_strategy_select_option_button(button) {
        return TelegramButtonLayout::SelectOption;
    }
    if is_trade_view_button(button, label) {
        return TelegramButtonLayout::TradeView;
    }
    if is_pagination_button(label) {
        return TelegramButtonLayout::Pagination;
    }
    if is_strategy_param_button(button) {
        if is_strategy_bool_param_button(button) {
            return TelegramButtonLayout::ParamBool;
        }
        if is_strategy_text_param_button(button) {
            return TelegramButtonLayout::ParamText;
        }
        return TelegramButtonLayout::Param;
    }
    if is_strategy_backtest_button(button) {
        if is_strategy_backtest_bool_button(button) {
            return TelegramButtonLayout::ParamBool;
        }
        if is_strategy_backtest_select_button(button) {
            return TelegramButtonLayout::SettingsPair;
        }
        return TelegramButtonLayout::Param;
    }
    if is_market_pair_manage_button(button) {
        return TelegramButtonLayout::PairManage;
    }
    if is_navigation_button(button, label) {
        return TelegramButtonLayout::Navigation;
    }
    TelegramButtonLayout::Normal
}

fn is_settings_pair_button(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| {
            value == "tgctl:dset"
                || value.starts_with("tgctl:dmode:")
                || value == "tgctl:nset"
                || value == "tgctl:nbind"
                || value == "tgctl:ntest"
                || value == "tgctl:ctheme"
                || value.starts_with("tgctl:ctset:")
                || value == "tgctl:hinttog"
                || value == "tgctl:clset"
                || value.starts_with("tgctl:cltog:")
                || value == "tgctl:pctset"
                || value.starts_with("tgctl:pctstyle:")
                || value.starts_with("tgctl:pctprec:")
                || value == "tgctl:unitset"
                || value.starts_with("tgctl:unit:")
                || value == "tgctl:aiset"
                || value.starts_with("tgctl:aitog:")
                || value.starts_with("tgctl:aimode:")
                || value.starts_with("tgctl:cttl:")
                || value == "tgctl:vset"
                || value.starts_with("tgctl:vtog:")
                || value.starts_with("tgctl:ntog:")
                || value.starts_with("tgctl:nfreq:")
                || value == "tgctl:iset"
                || value.starts_with("tgctl:icpick:")
        })
}

fn is_icon_grid_button(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| value.starts_with("tgctl:icset:"))
}

fn is_single_column_settings_button(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| {
            value.starts_with("tgctl:tzmode:")
                || value.starts_with("tgctl:lang:")
                || value.starts_with("tgctl:numfmt:")
                || value.starts_with("tgctl:ctset:")
        })
}

fn is_full_row_control_button(button: &Value) -> bool {
    let label = button.get("text").and_then(Value::as_str).unwrap_or("");
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| {
            value == "tgctl:msadd"
                || value == "tgctl:nbind"
                || value == "tgctl:ntest"
                || value == "tgctl:nset"
                || value.starts_with("tgctl:ntog:")
                || value.starts_with("tgctl:nfreq:")
                || (label == "Create new bot" && value.starts_with("tgctl:bnew:"))
                || value == "tgctl:bcreate"
                || value.starts_with("tgctl:bstart:")
                || value.starts_with("tgctl:bstop:")
                || value == "tgctl:preset"
                || value == "tgctl:btrst"
        })
}

fn is_navigation_button(button: &Value, label: &str) -> bool {
    if is_navigation_callback(button) {
        return true;
    }
    let label = strip_selected_button_marker(label);
    if !matches!(
        label,
        "Menu"
            | "Back"
            | "Chart"
            | "Overview"
            | "AI"
            | "Status"
            | "Details"
            | "Params"
            | "Trades"
            | "Bots"
            | "Strategies"
            | "Market"
            | "Stats"
            | "Settings"
            | "Refresh"
            | "Quote"
            | "Price"
            | "24h"
            | "Scan status"
            | "Run"
            | "Optimizer"
            | "Explain"
            | "Fill"
            | "Fills"
            | "Main"
            | "Test"
    ) {
        return false;
    }
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| {
            value == "tgctl:menu"
                || value == "tgctl:mset"
                || value == "tgctl:stats"
                || value == "tgctl:stov"
                || value.starts_with("tgctl:aihist:")
                || value == "tgctl:risk"
                || value.starts_with("tgctl:chart:")
                || value.starts_with("tgctl:mchart:")
                || value.starts_with("tgctl:status:")
                || value.starts_with("tgctl:params:")
                || value.starts_with("tgctl:bt:")
                || value.starts_with("tgctl:t:")
                || value.starts_with("tgctl:bots:")
                || value.starts_with("tgctl:bnew:")
                || value.starts_with("tgctl:bdet:")
                || value.starts_with("tgctl:bparams:")
                || value.starts_with("tgctl:btr:")
                || value.starts_with("tgctl:price:")
                || value.starts_with("tgctl:quote:")
                || value.starts_with("tgctl:ticker:")
                || value.starts_with("tgctl:scan:")
                || value.starts_with("tgctl:scanrun:")
                || value.starts_with("tgctl:optimizer:")
        })
}

fn is_navigation_callback(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| {
            value == "tgctl:stats"
                || value == "tgctl:stov"
                || value.starts_with("tgctl:aihist:")
                || value == "tgctl:risk"
        })
}

fn is_menu_navigation_button(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| value.starts_with("tgctl:mnav:") || value.starts_with("tgctl:sg:"))
}

fn is_market_pair_manage_button(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| value.starts_with("tgctl:msnoop:") || value.starts_with("tgctl:msrm:"))
}

fn is_chart_market_button(button: &Value, label: &str) -> bool {
    let label = strip_selected_button_marker(label);
    is_chart_callback(button)
        && label.len() >= 5
        && label.len() <= 15
        && label
            .chars()
            .all(|ch| ch.is_ascii_uppercase() || ch.is_ascii_digit())
        && matches!(
            label,
            value if value.ends_with("USDT")
                || value.ends_with("USD")
                || value.ends_with("BTC")
                || value.ends_with("ETH")
        )
}

fn is_chart_timeframe_button(button: &Value, label: &str) -> bool {
    let label = strip_selected_button_marker(label);
    is_chart_callback(button)
        && (2..=4).contains(&label.len())
        && label.chars().next().is_some_and(|ch| ch.is_ascii_digit())
        && label
            .chars()
            .last()
            .is_some_and(|ch| matches!(ch, 's' | 'm' | 'h' | 'd' | 'w' | 'M'))
}

fn strip_selected_button_marker(label: &str) -> &str {
    for prefix in [
        "\u{2713} ",
        "🟢 ",
        "🔵 ",
        "🟣 ",
        "🔹 ",
        "⚫ ",
        "✔️ ",
        "✅ ",
        "* ",
    ] {
        if let Some(value) = label.strip_prefix(prefix) {
            return value;
        }
    }
    if let Some((prefix, value)) = label.split_once(' ') {
        if !prefix.chars().any(|ch| ch.is_ascii_alphanumeric()) {
            return value;
        }
    }
    label
}

fn is_market_timeframe_settings_button(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| value.starts_with("tgctl:mtog:"))
}

fn is_chart_callback(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| {
            value.starts_with("tgctl:chart:") || value.starts_with("tgctl:mchart:")
        })
}

fn is_strategy_select_option_button(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| value.starts_with("tgctl:pval:"))
}

fn is_trade_view_button(button: &Value, label: &str) -> bool {
    let label = strip_selected_button_marker(label);
    matches!(
        label,
        "All" | "Worst" | "Best" | "Wins" | "Losses" | "Analyze"
    ) && button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| value.starts_with("tgctl:t:"))
}

fn is_pagination_button(label: &str) -> bool {
    matches!(label, "Prev" | "Next")
}

fn is_strategy_param_button(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| {
            value.starts_with("tgctl:pedit:")
                || value.starts_with("tgctl:pdec:")
                || value.starts_with("tgctl:pinc:")
                || value == "tgctl:pgset"
                || value.starts_with("tgctl:pgedit:")
                || value.starts_with("tgctl:pgdec:")
                || value.starts_with("tgctl:pginc:")
                || value.starts_with("tgctl:pbool:")
                || value.starts_with("tgctl:ptxt:")
                || value.starts_with("tgctl:psel:")
        })
}

fn is_strategy_backtest_button(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| {
            value.starts_with("tgctl:btval:")
                || value.starts_with("tgctl:btdec:")
                || value.starts_with("tgctl:btinc:")
                || value.starts_with("tgctl:bttog:")
                || value.starts_with("tgctl:btcy:")
        })
}

fn is_strategy_backtest_bool_button(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| value.starts_with("tgctl:bttog:"))
}

fn is_strategy_backtest_select_button(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| value.starts_with("tgctl:btcy:"))
}

fn is_strategy_bool_param_button(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| value.starts_with("tgctl:pbool:"))
}

fn is_strategy_text_param_button(button: &Value) -> bool {
    button
        .get("callback_data")
        .and_then(Value::as_str)
        .is_some_and(|value| value.starts_with("tgctl:ptxt:"))
}

fn telegram_inline_button(button: &DeliveryButton) -> Option<Value> {
    if is_telegram_url(&button.url) {
        return Some(serde_json::json!({
            "text": button.label,
            "url": button.url,
        }));
    }
    button
        .callback_data
        .as_deref()
        .map(str::trim)
        .filter(|value| is_telegram_callback_data(value))
        .map(|callback_data| {
            serde_json::json!({
                "text": button.label,
                "callback_data": callback_data,
            })
        })
}

fn is_telegram_url(value: &str) -> bool {
    value.starts_with("https://") || value.starts_with("http://")
}

fn is_telegram_callback_data(value: &str) -> bool {
    let len = value.as_bytes().len();
    (1..=64).contains(&len)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn retry_classifier_distinguishes_temporary_and_permanent_errors() {
        assert!(is_retryable_telegram_error(
            None,
            "connection reset",
            &Value::Null
        ));
        assert!(is_retryable_telegram_error(
            Some(429),
            "Too Many Requests",
            &json!({"parameters": {"retry_after": 12}})
        ));
        assert!(is_retryable_telegram_error(
            Some(503),
            "Service unavailable",
            &Value::Null
        ));
        assert!(!is_retryable_telegram_error(
            Some(401),
            "Unauthorized",
            &Value::Null
        ));
        assert!(!is_retryable_telegram_error(
            Some(403),
            "Forbidden",
            &Value::Null
        ));
    }

    #[test]
    fn retry_backoff_is_exponential_and_capped() {
        assert_eq!(retry_delay_seconds(1), 30);
        assert_eq!(retry_delay_seconds(2), 60);
        assert_eq!(retry_delay_seconds(3), 120);
        assert_eq!(retry_delay_seconds(99), MAX_RETRY_DELAY_SECONDS);
    }

    #[test]
    fn telegram_reply_markup_uses_url_and_callback_buttons() {
        let markup = telegram_reply_markup(&[
            DeliveryButton::url("Open Chart", "https://example.test/chart"),
            DeliveryButton::callback("Confirm", "ops_confirm:token-123"),
            DeliveryButton::callback("Cancel", "ops_cancel:token-123"),
            DeliveryButton::url("Relative", "/chart"),
            DeliveryButton::callback("Too Long", "x".repeat(65)),
        ])
        .expect("reply markup");

        assert_eq!(
            markup,
            json!({
                "inline_keyboard": [[{
                    "text": "Open Chart",
                    "url": "https://example.test/chart"
                }, {
                    "text": "Confirm",
                    "callback_data": "ops_confirm:token-123"
                }, {
                    "text": "Cancel",
                    "callback_data": "ops_cancel:token-123"
                }]]
            })
        );
    }

    #[test]
    fn telegram_reply_keyboard_markup_sets_cancel_keyboard() {
        let markup = telegram_reply_keyboard_markup(&DeliveryReplyKeyboard::cancel());

        assert_eq!(
            markup,
            json!({
                "keyboard": [["Cancel"]],
                "resize_keyboard": true,
                "is_persistent": true,
                "one_time_keyboard": false
            })
        );
    }

    #[test]
    fn telegram_reply_keyboard_markup_sets_control_keyboard() {
        let markup = telegram_reply_keyboard_markup(&DeliveryReplyKeyboard::control());

        assert_eq!(
            markup,
            json!({
                "keyboard": [
                    ["Strategies", "Bots", "Market"],
                    ["Stats", "Settings", "New Card"]
                ],
                "resize_keyboard": true,
                "is_persistent": true,
                "one_time_keyboard": false
            })
        );
    }

    #[test]
    fn telegram_reply_markup_groups_market_and_timeframe_controls() {
        let markup = telegram_reply_markup(&[
            DeliveryButton::callback("BTCUSDT", "tgctl:chart:script:BTCUSDT:1m"),
            DeliveryButton::callback("ETHUSDT", "tgctl:chart:script:ETHUSDT:1m"),
            DeliveryButton::callback("SOLUSDT", "tgctl:chart:script:SOLUSDT:1m"),
            DeliveryButton::callback("5m", "tgctl:chart:script:DOGEUSDT:5m"),
            DeliveryButton::callback("15m", "tgctl:chart:script:DOGEUSDT:15m"),
            DeliveryButton::callback("1h", "tgctl:chart:script:DOGEUSDT:1h"),
            DeliveryButton::callback("Menu", "tgctl:menu"),
            DeliveryButton::callback("Status", "tgctl:status:script"),
            DeliveryButton::callback("Params", "tgctl:params:script"),
            DeliveryButton::callback("Optimizer", "tgctl:optimizer:script"),
            DeliveryButton::callback("Explain", "tgctl:explain:script"),
        ])
        .expect("reply markup");

        assert_eq!(
            markup,
            json!({
                "inline_keyboard": [
                    [{
                        "text": "BTCUSDT",
                        "callback_data": "tgctl:chart:script:BTCUSDT:1m"
                    }, {
                        "text": "ETHUSDT",
                        "callback_data": "tgctl:chart:script:ETHUSDT:1m"
                    }, {
                        "text": "SOLUSDT",
                        "callback_data": "tgctl:chart:script:SOLUSDT:1m"
                    }],
                    [{
                        "text": "5m",
                        "callback_data": "tgctl:chart:script:DOGEUSDT:5m"
                    }, {
                        "text": "15m",
                        "callback_data": "tgctl:chart:script:DOGEUSDT:15m"
                    }, {
                        "text": "1h",
                        "callback_data": "tgctl:chart:script:DOGEUSDT:1h"
                    }],
                    [{
                        "text": "Menu",
                        "callback_data": "tgctl:menu"
                    }, {
                        "text": "Status",
                        "callback_data": "tgctl:status:script"
                    }, {
                        "text": "Params",
                        "callback_data": "tgctl:params:script"
                    }, {
                        "text": "Optimizer",
                        "callback_data": "tgctl:optimizer:script"
                    }],
                    [{
                        "text": "Explain",
                        "callback_data": "tgctl:explain:script"
                    }]
                ]
            })
        );
    }

    #[test]
    fn telegram_reply_markup_keeps_bool_params_two_button_rows() {
        let markup = telegram_reply_markup(&[
            DeliveryButton::callback("Short Mode", "tgctl:pbool:0"),
            DeliveryButton::callback("Off", "tgctl:pbool:0"),
            DeliveryButton::callback("Entry Offset %", "tgctl:pedit:1"),
            DeliveryButton::callback("-", "tgctl:pdec:1"),
            DeliveryButton::callback("1.2", "tgctl:pedit:1"),
            DeliveryButton::callback("+", "tgctl:pinc:1"),
            DeliveryButton::callback("Broker", "tgctl:ptxt:2"),
            DeliveryButton::callback("paper", "tgctl:ptxt:2"),
            DeliveryButton::callback("Close-Based Stop", "tgctl:pbool:7"),
            DeliveryButton::callback("On", "tgctl:pbool:7"),
        ])
        .expect("reply markup");

        assert_eq!(
            markup["inline_keyboard"],
            json!([
                [{
                    "text": "Short Mode",
                    "callback_data": "tgctl:pbool:0"
                }, {
                    "text": "Off",
                    "callback_data": "tgctl:pbool:0"
                }],
                [{
                    "text": "Entry Offset %",
                    "callback_data": "tgctl:pedit:1"
                }, {
                    "text": "-",
                    "callback_data": "tgctl:pdec:1"
                }, {
                    "text": "1.2",
                    "callback_data": "tgctl:pedit:1"
                }, {
                    "text": "+",
                    "callback_data": "tgctl:pinc:1"
                }],
                [{
                    "text": "Broker",
                    "callback_data": "tgctl:ptxt:2"
                }, {
                    "text": "paper",
                    "callback_data": "tgctl:ptxt:2"
                }],
                [{
                    "text": "Close-Based Stop",
                    "callback_data": "tgctl:pbool:7"
                }, {
                    "text": "On",
                    "callback_data": "tgctl:pbool:7"
                }]
            ])
        );
    }

    #[test]
    fn telegram_reply_markup_keeps_pagination_settings_as_numeric_rows() {
        let markup = telegram_reply_markup(&[
            DeliveryButton::callback("Bot trades", "tgctl:pgset"),
            DeliveryButton::callback("-", "tgctl:pgdec:bfill"),
            DeliveryButton::callback("4", "tgctl:pgset"),
            DeliveryButton::callback("+", "tgctl:pginc:bfill"),
            DeliveryButton::callback("Back", "tgctl:mset"),
        ])
        .expect("reply markup");

        assert_eq!(
            markup["inline_keyboard"],
            json!([
                [{
                    "text": "Bot trades",
                    "callback_data": "tgctl:pgset"
                }, {
                    "text": "-",
                    "callback_data": "tgctl:pgdec:bfill"
                }, {
                    "text": "4",
                    "callback_data": "tgctl:pgset"
                }, {
                    "text": "+",
                    "callback_data": "tgctl:pginc:bfill"
                }],
                [{
                    "text": "Back",
                    "callback_data": "tgctl:mset"
                }]
            ])
        );
    }

    #[test]
    fn telegram_reply_markup_keeps_market_settings_rows_readable() {
        let markup = telegram_reply_markup(&[
            DeliveryButton::callback("Add pair", "tgctl:msadd"),
            DeliveryButton::callback("BTCUSDT", "tgctl:msel:BTCUSDT"),
            DeliveryButton::callback("\u{2191}", "tgctl:msup:BTCUSDT"),
            DeliveryButton::callback("\u{2193}", "tgctl:msdown:BTCUSDT"),
            DeliveryButton::callback("ETHUSDT", "tgctl:msel:ETHUSDT"),
            DeliveryButton::callback("\u{2191}", "tgctl:msup:ETHUSDT"),
            DeliveryButton::callback("\u{2193}", "tgctl:msdown:ETHUSDT"),
            DeliveryButton::callback("Reset pairs", "tgctl:mclr:symbols"),
            DeliveryButton::callback("✅ 1m", "tgctl:mtog:1m"),
            DeliveryButton::callback("⬜ 3m", "tgctl:mtog:3m"),
            DeliveryButton::callback("✅ 5m", "tgctl:mtog:5m"),
        ])
        .expect("reply markup");

        assert_eq!(
            markup["inline_keyboard"],
            json!([
                [{
                    "text": "Add pair",
                    "callback_data": "tgctl:msadd"
                }],
                [{
                    "text": "BTCUSDT",
                    "callback_data": "tgctl:msel:BTCUSDT"
                }, {
                    "text": "\u{2191}",
                    "callback_data": "tgctl:msup:BTCUSDT"
                }, {
                    "text": "\u{2193}",
                    "callback_data": "tgctl:msdown:BTCUSDT"
                }],
                [{
                    "text": "ETHUSDT",
                    "callback_data": "tgctl:msel:ETHUSDT"
                }, {
                    "text": "\u{2191}",
                    "callback_data": "tgctl:msup:ETHUSDT"
                }, {
                    "text": "\u{2193}",
                    "callback_data": "tgctl:msdown:ETHUSDT"
                }],
                [{
                    "text": "Reset pairs",
                    "callback_data": "tgctl:mclr:symbols"
                }],
                [{
                    "text": "✅ 1m",
                    "callback_data": "tgctl:mtog:1m"
                }, {
                    "text": "⬜ 3m",
                    "callback_data": "tgctl:mtog:3m"
                }, {
                    "text": "✅ 5m",
                    "callback_data": "tgctl:mtog:5m"
                }]
            ])
        );
    }

    #[test]
    fn telegram_reply_markup_keeps_settings_and_notification_rows_readable() {
        let settings_markup = telegram_reply_markup(&[
            DeliveryButton::callback("Trading pairs", "tgctl:mnav:msym"),
            DeliveryButton::callback("Timeframes", "tgctl:mnav:mtf"),
            DeliveryButton::callback("Display mode", "tgctl:mnav:dset"),
            DeliveryButton::callback("Menu", "tgctl:menu"),
        ])
        .expect("settings reply markup");

        assert_eq!(
            settings_markup["inline_keyboard"],
            json!([
                [{
                    "text": "Trading pairs",
                    "callback_data": "tgctl:mnav:msym"
                }],
                [{
                    "text": "Timeframes",
                    "callback_data": "tgctl:mnav:mtf"
                }],
                [{
                    "text": "Display mode",
                    "callback_data": "tgctl:mnav:dset"
                }],
                [{
                    "text": "Menu",
                    "callback_data": "tgctl:menu"
                }]
            ])
        );

        let notification_markup = telegram_reply_markup(&[
            DeliveryButton::callback("In app", "tgctl:nset"),
            DeliveryButton::callback("On", "tgctl:ntog:channel_in_app"),
            DeliveryButton::callback("Telegram", "tgctl:nset"),
            DeliveryButton::callback("This chat", "tgctl:nbind"),
            DeliveryButton::callback("Spam guard", "tgctl:nset"),
            DeliveryButton::callback("15m", "tgctl:nfreq:3600"),
            DeliveryButton::callback("Back", "tgctl:mset"),
            DeliveryButton::callback("Menu", "tgctl:menu"),
        ])
        .expect("notification reply markup");

        assert_eq!(
            notification_markup["inline_keyboard"],
            json!([
                [{
                    "text": "In app",
                    "callback_data": "tgctl:nset"
                }, {
                    "text": "On",
                    "callback_data": "tgctl:ntog:channel_in_app"
                }],
                [{
                    "text": "Telegram",
                    "callback_data": "tgctl:nset"
                }, {
                    "text": "This chat",
                    "callback_data": "tgctl:nbind"
                }],
                [{
                    "text": "Spam guard",
                    "callback_data": "tgctl:nset"
                }, {
                    "text": "15m",
                    "callback_data": "tgctl:nfreq:3600"
                }],
                [{
                    "text": "Back",
                    "callback_data": "tgctl:mset"
                }, {
                    "text": "Menu",
                    "callback_data": "tgctl:menu"
                }]
            ])
        );
    }

    #[test]
    fn telegram_reply_markup_uses_five_columns_for_icon_picker_grid() {
        let markup = telegram_reply_markup(&[
            DeliveryButton::callback("Checks", "tgctl:icpick:pair:checks"),
            DeliveryButton::callback("Arrows", "tgctl:icpick:pair:arrows"),
            DeliveryButton::callback("✓", "tgctl:icset:pair:ck01"),
            DeliveryButton::callback("✔️", "tgctl:icset:pair:ck02"),
            DeliveryButton::callback("✅", "tgctl:icset:pair:ck03"),
            DeliveryButton::callback("☑️", "tgctl:icset:pair:ck04"),
            DeliveryButton::callback("🔹", "tgctl:icset:pair:ck05"),
            DeliveryButton::callback("Icons", "tgctl:iset"),
        ])
        .expect("icon picker reply markup");

        assert_eq!(
            markup["inline_keyboard"],
            json!([
                [{
                    "text": "Checks",
                    "callback_data": "tgctl:icpick:pair:checks"
                }, {
                    "text": "Arrows",
                    "callback_data": "tgctl:icpick:pair:arrows"
                }],
                [{
                    "text": "✓",
                    "callback_data": "tgctl:icset:pair:ck01"
                }, {
                    "text": "✔️",
                    "callback_data": "tgctl:icset:pair:ck02"
                }, {
                    "text": "✅",
                    "callback_data": "tgctl:icset:pair:ck03"
                }, {
                    "text": "☑️",
                    "callback_data": "tgctl:icset:pair:ck04"
                }, {
                    "text": "🔹",
                    "callback_data": "tgctl:icset:pair:ck05"
                }],
                [{
                    "text": "Icons",
                    "callback_data": "tgctl:iset"
                }]
            ])
        );
    }

    #[test]
    fn telegram_reply_markup_keeps_stats_navigation_in_one_row_after_translation() {
        let markup = telegram_reply_markup(&[
            DeliveryButton::callback("Estadisticas", "tgctl:stats"),
            DeliveryButton::callback("Resumen", "tgctl:stov"),
            DeliveryButton::callback("Riesgo", "tgctl:risk"),
            DeliveryButton::callback("IA", "tgctl:aihist:10"),
        ])
        .expect("stats reply markup");

        assert_eq!(
            markup["inline_keyboard"],
            json!([[{
                "text": "Estadisticas",
                "callback_data": "tgctl:stats"
            }, {
                "text": "Resumen",
                "callback_data": "tgctl:stov"
            }, {
                "text": "Riesgo",
                "callback_data": "tgctl:risk"
            }, {
                "text": "IA",
                "callback_data": "tgctl:aihist:10"
            }]])
        );
    }

    #[test]
    fn telegram_reply_markup_keeps_market_chart_navigation_in_one_row() {
        let markup = telegram_reply_markup(&[
            DeliveryButton::callback("BTCUSDT", "tgctl:mchart:BTCUSDT:1h"),
            DeliveryButton::callback("ETHUSDT", "tgctl:mchart:ETHUSDT:1h"),
            DeliveryButton::callback("1h", "tgctl:mchart:BTCUSDT:1h"),
            DeliveryButton::callback("4h", "tgctl:mchart:BTCUSDT:4h"),
            DeliveryButton::callback("Chart", "tgctl:mchart:BTCUSDT:1h"),
            DeliveryButton::callback("Price", "tgctl:price:BTCUSDT"),
            DeliveryButton::callback("Quote", "tgctl:quote:BTCUSDT"),
            DeliveryButton::callback("24h", "tgctl:ticker:BTCUSDT"),
        ])
        .expect("market chart reply markup");

        assert_eq!(
            markup["inline_keyboard"],
            json!([
                [{
                    "text": "BTCUSDT",
                    "callback_data": "tgctl:mchart:BTCUSDT:1h"
                }, {
                    "text": "ETHUSDT",
                    "callback_data": "tgctl:mchart:ETHUSDT:1h"
                }],
                [{
                    "text": "1h",
                    "callback_data": "tgctl:mchart:BTCUSDT:1h"
                }, {
                    "text": "4h",
                    "callback_data": "tgctl:mchart:BTCUSDT:4h"
                }],
                [{
                    "text": "Chart",
                    "callback_data": "tgctl:mchart:BTCUSDT:1h"
                }, {
                    "text": "Price",
                    "callback_data": "tgctl:price:BTCUSDT"
                }, {
                    "text": "Quote",
                    "callback_data": "tgctl:quote:BTCUSDT"
                }, {
                    "text": "24h",
                    "callback_data": "tgctl:ticker:BTCUSDT"
                }]
            ])
        );
    }

    #[test]
    fn telegram_reply_markup_stacks_picker_settings_but_keeps_percent_and_voice_pairs() {
        let picker_markup = telegram_reply_markup(&[
            DeliveryButton::callback("Local time", "tgctl:tzmode:local"),
            DeliveryButton::callback("UTC", "tgctl:tzmode:utc"),
            DeliveryButton::callback("English", "tgctl:lang:en"),
            DeliveryButton::callback("Full", "tgctl:numfmt:full"),
            DeliveryButton::callback("PnL style", "tgctl:pctset"),
            DeliveryButton::callback("+2.45%", "tgctl:pctstyle:pnl:spaced"),
            DeliveryButton::callback("PnL precision", "tgctl:pctset"),
            DeliveryButton::callback("2", "tgctl:pctprec:pnl:3"),
        ])
        .expect("picker settings reply markup");

        assert_eq!(
            picker_markup["inline_keyboard"].as_array().unwrap().len(),
            6
        );
        let picker_rows = picker_markup["inline_keyboard"].as_array().unwrap();
        assert!(picker_rows[..4]
            .iter()
            .all(|row| row.as_array().is_some_and(|row| row.len() == 1)));
        assert!(picker_rows[4..]
            .iter()
            .all(|row| row.as_array().is_some_and(|row| row.len() == 2)));

        let voice_markup = telegram_reply_markup(&[
            DeliveryButton::callback("Voice", "tgctl:vset"),
            DeliveryButton::callback("Off", "tgctl:vtog:voice_enabled"),
            DeliveryButton::callback("Speech", "tgctl:vset"),
            DeliveryButton::callback("Ready", "tgctl:vset"),
        ])
        .expect("voice settings reply markup");

        assert_eq!(
            voice_markup["inline_keyboard"],
            json!([
                [{
                    "text": "Voice",
                    "callback_data": "tgctl:vset"
                }, {
                    "text": "Off",
                    "callback_data": "tgctl:vtog:voice_enabled"
                }],
                [{
                    "text": "Speech",
                    "callback_data": "tgctl:vset"
                }, {
                    "text": "Ready",
                    "callback_data": "tgctl:vset"
                }]
            ])
        );
    }

    #[test]
    fn telegram_reply_markup_keeps_bot_toggle_as_full_width_first_row() {
        let markup = telegram_reply_markup(&[
            DeliveryButton::callback(
                "\u{1F534} Stop Bot",
                "tgctl:bstop:12345678-aaaa-bbbb-cccc-123456789abc",
            ),
            DeliveryButton::callback("Details", "tgctl:bdet:12345678-aaaa-bbbb-cccc-123456789abc"),
            DeliveryButton::callback("Fill", "tgctl:btr:12345678-aaaa-bbbb-cccc-123456789abc:0"),
            DeliveryButton::callback("Menu", "tgctl:menu"),
        ])
        .expect("reply markup");

        assert_eq!(
            markup["inline_keyboard"],
            json!([
                [{
                    "text": "\u{1F534} Stop Bot",
                    "callback_data": "tgctl:bstop:12345678-aaaa-bbbb-cccc-123456789abc"
                }],
                [{
                    "text": "Details",
                    "callback_data": "tgctl:bdet:12345678-aaaa-bbbb-cccc-123456789abc"
                }, {
                    "text": "Fill",
                    "callback_data": "tgctl:btr:12345678-aaaa-bbbb-cccc-123456789abc:0"
                }, {
                    "text": "Menu",
                    "callback_data": "tgctl:menu"
                }]
            ])
        );
    }

    #[test]
    fn telegram_reply_markup_separates_trade_views_paging_and_navigation() {
        let markup = telegram_reply_markup(&[
            DeliveryButton::callback("Worst", "tgctl:t:script:SOLUSDT:1h:0:w"),
            DeliveryButton::callback("Best", "tgctl:t:script:SOLUSDT:1h:0:b"),
            DeliveryButton::callback("Prev", "tgctl:t:script:SOLUSDT:1h:0:r"),
            DeliveryButton::callback("Next", "tgctl:t:script:SOLUSDT:1h:2:r"),
            DeliveryButton::callback("Menu", "tgctl:menu"),
            DeliveryButton::callback("Overview", "tgctl:chart:script:SOLUSDT:1h"),
            DeliveryButton::callback("Params", "tgctl:params:script:SOLUSDT:1h"),
            DeliveryButton::callback("Details", "tgctl:status:script:SOLUSDT:1h"),
        ])
        .expect("reply markup");

        assert_eq!(
            markup["inline_keyboard"],
            json!([
                [{
                    "text": "Worst",
                    "callback_data": "tgctl:t:script:SOLUSDT:1h:0:w"
                }, {
                    "text": "Best",
                    "callback_data": "tgctl:t:script:SOLUSDT:1h:0:b"
                }],
                [{
                    "text": "Prev",
                    "callback_data": "tgctl:t:script:SOLUSDT:1h:0:r"
                }, {
                    "text": "Next",
                    "callback_data": "tgctl:t:script:SOLUSDT:1h:2:r"
                }],
                [{
                    "text": "Menu",
                    "callback_data": "tgctl:menu"
                }, {
                    "text": "Overview",
                    "callback_data": "tgctl:chart:script:SOLUSDT:1h"
                }, {
                    "text": "Params",
                    "callback_data": "tgctl:params:script:SOLUSDT:1h"
                }, {
                    "text": "Details",
                    "callback_data": "tgctl:status:script:SOLUSDT:1h"
                }]
            ])
        );
    }
}

const ONE_PIXEL_PNG: &[u8] = &[
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0,
    0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 63, 0, 5,
    254, 2, 254, 167, 53, 129, 132, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
];
