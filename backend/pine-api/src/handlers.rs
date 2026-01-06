//! API request handlers

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::Write;
use uuid::Uuid;

use pine_compiler::{compile, CompilerConfig};
use pine_ir::program::PineVersion;
use pine_runtime::interpreter::Interpreter;
use pine_runtime::plots::{BarPlot, CandlePlot, FillDef, HlineDef};
use pine_runtime::{Box, Label, Line, LineFill, Polyline, Syminfo, Table};

use crate::data::{BarData, OhlcvResponse, SymbolMetadata};
use crate::state::AppState;

/// Write debug log to file
fn debug_log(msg: &str) {
    use std::fs::OpenOptions;
    if let Ok(mut file) = OpenOptions::new()
        .create(true)
        .append(true)
        .open("pine_debug.log")
    {
        let timestamp = chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f");
        let _ = writeln!(file, "[{}] {}", timestamp, msg);
    }
}

/// Health check - liveness probe
pub async fn health() -> &'static str {
    "OK"
}

/// Readiness check - verifies service is ready to handle requests
pub async fn ready(State(state): State<AppState>) -> Result<&'static str, StatusCode> {
    if state.is_ready().await {
        Ok("READY")
    } else {
        Err(StatusCode::SERVICE_UNAVAILABLE)
    }
}

// ============ Compile ============

#[derive(Debug, Deserialize)]
pub struct CompileRequest {
    pub code: String,
    #[serde(default)]
    pub pine_version: Option<String>,
    #[serde(default)]
    pub compiler_flags: Option<CompilerFlags>,
}

#[derive(Debug, Default, Deserialize)]
pub struct CompilerFlags {
    #[serde(default)]
    pub dynamic_requests: bool,
    #[serde(default)]
    pub strict_mode: bool,
}

#[derive(Debug, Serialize)]
pub struct CompileResponse {
    pub ir_id: String,
    pub inputs_schema: Vec<InputSchema>,
    pub diagnostics: Vec<Diagnostic>,
    pub engine_version: String,
    pub engine_semantics_version: String,
}

#[derive(Debug, Serialize)]
pub struct InputSchema {
    pub id: String,
    #[serde(rename = "type")]
    pub param_type: String,
    pub default: serde_json::Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub step: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<String>>,
}

#[derive(Debug, Serialize)]
pub struct Diagnostic {
    pub severity: String,
    pub message: String,
    pub line: u32,
    pub col: u32,
}

/// Compile Pine Script to IR
pub async fn compile_handler(
    State(state): State<AppState>,
    Json(req): Json<CompileRequest>,
) -> Result<Json<CompileResponse>, (StatusCode, Json<ErrorResponse>)> {
    debug_log("=== COMPILE REQUEST ===");
    debug_log(&format!("Code length: {} chars", req.code.len()));
    debug_log(&format!("Code:\n{}", req.code));

    let pine_version = match req.pine_version.as_deref() {
        Some("v6") => PineVersion::V6,
        _ => PineVersion::V5,
    };

    let strict_mode = req
        .compiler_flags
        .as_ref()
        .map(|f| f.strict_mode)
        .unwrap_or(false);
    let dynamic_requests = req
        .compiler_flags
        .as_ref()
        .map(|f| f.dynamic_requests)
        .unwrap_or(false);

    // Configure compiler
    let config = CompilerConfig {
        pine_version,
        strict_mode,
        dynamic_requests,
        max_lookback: 5000,
    };

    // Compile the code
    let output = compile(&req.code, config).map_err(|e| {
        debug_log(&format!("COMPILE ERROR: {}", e));
        (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "COMPILE_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;

    debug_log(&format!("Compilation SUCCESS"));
    debug_log(&format!(
        "Instructions count: {}",
        output.program.instructions.len()
    ));
    debug_log(&format!("Plots in program: {:?}", output.program.plots));
    debug_log(&format!("Is strategy: {}", output.program.is_strategy()));

    // Log first 20 instructions for debugging
    for (i, instr) in output.program.instructions.iter().take(20).enumerate() {
        debug_log(&format!("  Instr[{}]: {:?}", i, instr));
    }
    if output.program.instructions.len() > 20 {
        debug_log(&format!(
            "  ... and {} more instructions",
            output.program.instructions.len() - 20
        ));
    }

    // Generate IR ID from code hash
    let mut hasher = Sha256::new();
    hasher.update(&req.code);
    hasher.update(format!("{:?}", pine_version).as_bytes());
    hasher.update(format!("strict={}", strict_mode).as_bytes());
    hasher.update(format!("dynamic_requests={}", dynamic_requests).as_bytes());
    hasher.update(b"engine_semantics=1.0.0");
    let hash = hasher.finalize();
    let ir_id = hex::encode(&hash[..16]);

    debug_log(&format!("IR ID: {}", ir_id));

    // Extract inputs schema before storing program
    let inputs_schema: Vec<InputSchema> = output
        .program
        .inputs
        .iter()
        .map(|input| InputSchema {
            id: input.id.clone(),
            param_type: format!("{:?}", input.param_type).to_lowercase(),
            default: input.default_value.clone(),
            min: input.min,
            max: input.max,
            step: input.step,
            options: input.options.clone(),
        })
        .collect();

    // Store in cache
    state.store_ir(ir_id.clone(), output.program).await;

    // Convert diagnostics
    let diagnostics: Vec<Diagnostic> = output
        .diagnostics
        .iter()
        .map(|d| Diagnostic {
            severity: match d.severity {
                pine_compiler::Severity::Error => "error".to_string(),
                pine_compiler::Severity::Warning => "warn".to_string(),
                pine_compiler::Severity::Hint => "hint".to_string(),
            },
            message: d.message.clone(),
            line: d.line,
            col: d.col,
        })
        .collect();

    Ok(Json(CompileResponse {
        ir_id,
        inputs_schema,
        diagnostics,
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        engine_semantics_version: "1.0.0".to_string(),
    }))
}

// ============ Backtest ============

#[derive(Debug, Deserialize)]
pub struct BacktestRequest {
    pub ir_id: String,
    pub symbol: String,
    pub timeframe: String,
    #[serde(default)]
    pub range: Option<TimeRange>,
    #[serde(default)]
    pub engine: Option<String>,
    #[serde(default)]
    pub inputs: Option<serde_json::Value>,
    #[serde(default)]
    pub execution_model: Option<ExecutionModel>,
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

#[derive(Debug, Deserialize)]
pub struct ExecutionModel {
    #[serde(default)]
    pub fill: Option<String>,
    #[serde(default)]
    pub slippage_bps: Option<f64>,
    #[serde(default)]
    pub fee_bps: Option<f64>,
}

fn json_to_ir_value(
    param_type: pine_ir::program::InputType,
    value: &serde_json::Value,
) -> Option<pine_ir::IrValue> {
    match param_type {
        pine_ir::program::InputType::Int => value.as_i64().map(pine_ir::IrValue::int),
        pine_ir::program::InputType::Float => value.as_f64().map(pine_ir::IrValue::float),
        pine_ir::program::InputType::Bool => value.as_bool().map(pine_ir::IrValue::bool),
        pine_ir::program::InputType::Color => value.as_i64().map(pine_ir::IrValue::int),
        pine_ir::program::InputType::String
        | pine_ir::program::InputType::Source
        | pine_ir::program::InputType::Session
        | pine_ir::program::InputType::Time => value
            .as_str()
            .map(|s| pine_ir::IrValue::string(s.to_string())),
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
        _ => value.to_string(),
    }
}

#[derive(Debug, Serialize)]
pub struct BacktestResponse {
    pub run_id: String,
    pub run_hash: String,
    pub engine_version: String,
    pub engine_semantics_version: String,
    pub pine_version: String,
    pub ir_version: String,
    pub builtins_version: String,
    pub engine_used: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub engine_attempted: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub engine_fallback_reason: Option<String>,
    pub metrics: Option<MetricsResponse>,
    pub trades: Vec<TradeResponse>,
    pub equity_curve: Vec<f64>,
    pub plots: std::collections::HashMap<String, Vec<Option<f64>>>,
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
}

#[derive(Debug, Serialize)]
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
}

#[derive(Debug, Serialize)]
pub struct TradeResponse {
    pub entry_bar: usize,
    pub entry_time: i64,
    pub entry_price: f64,
    pub exit_bar: usize,
    pub exit_time: i64,
    pub exit_price: f64,
    pub qty: f64,
    pub direction: String,
    pub pnl: f64,
    pub id: String,
}

/// Run backtest
pub async fn backtest(
    State(state): State<AppState>,
    Json(req): Json<BacktestRequest>,
) -> Result<Json<BacktestResponse>, (StatusCode, Json<ErrorResponse>)> {
    debug_log("=== BACKTEST REQUEST ===");
    debug_log(&format!("IR ID: {}", req.ir_id));
    debug_log(&format!(
        "Symbol: {}, Timeframe: {}",
        req.symbol, req.timeframe
    ));

    // Get IR from cache
    let program = state.get_ir(&req.ir_id).await.ok_or_else(|| {
        debug_log("ERROR: IR not found in cache!");
        (
            StatusCode::NOT_FOUND,
            Json(ErrorResponse {
                error: "IR_NOT_FOUND".to_string(),
                message: format!("IR with id {} not found. Compile first.", req.ir_id),
            }),
        )
    })?;

    debug_log(&format!(
        "Program loaded: {} instructions",
        program.instructions.len()
    ));
    debug_log(&format!("Program is_strategy: {}", program.is_strategy()));

    // Fetch real market data
    let bars = state
        .data_provider()
        .get_ohlcv(
            &req.symbol,
            &req.timeframe,
            req.range.as_ref().map(|r| r.from),
            req.range.as_ref().map(|r| r.to),
            Some(1000),
        )
        .await
        .map_err(|e| {
            debug_log(&format!("DATA ERROR: {}", e));
            (
                StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "DATA_ERROR".to_string(),
                    message: e.to_string(),
                }),
            )
        })?;

    debug_log(&format!("Fetched {} bars", bars.len()));
    if !bars.is_empty() {
        debug_log(&format!(
            "First bar: time={}, O={:.2}, H={:.2}, L={:.2}, C={:.2}",
            bars[0].time, bars[0].open, bars[0].high, bars[0].low, bars[0].close
        ));
        debug_log(&format!(
            "Last bar: time={}, O={:.2}, H={:.2}, L={:.2}, C={:.2}",
            bars.last().unwrap().time,
            bars.last().unwrap().open,
            bars.last().unwrap().high,
            bars.last().unwrap().low,
            bars.last().unwrap().close
        ));
    }

    let requested_engine = req.engine.as_deref().unwrap_or("cpu").to_lowercase();
    let mut engine_used = "cpu".to_string();
    let mut engine_attempted = None;
    let mut engine_fallback_reason = None;

    if requested_engine == "gpu" || requested_engine == "auto" {
        engine_attempted = Some("gpu".to_string());
        if !pine_gpu::is_gpu_available() {
            engine_fallback_reason = Some("GPU adapter not available".to_string());
        } else {
            let options = pine_gpu::PineCudaCompileOptions {
                target: pine_gpu::KernelTarget::Wgsl,
                max_bars: bars.len().max(1),
                param_batch: 1,
                allow_dynamic: false,
            };
            match pine_gpu::compile_pinecuda(&program, &options) {
                Ok(_) => {
                    engine_fallback_reason =
                        Some("PineCUDA runtime not integrated yet".to_string());
                }
                Err(err) => {
                    engine_fallback_reason = Some(err.to_string());
                }
            }
        }
    }

    if let Some(reason) = &engine_fallback_reason {
        debug_log(&format!("GPU fallback: {}", reason));
    }

    // Execute
    debug_log("Starting interpreter...");
    let mut interpreter = Interpreter::new(program.clone());
    let metadata = match state.data_provider().get_symbol_metadata(&req.symbol).await {
        Ok(value) => Some(value),
        Err(err) => {
            debug_log(&format!("SYMBOL INFO ERROR: {}", err));
            None
        }
    };
    interpreter.set_syminfo(build_syminfo(
        &req.symbol,
        &req.timeframe,
        metadata.as_ref(),
    ));

    if let Some(inputs) = req.inputs.as_ref().and_then(|v| v.as_object()) {
        for input in &program.inputs {
            if let Some(val) = inputs.get(&input.id) {
                if let Some(ir_val) = json_to_ir_value(input.param_type, val) {
                    interpreter.set_input(&input.id, ir_val);
                }
            }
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
            if let Some(fill) = exec.fill.as_deref() {
                if fill == "close" {
                    state.process_orders_on_close = true;
                }
            }
        }
    }
    let result = interpreter.run(&bars).map_err(|e| {
        debug_log(&format!("EXECUTION ERROR: {}", e));
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: "EXECUTION_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;

    debug_log("=== EXECUTION RESULT ===");
    debug_log(&format!("Plots count: {}", result.plots.len()));
    for (name, data) in &result.plots {
        let non_null_count = data.iter().filter(|v| v.is_some()).count();
        debug_log(&format!(
            "  Plot '{}': {} values ({} non-null)",
            name,
            data.len(),
            non_null_count
        ));
        if !data.is_empty() {
            let first_val = data.iter().find(|v| v.is_some());
            let last_val = data.iter().rev().find(|v| v.is_some());
            debug_log(&format!(
                "    First non-null: {:?}, Last non-null: {:?}",
                first_val, last_val
            ));
        }
    }
    debug_log(&format!("Trades count: {}", result.trades.len()));
    for (i, trade) in result.trades.iter().take(5).enumerate() {
        debug_log(&format!(
            "  Trade[{}]: entry_bar={}, exit_bar={}, pnl={:.2}",
            i, trade.entry_bar, trade.exit_bar, trade.pnl
        ));
    }
    debug_log(&format!(
        "Equity curve length: {}",
        result.equity_curve.len()
    ));
    if let Some(metrics) = &result.metrics {
        debug_log(&format!(
            "Metrics: net_profit={:.2}, trades={}, win_rate={:.1}%",
            metrics.net_profit, metrics.total_trades, metrics.win_rate
        ));
    }

    // Generate data checksum
    let mut data_hasher = Sha256::new();
    for bar in &bars {
        data_hasher.update(bar.time.to_le_bytes());
        data_hasher.update(bar.open.to_le_bytes());
        data_hasher.update(bar.high.to_le_bytes());
        data_hasher.update(bar.low.to_le_bytes());
        data_hasher.update(bar.close.to_le_bytes());
        data_hasher.update(bar.volume.to_le_bytes());
    }
    let data_checksum = hex::encode(data_hasher.finalize());

    // Generate run_id and run_hash
    let run_id = Uuid::new_v4().to_string();
    let mut hasher = Sha256::new();
    hasher.update(&req.ir_id);
    hasher.update(format!("{:?}", program.pine_version).as_bytes());
    hasher.update(program.ir_version.as_bytes());
    hasher.update(program.builtins_version.as_bytes());
    hasher.update(b"1.0.0");
    hasher.update(requested_engine.as_bytes());
    hasher.update(&req.symbol);
    hasher.update(&req.timeframe);
    if let Some(ref range) = req.range {
        hasher.update(range.from.to_le_bytes());
        hasher.update(range.to.to_le_bytes());
    }
    if let Some(inputs) = &req.inputs {
        hasher.update(canonical_json(inputs).as_bytes());
    }
    if let Some(exec) = &req.execution_model {
        hasher.update(
            canonical_json(&serde_json::json!({
                "fill": exec.fill,
                "slippage_bps": exec.slippage_bps,
                "fee_bps": exec.fee_bps
            }))
            .as_bytes(),
        );
    }
    hasher.update(data_checksum.as_bytes());
    let run_hash = hex::encode(hasher.finalize());

    Ok(Json(BacktestResponse {
        run_id,
        run_hash,
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        engine_semantics_version: "1.0.0".to_string(),
        pine_version: format!("{:?}", program.pine_version),
        ir_version: program.ir_version,
        builtins_version: program.builtins_version,
        engine_used,
        engine_attempted,
        engine_fallback_reason,
        metrics: result.metrics.map(|m| MetricsResponse {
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
        }),
        trades: result
            .trades
            .into_iter()
            .map(|t| TradeResponse {
                entry_bar: t.entry_bar,
                entry_time: t.entry_time,
                entry_price: t.entry_price,
                exit_bar: t.exit_bar,
                exit_time: t.exit_time,
                exit_price: t.exit_price,
                qty: t.qty,
                direction: format!("{:?}", t.direction),
                pnl: t.pnl,
                id: t.entry_id.clone(),
            })
            .collect(),
        equity_curve: result.equity_curve,
        plots: result.plots,
        hlines: result.hlines,
        fills: result.fills,
        bgcolors: result.bgcolors,
        barcolors: result.barcolors,
        plot_candles: result.plot_candles,
        plot_bars: result.plot_bars,
        lines: result.lines,
        labels: result.labels,
        boxes: result.boxes,
        tables: result.tables,
        polylines: result.polylines,
        linefills: result.linefills,
    }))
}

// ============ Engine Compatibility ============

/// Check whether a given IR can run on a selected engine
pub async fn engine_compat(
    State(state): State<AppState>,
    Json(req): Json<EngineCompatRequest>,
) -> Result<Json<EngineCompatResponse>, (StatusCode, Json<ErrorResponse>)> {
    let program = state.get_ir(&req.ir_id).await.ok_or_else(|| {
        (
            StatusCode::NOT_FOUND,
            Json(ErrorResponse {
                error: "IR_NOT_FOUND".to_string(),
                message: format!("IR with id {} not found. Compile first.", req.ir_id),
            }),
        )
    })?;

    let engine = req.engine.as_deref().unwrap_or("gpu").to_lowercase();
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

    let options = pine_gpu::PineCudaCompileOptions {
        target: pine_gpu::KernelTarget::Wgsl,
        max_bars: program.metadata.max_bars_back as usize,
        param_batch: 1,
        allow_dynamic: false,
    };

    match pine_gpu::compile_pinecuda(&program, &options) {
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

const DEFAULT_EXCHANGE_PREFIX: &str = "BINANCE";
const DEFAULT_TIMEZONE: &str = "UTC";
const DEFAULT_SESSION: &str = "0000-0000";

fn build_syminfo(symbol: &str, timeframe: &str, metadata: Option<&SymbolMetadata>) -> Syminfo {
    let basecurrency = metadata.and_then(|meta| meta.basecurrency.clone());
    let currency = metadata.and_then(|meta| meta.currency.clone());
    let description = match (&basecurrency, &currency) {
        (Some(base), Some(quote)) => Some(format!("{base} / {quote}")),
        (Some(base), None) => Some(base.clone()),
        _ => None,
    };

    Syminfo {
        prefix: Some(DEFAULT_EXCHANGE_PREFIX.to_string()),
        description,
        ticker: Some(symbol.to_string()),
        root: basecurrency.clone(),
        tickerid: Some(format!("{}:{}", DEFAULT_EXCHANGE_PREFIX, symbol)),
        currency,
        basecurrency,
        symbol_type: Some("crypto".to_string()),
        volumetype: Some("base".to_string()),
        timezone: Some(DEFAULT_TIMEZONE.to_string()),
        session: Some(DEFAULT_SESSION.to_string()),
        mintick: metadata.and_then(|meta| meta.mintick),
        pricescale: metadata.and_then(|meta| meta.pricescale),
        minmove: metadata.and_then(|meta| meta.minmove),
        pointvalue: Some(1.0),
        period: Some(timeframe.to_string()),
        ..Syminfo::default()
    }
}

// ============ Data ============

#[derive(Debug, Deserialize)]
pub struct DataQuery {
    #[serde(rename = "startTime")]
    pub start_time: Option<i64>,
    #[serde(rename = "endTime")]
    pub end_time: Option<i64>,
    pub limit: Option<u32>,
}

/// Get OHLCV data (real data from exchange)
pub async fn get_data(
    State(state): State<AppState>,
    Path((symbol, timeframe)): Path<(String, String)>,
    Query(query): Query<DataQuery>,
) -> Result<Json<OhlcvResponse>, (StatusCode, Json<ErrorResponse>)> {
    let bars = state
        .data_provider()
        .get_ohlcv(
            &symbol,
            &timeframe,
            query.start_time,
            query.end_time,
            query.limit,
        )
        .await
        .map_err(|e| {
            (
                StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "DATA_ERROR".to_string(),
                    message: e.to_string(),
                }),
            )
        })?;

    Ok(Json(OhlcvResponse {
        symbol,
        timeframe,
        bars: bars.iter().map(BarData::from).collect(),
    }))
}

// ============ GPU Backtest ============

#[derive(Debug, Deserialize)]
pub struct GpuBacktestRequest {
    pub symbol: String,
    pub timeframe: String,
    pub strategy_type: String, // "sma_crossover" or "rsi"
    #[serde(default)]
    pub params: GpuStrategyParams,
}

#[derive(Debug, Default, Deserialize)]
pub struct GpuStrategyParams {
    pub fast_period: Option<u32>,
    pub slow_period: Option<u32>,
    pub rsi_period: Option<u32>,
    pub oversold: Option<f32>,
    pub overbought: Option<f32>,
}

#[derive(Debug, Serialize)]
pub struct GpuBacktestResponse {
    pub final_equity: f64,
    pub total_return_pct: f64,
    pub num_trades: usize,
    pub win_rate: f64,
    pub max_drawdown_pct: f64,
    pub sharpe_ratio: f64,
    pub gpu_info: Option<GpuInfoResponse>,
}

#[derive(Debug, Serialize)]
pub struct GpuInfoResponse {
    pub name: String,
    pub backend: String,
}

/// GPU-accelerated backtest endpoint
pub async fn gpu_backtest(
    State(state): State<AppState>,
    Json(req): Json<GpuBacktestRequest>,
) -> Result<Json<GpuBacktestResponse>, (StatusCode, Json<ErrorResponse>)> {
    use pine_gpu::{get_gpu_info, is_gpu_available, GpuBacktestConfig, GpuBacktester};

    if !is_gpu_available() {
        return Err((
            StatusCode::SERVICE_UNAVAILABLE,
            Json(ErrorResponse {
                error: "GPU_UNAVAILABLE".to_string(),
                message: "No GPU adapter found".to_string(),
            }),
        ));
    }

    // Fetch data
    let bars = state
        .data_provider()
        .get_ohlcv(&req.symbol, &req.timeframe, None, None, Some(1000))
        .await
        .map_err(|e| {
            (
                StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "DATA_ERROR".to_string(),
                    message: e.to_string(),
                }),
            )
        })?;

    let close: Vec<f32> = bars.iter().map(|b| b.close as f32).collect();

    let mut backtester = GpuBacktester::new(GpuBacktestConfig::default()).map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: "GPU_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;

    let result = match req.strategy_type.as_str() {
        "sma_crossover" => {
            let fast = req.params.fast_period.unwrap_or(10);
            let slow = req.params.slow_period.unwrap_or(20);
            backtester.backtest_sma_crossover(&close, fast, slow)
        }
        "rsi" => {
            let period = req.params.rsi_period.unwrap_or(14);
            let oversold = req.params.oversold.unwrap_or(30.0);
            let overbought = req.params.overbought.unwrap_or(70.0);
            backtester.backtest_rsi(&close, period, oversold, overbought)
        }
        _ => {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "INVALID_STRATEGY".to_string(),
                    message: format!("Unknown strategy type: {}", req.strategy_type),
                }),
            ))
        }
    }
    .map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: "GPU_EXECUTION_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;

    let gpu_info = get_gpu_info().map(|info| GpuInfoResponse {
        name: info.name,
        backend: info.backend,
    });

    Ok(Json(GpuBacktestResponse {
        final_equity: result.final_equity,
        total_return_pct: result.total_return_pct,
        num_trades: result.num_trades,
        win_rate: result.win_rate,
        max_drawdown_pct: result.max_drawdown_pct,
        sharpe_ratio: result.sharpe_ratio,
        gpu_info,
    }))
}

/// Check GPU availability
pub async fn gpu_status() -> Json<serde_json::Value> {
    use pine_gpu::{get_gpu_info, is_gpu_available};

    let available = is_gpu_available();
    let info = get_gpu_info();

    Json(serde_json::json!({
        "available": available,
        "info": info.map(|i| serde_json::json!({
            "name": i.name,
            "vendor": i.vendor,
            "device_type": i.device_type,
            "backend": i.backend,
        }))
    }))
}

// ============ Grid Optimization ============

#[derive(Debug, Deserialize)]
pub struct GridOptimizeApiRequest {
    /// Pine script code
    pub code: String,
    /// Symbols to test
    pub symbols: Vec<String>,
    /// Timeframes to test
    pub timeframes: Vec<String>,
    /// Parameter overrides (id -> range)
    #[serde(default)]
    pub param_overrides: HashMap<String, ParamRangeOverride>,
    /// Top K results to return
    #[serde(default = "default_top_k")]
    pub top_k: usize,
    /// Sort by metric
    #[serde(default)]
    pub sort_by: String,
    /// Execution mode: "cpu", "hybrid", "gpu"
    #[serde(default = "default_exec_mode")]
    pub execution_mode: String,
}

fn default_top_k() -> usize {
    20
}
fn default_exec_mode() -> String {
    "cpu".to_string()
}

use std::collections::HashMap;

#[derive(Debug, Deserialize, Clone)]
#[serde(untagged)]
pub enum ParamRangeOverride {
    Numeric { min: f64, max: f64, step: f64 },
    Select { options: Vec<serde_json::Value> },
}

#[derive(Debug, Serialize)]
pub struct GridOptimizeApiResponse {
    pub total_configs: usize,
    pub execution_time_ms: u64,
    pub input_schema: Vec<InputSchemaItem>,
    pub results: Vec<GridResultApi>,
}

#[derive(Debug, Serialize)]
pub struct InputSchemaItem {
    pub id: String,
    pub title: String,
    pub param_type: String,
    pub default_value: serde_json::Value,
    pub min: Option<f64>,
    pub max: Option<f64>,
    pub step: Option<f64>,
    pub options: Option<Vec<String>>,
}

#[derive(Debug, Serialize)]
pub struct GridResultApi {
    pub symbol: String,
    pub timeframe: String,
    pub inputs: serde_json::Value,
    pub net_profit: f64,
    pub total_return_pct: f64,
    pub num_trades: usize,
    pub win_rate: f64,
    pub max_drawdown_pct: f64,
    pub sharpe_ratio: f64,
    pub profit_factor: f64,
}

/// Generate all combinations of input values
fn generate_input_combinations(
    inputs: &[pine_ir::program::InputParam],
    overrides: &HashMap<String, ParamRangeOverride>,
) -> Vec<HashMap<String, serde_json::Value>> {
    let mut param_values: Vec<(String, Vec<serde_json::Value>)> = Vec::new();

    for input in inputs {
        let values: Vec<serde_json::Value> = if let Some(ovr) = overrides.get(&input.id) {
            match ovr {
                ParamRangeOverride::Numeric { min, max, step } => {
                    let mut vals = Vec::new();
                    let mut v = *min;
                    while v <= *max + f64::EPSILON {
                        vals.push(serde_json::json!(v));
                        v += step;
                    }
                    vals
                }
                ParamRangeOverride::Select { options } => options.clone(),
            }
        } else if let (Some(min), Some(max), Some(step)) = (input.min, input.max, input.step) {
            // Use script-defined ranges
            let mut vals = Vec::new();
            let mut v = min;
            while v <= max + f64::EPSILON {
                vals.push(serde_json::json!(v));
                v += step;
            }
            if vals.is_empty() {
                vec![input.default_value.clone()]
            } else {
                vals
            }
        } else if let Some(opts) = &input.options {
            opts.iter().map(|s| serde_json::json!(s)).collect()
        } else {
            vec![input.default_value.clone()]
        };

        param_values.push((input.id.clone(), values));
    }

    // Generate cartesian product
    let mut combinations: Vec<HashMap<String, serde_json::Value>> = vec![HashMap::new()];

    for (param_id, values) in param_values {
        let mut new_combinations = Vec::new();
        for combo in &combinations {
            for val in &values {
                let mut new_combo = combo.clone();
                new_combo.insert(param_id.clone(), val.clone());
                new_combinations.push(new_combo);
            }
        }
        combinations = new_combinations;
    }

    combinations
}

/// Extract inputs from Pine script (for configuring grid optimization)
pub async fn extract_inputs(
    Json(req): Json<ExtractInputsRequest>,
) -> Result<Json<ExtractInputsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let compiler_config = CompilerConfig::default();
    let compile_output = compile(&req.code, compiler_config).map_err(|e| {
        (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "COMPILE_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;

    let inputs: Vec<InputSchemaItem> = compile_output
        .program
        .inputs
        .iter()
        .map(|i| InputSchemaItem {
            id: i.id.clone(),
            title: i.title.clone(),
            param_type: format!("{:?}", i.param_type),
            default_value: i.default_value.clone(),
            min: i.min,
            max: i.max,
            step: i.step,
            options: i.options.clone(),
        })
        .collect();

    Ok(Json(ExtractInputsResponse {
        inputs,
        is_strategy: compile_output.program.is_strategy(),
    }))
}

#[derive(Debug, Deserialize)]
pub struct ExtractInputsRequest {
    pub code: String,
}

#[derive(Debug, Serialize)]
pub struct ExtractInputsResponse {
    pub inputs: Vec<InputSchemaItem>,
    pub is_strategy: bool,
}

/// Grid optimization endpoint - runs Pine script with all input combinations
/// Uses parallel CPU execution with rayon for performance
pub async fn gpu_grid_optimize(
    State(state): State<AppState>,
    Json(req): Json<GridOptimizeApiRequest>,
) -> Result<Json<GridOptimizeApiResponse>, (StatusCode, Json<ErrorResponse>)> {
    use rayon::prelude::*;
    use std::time::Instant;

    let start = Instant::now();

    // 1. Compile Pine script
    let compiler_config = CompilerConfig::default();
    let compile_output = compile(&req.code, compiler_config).map_err(|e| {
        (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "COMPILE_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;
    let program = compile_output.program;

    // 2. Extract input schema
    let input_schema: Vec<InputSchemaItem> = program
        .inputs
        .iter()
        .map(|i| InputSchemaItem {
            id: i.id.clone(),
            title: i.title.clone(),
            param_type: format!("{:?}", i.param_type),
            default_value: i.default_value.clone(),
            min: i.min,
            max: i.max,
            step: i.step,
            options: i.options.clone(),
        })
        .collect();

    // 3. Generate input combinations
    let combinations = generate_input_combinations(&program.inputs, &req.param_overrides);
    let total_configs = combinations.len() * req.symbols.len() * req.timeframes.len();

    // 4. Pre-fetch all OHLCV data
    let mut data_cache: std::collections::HashMap<
        (String, String),
        Vec<pine_runtime::interpreter::Bar>,
    > = std::collections::HashMap::new();

    for symbol in &req.symbols {
        for timeframe in &req.timeframes {
            let bars = match state
                .data_provider()
                .get_ohlcv(symbol, timeframe, None, None, Some(1000))
                .await
            {
                Ok(b) => b,
                Err(_) => continue,
            };

            if bars.is_empty() {
                continue;
            }

            let runtime_bars: Vec<pine_runtime::interpreter::Bar> = bars
                .iter()
                .map(|b| pine_runtime::interpreter::Bar {
                    time: b.time,
                    open: b.open,
                    high: b.high,
                    low: b.low,
                    close: b.close,
                    volume: b.volume,
                })
                .collect();

            data_cache.insert((symbol.clone(), timeframe.clone()), runtime_bars);
        }
    }

    // 4b. Cache symbol metadata for runtime
    let mut symbol_metadata: std::collections::HashMap<String, SymbolMetadata> =
        std::collections::HashMap::new();
    for symbol in &req.symbols {
        let metadata = match state.data_provider().get_symbol_metadata(symbol).await {
            Ok(value) => value,
            Err(err) => {
                debug_log(&format!("SYMBOL INFO ERROR: {}", err));
                SymbolMetadata::default()
            }
        };
        symbol_metadata.insert(symbol.clone(), metadata);
    }

    // 5. Execute based on mode
    let results: Vec<GridResultApi> = match req.execution_mode.as_str() {
        "gpu" => {
            // Full GPU mode - only for SMA crossover strategy
            run_gpu_grid_optimize(&req, &data_cache, &input_schema)?
        }
        "hybrid" => {
            // Hybrid mode - GPU indicators + CPU strategy
            run_hybrid_grid_optimize(&program, &req, &data_cache, &combinations, &symbol_metadata)?
        }
        _ => {
            // CPU mode (default) - parallel CPU with rayon
            run_cpu_grid_optimize(&program, &data_cache, &combinations, &symbol_metadata)?
        }
    };

    // 7. Sort by metric
    let mut results = results;
    results.sort_by(|a, b| {
        let cmp = match req.sort_by.as_str() {
            "sharpe" => b.sharpe_ratio.partial_cmp(&a.sharpe_ratio),
            "profit_factor" => b.profit_factor.partial_cmp(&a.profit_factor),
            "win_rate" => b.win_rate.partial_cmp(&a.win_rate),
            "min_drawdown" => a.max_drawdown_pct.partial_cmp(&b.max_drawdown_pct),
            _ => b.total_return_pct.partial_cmp(&a.total_return_pct),
        };
        cmp.unwrap_or(std::cmp::Ordering::Equal)
    });
    results.truncate(req.top_k);

    Ok(Json(GridOptimizeApiResponse {
        total_configs,
        execution_time_ms: start.elapsed().as_millis() as u64,
        input_schema,
        results,
    }))
}

/// CPU mode - parallel execution with rayon
fn run_cpu_grid_optimize(
    program: &pine_ir::IrProgram,
    data_cache: &std::collections::HashMap<(String, String), Vec<pine_runtime::interpreter::Bar>>,
    combinations: &[std::collections::HashMap<String, serde_json::Value>],
    symbol_metadata: &std::collections::HashMap<String, SymbolMetadata>,
) -> Result<Vec<GridResultApi>, (StatusCode, Json<ErrorResponse>)> {
    use rayon::prelude::*;

    let mut tasks: Vec<(
        String,
        String,
        std::collections::HashMap<String, serde_json::Value>,
    )> = Vec::new();
    for ((symbol, timeframe), _) in data_cache {
        for inputs in combinations {
            tasks.push((symbol.clone(), timeframe.clone(), inputs.clone()));
        }
    }

    let results: Vec<GridResultApi> = tasks
        .par_iter()
        .filter_map(|(symbol, timeframe, inputs)| {
            let bars = data_cache.get(&(symbol.clone(), timeframe.clone()))?;
            let mut interpreter = Interpreter::new(program.clone());
            let metadata = symbol_metadata.get(symbol);
            interpreter.set_syminfo(build_syminfo(symbol, timeframe, metadata));

            for (id, val) in inputs {
                if let Some(v) = val.as_f64() {
                    interpreter.set_input(id, pine_ir::IrValue::float(v));
                } else if let Some(v) = val.as_i64() {
                    interpreter.set_input(id, pine_ir::IrValue::int(v));
                } else if let Some(v) = val.as_bool() {
                    interpreter.set_input(id, pine_ir::IrValue::bool(v));
                } else if let Some(v) = val.as_str() {
                    interpreter.set_input(id, pine_ir::IrValue::string(v.to_string()));
                }
            }

            if interpreter.run(bars).is_err() {
                return None;
            }

            let strategy_state = interpreter.strategy_state()?;
            let metrics = strategy_state.calculate_metrics();

            Some(GridResultApi {
                symbol: symbol.clone(),
                timeframe: timeframe.clone(),
                inputs: serde_json::json!(inputs),
                net_profit: metrics.net_profit,
                total_return_pct: metrics.net_profit_percent,
                num_trades: metrics.total_trades,
                win_rate: metrics.win_rate,
                max_drawdown_pct: metrics.max_drawdown_percent,
                sharpe_ratio: metrics.sharpe_ratio,
                profit_factor: metrics.profit_factor,
            })
        })
        .collect();

    Ok(results)
}

/// Hybrid mode - GPU indicators + CPU strategy
fn run_hybrid_grid_optimize(
    program: &pine_ir::IrProgram,
    _req: &GridOptimizeApiRequest,
    data_cache: &std::collections::HashMap<(String, String), Vec<pine_runtime::interpreter::Bar>>,
    combinations: &[std::collections::HashMap<String, serde_json::Value>],
    symbol_metadata: &std::collections::HashMap<String, SymbolMetadata>,
) -> Result<Vec<GridResultApi>, (StatusCode, Json<ErrorResponse>)> {
    // Try to use GPU for SMA calculations if available
    let gpu_available = pine_gpu::is_gpu_available();

    if !gpu_available {
        // Fall back to CPU mode
        return run_cpu_grid_optimize(program, data_cache, combinations, symbol_metadata);
    }

    // For hybrid mode, we still run the interpreter but could pre-compute indicators
    // For now, use rayon parallel execution as baseline
    run_cpu_grid_optimize(program, data_cache, combinations, symbol_metadata)
}

/// Full GPU mode - for simple strategies only (SMA crossover)
fn run_gpu_grid_optimize(
    req: &GridOptimizeApiRequest,
    data_cache: &std::collections::HashMap<(String, String), Vec<pine_runtime::interpreter::Bar>>,
    input_schema: &[InputSchemaItem],
) -> Result<Vec<GridResultApi>, (StatusCode, Json<ErrorResponse>)> {
    use pine_gpu::{GpuBacktestConfig, GpuBacktester, NumericRange};

    if !pine_gpu::is_gpu_available() {
        return Err((
            StatusCode::SERVICE_UNAVAILABLE,
            Json(ErrorResponse {
                error: "GPU_UNAVAILABLE".to_string(),
                message: "GPU mode requires a GPU adapter".to_string(),
            }),
        ));
    }

    // Extract fast/slow ranges from input schema or overrides
    let fast_range = if let Some(ovr) = req.param_overrides.get("input_0") {
        match ovr {
            ParamRangeOverride::Numeric { min, max, step } => NumericRange {
                min: *min,
                max: *max,
                step: *step,
            },
            _ => NumericRange {
                min: 5.0,
                max: 20.0,
                step: 1.0,
            },
        }
    } else {
        NumericRange {
            min: 5.0,
            max: 20.0,
            step: 1.0,
        }
    };

    let slow_range = if let Some(ovr) = req.param_overrides.get("input_1") {
        match ovr {
            ParamRangeOverride::Numeric { min, max, step } => NumericRange {
                min: *min,
                max: *max,
                step: *step,
            },
            _ => NumericRange {
                min: 10.0,
                max: 50.0,
                step: 5.0,
            },
        }
    } else {
        NumericRange {
            min: 10.0,
            max: 50.0,
            step: 5.0,
        }
    };

    let mut all_results: Vec<GridResultApi> = Vec::new();

    for ((symbol, timeframe), bars) in data_cache {
        let close: Vec<f32> = bars.iter().map(|b| b.close as f32).collect();

        let mut backtester = GpuBacktester::new(GpuBacktestConfig::default()).map_err(|e| {
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(ErrorResponse {
                    error: "GPU_ERROR".to_string(),
                    message: e.to_string(),
                }),
            )
        })?;

        let gpu_results = backtester
            .grid_optimize_sma_full_gpu(&close, &fast_range, &slow_range, req.top_k)
            .map_err(|e| {
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(ErrorResponse {
                        error: "GPU_EXECUTION_ERROR".to_string(),
                        message: e.to_string(),
                    }),
                )
            })?;

        for r in gpu_results {
            let mut inputs = std::collections::HashMap::new();
            if let Some(fast) = r.config.params.fast_period {
                inputs.insert("fast_length".to_string(), serde_json::json!(fast));
            }
            if let Some(slow) = r.config.params.slow_period {
                inputs.insert("slow_length".to_string(), serde_json::json!(slow));
            }

            all_results.push(GridResultApi {
                symbol: symbol.clone(),
                timeframe: timeframe.clone(),
                inputs: serde_json::json!(inputs),
                net_profit: r.final_equity - 10000.0,
                total_return_pct: r.total_return_pct,
                num_trades: r.num_trades,
                win_rate: r.win_rate,
                max_drawdown_pct: r.max_drawdown_pct,
                sharpe_ratio: r.sharpe_ratio,
                profit_factor: r.profit_factor,
            });
        }
    }

    Ok(all_results)
}

// ============ Strategy CRUD ============

use crate::storage::Strategy;

#[derive(Debug, Deserialize)]
pub struct SaveStrategyRequest {
    pub id: Option<String>,
    pub name: String,
    pub code: String,
}

#[derive(Debug, Serialize)]
pub struct StrategyResponse {
    pub id: String,
    pub name: String,
    pub code: String,
    pub created_at: i64,
    pub updated_at: i64,
}

impl From<Strategy> for StrategyResponse {
    fn from(s: Strategy) -> Self {
        Self {
            id: s.id,
            name: s.name,
            code: s.code,
            created_at: s.created_at,
            updated_at: s.updated_at,
        }
    }
}

/// List all strategies
pub async fn list_strategies(
    State(state): State<AppState>,
) -> Result<Json<Vec<StrategyResponse>>, (StatusCode, Json<ErrorResponse>)> {
    let strategies = state.strategy_storage().list().map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: "STORAGE_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;

    Ok(Json(
        strategies.into_iter().map(StrategyResponse::from).collect(),
    ))
}

/// Get strategy by ID
pub async fn get_strategy(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<StrategyResponse>, (StatusCode, Json<ErrorResponse>)> {
    let strategy = state.strategy_storage().get(&id).map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: "STORAGE_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;

    match strategy {
        Some(s) => Ok(Json(StrategyResponse::from(s))),
        None => Err((
            StatusCode::NOT_FOUND,
            Json(ErrorResponse {
                error: "NOT_FOUND".to_string(),
                message: format!("Strategy {} not found", id),
            }),
        )),
    }
}

/// Save or update strategy
pub async fn save_strategy(
    State(state): State<AppState>,
    Json(req): Json<SaveStrategyRequest>,
) -> Result<Json<StrategyResponse>, (StatusCode, Json<ErrorResponse>)> {
    let now = chrono::Utc::now().timestamp_millis();
    let id = req.id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

    let strategy = Strategy {
        id: id.clone(),
        name: req.name,
        code: req.code,
        created_at: now,
        updated_at: now,
    };

    state.strategy_storage().save(&strategy).map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: "STORAGE_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;

    Ok(Json(StrategyResponse::from(strategy)))
}

/// Delete strategy
pub async fn delete_strategy(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    let deleted = state.strategy_storage().delete(&id).map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: "STORAGE_ERROR".to_string(),
                message: e.to_string(),
            }),
        )
    })?;

    if deleted {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err((
            StatusCode::NOT_FOUND,
            Json(ErrorResponse {
                error: "NOT_FOUND".to_string(),
                message: format!("Strategy {} not found", id),
            }),
        ))
    }
}

// ============ Error Response ============

#[derive(Debug, Serialize)]
pub struct ErrorResponse {
    pub error: String,
    pub message: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_build_syminfo_with_metadata() {
        let metadata = SymbolMetadata {
            mintick: Some(0.01),
            minmove: Some(1),
            pricescale: Some(100),
            basecurrency: Some("BTC".to_string()),
            currency: Some("USDT".to_string()),
        };

        let syminfo = build_syminfo("BTCUSDT", "60", Some(&metadata));
        assert_eq!(syminfo.ticker.as_deref(), Some("BTCUSDT"));
        assert_eq!(syminfo.tickerid.as_deref(), Some("BINANCE:BTCUSDT"));
        assert_eq!(syminfo.basecurrency.as_deref(), Some("BTC"));
        assert_eq!(syminfo.currency.as_deref(), Some("USDT"));
        assert_eq!(syminfo.description.as_deref(), Some("BTC / USDT"));
        assert_eq!(syminfo.mintick, Some(0.01));
        assert_eq!(syminfo.minmove, Some(1));
        assert_eq!(syminfo.pricescale, Some(100));
        assert_eq!(syminfo.period.as_deref(), Some("60"));
    }

    #[test]
    fn test_build_syminfo_without_metadata() {
        let syminfo = build_syminfo("BTCUSDT", "1D", None);
        assert_eq!(syminfo.ticker.as_deref(), Some("BTCUSDT"));
        assert_eq!(syminfo.basecurrency, None);
        assert_eq!(syminfo.currency, None);
        assert_eq!(syminfo.mintick, None);
        assert_eq!(syminfo.period.as_deref(), Some("1D"));
    }
}
