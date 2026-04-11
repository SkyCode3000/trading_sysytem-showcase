pub fn supported_timeframes_list() -> Vec<String> {
    vec![
        "1m".to_string(),
        "3m".to_string(),
        "5m".to_string(),
        "15m".to_string(),
        "30m".to_string(),
        "1h".to_string(),
        "2h".to_string(),
        "4h".to_string(),
        "6h".to_string(),
        "8h".to_string(),
        "12h".to_string(),
        "1d".to_string(),
        "3d".to_string(),
        "1w".to_string(),
        "1M".to_string(),
    ]
}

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

pub(super) fn map_minutes_interval(minutes: i64) -> Option<String> {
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
