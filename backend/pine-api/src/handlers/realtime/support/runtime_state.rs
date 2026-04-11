use super::*;

pub(in crate::handlers::realtime) fn rebuild_interpreter(
    session: &mut RealtimeSession,
) -> Result<(), HandlerError> {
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

pub(in crate::handlers::realtime) fn update_runtime_performance(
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
