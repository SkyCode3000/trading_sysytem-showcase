use super::*;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum OptimizerScheduleCadence {
    Interval {
        every_minutes: i64,
    },
    Daily {
        hour: u8,
        minute: u8,
    },
    Weekly {
        weekdays: Vec<u8>,
        hour: u8,
        minute: u8,
    },
}

#[derive(Debug, Deserialize)]
pub struct CreateOptimizerScheduleRequest {
    pub strategy_id: String,
    pub name: String,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
    pub timezone: String,
    pub cadence: OptimizerScheduleCadence,
    pub request: GridOptimizeApiRequest,
}

#[derive(Debug, Deserialize)]
pub struct UpdateOptimizerScheduleRequest {
    pub strategy_id: String,
    pub name: String,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
    pub timezone: String,
    pub cadence: OptimizerScheduleCadence,
    pub request: GridOptimizeApiRequest,
}

#[derive(Debug, Serialize)]
pub struct OptimizerScheduleResponse {
    pub id: String,
    pub strategy_id: String,
    pub name: String,
    pub enabled: bool,
    pub timezone: String,
    pub cadence: OptimizerScheduleCadence,
    pub request: GridOptimizeApiRequest,
    pub request_summary: OptimizerScheduleRequestSummary,
    pub next_run_at: Option<i64>,
    pub last_run_at: Option<i64>,
    pub last_error: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct OptimizerScheduleListResponse {
    pub schedules: Vec<OptimizerScheduleResponse>,
}

#[derive(Debug, Clone, Serialize)]
pub struct OptimizerScheduleRequestSummary {
    pub symbols: Vec<String>,
    pub timeframes: Vec<String>,
    pub range: Option<TimeRange>,
    pub lookback: Option<RelativeTimeRange>,
    pub execution_mode: String,
    pub sort_by: String,
    pub top_k: usize,
    pub param_count: usize,
}

fn default_enabled() -> bool {
    true
}
