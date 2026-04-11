use super::*;

pub(in crate::handlers::realtime) fn update_from_snapshot(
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
    push_bar_update_event(&mut events, session_id, bar_update);
    push_delta_event(&mut events, session_id, &delta);

    UpdateResult {
        delta,
        snapshot: include_snapshot.then_some(snapshot),
        events,
        broadcaster: session.broadcaster.clone(),
        rate_limit,
    }
}

fn push_bar_update_event(
    events: &mut Vec<serde_json::Value>,
    session_id: &str,
    bar_update: Option<BarUpdate>,
) {
    let Some(bar_update) = bar_update else {
        return;
    };
    let bar_event = serde_json::to_value(RealtimeWsEvent::Bar {
        session_id: session_id.to_string(),
        bar: bar_update.bar,
        is_new_bar: bar_update.is_new_bar,
        is_confirmed: bar_update.is_confirmed,
        confirmed_bar: bar_update.confirmed_bar,
    })
    .unwrap_or_else(|_| serde_json::json!({"type": "error", "message": "Failed to serialize bar"}));
    events.push(bar_event);
}

fn push_delta_event(events: &mut Vec<serde_json::Value>, session_id: &str, delta: &RealtimeDelta) {
    let delta_event = serde_json::to_value(RealtimeWsEvent::Delta {
        session_id: session_id.to_string(),
        delta: delta.clone(),
    })
    .unwrap_or_else(
        |_| serde_json::json!({"type": "error", "message": "Failed to serialize delta"}),
    );
    events.push(delta_event);
}
