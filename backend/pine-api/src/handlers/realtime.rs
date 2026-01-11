//! Realtime execution endpoints

use std::collections::HashMap;
use std::time::Instant;

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, State,
    },
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::{Deserialize, Serialize};
use tokio::sync::broadcast;
use uuid::Uuid;

use pine_runtime::interpreter::Bar;
use pine_runtime::plots::{BarPlot, CandlePlot, FillDef, HlineDef, PlotDef};
use pine_runtime::{
    AlertConditionDef, AlertConditionState, AlertEvent, Box, Label, Line, LineFill, Polyline, Table,
};
use pine_runtime::{RealtimeSnapshot};

use super::backtest::{build_syminfo, json_to_ir_value, ExecutionModel, TimeRange};
use super::common::{debug_log, error_response, ErrorResponse, HandlerError};
use crate::data::BarData;
use crate::realtime_support::{chart_suffix_from_timeframe, TickAggregation, TickAggregator};
use crate::state::{AppState, RateLimitState, RealtimeSession};

#[derive(Debug, Deserialize)]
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
}

#[derive(Debug, Deserialize)]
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
    pub include_snapshot: bool,
}

#[derive(Debug, Deserialize)]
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
    pub include_snapshot: bool,
}

#[derive(Debug, Deserialize)]
pub struct RealtimeStopRequest {
    pub session_id: String,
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
}

#[derive(Debug, Deserialize)]
struct RealtimeUpdateInput {
    bar: BarData,
    is_new_bar: bool,
    is_confirmed: bool,
    bid: Option<f64>,
    ask: Option<f64>,
    include_snapshot: bool,
}

#[derive(Debug, Deserialize)]
struct RealtimeTickInput {
    time: i64,
    price: f64,
    volume: f64,
    bid: Option<f64>,
    ask: Option<f64>,
    is_confirmed: bool,
    include_snapshot: bool,
}

#[derive(Debug, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum RealtimeWsEvent {
    Delta { session_id: String, delta: RealtimeDelta },
    Snapshot { session_id: String, snapshot: RealtimeSnapshot },
    Pong,
    Error { message: String },
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum RealtimeWsRequest {
    Update {
        bar: BarData,
        is_new_bar: bool,
        is_confirmed: bool,
        #[serde(default)]
        bid: Option<f64>,
        #[serde(default)]
        ask: Option<f64>,
        #[serde(default)]
        include_snapshot: bool,
    },
    Tick {
        time: i64,
        price: f64,
        #[serde(default)]
        volume: Option<f64>,
        #[serde(default)]
        bid: Option<f64>,
        #[serde(default)]
        ask: Option<f64>,
        #[serde(default)]
        is_confirmed: Option<bool>,
        #[serde(default)]
        include_snapshot: bool,
    },
    Snapshot,
    Ping,
}

#[derive(Debug)]
struct UpdateResult {
    delta: RealtimeDelta,
    snapshot: Option<RealtimeSnapshot>,
    event: serde_json::Value,
    broadcaster: broadcast::Sender<serde_json::Value>,
}

fn bar_from_data(data: &BarData) -> Bar {
    Bar {
        time: data.time,
        open: data.open,
        high: data.high,
        low: data.low,
        close: data.close,
        volume: data.volume,
    }
}

fn series_diff<T: Clone + PartialEq>(
    prev: Option<&Vec<Option<T>>>,
    curr: &Vec<Option<T>>,
) -> Vec<IndexedValue<T>> {
    let prev_len = prev.map(|v| v.len()).unwrap_or(0);
    let curr_len = curr.len();
    let mut out = Vec::new();
    if prev_len < curr_len {
        for idx in prev_len..curr_len {
            out.push(IndexedValue {
                index: idx,
                value: curr.get(idx).cloned().unwrap_or(None),
            });
        }
        return out;
    }
    if prev_len == curr_len && curr_len > 0 {
        let idx = curr_len - 1;
        let prev_last = prev.and_then(|v| v.get(idx)).cloned().unwrap_or(None);
        let curr_last = curr.get(idx).cloned().unwrap_or(None);
        if prev_last != curr_last {
            out.push(IndexedValue {
                index: idx,
                value: curr_last,
            });
        }
    }
    out
}

fn series_indices<T: Clone + PartialEq>(
    prev: Option<&Vec<Option<T>>>,
    curr: &Vec<Option<T>>,
) -> Vec<usize> {
    let prev_len = prev.map(|v| v.len()).unwrap_or(0);
    let curr_len = curr.len();
    let mut indices = Vec::new();
    if prev_len < curr_len {
        indices.extend(prev_len..curr_len);
        return indices;
    }
    if prev_len == curr_len && curr_len > 0 {
        let idx = curr_len - 1;
        let prev_last = prev.and_then(|v| v.get(idx)).cloned().unwrap_or(None);
        let curr_last = curr.get(idx).cloned().unwrap_or(None);
        if prev_last != curr_last {
            indices.push(idx);
        }
    }
    indices
}

fn value_at<T: Clone>(values: &Vec<Option<T>>, idx: usize) -> Option<T> {
    values.get(idx).cloned().unwrap_or(None)
}

fn diff_objects_by_id<T, F>(prev: &[T], curr: &[T], id_fn: F) -> ObjectDelta<T>
where
    T: Clone + PartialEq,
    F: Fn(&T) -> i64,
{
    let mut prev_map: HashMap<i64, &T> = HashMap::new();
    for item in prev {
        prev_map.insert(id_fn(item), item);
    }

    let mut curr_map: HashMap<i64, &T> = HashMap::new();
    for item in curr {
        curr_map.insert(id_fn(item), item);
    }

    let mut added = Vec::new();
    let mut updated = Vec::new();
    for item in curr {
        let id = id_fn(item);
        match prev_map.get(&id) {
            None => added.push(item.clone()),
            Some(prev_item) => {
                if *prev_item != item {
                    updated.push(item.clone());
                }
            }
        }
    }

    let mut removed = Vec::new();
    for item in prev {
        let id = id_fn(item);
        if !curr_map.contains_key(&id) {
            removed.push(id);
        }
    }

    ObjectDelta {
        added,
        updated,
        removed,
    }
}

fn candle_deltas(prev: Option<&[CandlePlot]>, curr: &[CandlePlot]) -> Vec<CandleDelta> {
    let mut prev_map: HashMap<&str, &CandlePlot> = HashMap::new();
    if let Some(prev) = prev {
        for plot in prev {
            prev_map.insert(plot.id.as_str(), plot);
        }
    }

    let mut deltas = Vec::new();
    for plot in curr {
        let prev_plot = prev_map.get(plot.id.as_str()).copied();
        let indices = series_indices(prev_plot.map(|p| &p.close), &plot.close);
        for idx in indices {
            deltas.push(CandleDelta {
                id: plot.id.clone(),
                index: idx,
                open: value_at(&plot.open, idx),
                high: value_at(&plot.high, idx),
                low: value_at(&plot.low, idx),
                close: value_at(&plot.close, idx),
                color: value_at(&plot.color, idx),
                wickcolor: value_at(&plot.wickcolor, idx),
                bordercolor: value_at(&plot.bordercolor, idx),
            });
        }
    }
    deltas
}

fn bar_deltas(prev: Option<&[BarPlot]>, curr: &[BarPlot]) -> Vec<BarDelta> {
    let mut prev_map: HashMap<&str, &BarPlot> = HashMap::new();
    if let Some(prev) = prev {
        for plot in prev {
            prev_map.insert(plot.id.as_str(), plot);
        }
    }

    let mut deltas = Vec::new();
    for plot in curr {
        let prev_plot = prev_map.get(plot.id.as_str()).copied();
        let indices = series_indices(prev_plot.map(|p| &p.close), &plot.close);
        for idx in indices {
            deltas.push(BarDelta {
                id: plot.id.clone(),
                index: idx,
                open: value_at(&plot.open, idx),
                high: value_at(&plot.high, idx),
                low: value_at(&plot.low, idx),
                close: value_at(&plot.close, idx),
                color: value_at(&plot.color, idx),
            });
        }
    }
    deltas
}

fn diff_alert_conditions(
    prev: Option<&Vec<AlertConditionState>>,
    curr: &[AlertConditionState],
) -> Vec<AlertConditionState> {
    let mut prev_map: HashMap<u32, &AlertConditionState> = HashMap::new();
    if let Some(prev) = prev {
        for state in prev {
            prev_map.insert(state.id, state);
        }
    }

    let mut changes = Vec::new();
    for state in curr {
        match prev_map.get(&state.id) {
            None => changes.push(state.clone()),
            Some(prev_state) => {
                if *prev_state != state {
                    changes.push(state.clone());
                }
            }
        }
    }
    changes
}

fn compute_delta(prev: Option<&RealtimeSnapshot>, curr: &RealtimeSnapshot) -> RealtimeDelta {
    let mut plot_changes = HashMap::new();
    for (id, series) in &curr.plots {
        let prev_series = prev.and_then(|p| p.plots.get(id));
        let diff = series_diff(prev_series, series);
        if !diff.is_empty() {
            plot_changes.insert(id.clone(), diff);
        }
    }

    let bgcolors = series_diff(prev.map(|p| &p.bgcolors), &curr.bgcolors);
    let barcolors = series_diff(prev.map(|p| &p.barcolors), &curr.barcolors);

    let plot_candles = candle_deltas(prev.map(|p| p.plot_candles.as_slice()), &curr.plot_candles);
    let plot_bars = bar_deltas(prev.map(|p| p.plot_bars.as_slice()), &curr.plot_bars);

    let hlines = match prev {
        Some(prev) if prev.hlines == curr.hlines => None,
        _ => Some(curr.hlines.clone()),
    };
    let fills = match prev {
        Some(prev) if prev.fills == curr.fills => None,
        _ => Some(curr.fills.clone()),
    };
    let plot_definitions = match prev {
        Some(prev) if prev.plot_definitions == curr.plot_definitions => None,
        _ => Some(curr.plot_definitions.clone()),
    };

    let lines = diff_objects_by_id(
        prev.map(|p| p.lines.as_slice()).unwrap_or(&[]),
        &curr.lines,
        |item| item.id,
    );
    let labels = diff_objects_by_id(
        prev.map(|p| p.labels.as_slice()).unwrap_or(&[]),
        &curr.labels,
        |item| item.id,
    );
    let boxes = diff_objects_by_id(
        prev.map(|p| p.boxes.as_slice()).unwrap_or(&[]),
        &curr.boxes,
        |item| item.id,
    );
    let tables = diff_objects_by_id(
        prev.map(|p| p.tables.as_slice()).unwrap_or(&[]),
        &curr.tables,
        |item| item.id,
    );
    let polylines = diff_objects_by_id(
        prev.map(|p| p.polylines.as_slice()).unwrap_or(&[]),
        &curr.polylines,
        |item| item.id,
    );
    let linefills = diff_objects_by_id(
        prev.map(|p| p.linefills.as_slice()).unwrap_or(&[]),
        &curr.linefills,
        |item| item.id,
    );

    let alert_definitions = match prev {
        Some(prev) if prev.alert_definitions == curr.alert_definitions => None,
        _ => Some(curr.alert_definitions.clone()),
    };
    let alert_conditions = diff_alert_conditions(prev.map(|p| &p.alert_conditions), &curr.alert_conditions);

    let strategy_state = match (&curr.strategy_state, prev.and_then(|p| p.strategy_state.as_ref())) {
        (Some(curr_state), Some(prev_state)) if curr_state == prev_state => None,
        (Some(curr_state), _) => Some(curr_state.clone()),
        _ => None,
    };

    RealtimeDelta {
        bar_index: curr.bar_index,
        bar_time: curr.bar_time,
        plots: plot_changes,
        bgcolors,
        barcolors,
        plot_candles,
        plot_bars,
        hlines,
        fills,
        plot_definitions,
        lines,
        labels,
        boxes,
        tables,
        polylines,
        linefills,
        alerts: curr.alerts.clone(),
        alert_definitions,
        alert_conditions,
        strategy_state,
    }
}

fn update_from_snapshot(
    session_id: &str,
    session: &mut RealtimeSession,
    include_snapshot: bool,
) -> UpdateResult {
    let snapshot = session.interpreter.snapshot(true);
    let delta = compute_delta(session.last_snapshot.as_ref(), &snapshot);
    session.last_snapshot = Some(snapshot.clone());
    let event = serde_json::to_value(RealtimeWsEvent::Delta {
        session_id: session_id.to_string(),
        delta: delta.clone(),
    })
    .unwrap_or_else(|_| serde_json::json!({"type": "error", "message": "Failed to serialize delta"}));

    UpdateResult {
        delta,
        snapshot: if include_snapshot { Some(snapshot) } else { None },
        event,
        broadcaster: session.broadcaster.clone(),
    }
}

fn touch_and_check_rate_limit(
    session: &mut RealtimeSession,
    now: Instant,
    limit: Option<u32>,
) -> Result<(), HandlerError> {
    if let Some(limit) = limit {
        if !session.rate_limit.allow(now, limit) {
            return Err(error_response(
                StatusCode::TOO_MANY_REQUESTS,
                "RATE_LIMIT",
                "Realtime update rate limit exceeded.",
            ));
        }
    }
    session.last_activity = now;
    Ok(())
}

async fn apply_bar_update(
    state: &AppState,
    session_id: &str,
    input: RealtimeUpdateInput,
) -> Result<UpdateResult, HandlerError> {
    state.cleanup_realtime_sessions().await;
    let mut sessions = state.realtime_sessions_mut().await;
    let session = sessions.get_mut(session_id).ok_or_else(|| {
        error_response(
            StatusCode::NOT_FOUND,
            "SESSION_NOT_FOUND",
            format!("Realtime session {} not found.", session_id),
        )
    })?;

    let now = Instant::now();
    touch_and_check_rate_limit(
        session,
        now,
        state.realtime_config().rate_limit_per_sec,
    )?;

    if input.bid.is_some() || input.ask.is_some() {
        session.interpreter.set_quote(input.bid, input.ask);
    }

    let bar = bar_from_data(&input.bar);
    session
        .interpreter
        .process_realtime_bar(bar, input.is_new_bar, input.is_confirmed)
        .map_err(|e| error_response(StatusCode::INTERNAL_SERVER_ERROR, "EXECUTION_ERROR", e.to_string()))?;

    Ok(update_from_snapshot(session_id, session, input.include_snapshot))
}

async fn apply_tick_update(
    state: &AppState,
    session_id: &str,
    input: RealtimeTickInput,
) -> Result<UpdateResult, HandlerError> {
    state.cleanup_realtime_sessions().await;
    let mut sessions = state.realtime_sessions_mut().await;
    let session = sessions.get_mut(session_id).ok_or_else(|| {
        error_response(
            StatusCode::NOT_FOUND,
            "SESSION_NOT_FOUND",
            format!("Realtime session {} not found.", session_id),
        )
    })?;

    let now = Instant::now();
    touch_and_check_rate_limit(
        session,
        now,
        state.realtime_config().rate_limit_per_sec,
    )?;

    if input.bid.is_some() || input.ask.is_some() {
        session.interpreter.set_quote(input.bid, input.ask);
    }

    let aggregator = match session.tick_aggregator.as_mut() {
        Some(agg) => agg,
        None => {
            let agg = TickAggregator::new(&session.timeframe).map_err(|e| {
                error_response(StatusCode::BAD_REQUEST, "TIMEFRAME_ERROR", e)
            })?;
            session.tick_aggregator.insert(agg)
        }
    };

    let TickAggregation {
        bar,
        is_new_bar,
        confirmed_bar,
        is_confirmed,
    } = aggregator
        .update_tick(input.time, input.price, input.volume)
        .map_err(|e| error_response(StatusCode::BAD_REQUEST, "TICK_ERROR", e))?;

    if let Some(confirmed) = confirmed_bar {
        session
            .interpreter
            .process_realtime_bar(confirmed, false, true)
            .map_err(|e| error_response(StatusCode::INTERNAL_SERVER_ERROR, "EXECUTION_ERROR", e.to_string()))?;
    }

    let effective_confirmed = input.is_confirmed || is_confirmed;

    session
        .interpreter
        .process_realtime_bar(bar, is_new_bar, effective_confirmed)
        .map_err(|e| error_response(StatusCode::INTERNAL_SERVER_ERROR, "EXECUTION_ERROR", e.to_string()))?;

    Ok(update_from_snapshot(session_id, session, input.include_snapshot))
}

/// Start realtime execution session (optional history warmup)
pub async fn realtime_start(
    State(state): State<AppState>,
    Json(req): Json<RealtimeStartRequest>,
) -> Result<Json<RealtimeStartResponse>, (StatusCode, Json<ErrorResponse>)> {
    debug_log("=== REALTIME START ===");
    debug_log(&format!(
        "IR ID: {}, Symbol: {}, Timeframe: {}",
        req.ir_id, req.symbol, req.timeframe
    ));

    let program = state.get_ir(&req.ir_id).await.ok_or_else(|| {
        error_response(
            StatusCode::NOT_FOUND,
            "IR_NOT_FOUND",
            format!("IR with id {} not found. Compile first.", req.ir_id),
        )
    })?;

    let mut interpreter = pine_runtime::Interpreter::new(program.clone());
    let metadata = state.data_provider().get_symbol_metadata(&req.symbol).await.ok();
    let mut syminfo = build_syminfo(&req.symbol, &req.timeframe, metadata.as_ref());
    if let Some(suffix) = chart_suffix_from_timeframe(&req.timeframe) {
        if let Some(tickerid) = syminfo.tickerid.clone() {
            syminfo.tickerid = Some(format!("{tickerid}@{suffix}"));
            syminfo.main_tickerid = None;
        }
    }
    interpreter.set_syminfo(syminfo);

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
        }
    }

    let mut history_bars: Vec<Bar> = Vec::new();
    if let Some(history) = req.history.as_ref() {
        history_bars = history.iter().map(bar_from_data).collect();
    } else if req.range.is_some() || req.history_limit.is_some() {
        let limit = req.history_limit.or(Some(1000));
        history_bars = state
            .data_provider()
            .get_ohlcv(
                &req.symbol,
                &req.timeframe,
                req.range.as_ref().map(|r| r.from),
                req.range.as_ref().map(|r| r.to),
                limit,
            )
            .await
            .map_err(|e| {
                error_response(StatusCode::BAD_REQUEST, "DATA_ERROR", e.to_string())
            })?;
    }

    if !history_bars.is_empty() {
        interpreter.run(&history_bars).map_err(|e| {
            error_response(StatusCode::INTERNAL_SERVER_ERROR, "EXECUTION_ERROR", e.to_string())
        })?;
    }

    let snapshot = interpreter.snapshot(true);
    let session_id = Uuid::new_v4().to_string();
    let (broadcaster, _rx) = broadcast::channel(256);
    let now = Instant::now();
    state
        .insert_realtime_session(
            session_id.clone(),
            RealtimeSession {
                interpreter,
                symbol: req.symbol.clone(),
                timeframe: req.timeframe.clone(),
                tick_aggregator: None,
                last_snapshot: Some(snapshot.clone()),
                broadcaster,
                last_activity: now,
                rate_limit: RateLimitState::new(now),
            },
        )
        .await;

    Ok(Json(RealtimeStartResponse {
        session_id,
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        engine_semantics_version: "1.0.0".to_string(),
        pine_version: format!("{:?}", program.pine_version),
        ir_version: program.ir_version,
        builtins_version: program.builtins_version,
        history_bars: history_bars.len(),
        snapshot,
    }))
}

/// Update realtime bar (explicit bar data)
pub async fn realtime_update(
    State(state): State<AppState>,
    Json(req): Json<RealtimeUpdateRequest>,
) -> Result<Json<RealtimeUpdateResponse>, (StatusCode, Json<ErrorResponse>)> {
    let input = RealtimeUpdateInput {
        bar: req.bar,
        is_new_bar: req.is_new_bar,
        is_confirmed: req.is_confirmed,
        bid: req.bid,
        ask: req.ask,
        include_snapshot: req.include_snapshot,
    };
    let result = apply_bar_update(&state, &req.session_id, input).await?;
    let _ = result.broadcaster.send(result.event);

    Ok(Json(RealtimeUpdateResponse {
        session_id: req.session_id,
        delta: result.delta,
        snapshot: result.snapshot,
    }))
}

/// Update realtime bar from tick stream
pub async fn realtime_tick(
    State(state): State<AppState>,
    Json(req): Json<RealtimeTickRequest>,
) -> Result<Json<RealtimeUpdateResponse>, (StatusCode, Json<ErrorResponse>)> {
    let input = RealtimeTickInput {
        time: req.time,
        price: req.price,
        volume: req.volume.unwrap_or(0.0),
        bid: req.bid,
        ask: req.ask,
        is_confirmed: req.is_confirmed.unwrap_or(false),
        include_snapshot: req.include_snapshot,
    };

    let result = apply_tick_update(&state, &req.session_id, input).await?;
    let _ = result.broadcaster.send(result.event);

    Ok(Json(RealtimeUpdateResponse {
        session_id: req.session_id,
        delta: result.delta,
        snapshot: result.snapshot,
    }))
}

/// Stop realtime session
pub async fn realtime_stop(
    State(state): State<AppState>,
    Json(req): Json<RealtimeStopRequest>,
) -> Result<Json<RealtimeStopResponse>, (StatusCode, Json<ErrorResponse>)> {
    let removed = state.remove_realtime_session(&req.session_id).await.is_some();
    Ok(Json(RealtimeStopResponse { removed }))
}

/// WebSocket stream for realtime updates
pub async fn realtime_stream(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Path(session_id): Path<String>,
) -> impl IntoResponse {
    let sender = state.realtime_session_sender(&session_id).await;
    let Some(sender) = sender else {
        return error_response(
            StatusCode::NOT_FOUND,
            "SESSION_NOT_FOUND",
            format!("Realtime session {} not found.", session_id),
        )
        .into_response();
    };

    ws.on_upgrade(move |socket| realtime_socket(socket, state, session_id, sender))
}

async fn realtime_socket(
    mut socket: WebSocket,
    state: AppState,
    session_id: String,
    sender: broadcast::Sender<serde_json::Value>,
) {
    let mut rx = sender.subscribe();

    if let Some(snapshot) = state.realtime_session_snapshot(&session_id).await {
        let event = RealtimeWsEvent::Snapshot {
            session_id: session_id.clone(),
            snapshot,
        };
        if let Ok(text) = serde_json::to_string(&event) {
            let _ = socket.send(Message::Text(text)).await;
        }
    }

    loop {
        tokio::select! {
            msg = socket.recv() => {
                let Some(msg) = msg else { break; };
                match msg {
                    Ok(Message::Text(text)) => {
                        match serde_json::from_str::<RealtimeWsRequest>(&text) {
                            Ok(RealtimeWsRequest::Ping) => {
                                let _ = socket.send(Message::Text(
                                    serde_json::to_string(&RealtimeWsEvent::Pong).unwrap_or_else(|_| "{\"type\":\"pong\"}".to_string())
                                )).await;
                            }
                            Ok(RealtimeWsRequest::Snapshot) => {
                                if let Some(snapshot) = state.realtime_session_snapshot(&session_id).await {
                                    let event = RealtimeWsEvent::Snapshot {
                                        session_id: session_id.clone(),
                                        snapshot,
                                    };
                                    if let Ok(text) = serde_json::to_string(&event) {
                                        let _ = socket.send(Message::Text(text)).await;
                                    }
                                }
                            }
                            Ok(RealtimeWsRequest::Update { bar, is_new_bar, is_confirmed, bid, ask, include_snapshot }) => {
                                let input = RealtimeUpdateInput {
                                    bar,
                                    is_new_bar,
                                    is_confirmed,
                                    bid,
                                    ask,
                                    include_snapshot,
                                };
                                if let Ok(result) = apply_bar_update(&state, &session_id, input).await {
                                    let _ = result.broadcaster.send(result.event);
                                    if let Some(snapshot) = result.snapshot {
                                        let event = RealtimeWsEvent::Snapshot {
                                            session_id: session_id.clone(),
                                            snapshot,
                                        };
                                        if let Ok(text) = serde_json::to_string(&event) {
                                            let _ = socket.send(Message::Text(text)).await;
                                        }
                                    }
                                }
                            }
                            Ok(RealtimeWsRequest::Tick { time, price, volume, bid, ask, is_confirmed, include_snapshot }) => {
                                let input = RealtimeTickInput {
                                    time,
                                    price,
                                    volume: volume.unwrap_or(0.0),
                                    bid,
                                    ask,
                                    is_confirmed: is_confirmed.unwrap_or(false),
                                    include_snapshot,
                                };
                                if let Ok(result) = apply_tick_update(&state, &session_id, input).await {
                                    let _ = result.broadcaster.send(result.event);
                                    if let Some(snapshot) = result.snapshot {
                                        let event = RealtimeWsEvent::Snapshot {
                                            session_id: session_id.clone(),
                                            snapshot,
                                        };
                                        if let Ok(text) = serde_json::to_string(&event) {
                                            let _ = socket.send(Message::Text(text)).await;
                                        }
                                    }
                                }
                            }
                            Err(err) => {
                                let event = RealtimeWsEvent::Error { message: format!("Invalid request: {err}") };
                                if let Ok(text) = serde_json::to_string(&event) {
                                    let _ = socket.send(Message::Text(text)).await;
                                }
                            }
                        }
                    }
                    Ok(Message::Close(_)) => break,
                    Ok(_) => {}
                    Err(_) => break,
                }
            }
            recv = rx.recv() => {
                match recv {
                    Ok(value) => {
                        if let Ok(text) = serde_json::to_string(&value) {
                            let _ = socket.send(Message::Text(text)).await;
                        }
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) => {
                        continue;
                    }
                    Err(broadcast::error::RecvError::Closed) => break,
                }
            }
        }
    }
}
