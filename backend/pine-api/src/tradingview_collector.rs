use std::collections::HashMap;
use std::sync::Arc;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;
use uuid::Uuid;

const MAX_LOG_ENTRIES: usize = 32;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct TradingViewCollectorConfig {
    pub include_all_results: bool,
    pub include_strategies: bool,
    pub include_indicators: bool,
    pub include_libraries: bool,
    pub include_recent_sort: bool,
    pub include_default_sort: bool,
    pub queue_compile_after_import: bool,
    pub pages_per_feed: u32,
    pub continuous: bool,
    pub request_delay_ms: u64,
    pub cycle_delay_ms: u64,
}

impl Default for TradingViewCollectorConfig {
    fn default() -> Self {
        Self {
            include_all_results: true,
            include_strategies: true,
            include_indicators: true,
            include_libraries: true,
            include_recent_sort: true,
            include_default_sort: true,
            queue_compile_after_import: false,
            pages_per_feed: 10,
            continuous: true,
            request_delay_ms: 350,
            cycle_delay_ms: 4_000,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TradingViewCollectorLogEntry {
    pub timestamp: i64,
    pub level: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TradingViewCollectorFeedCursor {
    pub query: String,
    pub script_type: String,
    pub sort: String,
    pub next_page: u32,
    pub next_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct TradingViewCollectorSnapshot {
    pub session_id: String,
    pub status: String,
    pub stop_requested: bool,
    pub config: TradingViewCollectorConfig,
    pub cycle_index: u64,
    pub feeds_started: u64,
    pub feeds_completed: u64,
    pub pages_scanned: u64,
    pub results_seen: u64,
    pub imported_count: u64,
    pub updated_count: u64,
    pub queued_compile_count: u64,
    pub skipped_existing_count: u64,
    pub duplicate_count: u64,
    pub ignored_count: u64,
    pub failed_import_count: u64,
    pub current_phase: String,
    pub current_query: Option<String>,
    pub current_script_type: Option<String>,
    pub current_sort: Option<String>,
    pub current_page: Option<u32>,
    pub current_url: Option<String>,
    pub current_item_name: Option<String>,
    pub current_item_kind: Option<String>,
    pub feed_cursors: Vec<TradingViewCollectorFeedCursor>,
    pub started_at: Option<i64>,
    pub updated_at: i64,
    pub last_persisted_at: Option<i64>,
    pub finished_at: Option<i64>,
    pub last_error: Option<String>,
    pub recent_logs: Vec<TradingViewCollectorLogEntry>,
}

impl Default for TradingViewCollectorSnapshot {
    fn default() -> Self {
        Self::idle()
    }
}

impl TradingViewCollectorSnapshot {
    pub fn idle() -> Self {
        let now = Utc::now().timestamp_millis();
        Self {
            session_id: Uuid::new_v4().to_string(),
            status: "idle".to_string(),
            stop_requested: false,
            config: TradingViewCollectorConfig::default(),
            cycle_index: 0,
            feeds_started: 0,
            feeds_completed: 0,
            pages_scanned: 0,
            results_seen: 0,
            imported_count: 0,
            updated_count: 0,
            queued_compile_count: 0,
            skipped_existing_count: 0,
            duplicate_count: 0,
            ignored_count: 0,
            failed_import_count: 0,
            current_phase: "idle".to_string(),
            current_query: None,
            current_script_type: None,
            current_sort: None,
            current_page: None,
            current_url: None,
            current_item_name: None,
            current_item_kind: None,
            feed_cursors: Vec::new(),
            started_at: None,
            updated_at: now,
            last_persisted_at: None,
            finished_at: None,
            last_error: None,
            recent_logs: Vec::new(),
        }
    }

    pub fn is_active(&self) -> bool {
        matches!(self.status.as_str(), "running" | "stopping")
    }
}

#[derive(Clone, Default)]
pub struct TradingViewCollectorManager {
    inner: Arc<Mutex<HashMap<Uuid, TradingViewCollectorSnapshot>>>,
}

impl TradingViewCollectorManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn snapshot(&self, user_id: Uuid) -> TradingViewCollectorSnapshot {
        let guard = self.inner.lock().await;
        guard
            .get(&user_id)
            .cloned()
            .unwrap_or_else(TradingViewCollectorSnapshot::idle)
    }

    pub async fn restore_snapshot(&self, user_id: Uuid, snapshot: TradingViewCollectorSnapshot) {
        let mut guard = self.inner.lock().await;
        guard.insert(user_id, snapshot);
    }

    pub async fn try_start(
        &self,
        user_id: Uuid,
        config: TradingViewCollectorConfig,
    ) -> Result<TradingViewCollectorSnapshot, TradingViewCollectorSnapshot> {
        let mut guard = self.inner.lock().await;
        if let Some(existing) = guard.get(&user_id) {
            if existing.is_active() {
                return Err(existing.clone());
            }
        }

        let now = Utc::now().timestamp_millis();
        let mut snapshot = TradingViewCollectorSnapshot {
            session_id: Uuid::new_v4().to_string(),
            status: "running".to_string(),
            stop_requested: false,
            config,
            cycle_index: 0,
            feeds_started: 0,
            feeds_completed: 0,
            pages_scanned: 0,
            results_seen: 0,
            imported_count: 0,
            updated_count: 0,
            queued_compile_count: 0,
            skipped_existing_count: 0,
            duplicate_count: 0,
            ignored_count: 0,
            failed_import_count: 0,
            current_phase: "starting".to_string(),
            current_query: None,
            current_script_type: None,
            current_sort: None,
            current_page: None,
            current_url: None,
            current_item_name: None,
            current_item_kind: None,
            feed_cursors: Vec::new(),
            started_at: Some(now),
            updated_at: now,
            last_persisted_at: None,
            finished_at: None,
            last_error: None,
            recent_logs: Vec::new(),
        };
        let start_message = if snapshot.config.queue_compile_after_import {
            "Collector started in collect + verify mode."
        } else {
            "Collector started in collect-only mode."
        };
        append_log(&mut snapshot, "info", start_message);
        guard.insert(user_id, snapshot.clone());
        Ok(snapshot)
    }

    pub async fn request_stop(&self, user_id: Uuid) -> TradingViewCollectorSnapshot {
        let mut guard = self.inner.lock().await;
        let snapshot = guard
            .entry(user_id)
            .or_insert_with(TradingViewCollectorSnapshot::idle);
        if snapshot.is_active() && !snapshot.stop_requested {
            snapshot.stop_requested = true;
            snapshot.status = "stopping".to_string();
            snapshot.updated_at = Utc::now().timestamp_millis();
            append_log(snapshot, "warning", "Pause requested.");
        }
        snapshot.clone()
    }

    pub async fn should_stop(&self, user_id: Uuid, session_id: &str) -> bool {
        let guard = self.inner.lock().await;
        guard
            .get(&user_id)
            .filter(|snapshot| snapshot.session_id == session_id)
            .map(|snapshot| snapshot.stop_requested)
            .unwrap_or(true)
    }

    pub async fn update<F>(
        &self,
        user_id: Uuid,
        session_id: &str,
        apply: F,
    ) -> Option<TradingViewCollectorSnapshot>
    where
        F: FnOnce(&mut TradingViewCollectorSnapshot),
    {
        let mut guard = self.inner.lock().await;
        let snapshot = guard.get_mut(&user_id)?;
        if snapshot.session_id != session_id {
            return None;
        }
        apply(snapshot);
        snapshot.updated_at = Utc::now().timestamp_millis();
        truncate_logs(snapshot);
        Some(snapshot.clone())
    }

    pub async fn finish(
        &self,
        user_id: Uuid,
        session_id: &str,
        final_status: &str,
        message: Option<&str>,
        error: Option<String>,
    ) -> Option<TradingViewCollectorSnapshot> {
        self.update(user_id, session_id, |snapshot| {
            snapshot.status = final_status.to_string();
            snapshot.stop_requested = false;
            snapshot.finished_at = Some(Utc::now().timestamp_millis());
            if final_status != "stopped" {
                snapshot.current_phase = final_status.to_string();
                snapshot.current_query = None;
                snapshot.current_script_type = None;
                snapshot.current_sort = None;
                snapshot.current_page = None;
                snapshot.current_url = None;
            }
            snapshot.current_item_name = None;
            snapshot.current_item_kind = None;
            snapshot.last_error = error.clone();
            match (final_status, message, error.as_deref()) {
                ("failed", _, Some(value)) => append_log(snapshot, "error", value),
                ("stopped", Some(value), _) => append_log(snapshot, "warning", value),
                (_, Some(value), _) => append_log(snapshot, "info", value),
                _ => {}
            }
        })
        .await
    }

    pub async fn mark_persisted(
        &self,
        user_id: Uuid,
        session_id: &str,
        persisted_at: i64,
    ) -> Option<TradingViewCollectorSnapshot> {
        let mut guard = self.inner.lock().await;
        let snapshot = guard.get_mut(&user_id)?;
        if snapshot.session_id != session_id {
            return None;
        }
        snapshot.last_persisted_at = Some(persisted_at);
        Some(snapshot.clone())
    }
}

pub fn append_log(
    snapshot: &mut TradingViewCollectorSnapshot,
    level: &str,
    message: impl Into<String>,
) {
    snapshot.recent_logs.push(TradingViewCollectorLogEntry {
        timestamp: Utc::now().timestamp_millis(),
        level: level.to_string(),
        message: message.into(),
    });
    truncate_logs(snapshot);
}

fn truncate_logs(snapshot: &mut TradingViewCollectorSnapshot) {
    if snapshot.recent_logs.len() <= MAX_LOG_ENTRIES {
        return;
    }
    let drop_count = snapshot.recent_logs.len() - MAX_LOG_ENTRIES;
    snapshot.recent_logs.drain(0..drop_count);
}
