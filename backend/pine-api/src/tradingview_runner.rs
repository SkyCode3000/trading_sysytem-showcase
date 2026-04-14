use std::collections::HashMap;
use std::sync::Arc;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use tokio::sync::{watch, Mutex};
use uuid::Uuid;

const MAX_LOG_ENTRIES: usize = 64;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TradingViewRunArtifact {
    pub kind: String,
    pub file_name: String,
    pub path: String,
    pub download_url: String,
    pub content_type: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TradingViewRunLogEntry {
    pub timestamp: i64,
    pub level: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct TradingViewRunSnapshot {
    pub session_id: String,
    pub status: String,
    pub stop_requested: bool,
    pub script_id: Option<String>,
    pub script_name: Option<String>,
    pub script_kind: Option<String>,
    pub symbol: String,
    pub timeframe: String,
    pub stage: String,
    pub require_auth: bool,
    pub allow_login: bool,
    pub headless: bool,
    pub output_dir: Option<String>,
    pub report_path: Option<String>,
    pub local_report_path: Option<String>,
    pub local_table_data_csv_path: Option<String>,
    pub bars_json_path: Option<String>,
    pub logs_csv_path: Option<String>,
    pub trades_xlsx_path: Option<String>,
    pub table_data_csv_path: Option<String>,
    pub screenshot_path: Option<String>,
    pub golden_screenshot_path: Option<String>,
    pub local_screenshot_path: Option<String>,
    pub artifacts: Vec<TradingViewRunArtifact>,
    pub started_at: Option<i64>,
    pub updated_at: i64,
    pub finished_at: Option<i64>,
    pub exit_code: Option<i32>,
    pub last_error: Option<String>,
    pub recent_logs: Vec<TradingViewRunLogEntry>,
}

impl Default for TradingViewRunSnapshot {
    fn default() -> Self {
        Self::idle()
    }
}

impl TradingViewRunSnapshot {
    pub fn idle() -> Self {
        let now = Utc::now().timestamp_millis();
        Self {
            session_id: Uuid::new_v4().to_string(),
            status: "idle".to_string(),
            stop_requested: false,
            script_id: None,
            script_name: None,
            script_kind: None,
            symbol: "BINANCE:SOLUSDT".to_string(),
            timeframe: "1w".to_string(),
            stage: "idle".to_string(),
            require_auth: true,
            allow_login: false,
            headless: true,
            output_dir: None,
            report_path: None,
            local_report_path: None,
            local_table_data_csv_path: None,
            bars_json_path: None,
            logs_csv_path: None,
            trades_xlsx_path: None,
            table_data_csv_path: None,
            screenshot_path: None,
            golden_screenshot_path: None,
            local_screenshot_path: None,
            artifacts: Vec::new(),
            started_at: None,
            updated_at: now,
            finished_at: None,
            exit_code: None,
            last_error: None,
            recent_logs: Vec::new(),
        }
    }

    pub fn is_active(&self) -> bool {
        matches!(self.status.as_str(), "running" | "stopping")
    }
}

#[derive(Debug, Clone)]
pub struct TradingViewRunStartConfig {
    pub script_id: String,
    pub script_name: String,
    pub script_kind: String,
    pub symbol: String,
    pub timeframe: String,
    pub require_auth: bool,
    pub allow_login: bool,
    pub headless: bool,
}

struct TradingViewRunState {
    snapshot: TradingViewRunSnapshot,
    stop_tx: Option<watch::Sender<bool>>,
    exclusive: bool,
}

#[derive(Clone, Default)]
pub struct TradingViewRunManager {
    inner: Arc<Mutex<HashMap<Uuid, HashMap<String, TradingViewRunState>>>>,
}

impl TradingViewRunManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn snapshot(&self, user_id: Uuid) -> TradingViewRunSnapshot {
        let guard = self.inner.lock().await;
        guard
            .get(&user_id)
            .and_then(visible_run_state)
            .map(|state| state.snapshot.clone())
            .unwrap_or_else(TradingViewRunSnapshot::idle)
    }

    pub async fn snapshot_session(
        &self,
        user_id: Uuid,
        session_id: &str,
    ) -> Option<TradingViewRunSnapshot> {
        let guard = self.inner.lock().await;
        guard
            .get(&user_id)
            .and_then(|runs| runs.get(session_id))
            .map(|state| state.snapshot.clone())
    }

    pub async fn try_start(
        &self,
        user_id: Uuid,
        config: TradingViewRunStartConfig,
    ) -> Result<(TradingViewRunSnapshot, watch::Receiver<bool>), TradingViewRunSnapshot> {
        let mut guard = self.inner.lock().await;
        let runs = guard.entry(user_id).or_default();
        if let Some(existing) = active_exclusive_state(runs) {
            return Err(existing.snapshot.clone());
        }

        let (stop_tx, stop_rx) = watch::channel(false);
        let mut snapshot = running_snapshot(config);
        append_run_log(&mut snapshot, "info", "TradingView run queued.");

        runs.insert(
            snapshot.session_id.clone(),
            TradingViewRunState {
                snapshot: snapshot.clone(),
                stop_tx: Some(stop_tx),
                exclusive: true,
            },
        );
        Ok((snapshot, stop_rx))
    }

    pub async fn start_nonexclusive(
        &self,
        user_id: Uuid,
        config: TradingViewRunStartConfig,
        queued_message: impl Into<String>,
    ) -> TradingViewRunSnapshot {
        let mut guard = self.inner.lock().await;
        let runs = guard.entry(user_id).or_default();
        let mut snapshot = running_snapshot(config);
        append_run_log(&mut snapshot, "info", queued_message);
        runs.insert(
            snapshot.session_id.clone(),
            TradingViewRunState {
                snapshot: snapshot.clone(),
                stop_tx: None,
                exclusive: false,
            },
        );
        snapshot
    }

    pub async fn is_visible_session(&self, user_id: Uuid, session_id: &str) -> bool {
        let guard = self.inner.lock().await;
        guard
            .get(&user_id)
            .and_then(visible_run_state)
            .is_some_and(|state| state.snapshot.session_id == session_id)
    }

    pub async fn request_stop(&self, user_id: Uuid) -> TradingViewRunSnapshot {
        let mut guard = self.inner.lock().await;
        let Some(runs) = guard.get_mut(&user_id) else {
            return TradingViewRunSnapshot::idle();
        };
        let Some(state) = stop_target_state_mut(runs) else {
            return visible_run_state(runs)
                .map(|state| state.snapshot.clone())
                .unwrap_or_else(TradingViewRunSnapshot::idle);
        };
        if state.snapshot.is_active() && !state.snapshot.stop_requested {
            state.snapshot.stop_requested = true;
            state.snapshot.status = "stopping".to_string();
            state.snapshot.updated_at = Utc::now().timestamp_millis();
            append_run_log(&mut state.snapshot, "warning", "Stop requested.");
            if let Some(stop_tx) = &state.stop_tx {
                let _ = stop_tx.send(true);
            }
        }
        state.snapshot.clone()
    }

    pub async fn request_stop_session(
        &self,
        user_id: Uuid,
        session_id: &str,
    ) -> Option<TradingViewRunSnapshot> {
        let mut guard = self.inner.lock().await;
        let state = guard.get_mut(&user_id)?.get_mut(session_id)?;
        if state.snapshot.is_active() && !state.snapshot.stop_requested {
            state.snapshot.stop_requested = true;
            state.snapshot.status = "stopping".to_string();
            state.snapshot.updated_at = Utc::now().timestamp_millis();
            append_run_log(&mut state.snapshot, "warning", "Stop requested.");
            if let Some(stop_tx) = &state.stop_tx {
                let _ = stop_tx.send(true);
            }
        }
        Some(state.snapshot.clone())
    }

    pub async fn update<F>(
        &self,
        user_id: Uuid,
        session_id: &str,
        apply: F,
    ) -> Option<TradingViewRunSnapshot>
    where
        F: FnOnce(&mut TradingViewRunSnapshot),
    {
        let mut guard = self.inner.lock().await;
        let state = guard.get_mut(&user_id)?.get_mut(session_id)?;
        apply(&mut state.snapshot);
        state.snapshot.updated_at = Utc::now().timestamp_millis();
        truncate_run_logs(&mut state.snapshot);
        Some(state.snapshot.clone())
    }

    pub async fn finish(
        &self,
        user_id: Uuid,
        session_id: &str,
        final_status: &str,
        message: Option<&str>,
        error: Option<String>,
    ) -> Option<TradingViewRunSnapshot> {
        let mut guard = self.inner.lock().await;
        let state = guard.get_mut(&user_id)?.get_mut(session_id)?;
        state.snapshot.status = final_status.to_string();
        state.snapshot.stop_requested = false;
        state.snapshot.finished_at = Some(Utc::now().timestamp_millis());
        state.snapshot.stage = final_status.to_string();
        state.snapshot.last_error = error.clone();
        state.stop_tx = None;
        match (final_status, message, error.as_deref()) {
            ("failed", _, Some(value)) => append_run_log(&mut state.snapshot, "error", value),
            ("stopped", Some(value), _) => append_run_log(&mut state.snapshot, "warning", value),
            (_, Some(value), _) => append_run_log(&mut state.snapshot, "info", value),
            _ => {}
        }
        truncate_run_logs(&mut state.snapshot);
        Some(state.snapshot.clone())
    }
}

fn running_snapshot(config: TradingViewRunStartConfig) -> TradingViewRunSnapshot {
    let now = Utc::now().timestamp_millis();
    TradingViewRunSnapshot {
        session_id: Uuid::new_v4().to_string(),
        status: "running".to_string(),
        stop_requested: false,
        script_id: Some(config.script_id),
        script_name: Some(config.script_name),
        script_kind: Some(config.script_kind),
        symbol: config.symbol,
        timeframe: config.timeframe,
        stage: "queued".to_string(),
        require_auth: config.require_auth,
        allow_login: config.allow_login,
        headless: config.headless,
        output_dir: None,
        report_path: None,
        local_report_path: None,
        local_table_data_csv_path: None,
        bars_json_path: None,
        logs_csv_path: None,
        trades_xlsx_path: None,
        table_data_csv_path: None,
        screenshot_path: None,
        golden_screenshot_path: None,
        local_screenshot_path: None,
        artifacts: Vec::new(),
        started_at: Some(now),
        updated_at: now,
        finished_at: None,
        exit_code: None,
        last_error: None,
        recent_logs: Vec::new(),
    }
}

fn visible_run_state(runs: &HashMap<String, TradingViewRunState>) -> Option<&TradingViewRunState> {
    runs.values()
        .filter(|state| state.exclusive && state.snapshot.is_active())
        .max_by_key(|state| state.snapshot.updated_at)
        .or_else(|| {
            runs.values()
                .filter(|state| state.snapshot.is_active())
                .max_by_key(|state| state.snapshot.updated_at)
        })
        .or_else(|| runs.values().max_by_key(|state| state.snapshot.updated_at))
}

fn active_exclusive_state(
    runs: &HashMap<String, TradingViewRunState>,
) -> Option<&TradingViewRunState> {
    runs.values()
        .filter(|state| state.exclusive && state.snapshot.is_active())
        .max_by_key(|state| state.snapshot.updated_at)
}

fn stop_target_state_mut(
    runs: &mut HashMap<String, TradingViewRunState>,
) -> Option<&mut TradingViewRunState> {
    let target_session_id = runs
        .values()
        .filter(|state| state.exclusive && state.snapshot.is_active())
        .max_by_key(|state| state.snapshot.updated_at)
        .or_else(|| {
            runs.values()
                .filter(|state| state.snapshot.is_active())
                .max_by_key(|state| state.snapshot.updated_at)
        })
        .map(|state| state.snapshot.session_id.clone())?;
    runs.get_mut(&target_session_id)
}

pub fn append_run_log(
    snapshot: &mut TradingViewRunSnapshot,
    level: &str,
    message: impl Into<String>,
) {
    snapshot.recent_logs.push(TradingViewRunLogEntry {
        timestamp: Utc::now().timestamp_millis(),
        level: level.to_string(),
        message: message.into(),
    });
    truncate_run_logs(snapshot);
}

fn truncate_run_logs(snapshot: &mut TradingViewRunSnapshot) {
    if snapshot.recent_logs.len() <= MAX_LOG_ENTRIES {
        return;
    }
    let drop_count = snapshot.recent_logs.len() - MAX_LOG_ENTRIES;
    snapshot.recent_logs.drain(0..drop_count);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn start_config(script_name: &str) -> TradingViewRunStartConfig {
        TradingViewRunStartConfig {
            script_id: Uuid::new_v4().to_string(),
            script_name: script_name.to_string(),
            script_kind: "strategy".to_string(),
            symbol: "BINANCE:SOLUSDT".to_string(),
            timeframe: "1w".to_string(),
            require_auth: true,
            allow_login: false,
            headless: true,
        }
    }

    #[tokio::test]
    async fn nonexclusive_replay_does_not_block_exclusive_capture() {
        let manager = TradingViewRunManager::new();
        let owner_id = Uuid::new_v4();

        let replay = manager
            .start_nonexclusive(owner_id, start_config("replay"), "replay queued")
            .await;
        let (capture, _stop_rx) = manager
            .try_start(owner_id, start_config("capture"))
            .await
            .expect("exclusive capture should start while replay is running");

        assert_ne!(replay.session_id, capture.session_id);
        assert_eq!(
            manager.snapshot(owner_id).await.session_id,
            capture.session_id
        );
    }

    #[tokio::test]
    async fn active_exclusive_capture_blocks_only_another_exclusive_capture() {
        let manager = TradingViewRunManager::new();
        let owner_id = Uuid::new_v4();

        let (capture, _stop_rx) = manager
            .try_start(owner_id, start_config("capture"))
            .await
            .expect("first exclusive capture should start");
        let replay = manager
            .start_nonexclusive(owner_id, start_config("replay"), "replay queued")
            .await;

        let err = match manager
            .try_start(owner_id, start_config("second capture"))
            .await
        {
            Ok(_) => panic!("second exclusive capture should still be blocked"),
            Err(snapshot) => snapshot,
        };
        assert_eq!(err.session_id, capture.session_id);
        assert_eq!(
            manager
                .snapshot_session(owner_id, &replay.session_id)
                .await
                .expect("replay snapshot should remain addressable")
                .session_id,
            replay.session_id
        );
    }
}
