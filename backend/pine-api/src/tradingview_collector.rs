use std::collections::HashMap;
use std::sync::Arc;

use chrono::Utc;
use tokio::sync::Mutex;
use uuid::Uuid;

mod logs;
mod types;

pub use logs::append_log;
use logs::truncate_logs;
pub use types::{
    TradingViewCollectorConfig, TradingViewCollectorFeedCursor, TradingViewCollectorLogEntry,
    TradingViewCollectorSnapshot,
};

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
