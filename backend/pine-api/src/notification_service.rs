use std::collections::HashMap;
use std::sync::Arc;

use reqwest::Client;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::postgres::PgPool;
use tokio::sync::Mutex;
use tracing::warn;
use uuid::Uuid;

use crate::config::TelegramConfig;
use crate::events::{AppEvent, AppEventPayload};
use crate::notification_types::{
    parse_notification_preferences, NotificationPreferences, UserNotification,
};
use crate::repositories::bot_repo::BotRepository;
use crate::repositories::notification_repo::{CreateNotificationParams, NotificationRepository};
use crate::repositories::outbound_delivery_repo::{
    CompleteOutboundDeliveryEventParams, CreateOutboundDeliveryEventParams,
    OutboundDeliveryRepository,
};
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;
use crate::telegram_settings::parse_telegram_settings;

const TELEGRAM_TIMEOUT_SECS: u64 = 10;

mod bot_drafts;
mod compile_drafts;
mod formatting;
mod optimizer_drafts;
mod records;
mod telegram;

use formatting::format_duration_ms;
use records::notification_from_record;

#[derive(Clone)]
pub struct NotificationService {
    client: Client,
    telegram: TelegramConfig,
    bot_status_cache: Arc<Mutex<HashMap<String, String>>>,
}

struct NotificationDraft {
    category: &'static str,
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
        let client = Client::builder()
            .timeout(std::time::Duration::from_secs(TELEGRAM_TIMEOUT_SECS))
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            client,
            telegram,
            bot_status_cache: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub fn telegram_available(&self) -> bool {
        self.telegram
            .bot_token
            .as_ref()
            .map(|value| !value.trim().is_empty())
            .unwrap_or(false)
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
        self.send_telegram_message_with_audit(
            pool,
            settings,
            user_id,
            chat_id,
            &message,
            TelegramAuditContext {
                event_kind: "manual_test",
                source_kind: Some("notification_settings"),
                source_id: None,
                correlation_id: None,
                idempotency_key: None,
            },
        )
        .await
    }

    async fn send_telegram_message_with_audit(
        &self,
        pool: &PgPool,
        settings: &Value,
        user_id: Uuid,
        chat_id: &str,
        text: &str,
        ctx: TelegramAuditContext<'_>,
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
            .send_telegram_message_raw(bot_token.as_deref(), chat_id, text)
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
            if let Some(chat_id) = preferences.telegram_chat_id.as_deref() {
                let text = format!("{}\n{}", draft.title, draft.message);
                let _ = self
                    .send_telegram_message_with_audit(
                        state.db().pool(),
                        &profile.settings,
                        event.user_id,
                        chat_id,
                        &text,
                        TelegramAuditContext {
                            event_kind: draft.category,
                            source_kind: draft.source_kind.as_deref(),
                            source_id: draft.source_id.as_deref(),
                            correlation_id: draft.dedupe_key.as_deref(),
                            idempotency_key: draft.dedupe_key.as_deref(),
                        },
                    )
                    .await;
            }
        }
    }
}

struct TelegramAuditContext<'a> {
    event_kind: &'a str,
    source_kind: Option<&'a str>,
    source_id: Option<&'a str>,
    correlation_id: Option<&'a str>,
    idempotency_key: Option<&'a str>,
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
