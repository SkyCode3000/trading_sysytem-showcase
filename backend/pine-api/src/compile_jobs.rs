use std::collections::HashMap;
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StrategyCompileArtifact {
    pub id: String,
    pub label: String,
    pub kind: String,
    pub file_name: String,
    pub download_url: String,
    pub size_bytes: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kernel_flavor: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub entry_point: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub register_count: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_threads_per_block: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub variable_count: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hist_depth: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hist_slot_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ta_state_doubles: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub metric_count: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StrategyCompileStatus {
    pub job_id: String,
    pub strategy_id: String,
    pub strategy_name: String,
    pub version: i32,
    pub status: String,
    pub stage: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub progress: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ir_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ir_hash: Option<String>,
    pub cuda_ready: bool,
    pub cuda_fast_ready: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cuda_supported: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cuda_reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cuda_fast_reason: Option<String>,
    pub artifacts: Vec<StrategyCompileArtifact>,
    pub created_at: i64,
    pub updated_at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub started_at: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub finished_at: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Clone, Default)]
pub struct StrategyCompileJobs {
    inner: Arc<RwLock<HashMap<Uuid, StrategyCompileStatus>>>,
}

impl StrategyCompileJobs {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn get(&self, strategy_id: Uuid) -> Option<StrategyCompileStatus> {
        self.inner.read().await.get(&strategy_id).cloned()
    }

    pub async fn replace(&self, strategy_id: Uuid, status: StrategyCompileStatus) {
        self.inner.write().await.insert(strategy_id, status);
    }

    pub async fn replace_if_current(
        &self,
        strategy_id: Uuid,
        job_id: &str,
        status: StrategyCompileStatus,
    ) -> bool {
        let mut guard = self.inner.write().await;
        match guard.get(&strategy_id) {
            Some(current) if current.job_id == job_id => {
                guard.insert(strategy_id, status);
                true
            }
            _ => false,
        }
    }
}
