use super::*;

/// Extend realtime history and rebuild interpreter
#[tracing::instrument(skip(state, req), fields(session_id = %req.session_id))]
pub async fn realtime_history(
    State(state): State<AppState>,
    Json(req): Json<RealtimeHistoryRequest>,
) -> Result<Response, (StatusCode, Json<ErrorResponse>)> {
    if runtime_safety::realtime_isolated() {
        let body = state
            .realtime_workers()
            .history(req)
            .await
            .map_err(realtime_worker_error)?;
        return Ok(Json(body).into_response());
    }
    ensure_inline_realtime_allowed()?;
    let response = realtime_history_inline(&state, req).await?;
    Ok(Json(response).into_response())
}

pub(crate) async fn realtime_history_inline(
    state: &AppState,
    req: RealtimeHistoryRequest,
) -> Result<RealtimeHistoryResponse, (StatusCode, Json<ErrorResponse>)> {
    state.cleanup_realtime_sessions().await;
    let mut sessions = state.realtime_sessions_mut().await;
    let session = sessions.get_mut(&req.session_id).ok_or_else(|| {
        error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Realtime session {} not found.", req.session_id),
            ErrorMetadata::default(),
        )
    })?;

    let client_history = req.history.is_some();
    let mut incoming = if let Some(history) = req.history {
        history
            .into_iter()
            .map(|data| bar_from_data(&data))
            .collect()
    } else {
        let limit = req.limit.or(Some(1000));
        state
            .data_provider()
            .get_ohlcv(
                &session.symbol,
                &session.timeframe,
                req.start_time,
                req.end_time,
                limit,
            )
            .await
            .map_err(|e| error_response(ApiError::from(e)))?
    };

    if !incoming.is_empty() {
        incoming.sort_by_key(|bar| bar.time);
        incoming.dedup_by_key(|bar| bar.time);
    }
    let response_bars: Vec<BarData> = if client_history {
        Vec::new()
    } else {
        incoming.iter().map(bar_to_data).collect()
    };

    if client_history {
        session.history_bars = incoming;
    } else {
        merge_history_bars(&mut session.history_bars, incoming);
    }
    if let Some(limit) = session.history_limit.as_mut() {
        *limit = (*limit).max(session.history_bars.len());
    }

    // Run the heavy interpreter rebuild in a blocking thread so the tokio
    // event loop stays responsive to /health and other requests.
    let program = session.interpreter.program().clone();
    let data_provider = session.runtime_data_provider.clone();
    let syminfo = session.syminfo.clone();
    let chart_left = session.chart_left_visible_bar_time;
    let chart_right = session.chart_right_visible_bar_time;
    let inputs = session.inputs.clone();
    let execution_model = session.execution_model;
    let history_bars = session.history_bars.clone();
    let open_bar = session.open_bar;

    let (new_interpreter, perf) = tokio::task::block_in_place(|| {
        let mut interp = Interpreter::new(program);
        interp.set_data_provider(data_provider);
        interp.set_syminfo(syminfo);
        interp.set_chart_viewport_time(chart_left, chart_right);
        for (id, value) in inputs.iter() {
            interp.set_input(id, value.clone());
        }
        apply_execution_model(&mut interp, execution_model);
        if history_bars.is_empty() {
            return Ok::<_, pine_runtime::RuntimeError>((interp, None));
        }
        let result = if open_bar {
            interp.run_realtime(&history_bars)
        } else {
            interp.run(&history_bars)
        }?;
        Ok((interp, Some(result.performance)))
    })
    .map_err(|e| error_response(ApiError::from(e)))?;

    session.interpreter = new_interpreter;
    session.last_snapshot = None;
    if let Some(perf) = perf {
        update_runtime_performance(session, &perf);
    } else {
        session.runtime_performance = None;
    }

    let snapshot = session.interpreter.snapshot(true);
    session.last_snapshot = Some(snapshot.clone());

    let compile_perf = state
        .get_compile_perf(&session.ir_id)
        .await
        .map(|perf| compile_performance_response(&perf, false));
    let performance = if compile_perf.is_some() || session.runtime_performance.is_some() {
        Some(PerformanceResponse {
            compile: compile_perf,
            runtime: session.runtime_performance.clone(),
        })
    } else {
        None
    };

    Ok(RealtimeHistoryResponse {
        session_id: req.session_id,
        history_bars: session.history_bars.len(),
        snapshot,
        bars: response_bars,
        performance,
    })
}
