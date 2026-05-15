use serde::Serialize;
use uuid::Uuid;

use crate::notification_types::UserNotification;

#[derive(Debug, Clone)]
pub struct AppEvent {
    pub user_id: Uuid,
    pub payload: AppEventPayload,
}

impl AppEvent {
    pub fn new(user_id: Uuid, payload: AppEventPayload) -> Self {
        Self { user_id, payload }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type")]
pub enum AppEventPayload {
    #[serde(rename = "script_compile_update")]
    ScriptCompileUpdate {
        script_id: String,
        script_name: String,
        version: i32,
        job_id: String,
        status: String,
        stage: String,
        progress: Option<f64>,
        message: Option<String>,
        ir_id: Option<String>,
        cuda_ready: bool,
        cuda_fast_ready: bool,
        cuda_supported: Option<bool>,
        cuda_reason: Option<String>,
        cuda_fast_reason: Option<String>,
        error: Option<String>,
        created_at: i64,
        updated_at: i64,
        started_at: Option<i64>,
        finished_at: Option<i64>,
        artifacts: Vec<crate::compile_jobs::ScriptCompileArtifact>,
    },
    #[serde(rename = "optimizer_update")]
    OptimizerUpdate {
        run_id: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        trigger_source: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        schedule_id: Option<String>,
        status: String,
        stage: Option<String>,
        stage_progress: Option<f64>,
        stage_current: Option<i64>,
        stage_total: Option<i64>,
        message: Option<String>,
        processed_configs: Option<i64>,
        total_configs: Option<i64>,
        progress: Option<f64>,
        queue_position: Option<i64>,
        eta_ms: Option<i64>,
        execution_time_ms: Option<i64>,
        queued_at: Option<i64>,
        started_at: Option<i64>,
        finished_at: Option<i64>,
        error: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        partial_results: Option<serde_json::Value>,
    },
    #[serde(rename = "backtest_progress")]
    BacktestProgress {
        #[serde(skip_serializing_if = "Option::is_none")]
        client_run_id: Option<String>,
        run_id: String,
        status: String,
        stage: String,
        stage_progress: Option<f64>,
        processed_bars: Option<i64>,
        total_bars: Option<i64>,
        progress: Option<f64>,
        message: Option<String>,
        updated_at: i64,
    },
    #[serde(rename = "bot_update")]
    BotUpdate {
        bot_id: String,
        status: String,
        stats: serde_json::Value,
        updated_at: i64,
    },
    #[serde(rename = "notification_created")]
    NotificationCreated { notification: UserNotification },
    #[serde(rename = "tradingview_collector_update")]
    TradingViewCollectorUpdate {
        snapshot: crate::tradingview_collector::TradingViewCollectorSnapshot,
    },
    #[serde(rename = "tradingview_run_update")]
    TradingViewRunUpdate {
        snapshot: crate::tradingview_runner::TradingViewRunSnapshot,
    },
    #[serde(rename = "tradingview_import_upserted")]
    TradingViewImportUpserted {
        item: crate::handlers::TradingViewImportedScript,
        queued_compile: bool,
        outcome: String,
    },
    #[serde(rename = "tradingview_ignored_attempt_upserted")]
    TradingViewIgnoredAttemptUpserted {
        item: crate::handlers::TradingViewIgnoredAttempt,
    },
}
