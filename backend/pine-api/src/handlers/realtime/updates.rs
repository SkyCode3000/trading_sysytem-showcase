use super::*;

/// Update realtime bar (explicit bar data)
#[tracing::instrument(skip(state, req), fields(session_id = %req.session_id))]
pub async fn realtime_update(
    State(state): State<AppState>,
    Json(req): Json<RealtimeUpdateRequest>,
) -> Result<Response, Response> {
    if runtime_safety::realtime_isolated() {
        return state
            .realtime_workers()
            .update(req)
            .await
            .map(|body: serde_json::Value| Json(body).into_response())
            .map_err(realtime_worker_response_error);
    }
    ensure_inline_realtime_allowed().map_err(|error| error.into_response())?;
    let (body, events, broadcaster, rate_limit) = realtime_update_inline(&state, req).await?;
    for event in events {
        let _ = broadcaster.send(event);
    }

    let mut response = Json(body).into_response();
    if let Some(rate_limit) = rate_limit {
        insert_rate_limit_headers(response.headers_mut(), rate_limit);
    }
    Ok(response)
}

pub(crate) async fn realtime_update_inline(
    state: &AppState,
    req: RealtimeUpdateRequest,
) -> Result<
    (
        RealtimeUpdateResponse,
        Vec<serde_json::Value>,
        broadcast::Sender<serde_json::Value>,
        Option<RateLimitInfo>,
    ),
    Response,
> {
    let input = RealtimeUpdateInput {
        bar: req.bar,
        is_new_bar: req.is_new_bar,
        is_confirmed: req.is_confirmed,
        bid: req.bid,
        ask: req.ask,
        chart_left_visible_bar_time: req.chart_left_visible_bar_time,
        chart_right_visible_bar_time: req.chart_right_visible_bar_time,
        include_snapshot: req.include_snapshot,
    };
    let result = apply_bar_update(&state, &req.session_id, input).await?;

    let response = RealtimeUpdateResponse {
        session_id: req.session_id,
        delta: result.delta,
        snapshot: result.snapshot,
    };
    Ok((
        response,
        result.events,
        result.broadcaster,
        result.rate_limit,
    ))
}

/// Update realtime bar from tick stream
#[tracing::instrument(skip(state, req), fields(session_id = %req.session_id))]
pub async fn realtime_tick(
    State(state): State<AppState>,
    Json(req): Json<RealtimeTickRequest>,
) -> Result<Response, Response> {
    if runtime_safety::realtime_isolated() {
        return state
            .realtime_workers()
            .tick(req)
            .await
            .map(|body: serde_json::Value| Json(body).into_response())
            .map_err(realtime_worker_response_error);
    }
    ensure_inline_realtime_allowed().map_err(|error| error.into_response())?;
    let (body, events, broadcaster, rate_limit) = realtime_tick_inline(&state, req).await?;
    for event in events {
        let _ = broadcaster.send(event);
    }

    let mut response = Json(body).into_response();
    if let Some(rate_limit) = rate_limit {
        insert_rate_limit_headers(response.headers_mut(), rate_limit);
    }
    Ok(response)
}

pub(crate) async fn realtime_tick_inline(
    state: &AppState,
    req: RealtimeTickRequest,
) -> Result<
    (
        RealtimeUpdateResponse,
        Vec<serde_json::Value>,
        broadcast::Sender<serde_json::Value>,
        Option<RateLimitInfo>,
    ),
    Response,
> {
    let input = RealtimeTickInput {
        time: req.time,
        price: req.price,
        volume: req.volume.unwrap_or(0.0),
        bid: req.bid,
        ask: req.ask,
        is_confirmed: req.is_confirmed.unwrap_or(false),
        chart_left_visible_bar_time: req.chart_left_visible_bar_time,
        chart_right_visible_bar_time: req.chart_right_visible_bar_time,
        include_snapshot: req.include_snapshot,
    };

    let result = apply_tick_update(&state, &req.session_id, input).await?;

    let response = RealtimeUpdateResponse {
        session_id: req.session_id,
        delta: result.delta,
        snapshot: result.snapshot,
    };
    Ok((
        response,
        result.events,
        result.broadcaster,
        result.rate_limit,
    ))
}

/// Stop realtime session
#[tracing::instrument(skip(state, req), fields(session_id = %req.session_id))]
pub async fn realtime_stop(
    State(state): State<AppState>,
    Json(req): Json<RealtimeStopRequest>,
) -> Result<Json<RealtimeStopResponse>, (StatusCode, Json<ErrorResponse>)> {
    let worker_removed = state.realtime_workers().stop(&req.session_id).await;
    let removed = state
        .remove_realtime_session(&req.session_id)
        .await
        .is_some()
        || worker_removed;
    Ok(Json(RealtimeStopResponse { removed }))
}
