//! Backtest endpoint

use axum::{
    extract::State,
    http::{header::CONTENT_TYPE, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{sync::Arc, time::Instant};
use uuid::Uuid;

use pine_runtime::interpreter::{Bar, Interpreter};
use pine_runtime::plots::{BarPlot, CandlePlot, FillDef, HlineDef, PlotDef};
use pine_runtime::{
    AlertConditionDef, AlertConditionState, AlertEvent, Box, Label, Line, LineFill, Polyline,
    Syminfo, Table,
};

use super::common::{debug_log, error_response, error_response_with_code, ErrorResponse};
use crate::compiler_cache::ENGINE_SEMANTICS_VERSION;
use crate::data::{BarData, SymbolMetadata};
use crate::error::ApiError;
use crate::performance::{
    compile_performance_response, runtime_performance_response, PerformanceResponse,
    PerformanceStageResponse,
};
use crate::runtime_provider::RuntimeDataProvider;
use crate::state::AppState;
use pine_ir::program::{CommissionType, QtyType, StrategySettings};
use pine_ir::{ErrorCode, ErrorMetadata, IrProgram};

// ============ Types ============

#[derive(Debug, Deserialize)]
pub struct BacktestRequest {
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
    pub output: Option<BacktestOutputOptions>,
}

#[derive(Debug, Deserialize, Serialize, Clone, Default)]
pub struct BacktestOutputOptions {
    #[serde(default)]
    pub include_alerts: bool,
    #[serde(default)]
    pub include_logs: bool,
}

#[derive(Debug, Deserialize)]
pub struct EngineCompatRequest {
    pub ir_id: String,
    #[serde(default)]
    pub engine: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct EngineCompatResponse {
    pub supported: bool,
    pub engine: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct TimeRange {
    pub from: i64,
    pub to: i64,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct ExecutionModel {
    #[serde(default)]
    pub fill: Option<String>,
    #[serde(default)]
    pub slippage_bps: Option<f64>,
    #[serde(default)]
    pub fee_bps: Option<f64>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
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
    pub use_bar_magnifier: Option<bool>,
    #[serde(default)]
    pub fill_orders_on_standard_ohlc: Option<bool>,
}

impl StrategySettingsPatch {
    fn parse_qty_type(value: &str) -> Option<QtyType> {
        match value.trim().to_lowercase().as_str() {
            "contracts" | "contract" | "quantity" => Some(QtyType::Contracts),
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
        }
        if let Some(value) = self.currency.as_ref() {
            if !value.is_empty() {
                settings.currency = value.clone();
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
        if let Some(value) = self.use_bar_magnifier {
            settings.use_bar_magnifier = value;
        }
        if let Some(value) = self.fill_orders_on_standard_ohlc {
            settings.fill_orders_on_standard_ohlc = value;
        }
    }
}

#[derive(Debug, Serialize, Clone)]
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
    pub equity_curve: Vec<f64>,
    pub plots: std::collections::HashMap<String, Vec<Option<f64>>>,
    #[serde(skip_serializing_if = "std::collections::HashMap::is_empty")]
    pub plot_colors: std::collections::HashMap<String, Vec<Option<u32>>>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub hlines: Vec<HlineDef>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub fills: Vec<FillDef>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub bgcolors: Vec<Option<u32>>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub barcolors: Vec<Option<u32>>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub plot_candles: Vec<CandlePlot>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub plot_bars: Vec<BarPlot>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub plot_definitions: Vec<PlotDef>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub logs: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub lines: Vec<Line>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub labels: Vec<Label>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub boxes: Vec<Box>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tables: Vec<Table>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub polylines: Vec<Polyline>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub linefills: Vec<LineFill>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub alerts: Vec<AlertEvent>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub alert_definitions: Vec<AlertConditionDef>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub alert_conditions: Vec<AlertConditionState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub performance: Option<PerformanceResponse>,
}

#[derive(Debug, Serialize, Clone)]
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

#[derive(Debug, Serialize, Clone)]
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

// ============ Helpers ============

const DEFAULT_EXCHANGE_PREFIX: &str = "BINANCE";

fn split_symbol_parts(raw: &str) -> (String, String) {
    let mut trimmed = raw.trim();
    if trimmed.is_empty() {
        return (DEFAULT_EXCHANGE_PREFIX.to_string(), String::new());
    }
    for ch in ['#', '$', '^', '~', '@'] {
        if let Some(idx) = trimmed.find(ch) {
            trimmed = &trimmed[..idx];
            break;
        }
    }
    if let Some((exchange, symbol)) = trimmed.split_once(':') {
        let exchange = exchange.trim();
        let symbol = symbol.trim();
        let normalized_exchange = if exchange.is_empty() {
            DEFAULT_EXCHANGE_PREFIX.to_string()
        } else {
            exchange.to_string()
        };
        return (normalized_exchange, symbol.to_string());
    }
    (DEFAULT_EXCHANGE_PREFIX.to_string(), trimmed.to_string())
}

pub fn build_syminfo(symbol: &str, timeframe: &str, metadata: Option<&SymbolMetadata>) -> Syminfo {
    let (exchange, symbol) = split_symbol_parts(symbol);
    let basecurrency = metadata.and_then(|meta| meta.basecurrency.clone());
    let currency = metadata.and_then(|meta| meta.currency.clone());
    let timezone = metadata.and_then(|meta| meta.timezone.clone());
    let description = match (&basecurrency, &currency) {
        (Some(base), Some(quote)) => Some(format!("{base} / {quote}")),
        (Some(base), None) => Some(base.clone()),
        _ => None,
    };

    Syminfo {
        prefix: Some(exchange.clone()),
        description,
        ticker: Some(symbol.to_string()),
        root: basecurrency.clone(),
        tickerid: Some(format!("{exchange}:{symbol}")),
        currency,
        basecurrency,
        symbol_type: Some("crypto".to_string()),
        volumetype: Some("base".to_string()),
        timezone,
        mintick: metadata.and_then(|meta| meta.mintick),
        pricescale: metadata.and_then(|meta| meta.pricescale),
        minmove: metadata.and_then(|meta| meta.minmove),
        pointvalue: None,
        period: Some(timeframe.to_string()),
        ..Syminfo::default()
    }
}

fn round_to_mintick(value: f64, mintick: Option<f64>) -> f64 {
    if let Some(step) = mintick {
        if step.is_finite() && step > 0.0 && value.is_finite() {
            let rounded = (value / step).round() * step;
            return if rounded.abs() < 1e-12 { 0.0 } else { rounded };
        }
    }
    value
}

fn trade_notional(entry_price: f64, qty: f64) -> f64 {
    entry_price.abs() * qty.abs()
}

fn trade_percent_of_notional(amount: f64, entry_price: f64, qty: f64) -> f64 {
    let notional = trade_notional(entry_price, qty);
    if notional > 1e-12 {
        (amount / notional) * 100.0
    } else {
        0.0
    }
}

pub fn json_to_ir_value(
    param_type: pine_ir::program::InputType,
    value: &serde_json::Value,
) -> Option<pine_ir::IrValue> {
    let parse_color_string = |raw: &str| {
        let normalized = raw.trim().trim_start_matches('#');
        if normalized.len() != 6 || !normalized.chars().all(|ch| ch.is_ascii_hexdigit()) {
            return None;
        }
        i64::from_str_radix(normalized, 16)
            .ok()
            .map(pine_ir::IrValue::int)
    };

    match param_type {
        pine_ir::program::InputType::Int => value.as_i64().map(pine_ir::IrValue::int),
        pine_ir::program::InputType::Float => value.as_f64().map(pine_ir::IrValue::float),
        pine_ir::program::InputType::Bool => value.as_bool().map(pine_ir::IrValue::bool),
        pine_ir::program::InputType::Color => value
            .as_i64()
            .map(pine_ir::IrValue::int)
            .or_else(|| value.as_str().and_then(parse_color_string)),
        pine_ir::program::InputType::String
        | pine_ir::program::InputType::Enum
        | pine_ir::program::InputType::Source
        | pine_ir::program::InputType::Session => value
            .as_str()
            .map(|s| pine_ir::IrValue::string(s.to_string())),
        pine_ir::program::InputType::Time => {
            value.as_i64().map(pine_ir::IrValue::int).or_else(|| {
                value
                    .as_str()
                    .and_then(|s| s.trim().parse::<i64>().ok().map(pine_ir::IrValue::int))
            })
        }
    }
}

fn canonical_json(value: &serde_json::Value) -> String {
    match value {
        serde_json::Value::Object(map) => {
            let mut keys: Vec<_> = map.keys().collect();
            keys.sort();
            let mut out = String::from("{");
            for (i, key) in keys.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push('"');
                out.push_str(key);
                out.push('"');
                out.push(':');
                out.push_str(&canonical_json(&map[*key]));
            }
            out.push('}');
            out
        }
        serde_json::Value::Array(arr) => {
            let mut out = String::from("[");
            for (i, item) in arr.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push_str(&canonical_json(item));
            }
            out.push(']');
            out
        }
        serde_json::Value::Number(number) => canonical_number(number),
        _ => value.to_string(),
    }
}

fn canonical_number(number: &serde_json::Number) -> String {
    if let Some(value) = number.as_i64() {
        return value.to_string();
    }
    if let Some(value) = number.as_u64() {
        return value.to_string();
    }
    if let Some(value) = number.as_f64() {
        let rounded = (value * 1e6).round() / 1e6;
        let normalized = if rounded.abs() < 1e-12 { 0.0 } else { rounded };
        let mut rendered = format!("{normalized:.6}");
        while rendered.contains('.') && rendered.ends_with('0') {
            rendered.pop();
        }
        if rendered.ends_with('.') {
            rendered.pop();
        }
        if rendered.is_empty() {
            return "0".to_string();
        }
        return rendered;
    }
    number.to_string()
}

pub(crate) fn build_run_hash(
    req: &BacktestRequest,
    program: &IrProgram,
    requested_engine: &str,
) -> String {
    let mut hasher = Sha256::new();
    hasher.update(&req.ir_id);
    hasher.update(format!("{:?}", program.pine_version).as_bytes());
    hasher.update(program.ir_version.as_bytes());
    hasher.update(program.builtins_version.as_bytes());
    hasher.update(ENGINE_SEMANTICS_VERSION.as_bytes());
    hasher.update(requested_engine.as_bytes());
    hasher.update(&req.symbol);
    hasher.update(&req.timeframe);
    if let Some(ref range) = req.range {
        hasher.update(range.from.to_le_bytes());
        hasher.update(range.to.to_le_bytes());
    }
    if let Some(ref bars) = req.bars {
        hasher.update((bars.len() as u64).to_le_bytes());
        if let Some(first) = bars.first() {
            hasher.update(first.time.to_le_bytes());
        }
        if let Some(last) = bars.last() {
            hasher.update(last.time.to_le_bytes());
        }
    }
    if let Some(inputs) = &req.inputs {
        hasher.update(canonical_json(inputs).as_bytes());
    }
    if let Some(settings) = &req.strategy_settings {
        if let Ok(value) = serde_json::to_value(settings) {
            hasher.update(canonical_json(&value).as_bytes());
        }
    }
    if let Some(exec) = &req.execution_model {
        if let Ok(value) = serde_json::to_value(exec) {
            hasher.update(canonical_json(&value).as_bytes());
        }
    }
    if let Some(output) = &req.output {
        if let Ok(value) = serde_json::to_value(output) {
            hasher.update(canonical_json(&value).as_bytes());
        }
    }
    if let Some(offset) = req.bar_index_offset {
        hasher.update(offset.to_le_bytes());
    }
    hasher.update(if req.realtime {
        b"realtime".as_slice()
    } else {
        b"historical".as_slice()
    });
    hex::encode(hasher.finalize())
}

fn hash_serialized<T: Serialize>(hasher: &mut Sha256, value: &T) {
    match serde_json::to_value(value) {
        Ok(json) => hasher.update(canonical_json(&json).as_bytes()),
        Err(_) => hasher.update(b"<serde-error>"),
    }
}

fn build_result_hash(
    metrics: Option<&MetricsResponse>,
    trades: &[TradeResponse],
    equity_curve: &[f64],
    plots: &std::collections::HashMap<String, Vec<Option<f64>>>,
    plot_colors: &std::collections::HashMap<String, Vec<Option<u32>>>,
    plot_definitions: &[PlotDef],
) -> String {
    let mut hasher = Sha256::new();
    hash_serialized(&mut hasher, &metrics);
    hash_serialized(&mut hasher, &trades);
    hash_serialized(&mut hasher, &equity_curve);
    hash_serialized(&mut hasher, &plots);
    hash_serialized(&mut hasher, &plot_colors);
    hash_serialized(&mut hasher, &plot_definitions);
    hex::encode(hasher.finalize())
}

#[cfg(test)]
mod run_hash_tests {
    use super::{build_run_hash, BacktestRequest, ExecutionModel, TimeRange};
    use pine_ir::program::{IrProgram, PineVersion};

    fn sample_program() -> IrProgram {
        let mut program = IrProgram::new(PineVersion::V5);
        program.ir_version = "test-ir".to_string();
        program.builtins_version = "test-builtins".to_string();
        program
    }

    fn sample_request() -> BacktestRequest {
        BacktestRequest {
            ir_id: "ir-1".to_string(),
            symbol: "BTCUSDT".to_string(),
            timeframe: "5".to_string(),
            range: Some(TimeRange { from: 1, to: 2 }),
            bars: None,
            bar_index_offset: None,
            engine: Some("cpu".to_string()),
            inputs: None,
            strategy_settings: None,
            execution_model: None,
            realtime: false,
            output: None,
        }
    }

    #[test]
    fn run_hash_changes_when_execution_model_changes() {
        let program = sample_program();
        let base = sample_request();
        let with_fee = BacktestRequest {
            execution_model: Some(ExecutionModel {
                fill: None,
                slippage_bps: None,
                fee_bps: Some(1.0),
            }),
            ..sample_request()
        };

        let base_hash = build_run_hash(&base, &program, "cpu");
        let fee_hash = build_run_hash(&with_fee, &program, "cpu");

        assert_ne!(base_hash, fee_hash);
    }
}

fn backtest_cache_key(run_hash: &str) -> String {
    format!("backtest:{}", run_hash)
}

fn elapsed_stage(name: &str, started_at: Instant) -> PerformanceStageResponse {
    PerformanceStageResponse {
        name: name.to_string(),
        duration_ms: started_at.elapsed().as_secs_f64() * 1000.0,
    }
}

fn cache_backtest_response(state: AppState, run_hash: String, response: BacktestResponse) {
    tokio::spawn(async move {
        let ttl_secs = state.cache_config().backtest_ttl_secs;
        if ttl_secs == 0 {
            return;
        }
        match serde_json::to_value(&response) {
            Ok(value) => {
                state
                    .cache()
                    .set_json(&backtest_cache_key(&run_hash), &value, ttl_secs)
                    .await;
            }
            Err(err) => debug_log(&format!("Backtest cache serialize skipped: {}", err)),
        }
    });
}

pub(crate) async fn execute_backtest_response(
    state: &AppState,
    req: &BacktestRequest,
    mut program: IrProgram,
    include_alerts: bool,
    include_logs: bool,
    run_id: String,
    run_hash: String,
) -> Result<BacktestResponse, ApiError> {
    if let Some(patch) = &req.strategy_settings {
        if let Some(settings) = program.metadata.strategy.as_mut() {
            patch.apply_to(settings);
        }
    }

    let mut api_stages = Vec::new();
    let requested_engine = req.engine.as_deref().unwrap_or("cpu").to_lowercase();

    let stage_started = Instant::now();
    let ohlcv_limit = if req.range.is_some() {
        None
    } else {
        Some(1000)
    };
    let mut bars = if let Some(custom) = req.bars.as_ref() {
        custom
            .iter()
            .map(|b| Bar {
                time: b.time,
                open: b.open,
                high: b.high,
                low: b.low,
                close: b.close,
                close_time: None,
                volume: b.volume,
            })
            .collect::<Vec<_>>()
    } else {
        state
            .data_provider()
            .get_ohlcv(
                &req.symbol,
                &req.timeframe,
                req.range.as_ref().map(|r| r.from),
                req.range.as_ref().map(|r| r.to),
                ohlcv_limit,
            )
            .await
            .map_err(ApiError::from)?
    };
    api_stages.push(elapsed_stage("bars_load", stage_started));

    let stage_started = Instant::now();
    if !bars.is_empty() {
        bars.sort_by_key(|bar| bar.time);
    }
    api_stages.push(elapsed_stage("bars_sort", stage_started));

    let engine_used = "cpu".to_string();
    let mut engine_attempted = None;
    let mut engine_fallback_reason = None;
    let stage_started = Instant::now();
    let metadata = state
        .data_provider()
        .get_symbol_metadata(&req.symbol)
        .await
        .ok();
    let inferred = SymbolMetadata::infer_from_bars(&bars);
    let merged_metadata = match (metadata, inferred) {
        (Some(mut meta), Some(inferred)) => {
            meta.merge_missing(inferred);
            Some(meta)
        }
        (Some(meta), None) => Some(meta),
        (None, Some(inferred)) => Some(inferred),
        (None, None) => None,
    };
    let syminfo = build_syminfo(&req.symbol, &req.timeframe, merged_metadata.as_ref());
    let mintick = syminfo.resolve_mintick();
    api_stages.push(elapsed_stage("metadata", stage_started));

    if requested_engine == "gpu" || requested_engine == "cuda" || requested_engine == "auto" {
        engine_attempted = Some("cuda".to_string());
        if !pine_gpu::is_gpu_available() {
            engine_fallback_reason = Some("CUDA device not available".to_string());
        } else if req.realtime {
            engine_fallback_reason =
                Some("CUDA runtime currently supports historical backtest mode only".to_string());
        } else {
            let runtime_provider =
                Arc::new(RuntimeDataProvider::new(state.data_provider().clone()));
            let cuda_context = pine_gpu::CudaRuntimeContext {
                syminfo: Some(syminfo.clone()),
                deterministic_numeric: true,
                is_realtime: false,
                is_confirmed: true,
                is_new_bar: true,
                timenow_ms: None,
                ask: None,
                bid: None,
                data_provider: Some(runtime_provider),
            };
            let gpu_program = program.clone();
            let gpu_bars = bars.clone();
            let gpu_inputs = req.inputs.clone();
            let gpu_result = tokio::task::spawn_blocking(move || {
                pine_gpu::run_backtest_with_context(
                    &gpu_program,
                    &gpu_bars,
                    gpu_inputs.as_ref(),
                    Some(&cuda_context),
                )
            })
            .await
            .map_err(|e| ApiError::internal(e.to_string()))?;
            match gpu_result {
                Ok(cuda_result) => {
                    let metrics = cuda_result.metrics.map(|m| MetricsResponse {
                        net_profit: m.net_profit,
                        net_profit_percent: m.net_profit_percent,
                        gross_profit: m.gross_profit,
                        gross_loss: m.gross_loss,
                        total_trades: m.total_trades,
                        winning_trades: m.winning_trades,
                        losing_trades: m.losing_trades,
                        win_rate: m.win_rate,
                        profit_factor: m.profit_factor,
                        max_drawdown: m.max_drawdown,
                        max_drawdown_percent: m.max_drawdown_percent,
                        sharpe_ratio: m.sharpe_ratio,
                    });
                    let trades = cuda_result
                        .trades
                        .into_iter()
                        .map(|t| TradeResponse {
                            entry_bar: t.entry_bar,
                            entry_time: t.entry_time,
                            entry_price: round_to_mintick(t.entry_price, mintick),
                            entry_equity: t.entry_equity,
                            exit_bar: t.exit_bar,
                            exit_time: t.exit_time,
                            exit_price: round_to_mintick(t.exit_price, mintick),
                            qty: t.qty,
                            direction: format!("{:?}", t.direction),
                            pnl: t.pnl,
                            commission: t.commission,
                            entry_id: t.entry_id.clone(),
                            exit_id: t.exit_id.clone(),
                            entry_comment: t.entry_comment.clone(),
                            exit_comment: t.exit_comment.clone(),
                            max_drawdown: t.max_drawdown,
                            max_drawdown_percent: trade_percent_of_notional(
                                t.max_drawdown,
                                t.entry_price,
                                t.qty,
                            ),
                            max_runup: t.max_runup,
                            max_runup_percent: trade_percent_of_notional(
                                t.max_runup,
                                t.entry_price,
                                t.qty,
                            ),
                            id: t.entry_id,
                        })
                        .collect::<Vec<_>>();
                    let result_hash = None;
                    let stage_started = Instant::now();
                    let compile_perf = state.get_compile_perf(&req.ir_id).await;
                    api_stages.push(elapsed_stage("compile_perf_lookup", stage_started));
                    let performance = Some(PerformanceResponse {
                        compile: compile_perf
                            .as_ref()
                            .map(|perf| compile_performance_response(perf, false)),
                        runtime: Some(runtime_performance_response(
                            &cuda_result.performance,
                            Some(cuda_result.performance.bars_out),
                            api_stages.clone(),
                        )),
                    });

                    return Ok(BacktestResponse {
                        run_id,
                        run_hash,
                        result_hash,
                        engine_version: env!("CARGO_PKG_VERSION").to_string(),
                        engine_semantics_version: ENGINE_SEMANTICS_VERSION.to_string(),
                        pine_version: format!("{:?}", program.pine_version),
                        ir_version: program.ir_version,
                        builtins_version: program.builtins_version,
                        engine_used: "cuda".to_string(),
                        syminfo,
                        engine_attempted,
                        engine_fallback_reason: None,
                        metrics,
                        trades,
                        equity_curve: cuda_result.equity_curve,
                        plots: cuda_result.plots,
                        plot_colors: cuda_result.plot_colors,
                        hlines: Vec::new(),
                        fills: Vec::new(),
                        bgcolors: Vec::new(),
                        barcolors: Vec::new(),
                        plot_candles: Vec::new(),
                        plot_bars: Vec::new(),
                        plot_definitions: cuda_result.plot_definitions,
                        logs: Vec::new(),
                        lines: Vec::new(),
                        labels: Vec::new(),
                        boxes: Vec::new(),
                        tables: Vec::new(),
                        polylines: Vec::new(),
                        linefills: Vec::new(),
                        alerts: Vec::new(),
                        alert_definitions: Vec::new(),
                        alert_conditions: Vec::new(),
                        performance,
                    });
                }
                Err(err) => {
                    engine_fallback_reason = Some(err.to_string());
                }
            }
        }
    }

    let pine_version = format!("{:?}", program.pine_version);
    let ir_version = program.ir_version.clone();
    let builtins_version = program.builtins_version.clone();
    let input_values = req
        .inputs
        .as_ref()
        .and_then(|v| v.as_object())
        .map(|inputs| {
            program
                .inputs
                .iter()
                .filter_map(|input| {
                    inputs.get(&input.id).and_then(|val| {
                        json_to_ir_value(input.param_type, val)
                            .map(|ir_val| (input.id.clone(), ir_val))
                    })
                })
                .collect::<Vec<_>>()
        });

    let stage_started = Instant::now();
    let mut interpreter = Interpreter::new(program);
    api_stages.push(elapsed_stage("interpreter_new", stage_started));

    let stage_started = Instant::now();
    interpreter.set_data_provider(Arc::new(RuntimeDataProvider::new(
        state.data_provider().clone(),
    )));
    api_stages.push(elapsed_stage("interpreter_provider", stage_started));

    let stage_started = Instant::now();
    interpreter.set_syminfo(syminfo.clone());
    if let Some(offset) = req.bar_index_offset {
        interpreter.set_bar_index_offset(offset);
    }
    interpreter.set_logs_enabled(include_logs);
    api_stages.push(elapsed_stage("interpreter_syminfo", stage_started));

    let stage_started = Instant::now();
    if let Some(input_values) = input_values {
        for (input_id, ir_val) in input_values {
            interpreter.set_input(&input_id, ir_val);
        }
    }

    if let Some(exec) = &req.execution_model {
        if let Some(state) = interpreter.strategy_state_mut() {
            if let Some(slippage_bps) = exec.slippage_bps {
                state.slippage = slippage_bps / 10000.0;
            }
            if let Some(fee_bps) = exec.fee_bps {
                state.commission_type = pine_ir::program::CommissionType::Percent;
                state.commission = fee_bps / 100.0;
            }
        }
    }
    api_stages.push(elapsed_stage("input_and_exec_config", stage_started));

    let stage_started = Instant::now();
    let is_realtime = req.realtime;
    let result = tokio::task::block_in_place(|| {
        if is_realtime {
            interpreter.run_realtime(&bars)
        } else {
            interpreter.run(&bars)
        }
    })
    .map_err(ApiError::from)?;
    api_stages.push(elapsed_stage("interpreter_run", stage_started));

    let stage_started = Instant::now();
    let compile_perf = state.get_compile_perf(&req.ir_id).await;
    api_stages.push(elapsed_stage("compile_perf_lookup", stage_started));
    let metrics = result.metrics.map(|m| MetricsResponse {
        net_profit: m.net_profit,
        net_profit_percent: m.net_profit_percent,
        gross_profit: m.gross_profit,
        gross_loss: m.gross_loss,
        total_trades: m.total_trades,
        winning_trades: m.winning_trades,
        losing_trades: m.losing_trades,
        win_rate: m.win_rate,
        profit_factor: m.profit_factor,
        max_drawdown: m.max_drawdown,
        max_drawdown_percent: m.max_drawdown_percent,
        sharpe_ratio: m.sharpe_ratio,
    });
    let trades = result
        .trades
        .into_iter()
        .map(|t| TradeResponse {
            entry_bar: t.entry_bar,
            entry_time: t.entry_time,
            entry_price: round_to_mintick(t.entry_price, mintick),
            entry_equity: t.entry_equity,
            exit_bar: t.exit_bar,
            exit_time: t.exit_time,
            exit_price: round_to_mintick(t.exit_price, mintick),
            qty: t.qty,
            direction: format!("{:?}", t.direction),
            pnl: t.pnl,
            commission: t.commission,
            entry_id: t.entry_id.clone(),
            exit_id: t.exit_id.clone(),
            entry_comment: t.entry_comment.clone(),
            exit_comment: t.exit_comment.clone(),
            max_drawdown: t.max_drawdown,
            max_drawdown_percent: trade_percent_of_notional(t.max_drawdown, t.entry_price, t.qty),
            max_runup: t.max_runup,
            max_runup_percent: trade_percent_of_notional(t.max_runup, t.entry_price, t.qty),
            id: t.entry_id.clone(),
        })
        .collect::<Vec<_>>();
    let result_hash = None;
    api_stages.push(elapsed_stage("result_projection", stage_started));

    let performance = Some(PerformanceResponse {
        compile: compile_perf
            .as_ref()
            .map(|perf| compile_performance_response(perf, false)),
        runtime: Some(runtime_performance_response(
            &result.performance,
            Some(result.performance.bars_out),
            api_stages,
        )),
    });

    Ok(BacktestResponse {
        run_id,
        run_hash,
        result_hash,
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        engine_semantics_version: ENGINE_SEMANTICS_VERSION.to_string(),
        pine_version,
        ir_version,
        builtins_version,
        engine_used,
        syminfo,
        engine_attempted,
        engine_fallback_reason,
        metrics,
        trades,
        equity_curve: result.equity_curve,
        plots: result.plots,
        plot_colors: result.plot_colors,
        hlines: result.hlines,
        fills: result.fills,
        bgcolors: result.bgcolors,
        barcolors: result.barcolors,
        plot_candles: result.plot_candles,
        plot_bars: result.plot_bars,
        plot_definitions: result.plot_definitions,
        logs: if include_logs {
            result.logs
        } else {
            Vec::new()
        },
        lines: result.lines,
        labels: result.labels,
        boxes: result.boxes,
        tables: result.tables,
        polylines: result.polylines,
        linefills: result.linefills,
        alerts: if include_alerts {
            result.alerts
        } else {
            Vec::new()
        },
        alert_definitions: if include_alerts {
            result.alert_definitions
        } else {
            Vec::new()
        },
        alert_conditions: if include_alerts {
            result.alert_conditions
        } else {
            Vec::new()
        },
        performance,
    })
}

// ============ Handlers ============

/// Run backtest
pub async fn backtest(
    State(state): State<AppState>,
    Json(req): Json<BacktestRequest>,
) -> Result<Response, (StatusCode, Json<ErrorResponse>)> {
    debug_log("=== BACKTEST REQUEST ===");
    debug_log(&format!("IR ID: {}", req.ir_id));
    debug_log(&format!(
        "Symbol: {}, Timeframe: {}",
        req.symbol, req.timeframe
    ));
    let include_alerts = req
        .output
        .as_ref()
        .map(|options| options.include_alerts)
        .unwrap_or(true);
    let include_logs = req
        .output
        .as_ref()
        .map(|options| options.include_logs)
        .unwrap_or(false);

    let mut api_stages = Vec::new();

    let stage_started = Instant::now();
    let mut program = state.get_ir(&req.ir_id).await.ok_or_else(|| {
        debug_log("ERROR: IR not found in cache!");
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("IR with id {} not found. Compile first.", req.ir_id),
            ErrorMetadata::default(),
        )
    })?;
    api_stages.push(elapsed_stage("ir_load", stage_started));

    debug_log(&format!(
        "Program loaded: {} instructions",
        program.instructions.len()
    ));

    if let Some(patch) = &req.strategy_settings {
        if let Some(settings) = program.metadata.strategy.as_mut() {
            patch.apply_to(settings);
        }
    }

    let stage_started = Instant::now();
    let requested_engine = req.engine.as_deref().unwrap_or("cpu").to_lowercase();
    let run_id = Uuid::new_v4().to_string();
    let run_hash = build_run_hash(&req, &program, &requested_engine);
    api_stages.push(elapsed_stage("request_prep", stage_started));
    let backtest_cache_ttl = state.cache_config().backtest_ttl_secs;
    let stage_started = Instant::now();
    if !req.realtime && backtest_cache_ttl > 0 {
        if let Some(mut cached) = state
            .cache()
            .get_json::<serde_json::Value>(&backtest_cache_key(&run_hash), backtest_cache_ttl)
            .await
        {
            if let Some(obj) = cached.as_object_mut() {
                obj.insert(
                    "run_id".to_string(),
                    serde_json::Value::String(run_id.clone()),
                );
            }
            debug_log("Backtest cache hit");
            return Ok(([(CONTENT_TYPE, "application/json")], Json(cached)).into_response());
        }
    }
    api_stages.push(elapsed_stage("cache_lookup", stage_started));

    let response = execute_backtest_response(
        &state,
        &req,
        program,
        include_alerts,
        include_logs,
        run_id,
        run_hash,
    )
    .await
    .map_err(error_response)?;
    cache_backtest_response(state.clone(), response.run_hash.clone(), response.clone());
    Ok(Json(response).into_response())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    #[test]
    fn test_json_to_ir_value_accepts_hex_colors() {
        let value = serde_json::json!("#336699");
        let parsed = json_to_ir_value(pine_ir::program::InputType::Color, &value);

        assert_eq!(parsed, Some(pine_ir::IrValue::int(0x336699)));
    }

    #[test]
    fn test_json_to_ir_value_accepts_numeric_time_inputs() {
        let value = serde_json::json!(1700000000000i64);
        let parsed = json_to_ir_value(pine_ir::program::InputType::Time, &value);

        assert_eq!(parsed, Some(pine_ir::IrValue::int(1700000000000)));
    }

    #[test]
    fn test_build_result_hash_is_stable_for_equivalent_maps() {
        let metrics = Some(MetricsResponse {
            net_profit: 1.0,
            net_profit_percent: 0.1,
            gross_profit: 2.0,
            gross_loss: -1.0,
            total_trades: 1,
            winning_trades: 1,
            losing_trades: 0,
            win_rate: 100.0,
            profit_factor: f64::INFINITY,
            max_drawdown: 0.0,
            max_drawdown_percent: 0.0,
            sharpe_ratio: 0.0,
        });
        let trades = vec![TradeResponse {
            entry_bar: 0,
            entry_time: 1,
            entry_price: 10.0,
            entry_equity: 10_000.0,
            exit_bar: 1,
            exit_time: 2,
            exit_price: 11.0,
            qty: 1.0,
            direction: "Long".to_string(),
            pnl: 1.0,
            commission: 0.0,
            entry_id: "Long".to_string(),
            exit_id: Some("Close".to_string()),
            entry_comment: Some("Long".to_string()),
            exit_comment: Some("Close".to_string()),
            max_drawdown: 0.0,
            max_drawdown_percent: 0.0,
            max_runup: 1.0,
            max_runup_percent: 10.0,
            id: "Long".to_string(),
        }];
        let equity = vec![10_000.0, 10_001.0];
        let mut plots_a = HashMap::new();
        plots_a.insert("B".to_string(), vec![Some(2.0), None]);
        plots_a.insert("A".to_string(), vec![Some(1.0), Some(1.5)]);
        let mut plots_b = HashMap::new();
        plots_b.insert("A".to_string(), vec![Some(1.0), Some(1.5)]);
        plots_b.insert("B".to_string(), vec![Some(2.0), None]);

        let mut colors_a = HashMap::new();
        colors_a.insert("B".to_string(), vec![Some(0xFF00FF00), None]);
        colors_a.insert("A".to_string(), vec![None, Some(0xFFFF0000)]);
        let mut colors_b = HashMap::new();
        colors_b.insert("A".to_string(), vec![None, Some(0xFFFF0000)]);
        colors_b.insert("B".to_string(), vec![Some(0xFF00FF00), None]);

        let plot_defs = vec![PlotDef {
            id: "plot_0".to_string(),
            title: "A".to_string(),
            plot_type: pine_runtime::plots::PlotType::Line,
            color: Some(0xFFFF0000),
            linewidth: 1,
            style: pine_runtime::plots::PlotStyle::Solid,
            trackprice: false,
            histbase: None,
            offset: 0,
            join: None,
            editable: None,
            show_last: None,
            display: None,
            format: None,
            precision: None,
            force_overlay: None,
            style_code: None,
        }];

        let hash_a = build_result_hash(
            metrics.as_ref(),
            &trades,
            &equity,
            &plots_a,
            &colors_a,
            &plot_defs,
        );
        let hash_b = build_result_hash(
            metrics.as_ref(),
            &trades,
            &equity,
            &plots_b,
            &colors_b,
            &plot_defs,
        );
        assert_eq!(hash_a, hash_b);
    }
}

/// Check whether a given IR can run on a selected engine
pub async fn engine_compat(
    State(state): State<AppState>,
    Json(req): Json<EngineCompatRequest>,
) -> Result<Json<EngineCompatResponse>, (StatusCode, Json<ErrorResponse>)> {
    let program = state.get_ir(&req.ir_id).await.ok_or_else(|| {
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("IR with id {} not found. Compile first.", req.ir_id),
            ErrorMetadata::default(),
        )
    })?;

    let engine = req.engine.as_deref().unwrap_or("cuda").to_lowercase();
    if engine == "cpu" {
        return Ok(Json(EngineCompatResponse {
            supported: true,
            engine,
            reason: None,
        }));
    }

    if !pine_gpu::is_gpu_available() {
        return Ok(Json(EngineCompatResponse {
            supported: false,
            engine,
            reason: Some("GPU adapter not available".to_string()),
        }));
    }

    match pine_gpu::check_cuda_backtest_support(&program, None) {
        Ok(_) => Ok(Json(EngineCompatResponse {
            supported: true,
            engine,
            reason: None,
        })),
        Err(err) => Ok(Json(EngineCompatResponse {
            supported: false,
            engine,
            reason: Some(err.to_string()),
        })),
    }
}
