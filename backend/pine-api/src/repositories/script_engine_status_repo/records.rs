use super::*;

#[derive(Debug, Clone)]
pub struct ScriptEngineStatusUpsertRequest {
    pub script_id: Uuid,
    pub last_job_id: Option<String>,
    pub last_version: Option<i32>,
    pub last_status: String,
    pub last_stage: Option<String>,
    pub last_message: Option<String>,
    pub last_error: Option<String>,
    pub last_ir_id: Option<String>,
    pub last_ir_hash: Option<String>,
    pub last_started_at: Option<DateTime<Utc>>,
    pub last_finished_at: Option<DateTime<Utc>>,
    pub last_status_updated_at: DateTime<Utc>,
    pub last_success_at: Option<DateTime<Utc>>,
    pub last_failure_at: Option<DateTime<Utc>>,
    pub last_failure_stage: Option<String>,
    pub last_failure_error: Option<String>,
    pub failure_count_delta: i64,
    pub engine_debug_required: bool,
}

#[derive(Debug, Clone)]
pub struct RestartCompileCandidate {
    pub script_id: Uuid,
    pub owner_id: Uuid,
}

#[derive(Debug, Clone)]
pub struct StrategyEngineDebugDimensionsUpsertRequest {
    pub script_id: Uuid,
    pub tv_parity_status: Option<String>,
    pub tv_parity_summary: Option<String>,
    pub tv_parity_message: Option<String>,
    pub tv_parity_target: Option<String>,
    pub tv_parity_checked_at: Option<DateTime<Utc>>,
    pub tv_parity_metrics: Option<Value>,
    pub xlsx_parity_status: Option<String>,
    pub xlsx_parity_summary: Option<String>,
    pub xlsx_parity_message: Option<String>,
    pub xlsx_parity_target: Option<String>,
    pub xlsx_parity_checked_at: Option<DateTime<Utc>>,
    pub xlsx_parity_metrics: Option<Value>,
    pub logs_parity_status: Option<String>,
    pub logs_parity_summary: Option<String>,
    pub logs_parity_message: Option<String>,
    pub logs_parity_target: Option<String>,
    pub logs_parity_checked_at: Option<DateTime<Utc>>,
    pub logs_parity_metrics: Option<Value>,
    pub cpu_gpu_parity_status: Option<String>,
    pub cpu_gpu_parity_summary: Option<String>,
    pub cpu_gpu_parity_message: Option<String>,
    pub cpu_gpu_parity_checked_at: Option<DateTime<Utc>>,
    pub cpu_gpu_parity_metrics: Option<Value>,
    pub cpu_gpu_exact_parity_status: Option<String>,
    pub cpu_gpu_exact_parity_summary: Option<String>,
    pub cpu_gpu_exact_parity_message: Option<String>,
    pub cpu_gpu_exact_parity_checked_at: Option<DateTime<Utc>>,
    pub cpu_gpu_exact_parity_metrics: Option<Value>,
    pub cpu_gpu_fast_parity_status: Option<String>,
    pub cpu_gpu_fast_parity_summary: Option<String>,
    pub cpu_gpu_fast_parity_message: Option<String>,
    pub cpu_gpu_fast_parity_checked_at: Option<DateTime<Utc>>,
    pub cpu_gpu_fast_parity_metrics: Option<Value>,
    pub performance_status: Option<String>,
    pub performance_summary: Option<String>,
    pub performance_message: Option<String>,
    pub performance_target: Option<String>,
    pub performance_checked_at: Option<DateTime<Utc>>,
    pub cpu_runtime_ms: Option<f64>,
    pub gpu_exact_runtime_ms: Option<f64>,
    pub gpu_fast_runtime_ms: Option<f64>,
    pub engine_debug_required: bool,
}

#[derive(Debug, Clone)]
pub struct StrategyEngineTableParityUpsertRequest {
    pub script_id: Uuid,
    pub table_parity_status: Option<String>,
    pub table_parity_summary: Option<String>,
    pub table_parity_message: Option<String>,
    pub table_parity_target: Option<String>,
    pub table_parity_checked_at: Option<DateTime<Utc>>,
    pub table_parity_metrics: Option<Value>,
    pub last_tv_run_local_table_data_path: Option<String>,
    pub engine_debug_required: bool,
}

#[derive(Debug, Clone)]
pub struct StrategyEngineDebugArtifactsUpsertRequest {
    pub script_id: Uuid,
    pub tv_golden_status: Option<String>,
    pub tv_golden_reason: Option<String>,
    pub tv_golden_runtime_message_code: Option<String>,
    pub tv_golden_runtime_message: Option<String>,
    pub tv_golden_checked_at: Option<DateTime<Utc>>,
    pub last_tv_run_session_id: Option<String>,
    pub last_tv_run_report_path: Option<String>,
    pub last_tv_run_local_report_path: Option<String>,
    pub last_tv_run_bars_path: Option<String>,
    pub last_tv_run_logs_path: Option<String>,
    pub last_tv_run_trades_path: Option<String>,
    pub last_tv_run_table_data_path: Option<String>,
    pub last_tv_run_local_table_data_path: Option<String>,
    pub last_tv_run_golden_screenshot_path: Option<String>,
    pub last_tv_run_local_screenshot_path: Option<String>,
}
