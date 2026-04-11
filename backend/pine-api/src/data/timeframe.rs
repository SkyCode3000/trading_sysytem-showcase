use pine_runtime::interpreter::Bar;

pub(super) fn normalize_binance_interval(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.chars().all(|c| c.is_ascii_digit()) {
        let minutes = trimmed.parse::<i64>().ok()?;
        return map_minutes_interval(minutes);
    }
    let last = trimmed.chars().last()?;
    let number = &trimmed[..trimmed.len().saturating_sub(1)];
    let multiplier = if number.is_empty() {
        1
    } else {
        number.parse::<i64>().ok()?
    };
    match last {
        'm' => map_minutes_interval(multiplier),
        'h' | 'H' => map_minutes_interval(multiplier * 60),
        'd' | 'D' => match multiplier {
            1 => Some("1d".to_string()),
            3 => Some("3d".to_string()),
            _ => None,
        },
        'w' | 'W' => (multiplier == 1).then_some("1w".to_string()),
        'M' => (multiplier == 1).then_some("1M".to_string()),
        _ => None,
    }
}

fn map_minutes_interval(minutes: i64) -> Option<String> {
    match minutes {
        1 | 3 | 5 | 15 | 30 => Some(format!("{minutes}m")),
        60 => Some("1h".to_string()),
        120 => Some("2h".to_string()),
        240 => Some("4h".to_string()),
        360 => Some("6h".to_string()),
        480 => Some("8h".to_string()),
        720 => Some("12h".to_string()),
        1440 => Some("1d".to_string()),
        4320 => Some("3d".to_string()),
        10080 => Some("1w".to_string()),
        43200 => Some("1M".to_string()),
        _ => None,
    }
}

pub(super) fn timeframe_millis(raw: &str) -> Option<i64> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.chars().all(|c| c.is_ascii_digit()) {
        let minutes = trimmed.parse::<i64>().ok()?;
        if minutes <= 0 {
            return None;
        }
        return minutes.checked_mul(60_000);
    }
    let last = trimmed.chars().last()?;
    if last == 'T' || last == 't' {
        return None;
    }
    let number = &trimmed[..trimmed.len().saturating_sub(1)];
    let multiplier = if number.is_empty() {
        1
    } else {
        number.parse::<i64>().ok()?
    };
    let minutes = match last {
        'm' => multiplier,
        'h' | 'H' => multiplier * 60,
        'd' | 'D' => multiplier * 1440,
        'w' | 'W' => multiplier * 10080,
        'M' => return None,
        _ => return None,
    };
    minutes.checked_mul(60_000)
}

fn bars_are_contiguous(bars: &[Bar], timeframe_ms: i64) -> bool {
    if timeframe_ms <= 0 || bars.len() <= 1 {
        return true;
    }

    bars.windows(2).all(|window| {
        window[1]
            .time
            .checked_sub(window[0].time)
            .map(|delta| delta == timeframe_ms)
            .unwrap_or(false)
    })
}

pub(super) fn bars_cover_request(
    bars: &[Bar],
    timeframe: &str,
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
) -> bool {
    if bars.is_empty() {
        return false;
    }

    if let Some(tf_ms) = timeframe_millis(timeframe) {
        if !bars_are_contiguous(bars, tf_ms) {
            return false;
        }
    }

    match (start_time, end_time) {
        (Some(start), Some(end)) => {
            let first_time = bars.first().map(|bar| bar.time).unwrap_or(i64::MAX);
            let last_time = bars.last().map(|bar| bar.time).unwrap_or(i64::MIN);
            if first_time > start || last_time < end {
                return false;
            }

            if let Some(tf_ms) = timeframe_millis(timeframe) {
                if end >= start {
                    let span = end - start;
                    if span % tf_ms == 0 {
                        let expected = ((span / tf_ms) + 1) as usize;
                        let required = limit
                            .map(|value| expected.min(value as usize))
                            .unwrap_or(expected);
                        return bars.len() >= required;
                    }
                }
            }

            true
        }
        (Some(start), None) => {
            bars.first().map(|bar| bar.time <= start).unwrap_or(false)
                && limit
                    .map(|value| bars.len() >= value as usize)
                    .unwrap_or(true)
        }
        (None, Some(end)) => {
            bars.last().map(|bar| bar.time <= end).unwrap_or(false)
                && limit
                    .map(|value| bars.len() >= value as usize)
                    .unwrap_or(true)
        }
        (None, None) => limit
            .map(|value| bars.len() >= value as usize)
            .unwrap_or(!bars.is_empty()),
    }
}
