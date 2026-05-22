use super::*;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RealtimeStartRequest {
    pub ir_id: String,
    pub symbol: String,
    pub timeframe: String,
    #[serde(default)]
    pub range: Option<TimeRange>,
    #[serde(default)]
    pub history: Option<Vec<BarData>>,
    #[serde(default)]
    pub history_limit: Option<u32>,
    #[serde(default)]
    pub inputs: Option<serde_json::Value>,
    #[serde(default)]
    pub execution_model: Option<ExecutionModel>,
    #[serde(default)]
    pub strategy_settings: Option<StrategySettingsPatch>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RealtimeUpdateRequest {
    pub session_id: String,
    pub bar: BarData,
    pub is_new_bar: bool,
    pub is_confirmed: bool,
    #[serde(default)]
    pub bid: Option<f64>,
    #[serde(default)]
    pub ask: Option<f64>,
    #[serde(default)]
    pub chart_left_visible_bar_time: Option<i64>,
    #[serde(default)]
    pub chart_right_visible_bar_time: Option<i64>,
    #[serde(default)]
    pub include_snapshot: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RealtimeTickRequest {
    pub session_id: String,
    pub time: i64,
    pub price: f64,
    #[serde(default)]
    pub volume: Option<f64>,
    #[serde(default)]
    pub bid: Option<f64>,
    #[serde(default)]
    pub ask: Option<f64>,
    #[serde(default)]
    pub is_confirmed: Option<bool>,
    #[serde(default)]
    pub chart_left_visible_bar_time: Option<i64>,
    #[serde(default)]
    pub chart_right_visible_bar_time: Option<i64>,
    #[serde(default)]
    pub include_snapshot: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RealtimeStopRequest {
    pub session_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RealtimeHistoryRequest {
    pub session_id: String,
    #[serde(default)]
    pub start_time: Option<i64>,
    #[serde(default)]
    pub end_time: Option<i64>,
    #[serde(default)]
    pub limit: Option<u32>,
    #[serde(default)]
    pub history: Option<Vec<BarData>>,
}

#[derive(Debug, Serialize)]
pub struct RealtimeStartResponse {
    pub session_id: String,
    pub engine_version: String,
    pub engine_semantics_version: String,
    pub pine_version: String,
    pub ir_version: String,
    pub builtins_version: String,
    pub history_bars: usize,
    pub snapshot: RealtimeSnapshot,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub performance: Option<PerformanceResponse>,
}

#[derive(Debug, Serialize)]
pub struct RealtimeUpdateResponse {
    pub session_id: String,
    pub delta: RealtimeDelta,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub snapshot: Option<RealtimeSnapshot>,
}

#[derive(Debug, Serialize)]
pub struct RealtimeStopResponse {
    pub removed: bool,
}

#[derive(Debug, Serialize)]
pub struct RealtimeHistoryResponse {
    pub session_id: String,
    pub history_bars: usize,
    pub snapshot: RealtimeSnapshot,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub bars: Vec<BarData>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub performance: Option<PerformanceResponse>,
}

#[derive(Debug, Serialize, Clone)]
pub struct IndexedValue<T> {
    pub index: usize,
    pub value: Option<T>,
}

#[derive(Debug, Serialize, Clone)]
pub struct ObjectDelta<T> {
    pub added: Vec<T>,
    pub updated: Vec<T>,
    pub removed: Vec<i64>,
}

#[derive(Debug, Serialize, Clone)]
pub struct CandleDelta {
    pub id: String,
    pub index: usize,
    pub open: Option<f64>,
    pub high: Option<f64>,
    pub low: Option<f64>,
    pub close: Option<f64>,
    pub color: Option<u32>,
    pub wickcolor: Option<u32>,
    pub bordercolor: Option<u32>,
}

#[derive(Debug, Serialize, Clone)]
pub struct BarDelta {
    pub id: String,
    pub index: usize,
    pub open: Option<f64>,
    pub high: Option<f64>,
    pub low: Option<f64>,
    pub close: Option<f64>,
    pub color: Option<u32>,
}

#[derive(Debug, Serialize, Clone)]
pub struct RealtimeDelta {
    pub bar_index: usize,
    pub bar_time: Option<i64>,
    pub plots: HashMap<String, Vec<IndexedValue<f64>>>,
    pub bgcolors: Vec<IndexedValue<u32>>,
    pub barcolors: Vec<IndexedValue<u32>>,
    pub equity_curve: Vec<IndexedValue<f64>>,
    pub plot_candles: Vec<CandleDelta>,
    pub plot_bars: Vec<BarDelta>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hlines: Option<Vec<HlineDef>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fills: Option<Vec<FillDef>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub plot_definitions: Option<Vec<PlotDef>>,
    pub lines: ObjectDelta<Line>,
    pub labels: ObjectDelta<Label>,
    pub boxes: ObjectDelta<Box>,
    pub tables: ObjectDelta<Table>,
    pub polylines: ObjectDelta<Polyline>,
    pub linefills: ObjectDelta<LineFill>,
    pub alerts: Vec<AlertEvent>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub alert_definitions: Option<Vec<AlertConditionDef>>,
    pub alert_conditions: Vec<AlertConditionState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub strategy_state: Option<pine_runtime::strategy::StrategyState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub metrics: Option<pine_runtime::strategy::StrategyMetrics>,
}
