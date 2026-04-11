use super::*;

#[derive(Debug, Deserialize)]
pub(super) struct RealtimeUpdateInput {
    pub(super) bar: BarData,
    pub(super) is_new_bar: bool,
    pub(super) is_confirmed: bool,
    pub(super) bid: Option<f64>,
    pub(super) ask: Option<f64>,
    pub(super) chart_left_visible_bar_time: Option<i64>,
    pub(super) chart_right_visible_bar_time: Option<i64>,
    pub(super) include_snapshot: bool,
}

#[derive(Debug, Deserialize)]
pub(super) struct RealtimeTickInput {
    pub(super) time: i64,
    pub(super) price: f64,
    pub(super) volume: f64,
    pub(super) bid: Option<f64>,
    pub(super) ask: Option<f64>,
    pub(super) is_confirmed: bool,
    pub(super) chart_left_visible_bar_time: Option<i64>,
    pub(super) chart_right_visible_bar_time: Option<i64>,
    pub(super) include_snapshot: bool,
}

#[derive(Debug, Clone)]
pub(super) struct BarUpdate {
    pub(super) bar: BarData,
    pub(super) is_new_bar: bool,
    pub(super) is_confirmed: bool,
    pub(super) confirmed_bar: Option<BarData>,
}

#[derive(Debug, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub(super) enum RealtimeWsEvent {
    Delta {
        session_id: String,
        delta: RealtimeDelta,
    },
    Snapshot {
        session_id: String,
        snapshot: RealtimeSnapshot,
    },
    Bar {
        session_id: String,
        bar: BarData,
        is_new_bar: bool,
        is_confirmed: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        confirmed_bar: Option<BarData>,
    },
    Pong,
    Error {
        message: String,
    },
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub(super) enum RealtimeWsRequest {
    Update {
        bar: BarData,
        is_new_bar: bool,
        is_confirmed: bool,
        #[serde(default)]
        bid: Option<f64>,
        #[serde(default)]
        ask: Option<f64>,
        #[serde(default)]
        chart_left_visible_bar_time: Option<i64>,
        #[serde(default)]
        chart_right_visible_bar_time: Option<i64>,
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
        chart_left_visible_bar_time: Option<i64>,
        #[serde(default)]
        chart_right_visible_bar_time: Option<i64>,
        #[serde(default)]
        include_snapshot: bool,
    },
    Snapshot,
    Ping,
}

#[derive(Debug)]
pub(super) struct UpdateResult {
    pub(super) delta: RealtimeDelta,
    pub(super) snapshot: Option<RealtimeSnapshot>,
    pub(super) events: Vec<serde_json::Value>,
    pub(super) broadcaster: broadcast::Sender<serde_json::Value>,
    pub(super) rate_limit: Option<RateLimitInfo>,
}

pub(super) fn bar_from_data(data: &BarData) -> Bar {
    Bar {
        time: data.time,
        open: data.open,
        high: data.high,
        low: data.low,
        close: data.close,
        close_time: None,
        volume: data.volume,
    }
}

pub(super) fn bar_to_data(bar: &Bar) -> BarData {
    BarData {
        time: bar.time,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
    }
}

pub(super) fn update_from_snapshot(
    session_id: &str,
    session: &mut RealtimeSession,
    include_snapshot: bool,
    bar_update: Option<BarUpdate>,
    rate_limit: Option<RateLimitInfo>,
) -> UpdateResult {
    let snapshot = session.interpreter.snapshot(true);
    let delta = compute_delta(session.last_snapshot.as_ref(), &snapshot);
    session.last_snapshot = Some(snapshot.clone());
    let mut events = Vec::new();
    if let Some(bar_update) = bar_update {
        let bar_event = serde_json::to_value(RealtimeWsEvent::Bar {
            session_id: session_id.to_string(),
            bar: bar_update.bar,
            is_new_bar: bar_update.is_new_bar,
            is_confirmed: bar_update.is_confirmed,
            confirmed_bar: bar_update.confirmed_bar,
        })
        .unwrap_or_else(
            |_| serde_json::json!({"type": "error", "message": "Failed to serialize bar"}),
        );
        events.push(bar_event);
    }
    let delta_event = serde_json::to_value(RealtimeWsEvent::Delta {
        session_id: session_id.to_string(),
        delta: delta.clone(),
    })
    .unwrap_or_else(
        |_| serde_json::json!({"type": "error", "message": "Failed to serialize delta"}),
    );
    events.push(delta_event);

    UpdateResult {
        delta,
        snapshot: if include_snapshot {
            Some(snapshot)
        } else {
            None
        },
        events,
        broadcaster: session.broadcaster.clone(),
        rate_limit,
    }
}

pub(super) fn handler_error_to_response(err: HandlerError) -> Response {
    err.into_response()
}

pub(super) fn header_value_from_u64(value: u64) -> Option<HeaderValue> {
    HeaderValue::from_str(&value.to_string()).ok()
}

pub(super) fn insert_rate_limit_headers(headers: &mut HeaderMap, info: RateLimitInfo) {
    if let Some(value) = header_value_from_u64(info.limit as u64) {
        headers.insert(
            axum::http::HeaderName::from_static("ratelimit-limit"),
            value,
        );
    }
    if let Some(value) = header_value_from_u64(info.remaining as u64) {
        headers.insert(
            axum::http::HeaderName::from_static("ratelimit-remaining"),
            value,
        );
    }
    if let Some(value) = header_value_from_u64(info.reset_after_secs) {
        headers.insert(
            axum::http::HeaderName::from_static("ratelimit-reset"),
            value,
        );
    }
}

pub(super) fn touch_and_check_rate_limit(
    session: &mut RealtimeSession,
    now: Instant,
    limit: Option<u32>,
) -> Result<Option<RateLimitInfo>, Response> {
    if let Some(limit) = limit {
        let info = session.rate_limit.check(now, limit);
        if !info.allowed {
            let mut response = error_response_with_code(
                StatusCode::TOO_MANY_REQUESTS,
                ErrorCode::ApiRateLimit,
                "Realtime update rate limit exceeded.",
                ErrorMetadata::default(),
            )
            .into_response();
            let headers = response.headers_mut();
            insert_rate_limit_headers(headers, info);
            if let Some(value) = header_value_from_u64(info.reset_after_secs) {
                headers.insert(header::RETRY_AFTER, value);
            }
            return Err(response);
        }
        session.last_activity = now;
        return Ok(Some(info));
    }
    session.last_activity = now;
    Ok(None)
}

pub(super) fn apply_execution_model(interpreter: &mut Interpreter, model: ExecutionModelState) {
    if let Some(state) = interpreter.strategy_state_mut() {
        if let Some(slippage_bps) = model.slippage_bps {
            state.slippage = slippage_bps / 10000.0;
        }
        if let Some(fee_bps) = model.fee_bps {
            state.commission_type = pine_ir::program::CommissionType::Percent;
            state.commission = fee_bps / 100.0;
        }
    }
}

pub(super) fn trim_history(history: &mut Vec<Bar>, limit: Option<usize>) {
    let Some(limit) = limit else {
        return;
    };
    if history.len() <= limit {
        return;
    }
    let excess = history.len() - limit;
    history.drain(0..excess);
}

pub(super) fn merge_history_bars(history: &mut Vec<Bar>, incoming: Vec<Bar>) {
    if incoming.is_empty() {
        return;
    }
    let mut map: HashMap<i64, Bar> = HashMap::new();
    for bar in history.iter() {
        map.insert(bar.time, bar.clone());
    }
    for bar in incoming {
        map.insert(bar.time, bar);
    }
    let mut merged: Vec<Bar> = map.into_values().collect();
    merged.sort_by_key(|bar| bar.time);
    *history = merged;
}

pub(super) fn update_history_with_confirmed_bar(session: &mut RealtimeSession, bar: &Bar) {
    match session.history_bars.last_mut() {
        Some(last) => {
            if bar.time < last.time {
                return;
            }
            if bar.time == last.time {
                *last = bar.clone();
            } else {
                session.history_bars.push(bar.clone());
            }
        }
        None => {
            session.history_bars.push(bar.clone());
        }
    }
    session.open_bar = false;
    trim_history(&mut session.history_bars, session.history_limit);
}

pub(super) fn update_history_with_bar(
    session: &mut RealtimeSession,
    bar: &Bar,
    is_new_bar: bool,
    is_confirmed: bool,
) {
    if is_new_bar {
        match session.history_bars.last_mut() {
            Some(last) => {
                if bar.time <= last.time {
                    *last = bar.clone();
                } else {
                    session.history_bars.push(bar.clone());
                }
            }
            None => session.history_bars.push(bar.clone()),
        }
    } else if let Some(last) = session.history_bars.last_mut() {
        if bar.time < last.time {
            return;
        }
        *last = bar.clone();
    } else {
        session.history_bars.push(bar.clone());
    }
    session.open_bar = !is_confirmed;
    trim_history(&mut session.history_bars, session.history_limit);
}

pub(super) fn apply_viewport_update(
    session: &mut RealtimeSession,
    left: Option<i64>,
    right: Option<i64>,
) -> bool {
    let mut changed = false;
    if let Some(left) = left {
        if session.chart_left_visible_bar_time != Some(left) {
            session.chart_left_visible_bar_time = Some(left);
            changed = true;
        }
    }
    if let Some(right) = right {
        if session.chart_right_visible_bar_time != Some(right) {
            session.chart_right_visible_bar_time = Some(right);
            changed = true;
        }
    }
    changed
}

pub(super) fn rebuild_interpreter(session: &mut RealtimeSession) -> Result<(), HandlerError> {
    let program = session.interpreter.program().clone();
    let mut interpreter = Interpreter::new(program);
    interpreter.set_data_provider(session.runtime_data_provider.clone());
    interpreter.set_syminfo(session.syminfo.clone());
    interpreter.set_chart_viewport_time(
        session.chart_left_visible_bar_time,
        session.chart_right_visible_bar_time,
    );
    for (id, value) in session.inputs.iter() {
        interpreter.set_input(id, value.clone());
    }
    apply_execution_model(&mut interpreter, session.execution_model);
    if !session.history_bars.is_empty() {
        let result = if session.open_bar {
            interpreter.run_realtime(&session.history_bars)
        } else {
            interpreter.run(&session.history_bars)
        };
        let execution = result.map_err(|e| error_response(ApiError::from(e)))?;
        update_runtime_performance(session, &execution.performance);
    } else {
        session.runtime_performance = None;
    }
    session.interpreter = interpreter;
    session.last_snapshot = None;
    Ok(())
}

pub(super) fn update_runtime_performance(
    session: &mut RealtimeSession,
    perf: &pine_runtime::interpreter::ExecutionPerformance,
) {
    session.processed_bars_total = session.processed_bars_total.saturating_add(perf.bars_out);
    session.runtime_performance = Some(runtime_performance_response(
        perf,
        Some(session.processed_bars_total),
        Vec::new(),
    ));
}
