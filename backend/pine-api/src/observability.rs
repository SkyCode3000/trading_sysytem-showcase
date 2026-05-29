use std::collections::VecDeque;
use std::sync::{
    atomic::{AtomicU64, AtomicUsize, Ordering},
    Arc, RwLock,
};

use chrono::{DateTime, Utc};
use once_cell::sync::OnceCell;
use serde::Serialize;
use serde_json::Value;
use tokio::sync::broadcast;

use crate::config::{clamp_observability_history_limit, ObservabilityConfig};

static GLOBAL_OBSERVABILITY: OnceCell<ObservabilityService> = OnceCell::new();

#[derive(Debug, Clone, Serialize)]
pub struct ServerLogEntry {
    pub id: u64,
    pub timestamp: DateTime<Utc>,
    pub level: String,
    pub target: String,
    pub message: String,
    pub fields: Value,
    pub file: Option<String>,
    pub line: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SqlQueryEntry {
    pub id: u64,
    pub timestamp: DateTime<Utc>,
    pub level: String,
    pub target: String,
    pub operation: String,
    pub statement: String,
    pub summary: Option<String>,
    pub duration_ms: Option<f64>,
    pub rows_affected: Option<u64>,
    pub rows_returned: Option<u64>,
    pub success: bool,
    pub error: Option<String>,
    pub fields: Value,
}

#[derive(Debug, Clone, Serialize)]
pub struct ServerLogSnapshot {
    pub limit: usize,
    pub entries: Vec<ServerLogEntry>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SqlQuerySnapshot {
    pub limit: usize,
    pub entries: Vec<SqlQueryEntry>,
}

#[derive(Clone)]
pub struct ObservabilityService {
    inner: Arc<ObservabilityInner>,
}

struct ObservabilityInner {
    next_log_id: AtomicU64,
    next_sql_id: AtomicU64,
    server_logs: RwLock<VecDeque<ServerLogEntry>>,
    sql_queries: RwLock<VecDeque<SqlQueryEntry>>,
    server_log_limit: AtomicUsize,
    sql_query_limit: AtomicUsize,
    server_log_tx: broadcast::Sender<ServerLogEntry>,
    sql_query_tx: broadcast::Sender<SqlQueryEntry>,
}

impl ObservabilityService {
    pub fn new(config: &ObservabilityConfig) -> Self {
        let server_log_limit = clamp_observability_history_limit(config.server_log_history_limit);
        let sql_query_limit = clamp_observability_history_limit(config.sql_query_history_limit);
        let (server_log_tx, _server_log_rx) = broadcast::channel(2_048);
        let (sql_query_tx, _sql_query_rx) = broadcast::channel(2_048);

        Self {
            inner: Arc::new(ObservabilityInner {
                next_log_id: AtomicU64::new(1),
                next_sql_id: AtomicU64::new(1),
                server_logs: RwLock::new(VecDeque::with_capacity(server_log_limit)),
                sql_queries: RwLock::new(VecDeque::with_capacity(sql_query_limit)),
                server_log_limit: AtomicUsize::new(server_log_limit),
                sql_query_limit: AtomicUsize::new(sql_query_limit),
                server_log_tx,
                sql_query_tx,
            }),
        }
    }

    pub fn record_server_log(
        &self,
        level: impl Into<String>,
        target: impl Into<String>,
        message: impl Into<String>,
        fields: Value,
        file: Option<&str>,
        line: Option<u32>,
    ) {
        let entry = ServerLogEntry {
            id: self.inner.next_log_id.fetch_add(1, Ordering::Relaxed),
            timestamp: Utc::now(),
            level: level.into(),
            target: target.into(),
            message: message.into(),
            fields,
            file: file.map(str::to_string),
            line,
        };
        push_bounded(
            &self.inner.server_logs,
            self.inner.server_log_limit.load(Ordering::Relaxed),
            entry.clone(),
        );
        let _ = self.inner.server_log_tx.send(entry);
    }

    pub fn record_sql_query(&self, mut entry: SqlQueryEntry) {
        entry.id = self.inner.next_sql_id.fetch_add(1, Ordering::Relaxed);
        entry.timestamp = Utc::now();
        push_bounded(
            &self.inner.sql_queries,
            self.inner.sql_query_limit.load(Ordering::Relaxed),
            entry.clone(),
        );
        let _ = self.inner.sql_query_tx.send(entry);
    }

    pub fn server_logs_snapshot(&self) -> ServerLogSnapshot {
        let entries = self
            .inner
            .server_logs
            .read()
            .map(|entries| entries.iter().cloned().collect())
            .unwrap_or_default();
        ServerLogSnapshot {
            limit: self.inner.server_log_limit.load(Ordering::Relaxed),
            entries,
        }
    }

    pub fn sql_queries_snapshot(&self) -> SqlQuerySnapshot {
        let entries = self
            .inner
            .sql_queries
            .read()
            .map(|entries| entries.iter().cloned().collect())
            .unwrap_or_default();
        SqlQuerySnapshot {
            limit: self.inner.sql_query_limit.load(Ordering::Relaxed),
            entries,
        }
    }

    pub fn subscribe_server_logs(&self) -> broadcast::Receiver<ServerLogEntry> {
        self.inner.server_log_tx.subscribe()
    }

    pub fn subscribe_sql_queries(&self) -> broadcast::Receiver<SqlQueryEntry> {
        self.inner.sql_query_tx.subscribe()
    }

    pub fn set_server_log_limit(&self, limit: usize) {
        let limit = clamp_observability_history_limit(limit);
        self.inner.server_log_limit.store(limit, Ordering::Relaxed);
        trim_to_limit(&self.inner.server_logs, limit);
    }

    pub fn set_sql_query_limit(&self, limit: usize) {
        let limit = clamp_observability_history_limit(limit);
        self.inner.sql_query_limit.store(limit, Ordering::Relaxed);
        trim_to_limit(&self.inner.sql_queries, limit);
    }
}

pub fn global_or_init(config: &ObservabilityConfig) -> ObservabilityService {
    GLOBAL_OBSERVABILITY
        .get_or_init(|| ObservabilityService::new(config))
        .clone()
}

pub fn global() -> Option<ObservabilityService> {
    GLOBAL_OBSERVABILITY.get().cloned()
}

fn push_bounded<T: Clone>(buffer: &RwLock<VecDeque<T>>, limit: usize, entry: T) {
    let limit = clamp_observability_history_limit(limit);
    let Ok(mut entries) = buffer.write() else {
        return;
    };
    while entries.len() >= limit {
        entries.pop_front();
    }
    entries.push_back(entry);
}

fn trim_to_limit<T>(buffer: &RwLock<VecDeque<T>>, limit: usize) {
    let limit = clamp_observability_history_limit(limit);
    let Ok(mut entries) = buffer.write() else {
        return;
    };
    while entries.len() > limit {
        entries.pop_front();
    }
}

pub fn operation_from_statement(statement: &str) -> String {
    let trimmed = statement.trim_start();
    let trimmed = trimmed.strip_prefix("--").unwrap_or(trimmed).trim_start();
    trimmed
        .split(|ch: char| ch.is_whitespace() || ch == '(')
        .next()
        .filter(|value| !value.is_empty())
        .map(|value| value.to_ascii_uppercase())
        .unwrap_or_else(|| "SQL".to_string())
}
