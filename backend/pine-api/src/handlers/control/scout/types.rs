use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
pub struct StrategyScoutQuery {
    pub limit: Option<usize>,
    pub group_limit: Option<usize>,
    pub include_duplicates: Option<bool>,
    pub min_score: Option<f64>,
    pub scope: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct StrategyScoutResponse {
    pub scanned_at: i64,
    pub total_strategies: usize,
    pub scored: usize,
    pub shortlisted: usize,
    pub duplicate_families: usize,
    pub duplicate_hidden: usize,
    pub limit: usize,
    pub group_limit: usize,
    pub min_score: f64,
    pub include_duplicates: bool,
    pub groups: Vec<StrategyScoutGroup>,
    pub items: Vec<StrategyScoutCandidate>,
}

#[derive(Debug, Clone, Serialize)]
pub struct StrategyScoutGroup {
    pub family_key: String,
    pub size: usize,
    pub top_score: f64,
    pub average_score: f64,
    pub tier: String,
    pub action: String,
    pub tags: Vec<String>,
    pub representative_script_id: String,
    pub representative_script_name: String,
    pub representative_author_username: Option<String>,
    pub representative_detail_url: Option<String>,
    pub warning_count: usize,
    pub blocker_count: usize,
    pub repaint_flags: usize,
    pub security_calls: usize,
    pub sample_scripts: Vec<StrategyScoutGroupMember>,
}

#[derive(Debug, Clone, Serialize)]
pub struct StrategyScoutGroupMember {
    pub script_id: String,
    pub script_name: String,
    pub score: f64,
    pub tier: String,
    pub action: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct StrategyScoutCandidate {
    pub script_id: String,
    pub script_name: String,
    pub script_version: i32,
    pub author_username: Option<String>,
    pub detail_url: Option<String>,
    pub trading_score: f64,
    pub system_fit_score: f64,
    pub score: f64,
    pub tier: String,
    pub action: String,
    pub family_key: String,
    #[serde(skip_serializing)]
    pub(super) exact_source_hash: String,
    pub family_group_size: usize,
    pub exact_duplicate_count: usize,
    pub tags: Vec<String>,
    pub reasons: Vec<String>,
    pub warnings: Vec<String>,
    pub blockers: Vec<String>,
    pub features: StrategyScoutFeatures,
    pub source: StrategyScoutSourceSummary,
}

#[derive(Debug, Clone, Serialize)]
pub struct StrategyScoutFeatures {
    pub lines: usize,
    pub inputs: usize,
    pub entry_calls: usize,
    pub exit_calls: usize,
    pub risk_controls: usize,
    pub indicator_count: usize,
    pub security_calls: usize,
    pub repaint_flags: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct StrategyScoutSourceSummary {
    pub provider: Option<String>,
    pub likes_count: Option<i64>,
    pub comments_count: Option<i64>,
    pub views_count: Option<i64>,
    pub downloads_count: Option<i64>,
    pub engine_status: Option<String>,
    pub engine_stage: Option<String>,
    pub engine_debug_required: bool,
    pub tv_report_available: bool,
    pub tv_trades_available: bool,
    pub tv_golden_status: Option<String>,
    pub cpu_gpu_exact_parity_status: Option<String>,
    pub cpu_gpu_fast_parity_status: Option<String>,
    pub performance_status: Option<String>,
    pub cpu_runtime_ms: Option<f64>,
    pub gpu_exact_runtime_ms: Option<f64>,
    pub gpu_fast_runtime_ms: Option<f64>,
}

impl StrategyScoutCandidate {
    pub(super) fn source_likes(&self) -> i64 {
        self.source.likes_count.unwrap_or(0)
    }
}
