use std::collections::HashMap;
use std::sync::Arc;

use reqwest::Client;
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::Mutex;
use uuid::Uuid;

use crate::config::TelegramConfig;
use crate::events::{AppEvent, AppEventPayload};
use crate::notification_types::{
    parse_notification_preferences, NotificationPreferences, UserNotification,
};
use crate::repositories::bot_repo::BotRepository;
use crate::repositories::notification_repo::{CreateNotificationParams, NotificationRepository};
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;

const TELEGRAM_TIMEOUT_SECS: u64 = 10;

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

#[derive(Debug, Deserialize)]
struct TelegramResponse {
    ok: bool,
    description: Option<String>,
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

    pub fn should_process(&self, event: &AppEvent) -> bool {
        match &event.payload {
            AppEventPayload::StrategyCompileUpdate { status, .. } => {
                matches!(status.as_str(), "completed" | "failed")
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
                "completed" | "failed" | "canceled" => true,
                _ => false,
            },
            AppEventPayload::BotUpdate { status, .. } => {
                matches!(status.as_str(), "running" | "stopped" | "error")
            }
            AppEventPayload::NotificationCreated { .. } => false,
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
        chat_id: &str,
        user_id: Uuid,
    ) -> Result<(), String> {
        let message = format!(
            "Pine Terminal test notification\nUser: {user_id}\nTime: {}",
            chrono::Utc::now().to_rfc3339()
        );
        self.send_telegram_message(chat_id, &message).await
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
            AppEventPayload::StrategyCompileUpdate {
                strategy_id,
                strategy_name,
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
                strategy_id,
                strategy_name,
                *version,
                job_id,
                status,
                message.as_deref(),
                error.as_deref(),
                artifacts.len(),
                *cuda_ready,
                *cuda_fast_ready,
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
                run_id,
                trigger_source.as_deref(),
                schedule_id.as_deref(),
                status,
                *queue_position,
                *execution_time_ms,
                *processed_configs,
                *total_configs,
                message.as_deref(),
                error.as_deref(),
            ),
            AppEventPayload::BotUpdate {
                bot_id,
                status,
                stats,
                ..
            } => {
                if !self.should_emit_bot_status(event.user_id, bot_id, status).await {
                    return;
                }
                self.build_bot_draft(&state, &preferences, bot_id, status, stats)
                    .await
            }
            AppEventPayload::NotificationCreated { .. } => None,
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
                let _ = self.send_telegram_message(chat_id, &text).await;
            }
        }
    }

    async fn should_emit_bot_status(
        &self,
        user_id: Uuid,
        bot_id: &str,
        status: &str,
    ) -> bool {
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

    fn build_compile_draft(
        &self,
        preferences: &NotificationPreferences,
        strategy_id: &str,
        strategy_name: &str,
        version: i32,
        job_id: &str,
        status: &str,
        message: Option<&str>,
        error: Option<&str>,
        artifact_count: usize,
        cuda_ready: bool,
        cuda_fast_ready: bool,
    ) -> Option<NotificationDraft> {
        if !preferences.strategy_compile_enabled {
            return None;
        }

        match status {
            "completed" => {
                let backend_summary = match (cuda_ready, cuda_fast_ready) {
                    (true, true) => "CUDA exact and fast artifacts are ready.",
                    (true, false) => "CUDA exact artifacts are ready.",
                    (false, true) => "CUDA fast artifacts are ready.",
                    _ => "Artifacts are ready.",
                };
                Some(NotificationDraft {
                    category: "strategy_compile",
                    severity: "success",
                    title: format!("Compiled: {strategy_name}"),
                    message: format!(
                        "Version {version} finished successfully. {artifact_count} artifact(s) generated. {backend_summary}"
                    ),
                    source_kind: Some("strategy".to_string()),
                    source_id: Some(strategy_id.to_string()),
                    dedupe_key: Some(format!("compile:{job_id}:completed")),
                    payload: json!({
                        "status": status,
                        "strategy_id": strategy_id,
                        "strategy_name": strategy_name,
                        "version": version,
                        "job_id": job_id,
                        "artifact_count": artifact_count,
                    }),
                })
            }
            "failed" => Some(NotificationDraft {
                category: "strategy_compile",
                severity: "error",
                title: format!("Compile failed: {strategy_name}"),
                message: error
                    .or(message)
                    .map(str::to_string)
                    .unwrap_or_else(|| format!("Version {version} failed during compilation.")),
                source_kind: Some("strategy".to_string()),
                source_id: Some(strategy_id.to_string()),
                dedupe_key: Some(format!("compile:{job_id}:failed")),
                payload: json!({
                    "status": status,
                    "strategy_id": strategy_id,
                    "strategy_name": strategy_name,
                    "version": version,
                    "job_id": job_id,
                    "error": error,
                }),
            }),
            _ => None,
        }
    }

    fn build_optimizer_draft(
        &self,
        preferences: &NotificationPreferences,
        run_id: &str,
        trigger_source: Option<&str>,
        schedule_id: Option<&str>,
        status: &str,
        queue_position: Option<i64>,
        execution_time_ms: Option<i64>,
        processed_configs: Option<i64>,
        total_configs: Option<i64>,
        message: Option<&str>,
        error: Option<&str>,
    ) -> Option<NotificationDraft> {
        if !preferences.optimizer_enabled {
            return None;
        }

        let source_label = match trigger_source {
            Some("scheduled") => "Scheduled optimizer",
            _ => "Optimizer",
        };

        match status {
            "queued" => Some(NotificationDraft {
                category: "optimizer",
                severity: "info",
                title: format!("{source_label} queued"),
                message: if let Some(position) = queue_position {
                    format!("Run is waiting in queue at position {position}.")
                } else {
                    "Run is waiting for available optimizer capacity.".to_string()
                },
                source_kind: Some("optimizer_run".to_string()),
                source_id: Some(run_id.to_string()),
                dedupe_key: Some(format!("optimizer:{run_id}:queued")),
                payload: json!({
                    "status": status,
                    "run_id": run_id,
                    "queue_position": queue_position,
                    "trigger_source": trigger_source,
                    "schedule_id": schedule_id,
                }),
            }),
            "running" => Some(NotificationDraft {
                category: "optimizer",
                severity: "info",
                title: format!("{source_label} started"),
                message: message
                    .map(str::to_string)
                    .unwrap_or_else(|| "Run has started executing.".to_string()),
                source_kind: Some("optimizer_run".to_string()),
                source_id: Some(run_id.to_string()),
                dedupe_key: Some(format!("optimizer:{run_id}:running")),
                payload: json!({
                    "status": status,
                    "run_id": run_id,
                    "trigger_source": trigger_source,
                    "schedule_id": schedule_id,
                }),
            }),
            "completed" => Some(NotificationDraft {
                category: "optimizer",
                severity: "success",
                title: format!("{source_label} completed"),
                message: format!(
                    "Processed {} / {} configurations in {}.",
                    processed_configs.unwrap_or_default(),
                    total_configs.unwrap_or(processed_configs.unwrap_or_default()),
                    format_duration_ms(execution_time_ms)
                ),
                source_kind: Some("optimizer_run".to_string()),
                source_id: Some(run_id.to_string()),
                dedupe_key: Some(format!("optimizer:{run_id}:completed")),
                payload: json!({
                    "status": status,
                    "run_id": run_id,
                    "processed_configs": processed_configs,
                    "total_configs": total_configs,
                    "execution_time_ms": execution_time_ms,
                    "trigger_source": trigger_source,
                    "schedule_id": schedule_id,
                }),
            }),
            "failed" => Some(NotificationDraft {
                category: "optimizer",
                severity: "error",
                title: format!("{source_label} failed"),
                message: error
                    .or(message)
                    .map(str::to_string)
                    .unwrap_or_else(|| "Optimizer run failed.".to_string()),
                source_kind: Some("optimizer_run".to_string()),
                source_id: Some(run_id.to_string()),
                dedupe_key: Some(format!("optimizer:{run_id}:failed")),
                payload: json!({
                    "status": status,
                    "run_id": run_id,
                    "error": error,
                    "trigger_source": trigger_source,
                    "schedule_id": schedule_id,
                }),
            }),
            "canceled" => Some(NotificationDraft {
                category: "optimizer",
                severity: "warning",
                title: format!("{source_label} canceled"),
                message: message
                    .map(str::to_string)
                    .unwrap_or_else(|| "Run was canceled before completion.".to_string()),
                source_kind: Some("optimizer_run".to_string()),
                source_id: Some(run_id.to_string()),
                dedupe_key: Some(format!("optimizer:{run_id}:canceled")),
                payload: json!({
                    "status": status,
                    "run_id": run_id,
                    "trigger_source": trigger_source,
                    "schedule_id": schedule_id,
                }),
            }),
            _ => None,
        }
    }

    async fn build_bot_draft(
        &self,
        state: &AppState,
        preferences: &NotificationPreferences,
        bot_id: &str,
        status: &str,
        stats: &Value,
    ) -> Option<NotificationDraft> {
        if !preferences.bot_status_enabled {
            return None;
        }

        let label = if let Ok(parsed) = Uuid::parse_str(bot_id) {
            let repo = BotRepository::new(state.db().pool().clone());
            match repo.get(parsed).await.ok().flatten() {
                Some(bot) => format!("{} {}", bot.symbol, bot.timeframe),
                None => format!("Bot {bot_id}"),
            }
        } else {
            format!("Bot {bot_id}")
        };

        let trades = stats
            .get("trades")
            .and_then(Value::as_u64)
            .unwrap_or_default();
        let net_pnl = stats
            .get("net_pnl")
            .and_then(Value::as_f64)
            .unwrap_or_default();

        match status {
            "running" => Some(NotificationDraft {
                category: "bot_status",
                severity: "info",
                title: format!("Bot started: {label}"),
                message: "Bot loop is active and monitoring the market.".to_string(),
                source_kind: Some("bot".to_string()),
                source_id: Some(bot_id.to_string()),
                dedupe_key: None,
                payload: json!({
                    "status": status,
                    "bot_id": bot_id,
                    "label": label,
                    "stats": stats,
                }),
            }),
            "stopped" => Some(NotificationDraft {
                category: "bot_status",
                severity: "warning",
                title: format!("Bot stopped: {label}"),
                message: format!("Trades: {trades}. Net PnL: {net_pnl:.2}."),
                source_kind: Some("bot".to_string()),
                source_id: Some(bot_id.to_string()),
                dedupe_key: None,
                payload: json!({
                    "status": status,
                    "bot_id": bot_id,
                    "label": label,
                    "stats": stats,
                }),
            }),
            "error" => Some(NotificationDraft {
                category: "bot_status",
                severity: "error",
                title: format!("Bot error: {label}"),
                message: "Bot switched to error state. Open bot logs to inspect the failure."
                    .to_string(),
                source_kind: Some("bot".to_string()),
                source_id: Some(bot_id.to_string()),
                dedupe_key: None,
                payload: json!({
                    "status": status,
                    "bot_id": bot_id,
                    "label": label,
                    "stats": stats,
                }),
            }),
            _ => None,
        }
    }

    async fn send_telegram_message(&self, chat_id: &str, text: &str) -> Result<(), String> {
        let Some(bot_token) = self.telegram.bot_token.as_deref() else {
            return Err("Telegram bot token is not configured on the backend.".to_string());
        };
        let url = format!(
            "{}/bot{}/sendMessage",
            self.telegram.api_base_url.trim_end_matches('/'),
            bot_token
        );
        let response = self
            .client
            .post(url)
            .json(&json!({
                "chat_id": chat_id,
                "text": text,
                "disable_web_page_preview": true,
            }))
            .send()
            .await
            .map_err(|err| err.to_string())?;

        let status = response.status();
        let body: TelegramResponse = response
            .json()
            .await
            .map_err(|err| err.to_string())?;
        if !status.is_success() || !body.ok {
            return Err(body
                .description
                .unwrap_or_else(|| "Telegram API request failed.".to_string()));
        }
        Ok(())
    }
}

fn notification_from_record(
    record: crate::repositories::notification_repo::NotificationRecord,
) -> UserNotification {
    UserNotification {
        id: record.id.to_string(),
        category: record.category,
        severity: record.severity,
        title: record.title,
        message: record.message,
        source_kind: record.source_kind,
        source_id: record.source_id,
        payload: record.payload,
        read_at: record.read_at.map(|value| value.timestamp_millis()),
        created_at: record.created_at.timestamp_millis(),
    }
}

fn format_duration_ms(value: Option<i64>) -> String {
    match value {
        Some(ms) if ms >= 1000 => format!("{:.1}s", ms as f64 / 1000.0),
        Some(ms) if ms > 0 => format!("{ms}ms"),
        _ => "unknown time".to_string(),
    }
}
