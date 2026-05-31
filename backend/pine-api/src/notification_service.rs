use std::collections::HashMap;
use std::sync::Arc;

use serde_json::{json, Value};
use sqlx::postgres::PgPool;
use tokio::sync::Mutex;
use uuid::Uuid;

use crate::config::TelegramConfig;
use crate::delivery::{
    DeliveryAuditContext, DeliveryDestinationKind, DeliveryPayload, DeliveryRequest,
    DeliveryService, TelegramBotProfile, TelegramChatProfile, TelegramDownloadedFile,
    TelegramSendError, TelegramSendOutcome,
};
use crate::events::{AppEvent, AppEventPayload};
use crate::notification_types::{
    parse_notification_preferences, NotificationPreferences, UserNotification,
};
use crate::repositories::bot_repo::BotRepository;
use crate::repositories::notification_repo::{CreateNotificationParams, NotificationRepository};
use crate::repositories::outbound_delivery_repo::OutboundDeliveryEventRecord;
use crate::repositories::user_repo::UserRepository;
use crate::services::delivery_routes::{
    resolve_telegram_destinations_for_event, route_idempotency_key,
};
use crate::state::AppState;

mod bot_drafts;
mod compile_drafts;
mod formatting;
mod optimizer_drafts;
mod records;

use formatting::format_duration_ms;
use records::notification_from_record;

#[derive(Clone)]
pub struct NotificationService {
    delivery: DeliveryService,
    bot_status_cache: Arc<Mutex<HashMap<String, String>>>,
}

struct NotificationDraft {
    category: &'static str,
    routing_kind: &'static str,
    severity: &'static str,
    title: String,
    message: String,
    source_kind: Option<String>,
    source_id: Option<String>,
    dedupe_key: Option<String>,
    payload: Value,
}

struct CompileNotificationContext<'a> {
    script_id: &'a str,
    script_name: &'a str,
    version: i32,
    job_id: &'a str,
    status: &'a str,
    message: Option<&'a str>,
    error: Option<&'a str>,
    artifact_count: usize,
    cuda_ready: bool,
    cuda_fast_ready: bool,
}

struct OptimizerNotificationContext<'a> {
    run_id: &'a str,
    trigger_source: Option<&'a str>,
    schedule_id: Option<&'a str>,
    status: &'a str,
    queue_position: Option<i64>,
    execution_time_ms: Option<i64>,
    processed_configs: Option<i64>,
    total_configs: Option<i64>,
    message: Option<&'a str>,
    error: Option<&'a str>,
}

impl NotificationService {
    pub fn new(telegram: TelegramConfig) -> Self {
        Self {
            delivery: DeliveryService::new(telegram),
            bot_status_cache: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub fn telegram_available(&self) -> bool {
        self.delivery.telegram_available()
    }

    pub fn telegram_default_bot_token(&self) -> Option<String> {
        self.delivery.telegram_default_bot_token()
    }

    pub fn set_telegram_default_bot_token_override(&self, token: Option<String>) {
        self.delivery.set_telegram_default_bot_token_override(token);
    }

    pub fn telegram_available_for_settings(&self, settings: &Value) -> bool {
        self.delivery.telegram_available_for_settings(settings)
    }

    pub fn telegram_source_for_settings(&self, settings: &Value) -> String {
        self.delivery.telegram_source_for_settings(settings)
    }

    pub(crate) async fn verify_telegram_bot(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
    ) -> Result<TelegramBotProfile, TelegramSendError> {
        self.delivery
            .verify_telegram_bot(settings, bot_token_override)
            .await
    }

    pub(crate) async fn inspect_telegram_chat(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
        chat_id: &str,
    ) -> Result<TelegramChatProfile, TelegramSendError> {
        self.delivery
            .inspect_telegram_chat(settings, bot_token_override, chat_id)
            .await
    }

    pub(crate) async fn send_telegram_setup_text_test(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
        chat_id: &str,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        self.delivery
            .send_telegram_setup_text_test(settings, bot_token_override, chat_id)
            .await
    }

    pub(crate) async fn send_telegram_setup_photo_test(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
        chat_id: &str,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        self.delivery
            .send_telegram_setup_photo_test(settings, bot_token_override, chat_id)
            .await
    }

    pub fn should_process(&self, event: &AppEvent) -> bool {
        match &event.payload {
            AppEventPayload::ScriptCompileUpdate { status, .. } => {
                matches!(
                    status.as_str(),
                    "queued" | "running" | "completed" | "failed"
                )
            }
            AppEventPayload::OptimizerUpdate {
                status,
                started_at,
                queue_position,
                schedule_id,
                ..
            } => match status.as_str() {
                "queued" => schedule_id.is_some() || queue_position.unwrap_or_default() > 1,
                "running" => started_at.is_some(),
                "canceling" | "completed" | "failed" | "canceled" => true,
                _ => false,
            },
            AppEventPayload::BotUpdate { status, .. } => {
                matches!(status.as_str(), "running" | "stopped" | "error")
            }
            AppEventPayload::BacktestProgress { .. } => false,
            AppEventPayload::NotificationCreated { .. } => false,
            AppEventPayload::TradingViewCollectorUpdate { .. } => false,
            AppEventPayload::TradingViewRunUpdate { .. } => false,
            AppEventPayload::TradingViewImportUpserted { .. } => false,
            AppEventPayload::TradingViewIgnoredAttemptUpserted { .. } => false,
        }
    }

    pub fn handle_app_event(&self, state: AppState, event: AppEvent) {
        if !self.should_process(&event) {
            return;
        }
        let service = self.clone();
        tokio::spawn(async move {
            service.process_app_event(state, event).await;
        });
    }

    async fn should_emit_bot_status(&self, user_id: Uuid, bot_id: &str, status: &str) -> bool {
        let key = format!("{user_id}:{bot_id}");
        let mut cache = self.bot_status_cache.lock().await;
        match cache.get(&key) {
            Some(previous) if previous == status => false,
            _ => {
                cache.insert(key, status.to_string());
                true
            }
        }
    }

    pub async fn suppress_next_bot_status(&self, user_id: Uuid, bot_id: Uuid, status: &str) {
        let key = format!("{user_id}:{bot_id}");
        self.bot_status_cache
            .lock()
            .await
            .insert(key, status.to_string());
    }

    pub async fn send_test_telegram(
        &self,
        pool: &PgPool,
        settings: &Value,
        chat_id: &str,
        user_id: Uuid,
    ) -> Result<(), String> {
        let message = format!(
            "Strategy Lab test notification\nUser: {user_id}\nTime: {}",
            chrono::Utc::now().to_rfc3339()
        );
        self.delivery
            .send_telegram_message_with_audit(
                pool,
                settings,
                user_id,
                chat_id,
                &message,
                DeliveryAuditContext {
                    event_kind: "manual_test",
                    source_kind: Some("notification_settings"),
                    source_id: None,
                    correlation_id: None,
                    idempotency_key: None,
                },
            )
            .await
    }

    pub async fn send_test_telegram_destination(
        &self,
        pool: &PgPool,
        settings: &Value,
        destination_type: &str,
        destination_ref: &str,
        user_id: Uuid,
    ) -> Result<(), String> {
        let message = format!(
            "Strategy Lab test notification\nUser: {user_id}\nTime: {}",
            chrono::Utc::now().to_rfc3339()
        );
        self.delivery
            .send_telegram_destination_message_with_audit(
                pool,
                settings,
                user_id,
                destination_kind_for_type(destination_type),
                destination_ref,
                &message,
                DeliveryAuditContext {
                    event_kind: "manual_test",
                    source_kind: Some("notification_settings"),
                    source_id: None,
                    correlation_id: None,
                    idempotency_key: None,
                },
            )
            .await
    }

    pub(crate) async fn poll_telegram_updates(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
    ) -> Result<Vec<crate::delivery::TelegramBotUpdate>, crate::delivery::TelegramSendError> {
        self.delivery
            .poll_telegram_updates(settings, bot_token_override)
            .await
    }

    pub(crate) async fn download_telegram_file(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
        file_id: &str,
    ) -> Result<TelegramDownloadedFile, TelegramSendError> {
        self.delivery
            .download_telegram_file(settings, bot_token_override, file_id)
            .await
    }

    pub(crate) async fn send_telegram_chat_action(
        &self,
        settings: &Value,
        chat_id: &str,
        action: &str,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        self.delivery
            .send_telegram_chat_action(settings, chat_id, action)
            .await
    }

    pub(crate) async fn delete_telegram_message(
        &self,
        settings: &Value,
        chat_id: &str,
        message_id: i64,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        self.delivery
            .delete_telegram_message(settings, chat_id, message_id)
            .await
    }

    pub(crate) async fn answer_telegram_callback_query(
        &self,
        settings: &Value,
        callback_query_id: &str,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        self.delivery
            .answer_telegram_callback_query(settings, callback_query_id)
            .await
    }

    pub(crate) async fn send_telegram_payload_destination(
        &self,
        pool: &PgPool,
        settings: &Value,
        user_id: Uuid,
        destination_type: &str,
        destination_ref: &str,
        payload: DeliveryPayload,
        ctx: DeliveryAuditContext<'_>,
    ) -> Result<crate::delivery::DeliveryResult, String> {
        self.delivery
            .deliver(
                pool,
                settings,
                DeliveryRequest {
                    user_id,
                    channel: crate::delivery::DeliveryChannel::Telegram,
                    destination: crate::delivery::DeliveryDestination::telegram(
                        destination_kind_for_type(destination_type),
                        destination_ref,
                    ),
                    payload,
                    event_kind: ctx.event_kind.to_string(),
                    source_kind: ctx.source_kind.map(ToOwned::to_owned),
                    source_id: ctx.source_id.map(ToOwned::to_owned),
                    correlation_id: ctx.correlation_id.map(ToOwned::to_owned),
                    idempotency_key: ctx.idempotency_key.map(ToOwned::to_owned),
                },
            )
            .await
    }

    pub(crate) async fn send_telegram_payload_direct(
        &self,
        settings: &Value,
        bot_token_override: Option<&str>,
        chat_id: &str,
        payload: DeliveryPayload,
    ) -> Result<crate::delivery::TelegramSendOutcome, crate::delivery::TelegramSendError> {
        self.delivery
            .send_telegram_payload_direct(settings, bot_token_override, chat_id, payload)
            .await
    }

    pub(crate) async fn retry_outbound_delivery(
        &self,
        pool: &PgPool,
        settings: &Value,
        record: OutboundDeliveryEventRecord,
    ) -> Result<crate::delivery::DeliveryResult, String> {
        self.delivery
            .retry_outbound_event(pool, settings, record)
            .await
    }

    async fn process_app_event(&self, state: AppState, event: AppEvent) {
        let user_repo = UserRepository::new(state.db().pool().clone());
        let profile = match user_repo.get_profile(event.user_id).await {
            Ok(Some(profile)) => profile,
            _ => return,
        };
        let preferences = parse_notification_preferences(&profile.settings);
        if !preferences.in_app_enabled && !preferences.telegram_enabled {
            return;
        }

        let draft = match &event.payload {
            AppEventPayload::ScriptCompileUpdate {
                script_id,
                script_name,
                version,
                job_id,
                status,
                message,
                error,
                artifacts,
                cuda_ready,
                cuda_fast_ready,
                ..
            } => self.build_compile_draft(
                &preferences,
                CompileNotificationContext {
                    script_id,
                    script_name,
                    version: *version,
                    job_id,
                    status,
                    message: message.as_deref(),
                    error: error.as_deref(),
                    artifact_count: artifacts.len(),
                    cuda_ready: *cuda_ready,
                    cuda_fast_ready: *cuda_fast_ready,
                },
            ),
            AppEventPayload::OptimizerUpdate {
                run_id,
                trigger_source,
                schedule_id,
                status,
                queue_position,
                execution_time_ms,
                processed_configs,
                total_configs,
                message,
                error,
                ..
            } => self.build_optimizer_draft(
                &preferences,
                OptimizerNotificationContext {
                    run_id,
                    trigger_source: trigger_source.as_deref(),
                    schedule_id: schedule_id.as_deref(),
                    status,
                    queue_position: *queue_position,
                    execution_time_ms: *execution_time_ms,
                    processed_configs: *processed_configs,
                    total_configs: *total_configs,
                    message: message.as_deref(),
                    error: error.as_deref(),
                },
            ),
            AppEventPayload::BotUpdate {
                bot_id,
                status,
                stats,
                ..
            } => {
                if !self
                    .should_emit_bot_status(event.user_id, bot_id, status)
                    .await
                {
                    return;
                }
                self.build_bot_draft(&state, &preferences, bot_id, status, stats)
                    .await
            }
            AppEventPayload::BacktestProgress { .. } => None,
            AppEventPayload::NotificationCreated { .. } => None,
            AppEventPayload::TradingViewCollectorUpdate { .. } => None,
            AppEventPayload::TradingViewRunUpdate { .. } => None,
            AppEventPayload::TradingViewImportUpserted { .. } => None,
            AppEventPayload::TradingViewIgnoredAttemptUpserted { .. } => None,
        };

        let Some(draft) = draft else {
            return;
        };

        if preferences.in_app_enabled {
            let repo = NotificationRepository::new(state.db().pool().clone());
            if let Ok(Some(record)) = repo
                .create(CreateNotificationParams {
                    user_id: event.user_id,
                    category: draft.category,
                    severity: draft.severity,
                    title: &draft.title,
                    message: &draft.message,
                    source_kind: draft.source_kind.as_deref(),
                    source_id: draft.source_id.as_deref(),
                    dedupe_key: draft.dedupe_key.as_deref(),
                    payload: &draft.payload,
                })
                .await
            {
                state.emit_event(AppEvent::new(
                    event.user_id,
                    AppEventPayload::NotificationCreated {
                        notification: notification_from_record(record),
                    },
                ));
            }
        }

        if preferences.telegram_enabled {
            let destinations = resolve_telegram_destinations_for_event(
                &state,
                event.user_id,
                &preferences,
                draft.routing_kind,
                draft.severity,
            )
            .await
            .unwrap_or_default();
            let text = format!("{}\n{}", draft.title, draft.message);
            for destination in destinations {
                let idempotency_key = route_idempotency_key(
                    draft.routing_kind,
                    draft.source_kind.as_deref(),
                    draft.source_id.as_deref(),
                    draft.dedupe_key.as_deref(),
                    &destination,
                );
                let _ = self
                    .delivery
                    .send_telegram_destination_message_with_audit(
                        state.db().pool(),
                        &profile.settings,
                        event.user_id,
                        destination_kind_for_type(&destination.destination_type),
                        &destination.destination_ref,
                        &text,
                        DeliveryAuditContext {
                            event_kind: draft.routing_kind,
                            source_kind: draft.source_kind.as_deref(),
                            source_id: draft.source_id.as_deref(),
                            correlation_id: draft.dedupe_key.as_deref(),
                            idempotency_key: idempotency_key.as_deref(),
                        },
                    )
                    .await;
            }
        }
    }
}

fn destination_kind_for_type(destination_type: &str) -> DeliveryDestinationKind {
    match destination_type {
        "channel" => DeliveryDestinationKind::Channel,
        "private_group" | "vip_room" => DeliveryDestinationKind::Group,
        "webhook" => DeliveryDestinationKind::Webhook,
        _ => DeliveryDestinationKind::Chat,
    }
}
