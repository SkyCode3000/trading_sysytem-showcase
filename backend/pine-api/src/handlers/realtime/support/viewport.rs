use super::*;

pub(in crate::handlers::realtime) fn apply_viewport_update(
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
