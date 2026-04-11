use super::*;

pub(in crate::data) fn parse_seed_csv(body: &str) -> Vec<Bar> {
    let mut out = Vec::new();
    for line in body.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.starts_with('#') {
            continue;
        }
        let parts: Vec<&str> = trimmed.split(',').map(|p| p.trim()).collect();
        if parts.len() < 6 {
            continue;
        }
        if parts[0].chars().any(|c| !c.is_ascii_digit()) && parts[0].len() > 4 {
            continue;
        }
        let time = parts[0].parse::<i64>().unwrap_or(0);
        let open = parts[1].parse::<f64>().unwrap_or(0.0);
        let high = parts[2].parse::<f64>().unwrap_or(0.0);
        let low = parts[3].parse::<f64>().unwrap_or(0.0);
        let close = parts[4].parse::<f64>().unwrap_or(0.0);
        let volume = parts[5].parse::<f64>().unwrap_or(0.0);
        out.push(Bar {
            time,
            open,
            high,
            low,
            close,
            close_time: None,
            volume,
        });
    }
    out
}
