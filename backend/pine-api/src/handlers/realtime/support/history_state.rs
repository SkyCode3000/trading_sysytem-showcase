use super::*;

pub(in crate::handlers::realtime) fn trim_history(history: &mut Vec<Bar>, limit: Option<usize>) {
    let Some(limit) = limit else {
        return;
    };
    if history.len() <= limit {
        return;
    }
    let excess = history.len() - limit;
    history.drain(0..excess);
}

pub(in crate::handlers::realtime) fn merge_history_bars(
    history: &mut Vec<Bar>,
    incoming: Vec<Bar>,
) {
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

pub(in crate::handlers::realtime) fn update_history_with_confirmed_bar(
    session: &mut RealtimeSession,
    bar: &Bar,
) {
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

pub(in crate::handlers::realtime) fn update_history_with_bar(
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
