//! Optimizer endpoint DTOs.

use super::*;
use crate::handlers::gpu::{
    GridOptimizeApiRequest, GridOptimizeApiResponse, GridResultApi, RelativeTimeRange, TimeRange,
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

#[derive(Debug, Serialize, Clone)]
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
