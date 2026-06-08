use crate::data::BarData;
use crate::performance::PerformanceResponse;
use pine_ir::{
    program::{CommissionType, QtyType, StrategySettings},
    IrProgram,
};
use pine_runtime::plots::{BarPlot, CandlePlot, FillDef, HlineDef, PlotDef};
use pine_runtime::{
    AlertConditionDef, AlertConditionState, AlertEvent, Box as DrawingBox, Label, Line, LineFill,
    LogEntry, Polyline, Syminfo, Table,
};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct BacktestRequest {
    #[serde(default)]
    pub client_run_id: Option<String>,
    pub ir_id: String,
    pub symbol: String,
    pub timeframe: String,
    #[serde(default)]
    pub range: Option<TimeRange>,
    #[serde(default)]
    pub bars: Option<Vec<BarData>>,
    #[serde(default)]
    pub bar_index_offset: Option<usize>,
    #[serde(default)]
    pub engine: Option<String>,
    #[serde(default)]
    pub inputs: Option<serde_json::Value>,
    #[serde(default)]
    pub strategy_settings: Option<StrategySettingsPatch>,
    #[serde(default)]
    pub execution_model: Option<ExecutionModel>,
    #[serde(default)]
    pub realtime: bool,
    #[serde(default)]
    pub external_data: Option<bool>,
    #[serde(default)]
    pub external_bars: Option<Vec<BacktestExternalBars>>,
    #[serde(default)]
    pub output: Option<BacktestOutputOptions>,
}

#[derive(Debug, Clone, Deserialize, Serialize, Default)]
pub struct BacktestCancelRequest {
    #[serde(default)]
    pub client_run_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct BacktestCancelResponse {
    pub canceled: usize,
}

impl BacktestRequest {
    pub(crate) fn use_external_data(&self) -> bool {
        self.external_data.unwrap_or(true)
    }

    pub(crate) fn requested_engine_or(&self, default: &str) -> String {
        normalized_engine_or(self.engine.as_deref(), default)
    }

    pub(crate) fn output_selection(&self) -> BacktestOutputSelection {
        BacktestOutputSelection::from_request(self)
    }

    pub(crate) fn apply_strategy_settings_patch(&self, program: &mut IrProgram) {
        if let Some(patch) = &self.strategy_settings {
            if let Some(settings) = program.metadata.strategy.as_mut() {
                patch.apply_to(settings);
            }
        }
    }
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct BacktestExternalBars {
    pub symbol: String,
    pub timeframe: String,
    pub bars: Vec<BarData>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct BacktestOutputOptions {
    #[serde(default)]
    pub include_alerts: bool,
    #[serde(default)]
    pub include_logs: bool,
    #[serde(default = "default_true")]
    pub include_visuals: bool,
}

impl Default for BacktestOutputOptions {
    fn default() -> Self {
        Self {
            include_alerts: false,
            include_logs: false,
            include_visuals: true,
        }
    }
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
pub(crate) struct BacktestOutputSelection {
    pub(crate) include_alerts: bool,
    pub(crate) include_logs: bool,
    pub(crate) include_visuals: bool,
}

impl BacktestOutputSelection {
    pub(crate) fn api_default() -> Self {
        Self {
            include_alerts: true,
            include_logs: false,
            include_visuals: true,
        }
    }

    pub(crate) fn from_request(req: &BacktestRequest) -> Self {
        req.output
            .as_ref()
            .map(Self::from_options)
            .unwrap_or_else(Self::api_default)
    }

    pub(crate) fn from_options(options: &BacktestOutputOptions) -> Self {
        Self {
            include_alerts: options.include_alerts,
            include_logs: options.include_logs,
            include_visuals: options.include_visuals,
        }
    }
}

fn default_true() -> bool {
    true
}

#[cfg(test)]
mod output_options_tests {
    use super::*;

    #[test]
    fn output_options_default_to_visuals_enabled() {
        let options: BacktestOutputOptions =
            serde_json::from_value(serde_json::json!({})).expect("output options should parse");

        assert!(!options.include_alerts);
        assert!(!options.include_logs);
        assert!(options.include_visuals);
    }

    #[test]
    fn output_options_can_disable_visuals() {
        let options: BacktestOutputOptions =
            serde_json::from_value(serde_json::json!({ "include_visuals": false }))
                .expect("output options should parse");

        assert!(!options.include_visuals);
    }

    #[test]
    fn output_selection_preserves_legacy_request_defaults() {
        let req = BacktestRequest {
            client_run_id: None,
            ir_id: "ir".to_string(),
            symbol: "BTCUSDT".to_string(),
            timeframe: "1".to_string(),
            range: None,
            bars: None,
            bar_index_offset: None,
            engine: None,
            inputs: None,
            strategy_settings: None,
            execution_model: None,
            realtime: false,
            external_data: None,
            external_bars: None,
            output: None,
        };

        let selection = req.output_selection();

        assert!(selection.include_alerts);
        assert!(!selection.include_logs);
        assert!(selection.include_visuals);
    }

    #[test]
    fn requested_engine_defaults_and_normalizes() {
        let mut req = BacktestRequest {
            client_run_id: None,
            ir_id: "ir".to_string(),
            symbol: "BTCUSDT".to_string(),
            timeframe: "1".to_string(),
            range: None,
            bars: None,
            bar_index_offset: None,
            engine: None,
            inputs: None,
            strategy_settings: None,
            execution_model: None,
            realtime: false,
            external_data: None,
            external_bars: None,
            output: None,
        };

        assert_eq!(req.requested_engine_or("cpu"), "cpu");

        req.engine = Some(" CUDA ".to_string());
        assert_eq!(req.requested_engine_or("cpu"), "cuda");
    }
}

#[derive(Debug, Deserialize)]
pub struct EngineCompatRequest {
    pub ir_id: String,
    #[serde(default)]
    pub engine: Option<String>,
}

impl EngineCompatRequest {
    pub(crate) fn requested_engine_or(&self, default: &str) -> String {
        normalized_engine_or(self.engine.as_deref(), default)
    }
}

fn normalized_engine_or(engine: Option<&str>, default: &str) -> String {
    engine
        .map(str::trim)
        .filter(|engine| !engine.is_empty())
        .unwrap_or(default)
        .to_ascii_lowercase()
}

#[derive(Debug, Serialize)]
pub struct EngineCompatResponse {
    pub supported: bool,
    pub engine: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TimeRange {
    pub from: i64,
    pub to: i64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ExecutionModel {
    #[serde(default)]
    pub fill: Option<String>,
    #[serde(default)]
    pub slippage_bps: Option<f64>,
    #[serde(default)]
    pub fee_bps: Option<f64>,
}

#[derive(Debug, Deserialize, Serialize, Clone, Default)]
pub struct StrategySettingsPatch {
    #[serde(default)]
    pub initial_capital: Option<f64>,
    #[serde(default)]
    pub currency: Option<String>,
    #[serde(default)]
    pub default_qty_value: Option<f64>,
    #[serde(default)]
    pub default_qty_type: Option<String>,
    #[serde(default)]
    pub commission_type: Option<String>,
    #[serde(default)]
    pub commission_value: Option<f64>,
    #[serde(default)]
    pub slippage: Option<u32>,
    #[serde(default)]
    pub pyramiding: Option<u32>,
    #[serde(default)]
    pub process_orders_on_close: Option<bool>,
    #[serde(default)]
    pub close_entries_rule: Option<String>,
    #[serde(default)]
    pub calc_on_every_tick: Option<bool>,
    #[serde(default)]
    pub calc_on_order_fills: Option<bool>,
    #[serde(default)]
    pub backtest_fill_limits_assumption: Option<f64>,
    #[serde(default)]
    pub margin_long: Option<f64>,
    #[serde(default)]
    pub margin_short: Option<f64>,
    #[serde(default)]
    pub risk_free_rate: Option<f64>,
    #[serde(default)]
    pub use_bar_magnifier: Option<bool>,
    #[serde(default)]
    pub fill_orders_on_standard_ohlc: Option<bool>,
}

impl StrategySettingsPatch {
    fn parse_qty_type(value: &str) -> Option<QtyType> {
        match value.trim().to_lowercase().as_str() {
            "contracts" | "contract" | "quantity" | "fixed" => Some(QtyType::Contracts),
            "percent" | "%" | "percent_of_equity" => Some(QtyType::PercentOfEquity),
            "cash" | "currency" => Some(QtyType::Cash),
            _ => None,
        }
    }

    fn parse_commission_type(value: &str) -> Option<CommissionType> {
        match value.trim().to_lowercase().as_str() {
            "%" | "percent" => Some(CommissionType::Percent),
            "$" | "fixed" | "cash_per_order" | "per_order" => Some(CommissionType::CashPerOrder),
            "cash_per_contract" | "per_contract" | "contract" => {
                Some(CommissionType::CashPerContract)
            }
            _ => None,
        }
    }

    pub fn apply_to(&self, settings: &mut StrategySettings) {
        if let Some(value) = self.initial_capital {
            settings.initial_capital = value;
            settings.initial_capital_explicit = true;
        }
        if let Some(value) = self.currency.as_ref() {
            let value = value.trim();
            if !value.is_empty()
                && !value.eq_ignore_ascii_case("none")
                && !value.eq_ignore_ascii_case("default")
            {
                settings.currency = value.to_string();
                settings.currency_explicit = true;
            }
        }
        if let Some(value) = self.default_qty_value {
            settings.default_qty_value = value;
        }
        if let Some(value) = self.default_qty_type.as_ref() {
            if let Some(parsed) = Self::parse_qty_type(value) {
                settings.default_qty_type = parsed;
            }
        }
        if let Some(value) = self.commission_value {
            settings.commission_value = value;
        }
        if let Some(value) = self.commission_type.as_ref() {
            if let Some(parsed) = Self::parse_commission_type(value) {
                settings.commission_type = parsed;
            }
        }
        if let Some(value) = self.slippage {
            settings.slippage = value;
        }
        if let Some(value) = self.pyramiding {
            settings.pyramiding = value;
        }
        if let Some(value) = self.process_orders_on_close {
            settings.process_orders_on_close = value;
        }
        if let Some(value) = self.close_entries_rule.as_ref() {
            let value = value.trim();
            if !value.is_empty() {
                settings.close_entries_rule = Some(value.to_string());
            }
        }
        if let Some(value) = self.calc_on_every_tick {
            settings.calc_on_every_tick = value;
        }
        if let Some(value) = self.calc_on_order_fills {
            settings.calc_on_order_fills = value;
        }
        if let Some(value) = self.backtest_fill_limits_assumption {
            settings.backtest_fill_limits_assumption = if value > 0.0 { Some(value) } else { None };
        }
        if let Some(value) = self.margin_long {
            settings.margin_long = if value > 0.0 { Some(value) } else { None };
        }
        if let Some(value) = self.margin_short {
            settings.margin_short = if value > 0.0 { Some(value) } else { None };
        }
        if let Some(value) = self.risk_free_rate {
            settings.risk_free_rate = value.is_finite().then_some(value);
        }
        if let Some(value) = self.use_bar_magnifier {
            settings.use_bar_magnifier = value;
        }
        if let Some(value) = self.fill_orders_on_standard_ohlc {
            settings.fill_orders_on_standard_ohlc = value;
        }
    }
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct BacktestResponse {
    pub run_id: String,
    pub run_hash: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result_hash: Option<String>,
    pub engine_version: String,
    pub engine_semantics_version: String,
    pub pine_version: String,
    pub ir_version: String,
    pub builtins_version: String,
    pub engine_used: String,
    pub syminfo: Syminfo,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub engine_attempted: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub engine_fallback_reason: Option<String>,
    pub metrics: Option<MetricsResponse>,
    pub trades: Vec<TradeResponse>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub open_trades: Vec<OpenTradeResponse>,
    pub equity_curve: Vec<f64>,
    pub plots: std::collections::HashMap<String, Vec<Option<f64>>>,
    #[serde(default, skip_serializing)]
    pub table_plots: std::collections::HashMap<String, Vec<Option<f64>>>,
    #[serde(default, skip_serializing)]
    pub table_plot_order: Vec<String>,
    #[serde(default, skip_serializing_if = "std::collections::HashMap::is_empty")]
    pub plot_colors: std::collections::HashMap<String, Vec<Option<u32>>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub hlines: Vec<HlineDef>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fills: Vec<FillDef>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub bgcolors: Vec<Option<u32>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub barcolors: Vec<Option<u32>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub plot_candles: Vec<CandlePlot>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub plot_bars: Vec<BarPlot>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub plot_definitions: Vec<PlotDef>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub logs: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub log_entries: Vec<LogEntry>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub lines: Vec<Line>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub labels: Vec<Label>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub boxes: Vec<DrawingBox>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tables: Vec<Table>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub polylines: Vec<Polyline>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub linefills: Vec<LineFill>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub alerts: Vec<AlertEvent>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub alert_definitions: Vec<AlertConditionDef>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub alert_conditions: Vec<AlertConditionState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub performance: Option<PerformanceResponse>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct MetricsResponse {
    pub net_profit: f64,
    pub net_profit_percent: f64,
    pub gross_profit: f64,
    pub gross_loss: f64,
    pub total_trades: usize,
    pub winning_trades: usize,
    pub losing_trades: usize,
    pub win_rate: f64,
    pub profit_factor: f64,
    pub max_drawdown: f64,
    pub max_drawdown_percent: f64,
    pub sharpe_ratio: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct TradeResponse {
    pub entry_bar: usize,
    pub entry_time: i64,
    pub entry_price: f64,
    pub entry_equity: f64,
    pub exit_bar: usize,
    pub exit_time: i64,
    pub exit_price: f64,
    pub qty: f64,
    pub direction: String,
    pub pnl: f64,
    pub commission: f64,
    pub entry_id: String,
    pub exit_id: Option<String>,
    pub entry_comment: Option<String>,
    pub exit_comment: Option<String>,
    pub max_drawdown: f64,
    pub max_drawdown_percent: f64,
    pub max_runup: f64,
    pub max_runup_percent: f64,
    pub id: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct OpenTradeResponse {
    pub entry_bar: usize,
    pub entry_time: i64,
    pub entry_price: f64,
    pub entry_equity: f64,
    pub qty: f64,
    pub direction: String,
    pub pnl: f64,
    pub commission: f64,
    pub entry_id: String,
    pub entry_comment: Option<String>,
    pub max_drawdown: f64,
    pub max_drawdown_percent: f64,
    pub max_runup: f64,
    pub max_runup_percent: f64,
    pub id: String,
}
