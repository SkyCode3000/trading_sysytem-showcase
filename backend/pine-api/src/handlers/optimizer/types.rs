//! Optimizer endpoint DTOs.

use crate::api_models::gpu::{
    GridOptimizeApiRequest, GridOptimizeApiResponse, GridResultApi, OptimizerAdaptiveDiagnostics,
    OptimizerStrategyHealthDiagnostics, RelativeTimeRange, TimeRange,
};
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
pub struct OptimizeRunRequest {
    pub name: Option<String>,
    #[serde(flatten)]
    pub request: GridOptimizeApiRequest,
}

#[derive(Debug, Deserialize)]
pub struct OptimizeRunsQuery {
    pub limit: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct OptimizeRepeatRequest {
    pub name: Option<String>,
    pub resume_from_checkpoint: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct OptimizeRunResponse {
    pub run_id: String,
    pub status: String,
    pub queued_at: i64,
}

#[derive(Debug, Serialize)]
pub struct OptimizeRunSummary {
    pub id: String,
    pub name: Option<String>,
    pub trigger_source: String,
    pub schedule_id: Option<String>,
    pub status: String,
    pub request_summary: Option<OptimizeRunRequestSummary>,
    pub result_summary: Option<OptimizeRunResultSummary>,
    pub error: Option<String>,
    pub queue_position: Option<i64>,
    pub eta_ms: Option<i64>,
    pub total_configs: Option<i64>,
    pub processed_configs: Option<i64>,
    pub progress: Option<f64>,
    pub execution_time_ms: Option<i64>,
    pub created_at: i64,
    pub queued_at: i64,
    pub started_at: Option<i64>,
    pub finished_at: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct OptimizeRunsResponse {
    pub runs: Vec<OptimizeRunSummary>,
}

#[derive(Debug, Deserialize)]
pub struct OptimizerHealthSnapshotsQuery {
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct OptimizerHealthSnapshotsResponse {
    pub snapshots: Vec<OptimizerHealthSnapshotSummary>,
}

#[derive(Debug, Serialize)]
pub struct OptimizerHealthPoliciesResponse {
    pub policies: Vec<OptimizerHealthPolicySummary>,
    pub actions: Vec<OptimizerHealthPolicyActionSummary>,
}

#[derive(Debug, Deserialize)]
pub struct UpsertOptimizerHealthPolicyRequest {
    pub schedule_id: String,
    pub bot_id: Option<String>,
    #[serde(default = "default_health_policy_enabled")]
    pub enabled: bool,
    #[serde(default = "default_health_policy_action_mode")]
    pub action_mode: String,
    pub start_threshold: Option<f64>,
    pub stop_threshold: Option<f64>,
    pub max_degradation: Option<f64>,
    pub cooldown_minutes: Option<i32>,
    #[serde(default)]
    pub close_position_on_disable: bool,
    pub min_verification_score_ratio: Option<f64>,
    pub min_verification_trades: Option<i32>,
    pub min_regime_score: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct OptimizerHealthPolicySummary {
    pub id: String,
    pub schedule_id: String,
    pub bot_id: Option<String>,
    pub enabled: bool,
    pub action_mode: String,
    pub start_threshold: f64,
    pub stop_threshold: f64,
    pub max_degradation: f64,
    pub cooldown_minutes: i32,
    pub close_position_on_disable: bool,
    pub pre_start_verification: bool,
    pub min_verification_score_ratio: f64,
    pub min_verification_trades: i32,
    pub min_regime_score: f64,
    pub last_action: Option<String>,
    pub last_action_at: Option<i64>,
    pub last_error: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct OptimizerHealthPolicyActionSummary {
    pub id: String,
    pub policy_id: String,
    pub snapshot_id: Option<String>,
    pub schedule_id: Option<String>,
    pub bot_id: Option<String>,
    pub action_mode: String,
    pub action: String,
    pub applied: bool,
    pub reason: String,
    pub error: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Serialize)]
pub struct OptimizerHealthSnapshotSummary {
    pub id: String,
    pub run_id: Option<String>,
    pub schedule_id: Option<String>,
    pub strategy_key: String,
    pub scope_key: String,
    pub script_id: Option<String>,
    pub name: Option<String>,
    pub symbols: Vec<String>,
    pub timeframes: Vec<String>,
    pub execution_mode: String,
    pub sort_by: String,
    pub top_k: i32,
    pub health_score: f64,
    pub raw_health_state: String,
    pub monitor_state: String,
    pub previous_monitor_state: Option<String>,
    pub state_changed: bool,
    pub transition_reason: Option<String>,
    pub short_health: Option<f64>,
    pub mid_health: Option<f64>,
    pub long_health: Option<f64>,
    pub weighted_window_score: Option<f64>,
    pub stability_ratio: Option<f64>,
    pub degradation_penalty: f64,
    pub fragility_penalty: f64,
    pub confidence_score: f64,
    pub performance_score: f64,
    pub stability_score: f64,
    pub execution_score: Option<f64>,
    pub regime_score: Option<f64>,
    pub regime_label: Option<String>,
    pub regime_confidence: Option<f64>,
    pub best_result: Option<GridResultApi>,
    pub health: Option<OptimizerStrategyHealthDiagnostics>,
    pub adaptive_diagnostics: Option<OptimizerAdaptiveDiagnostics>,
    pub request_summary: Option<OptimizeRunRequestSummary>,
    pub reasons: Vec<String>,
    pub created_at: i64,
}

fn default_health_policy_enabled() -> bool {
    true
}

fn default_health_policy_action_mode() -> String {
    "observe".to_string()
}

#[derive(Debug, Serialize)]
pub struct OptimizeRunDetailResponse {
    pub id: String,
    pub name: Option<String>,
    pub trigger_source: String,
    pub schedule_id: Option<String>,
    pub status: String,
    pub request: serde_json::Value,
    pub request_summary: Option<OptimizeRunRequestSummary>,
    pub result: Option<GridOptimizeApiResponse>,
    pub result_summary: Option<OptimizeRunResultSummary>,
    pub partial_results: Option<Vec<GridResultApi>>,
    pub queue_position: Option<i64>,
    pub eta_ms: Option<i64>,
    pub total_configs: Option<i64>,
    pub processed_configs: Option<i64>,
    pub progress: Option<f64>,
    pub execution_time_ms: Option<i64>,
    pub created_at: i64,
    pub queued_at: i64,
    pub started_at: Option<i64>,
    pub finished_at: Option<i64>,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct OptimizeRunRequestSummary {
    pub symbols: Vec<String>,
    pub timeframes: Vec<String>,
    pub range: Option<TimeRange>,
    pub lookback: Option<RelativeTimeRange>,
    pub execution_mode: String,
    pub sort_by: String,
    pub top_k: usize,
    pub param_count: usize,
}

#[derive(Debug, Serialize, Clone)]
pub struct OptimizeRunResultSummary {
    pub symbol: Option<String>,
    pub timeframe: Option<String>,
    pub net_profit: Option<f64>,
    pub total_return_pct: Option<f64>,
    pub win_rate: Option<f64>,
    pub max_drawdown_pct: Option<f64>,
    pub engine_attempted: Option<String>,
    pub engine_used: Option<String>,
    pub engine_fallback_reason: Option<String>,
    pub optimizer_planner_tier: Option<String>,
    pub specialized_engine: Option<String>,
}
