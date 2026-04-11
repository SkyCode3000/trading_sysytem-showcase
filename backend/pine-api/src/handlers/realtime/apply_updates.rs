use super::*;

pub(super) async fn apply_bar_update(
    state: &AppState,
    session_id: &str,
    input: RealtimeUpdateInput,
) -> Result<UpdateResult, Response> {
    state.cleanup_realtime_sessions().await;
    let mut sessions = state.realtime_sessions_mut().await;
    let session = sessions.get_mut(session_id).ok_or_else(|| {
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Realtime session {} not found.", session_id),
            ErrorMetadata::default(),
        )
        .into_response()
    })?;

    let now = Instant::now();
    let rate_limit =
        touch_and_check_rate_limit(session, now, state.realtime_config().rate_limit_per_sec)?;

    if apply_viewport_update(
        session,
        input.chart_left_visible_bar_time,
        input.chart_right_visible_bar_time,
    ) {
        tokio::task::block_in_place(|| rebuild_interpreter(session))
            .map_err(handler_error_to_response)?;
    }

    if input.bid.is_some() || input.ask.is_some() {
        session.interpreter.set_quote(input.bid, input.ask);
    }

    let mut bar = bar_from_data(&input.bar);
    if input.is_confirmed {
        let close_time = timeframe_close_time_ms(&session.timeframe, bar.time).or(Some(bar.time));
        bar.close_time = close_time;
        session.interpreter.set_realtime_bar_close_time(close_time);
    } else {
        session.interpreter.set_realtime_bar_close_time(None);
    }
    update_history_with_bar(session, &bar, input.is_new_bar, input.is_confirmed);
    session
        .interpreter
        .process_realtime_bar(bar, input.is_new_bar, input.is_confirmed)
        .map_err(|e| error_response(ApiError::from(e)).into_response())?;

    let bar_update = BarUpdate {
        bar: input.bar.clone(),
        is_new_bar: input.is_new_bar,
        is_confirmed: input.is_confirmed,
        confirmed_bar: None,
    };

    Ok(update_from_snapshot(
        session_id,
        session,
        input.include_snapshot,
        Some(bar_update),
        rate_limit,
    ))
}

pub(super) async fn apply_tick_update(
    state: &AppState,
    session_id: &str,
    input: RealtimeTickInput,
) -> Result<UpdateResult, Response> {
    state.cleanup_realtime_sessions().await;
    let mut sessions = state.realtime_sessions_mut().await;
    let session = sessions.get_mut(session_id).ok_or_else(|| {
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Realtime session {} not found.", session_id),
            ErrorMetadata::default(),
        )
        .into_response()
    })?;

    let now = Instant::now();
    let rate_limit =
        touch_and_check_rate_limit(session, now, state.realtime_config().rate_limit_per_sec)?;

    if apply_viewport_update(
        session,
        input.chart_left_visible_bar_time,
        input.chart_right_visible_bar_time,
    ) {
        tokio::task::block_in_place(|| rebuild_interpreter(session))
            .map_err(handler_error_to_response)?;
    }

    if input.bid.is_some() || input.ask.is_some() {
        session.interpreter.set_quote(input.bid, input.ask);
    }

    let aggregator = match session.tick_aggregator.as_mut() {
        Some(agg) => agg,
        None => {
            let agg = TickAggregator::new(&session.timeframe).map_err(|e| {
                error_response_with_code(
                    StatusCode::BAD_REQUEST,
                    ErrorCode::ApiInvalidRequest,
                    e,
                    ErrorMetadata::default(),
                )
                .into_response()
            })?;
            session.tick_aggregator.insert(agg)
        }
    };

    let TickAggregation {
        bar,
        is_new_bar,
        confirmed_bar,
        is_confirmed,
        bar_close_time,
        confirmed_close_time,
    } = aggregator
        .update_tick(input.time, input.price, input.volume)
        .map_err(|e| {
            error_response_with_code(
                StatusCode::BAD_REQUEST,
                ErrorCode::ApiInvalidRequest,
                e,
                ErrorMetadata::default(),
            )
            .into_response()
        })?;

    tracing::debug!(
        session_id = %session_id,
        input_time = input.time,
        bar_time = bar.time,
        is_new_bar = is_new_bar,
        "TickAggregator result"
    );

    let confirmed_data = confirmed_bar.as_ref().map(bar_to_data);
    if let Some(mut confirmed) = confirmed_bar {
        confirmed.close_time = confirmed_close_time;
        session
            .interpreter
            .set_realtime_bar_close_time(confirmed_close_time);
        update_history_with_confirmed_bar(session, &confirmed);
        session
            .interpreter
            .process_realtime_bar(confirmed, false, true)
            .map_err(|e| error_response(ApiError::from(e)).into_response())?;
    }

    let effective_confirmed = input.is_confirmed || is_confirmed;
    let mut bar = bar;

    if effective_confirmed {
        let close_time = bar_close_time.or(Some(input.time));
        bar.close_time = close_time;
        session.interpreter.set_realtime_bar_close_time(close_time);
    } else {
        session.interpreter.set_realtime_bar_close_time(None);
    }
    update_history_with_bar(session, &bar, is_new_bar, effective_confirmed);
    session
        .interpreter
        .process_realtime_bar(bar.clone(), is_new_bar, effective_confirmed)
        .map_err(|e| error_response(ApiError::from(e)).into_response())?;

    let bar_update = BarUpdate {
        bar: bar_to_data(&bar),
        is_new_bar,
        is_confirmed: effective_confirmed,
        confirmed_bar: confirmed_data,
    };

    Ok(update_from_snapshot(
        session_id,
        session,
        input.include_snapshot,
        Some(bar_update),
        rate_limit,
    ))
}
