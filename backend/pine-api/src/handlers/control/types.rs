use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Serialize)]
pub struct StrategyControlSnapshot {
    pub script: StrategyControlScriptSummary,
    pub passport: StrategyPassportSummary,
    pub compile: StrategyControlCompileSummary,
    pub latest_optimizer_run: Option<StrategyControlOptimizerRunSummary>,
    pub latest_health: Option<StrategyControlHealthSummary>,
    pub opportunity_radar: StrategyOpportunityRadarSummary,
    pub schedules: Vec<StrategyControlScheduleSummary>,
    pub policies: Vec<StrategyControlPolicySummary>,
    pub bots: Vec<StrategyControlBotSummary>,
    pub actions: Vec<StrategyControlActionSummary>,
    pub decision: StrategyControlDecision,
    pub updated_at: i64,
}

#[derive(Debug, Deserialize)]
pub struct StrategyControlBatchStatusRequest {
    pub script_ids: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct StrategyControlBatchStatusItem {
    pub script_id: String,
    pub snapshot: Option<StrategyControlSnapshot>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct StrategyControlBatchStatusResponse {
    pub items: Vec<StrategyControlBatchStatusItem>,
}

#[derive(Debug, Deserialize)]
pub struct StrategyCertificationStartRequest {
    pub force: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct StrategyCertificationResponse {
    pub job: StrategyCertificationJobSummary,
    pub events: Vec<StrategyCertificationEventSummary>,
    pub snapshot: StrategyControlSnapshot,
    pub artifact: Option<StrategyPassportArtifactSummary>,
}

#[derive(Debug, Serialize)]
pub struct StrategyCertificationJobSummary {
    pub id: String,
    pub script_id: String,
    pub status: String,
    pub stage: String,
    pub stage_label: String,
    pub message: String,
    pub detail: Option<String>,
    pub progress: f64,
    pub stage_progress: Option<f64>,
    pub current_optimizer_run_id: Option<String>,
    pub compile_job_id: Option<String>,
    pub error: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
    pub finished_at: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct StrategyCertificationEventSummary {
    pub id: String,
    pub certification_job_id: String,
    pub event_type: String,
    pub status: String,
    pub stage: String,
    pub stage_label: String,
    pub message: String,
    pub detail: Option<String>,
    pub progress: f64,
    pub stage_progress: Option<f64>,
    pub optimizer_run_id: Option<String>,
    pub compile_job_id: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Serialize)]
pub struct StrategyPassportArtifactSummary {
    pub id: String,
    pub script_id: String,
    pub certification_job_id: Option<String>,
    pub artifact_key: String,
    pub readiness_state: String,
    pub trust_score: f64,
    pub risk_level: String,
    pub code_checksum: String,
    pub grid_hash: Option<String>,
    pub market_slots: i32,
    pub coverage_score: f64,
    pub confidence_score: Option<f64>,
    pub created_at: i64,
}

#[derive(Debug, Serialize)]
pub struct StrategyPassportArtifactListResponse {
    pub items: Vec<StrategyPassportArtifactSummary>,
}

#[derive(Debug, Serialize)]
pub struct StrategyPassportArtifactDetailResponse {
    pub artifact: StrategyPassportArtifactSummary,
    pub events: Vec<StrategyCertificationEventSummary>,
    pub evidence: Value,
    pub passport: Value,
    pub snapshot: Value,
}

#[derive(Debug, Serialize)]
pub struct StrategyPassportSummary {
    pub key: String,
    pub readiness_state: String,
    pub readiness_label: String,
    pub trust_score: f64,
    pub risk_level: String,
    pub next_action: String,
    pub next_action_label: String,
    pub reason: String,
    pub blockers: Vec<String>,
    pub warnings: Vec<String>,
    pub stages: Vec<StrategyPassportStageSummary>,
    pub metrics: StrategyPassportMetricsSummary,
    pub evidence: StrategyPassportEvidenceSummary,
}

#[derive(Debug, Serialize)]
pub struct StrategyPassportStageSummary {
    pub id: String,
    pub label: String,
    pub status: String,
    pub detail: String,
}

#[derive(Debug, Serialize)]
pub struct StrategyPassportMetricsSummary {
    pub historical_health_score: Option<f64>,
    pub forward_health_score: Option<f64>,
    pub regime_match_score: Option<f64>,
    pub drift_score: Option<f64>,
    pub exact_verified: bool,
    pub linked_bots: usize,
    pub running_bots: usize,
}

#[derive(Debug, Serialize)]
pub struct StrategyPassportEvidenceSummary {
    pub version: String,
    pub health_formula: String,
    pub artifact_key: String,
    pub code_checksum: String,
    pub script_version: i32,
    pub health_snapshot_id: Option<String>,
    pub optimizer_run_id: Option<String>,
    pub exact_run_id: Option<String>,
    pub grid_hash: Option<String>,
    pub symbols: Vec<String>,
    pub timeframes: Vec<String>,
    pub market_slots: usize,
    pub input_param_count: Option<usize>,
    pub parameter_grid: Vec<StrategyPassportGridParamSummary>,
    pub quality_signals: Vec<StrategyPassportQualitySignalSummary>,
    pub validation_windows: Vec<StrategyPassportValidationWindowSummary>,
    pub top_k: Option<usize>,
    pub execution_mode: Option<String>,
    pub confidence_score: Option<f64>,
    pub coverage_score: f64,
    pub stale: bool,
    pub stale_reasons: Vec<String>,
    pub gates: Vec<StrategyPassportEvidenceGateSummary>,
}

#[derive(Debug, Serialize)]
pub struct StrategyPassportGridParamSummary {
    pub id: String,
    pub label: String,
    pub kind: String,
    pub min: Option<f64>,
    pub max: Option<f64>,
    pub step: Option<f64>,
    pub options: Vec<String>,
    pub points: Option<usize>,
}

#[derive(Debug, Serialize)]
pub struct StrategyPassportQualitySignalSummary {
    pub id: String,
    pub label: String,
    pub status: String,
    pub score: Option<f64>,
    pub detail: String,
}

#[derive(Debug, Serialize)]
pub struct StrategyPassportValidationWindowSummary {
    pub id: String,
    pub label: String,
    pub status: String,
    pub score: Option<f64>,
    pub markets: Option<usize>,
    pub candidates: Option<usize>,
    pub min_bars: Option<usize>,
    pub max_bars: Option<usize>,
    pub confidence_score: Option<f64>,
    pub stability_score: Option<f64>,
    pub execution_score: Option<f64>,
    pub trade_p90: Option<f64>,
    pub drawdown_p90: Option<f64>,
    pub regime_label: Option<String>,
    pub detail: String,
}

#[derive(Debug, Serialize)]
pub struct StrategyPassportEvidenceGateSummary {
    pub id: String,
    pub label: String,
    pub status: String,
    pub detail: String,
}

#[derive(Debug, Serialize)]
pub struct StrategyControlScriptSummary {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub version: i32,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct StrategyControlCompileSummary {
    pub status: String,
    pub stage: String,
    pub message: Option<String>,
    pub error: Option<String>,
    pub cuda_ready: bool,
    pub cuda_fast_ready: bool,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct StrategyControlOptimizerRunSummary {
    pub id: String,
    pub name: Option<String>,
    pub trigger_source: String,
    pub schedule_id: Option<String>,
    pub status: String,
    pub request: Option<StrategyControlRequestSummary>,
    pub total_configs: Option<i64>,
    pub processed_configs: Option<i64>,
    pub progress: Option<f64>,
    pub execution_time_ms: Option<i64>,
    pub created_at: i64,
    pub started_at: Option<i64>,
    pub finished_at: Option<i64>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct StrategyControlRequestSummary {
    pub symbols: Vec<String>,
    pub timeframes: Vec<String>,
    pub execution_mode: String,
    pub sort_by: String,
    pub top_k: usize,
    pub param_count: usize,
}

#[derive(Debug, Serialize)]
pub struct StrategyControlHealthSummary {
    pub id: String,
    pub run_id: Option<String>,
    pub schedule_id: Option<String>,
    pub monitor_state: String,
    pub raw_health_state: String,
    pub health_score: f64,
    pub short_health: Option<f64>,
    pub mid_health: Option<f64>,
    pub long_health: Option<f64>,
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
    pub reasons: Vec<String>,
    pub created_at: i64,
}

#[derive(Debug, Serialize)]
pub struct StrategyOpportunityRadarSummary {
    pub enabled: bool,
    pub status: String,
    pub label: String,
    pub detail: String,
    pub best_opportunity: Option<StrategyRadarOpportunitySummary>,
    pub schedule_id: Option<String>,
    pub run_id: Option<String>,
    pub next_run_at: Option<i64>,
    pub last_run_at: Option<i64>,
    pub last_error: Option<String>,
    pub action_mode: Option<String>,
    pub start_threshold: Option<f64>,
    pub stop_threshold: Option<f64>,
    pub requires_exact_verification: bool,
    pub last_action: Option<String>,
    pub last_action_at: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct StrategyRadarOpportunitySummary {
    pub symbol: String,
    pub timeframe: String,
    pub score: f64,
    pub score_metric: String,
    pub health_score: f64,
    pub monitor_state: String,
    pub total_return_pct: f64,
    pub net_profit: f64,
    pub num_trades: usize,
    pub win_rate: f64,
    pub max_drawdown_pct: f64,
    pub sharpe_ratio: f64,
    pub profit_factor: f64,
    pub inputs: Vec<StrategyRadarOpportunityInputSummary>,
}

#[derive(Debug, Serialize)]
pub struct StrategyRadarOpportunityInputSummary {
    pub id: String,
    pub value: String,
}

#[derive(Debug, Serialize)]
pub struct StrategyControlScheduleSummary {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub next_run_at: Option<i64>,
    pub last_run_at: Option<i64>,
    pub last_error: Option<String>,
    pub is_opportunity_radar: bool,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct StrategyControlPolicySummary {
    pub id: String,
    pub schedule_id: String,
    pub bot_id: Option<String>,
    pub enabled: bool,
    pub action_mode: String,
    pub start_threshold: f64,
    pub stop_threshold: f64,
    pub max_degradation: f64,
    pub pre_start_verification: bool,
    pub min_verification_score_ratio: f64,
    pub min_verification_trades: i32,
    pub min_regime_score: Option<f64>,
    pub last_action: Option<String>,
    pub last_action_at: Option<i64>,
    pub last_error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct StrategyControlBotSummary {
    pub id: String,
    pub status: String,
    pub symbol: String,
    pub timeframe: String,
    pub mode: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct StrategyControlDecision {
    pub state: String,
    pub action: String,
    pub label: String,
    pub reason: String,
    pub blockers: Vec<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct StrategyControlActionSummary {
    pub id: String,
    pub action: String,
    pub requested_action: String,
    pub outcome: String,
    pub applied: bool,
    pub reason: String,
    pub error: Option<String>,
    pub decision_state: String,
    pub decision_action: String,
    pub bot_id: Option<String>,
    pub optimizer_run_id: Option<String>,
    pub schedule_id: Option<String>,
    pub compile_job_id: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Deserialize)]
pub struct StrategyControlActionRequest {
    pub action: Option<String>,
    pub bot_id: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct StrategyControlActionResponse {
    pub action: StrategyControlActionSummary,
    pub snapshot: StrategyControlSnapshot,
}

#[derive(Debug, Serialize)]
pub struct StrategyAutopilotDryRunStatus {
    pub enabled: bool,
    pub interval_secs: u64,
    pub cooldown_minutes: i64,
    pub candidates_count: usize,
    pub recent_actions: Vec<StrategyControlActionSummary>,
}

#[derive(Debug, Serialize)]
pub struct StrategyAutopilotDryRunScanResponse {
    pub scanned: usize,
    pub recorded: usize,
    pub skipped: usize,
    pub failed: usize,
    pub actions: Vec<StrategyControlActionSummary>,
    pub errors: Vec<String>,
}
