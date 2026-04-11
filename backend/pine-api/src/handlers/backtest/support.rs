use std::time::Instant;

use pine_ir::IrProgram;
use pine_runtime::Syminfo;
use sha2::{Digest, Sha256};

use super::types::{BacktestRequest, BacktestResponse};
use crate::compiler_cache::ENGINE_SEMANTICS_VERSION;
use crate::data::SymbolMetadata;
use crate::handlers::common::debug_log;
use crate::performance::PerformanceStageResponse;
use crate::state::AppState;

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

pub(super) fn round_to_mintick(value: f64, mintick: Option<f64>) -> f64 {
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

pub(super) fn trade_percent_of_notional(amount: f64, entry_price: f64, qty: f64) -> f64 {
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

#[cfg(test)]
fn hash_serialized<T: serde::Serialize>(hasher: &mut Sha256, value: &T) {
    match serde_json::to_value(value) {
        Ok(json) => hasher.update(canonical_json(&json).as_bytes()),
        Err(_) => hasher.update(b"<serde-error>"),
    }
}

#[cfg(test)]
fn build_result_hash(
    metrics: Option<&super::types::MetricsResponse>,
    trades: &[super::types::TradeResponse],
    equity_curve: &[f64],
    plots: &std::collections::HashMap<String, Vec<Option<f64>>>,
    plot_colors: &std::collections::HashMap<String, Vec<Option<u32>>>,
    plot_definitions: &[pine_runtime::plots::PlotDef],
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

pub(super) fn backtest_cache_key(run_hash: &str) -> String {
    format!("backtest:{}", run_hash)
}

pub(super) fn elapsed_stage(name: &str, started_at: Instant) -> PerformanceStageResponse {
    PerformanceStageResponse {
        name: name.to_string(),
        duration_ms: started_at.elapsed().as_secs_f64() * 1000.0,
    }
}

pub(super) fn cache_backtest_response(
    state: AppState,
    run_hash: String,
    response: BacktestResponse,
) {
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

#[cfg(test)]
mod run_hash_tests {
    use super::super::types::{ExecutionModel, TimeRange};
    use super::{build_run_hash, BacktestRequest};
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

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::super::types::{MetricsResponse, TradeResponse};
    use super::*;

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

        let plot_defs = vec![pine_runtime::plots::PlotDef {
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
