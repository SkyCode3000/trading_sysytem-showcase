use super::*;
use serde::{Deserialize, Serialize};

#[derive(Debug)]
pub(super) struct ManagedCollectorProcess {
    pub(super) child: Child,
    pub(super) pid: u32,
    pub(super) started_at: i64,
    pub(super) executable_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct PersistedCollectorProcess {
    pub(super) pid: u32,
    pub(super) started_at: i64,
    pub(super) executable_path: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct TradingViewCollectorServiceSnapshot {
    pub state: String,
    pub reachable: bool,
    pub launched_by_app: bool,
    pub pid: Option<u32>,
    pub started_at: Option<i64>,
    pub service_url: String,
    pub executable_path: Option<String>,
    pub last_error: Option<String>,
}
