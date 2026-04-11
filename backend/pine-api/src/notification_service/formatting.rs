pub(super) fn format_duration_ms(value: Option<i64>) -> String {
    match value {
        Some(ms) if ms >= 1000 => format!("{:.1}s", ms as f64 / 1000.0),
        Some(ms) if ms > 0 => format!("{ms}ms"),
        _ => "unknown time".to_string(),
    }
}
