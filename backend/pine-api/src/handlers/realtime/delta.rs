use super::*;

pub(super) fn series_diff<T: Clone + PartialEq>(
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

pub(super) fn series_diff_f64(prev: Option<&Vec<f64>>, curr: &Vec<f64>) -> Vec<IndexedValue<f64>> {
    let prev_len = prev.map(|v| v.len()).unwrap_or(0);
    let curr_len = curr.len();
    let mut out = Vec::new();
    if prev_len < curr_len {
        for idx in prev_len..curr_len {
            out.push(IndexedValue {
                index: idx,
                value: curr.get(idx).copied(),
            });
        }
        return out;
    }
    if prev_len == curr_len && curr_len > 0 {
        let idx = curr_len - 1;
        let prev_last = prev.and_then(|v| v.get(idx)).copied();
        let curr_last = curr.get(idx).copied();
        let changed = match (prev_last, curr_last) {
            (Some(prev), Some(curr)) => !(prev == curr || (prev.is_nan() && curr.is_nan())),
            (None, None) => false,
            _ => true,
        };
        if changed {
            out.push(IndexedValue {
                index: idx,
                value: curr_last,
            });
        }
    }
    out
}

pub(super) fn series_indices<T: Clone + PartialEq>(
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

pub(super) fn value_at<T: Clone>(values: &Vec<Option<T>>, idx: usize) -> Option<T> {
    values.get(idx).cloned().unwrap_or(None)
}

pub(super) fn diff_objects_by_id<T, F>(prev: &[T], curr: &[T], id_fn: F) -> ObjectDelta<T>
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

pub(super) fn candle_deltas(prev: Option<&[CandlePlot]>, curr: &[CandlePlot]) -> Vec<CandleDelta> {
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

pub(super) fn bar_deltas(prev: Option<&[BarPlot]>, curr: &[BarPlot]) -> Vec<BarDelta> {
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

pub(super) fn diff_alert_conditions(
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

pub(super) fn compute_delta(
    prev: Option<&RealtimeSnapshot>,
    curr: &RealtimeSnapshot,
) -> RealtimeDelta {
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
    let equity_curve = series_diff_f64(prev.map(|p| &p.equity_curve), &curr.equity_curve);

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
    let alert_conditions =
        diff_alert_conditions(prev.map(|p| &p.alert_conditions), &curr.alert_conditions);

    let strategy_state = match (
        &curr.strategy_state,
        prev.and_then(|p| p.strategy_state.as_ref()),
    ) {
        (Some(curr_state), Some(prev_state)) if curr_state == prev_state => None,
        (Some(curr_state), _) => Some(curr_state.clone()),
        _ => None,
    };
    let metrics = match (&curr.metrics, prev.and_then(|p| p.metrics.as_ref())) {
        (Some(curr_metrics), Some(prev_metrics)) if curr_metrics == prev_metrics => None,
        (Some(curr_metrics), _) => Some(curr_metrics.clone()),
        _ => None,
    };

    RealtimeDelta {
        bar_index: curr.bar_index,
        bar_time: curr.bar_time,
        plots: plot_changes,
        bgcolors,
        barcolors,
        equity_curve,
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
        metrics,
    }
}
