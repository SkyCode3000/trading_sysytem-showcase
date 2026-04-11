use super::*;

pub(super) struct YahooEvents {
    pub(super) dividends: Vec<DividendData>,
    pub(super) splits: Vec<SplitData>,
}

pub(super) fn normalize_time_range(start_time: i64, end_time: i64) -> (i64, i64) {
    let now_sec = Utc::now().timestamp();
    let mut start_sec = if start_time > 0 {
        start_time / 1000
    } else {
        now_sec.saturating_sub(10 * 365 * 86_400)
    };
    let mut end_sec = if end_time > 0 {
        end_time / 1000
    } else {
        now_sec
    };
    if start_sec >= end_sec {
        std::mem::swap(&mut start_sec, &mut end_sec);
    }
    (start_sec, end_sec.max(start_sec + 1))
}

pub(super) fn time_in_range(value: i64, start_time: i64, end_time: i64) -> bool {
    if start_time > 0 && value < start_time {
        return false;
    }
    if end_time > 0 && value > end_time {
        return false;
    }
    true
}

pub(super) fn yahoo_symbol(raw: &str) -> String {
    let symbol = normalize_external_symbol(raw).to_uppercase();
    if symbol.contains('-') || symbol.ends_with("=X") {
        return symbol;
    }
    if symbol.len() == 6 && symbol.chars().all(|c| c.is_ascii_alphabetic()) {
        return format!("{symbol}=X");
    }
    for quote in ["USDT", "USDC", "BUSD", "USD"] {
        if symbol.ends_with(quote) && symbol.len() > quote.len() {
            let base = &symbol[..symbol.len() - quote.len()];
            let mapped_quote = if quote == "USD" { "USD" } else { "USD" };
            return format!("{base}-{mapped_quote}");
        }
    }
    symbol
}

pub(super) fn normalize_external_symbol(raw: &str) -> String {
    let mut value = raw.trim();
    for ch in ['#', '$', '^', '~', '@'] {
        if let Some(idx) = value.find(ch) {
            value = &value[..idx];
            break;
        }
    }
    if let Some((_exchange, symbol)) = value.split_once(':') {
        return symbol.to_string();
    }
    value.to_string()
}

pub(super) fn normalize_financial_id(raw: &str) -> String {
    raw.chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() {
                ch.to_ascii_uppercase()
            } else {
                '_'
            }
        })
        .collect()
}

pub(super) fn collect_financial_section(
    section: Option<&serde_json::Value>,
    currency: &str,
    out: &mut HashMap<String, Vec<FinancialData>>,
) {
    let Some(entries) = section.and_then(|v| v.as_array()) else {
        return;
    };
    for entry in entries {
        let end_date = entry
            .get("endDate")
            .and_then(|v| v.get("raw"))
            .and_then(|v| v.as_i64())
            .unwrap_or(0)
            .saturating_mul(1000);
        let Some(obj) = entry.as_object() else {
            continue;
        };
        for (key, value) in obj {
            if key == "endDate" {
                continue;
            }
            let Some(number) = extract_raw_number(value) else {
                continue;
            };
            let field_id = camel_to_upper_snake(key);
            out.entry(field_id).or_default().push(FinancialData {
                period_end: end_date,
                value: number,
                currency: currency.to_string(),
            });
        }
    }
}

pub(super) fn collect_financial_point(
    section: &serde_json::Value,
    currency: &str,
    out: &mut HashMap<String, Vec<FinancialData>>,
) {
    let Some(obj) = section.as_object() else {
        return;
    };
    let period_end = Utc::now().timestamp_millis();
    for (key, value) in obj {
        let Some(number) = extract_raw_number(value) else {
            continue;
        };
        let field_id = camel_to_upper_snake(key);
        out.entry(field_id).or_default().push(FinancialData {
            period_end,
            value: number,
            currency: currency.to_string(),
        });
    }
}

pub(super) fn extract_raw_number(value: &serde_json::Value) -> Option<f64> {
    if let Some(raw) = value.get("raw").and_then(|v| v.as_f64()) {
        return Some(raw);
    }
    if let Some(raw) = value.as_f64() {
        return Some(raw);
    }
    None
}

pub(super) fn camel_to_upper_snake(raw: &str) -> String {
    let mut out = String::new();
    for (idx, ch) in raw.chars().enumerate() {
        if ch.is_ascii_uppercase() && idx > 0 {
            out.push('_');
        }
        out.push(ch.to_ascii_uppercase());
    }
    out
}

pub(super) fn fred_series_id(country_code: &str, field: &str) -> Result<String, DataError> {
    let field_upper = field.trim().to_uppercase();
    if field_upper.is_empty() {
        return Err(DataError::InvalidRequest(
            "Empty economic field".to_string(),
        ));
    }
    if let Some((_, series)) = field_upper.split_once(':') {
        return Ok(series.to_string());
    }
    let country_upper = country_code.trim().to_uppercase();
    let id = match (country_upper.as_str(), field_upper.as_str()) {
        ("US", "GDP") => "GDP",
        ("US", "CPI") => "CPIAUCSL",
        ("US", "UNEMPLOYMENT") => "UNRATE",
        ("US", "FEDFUNDS") => "FEDFUNDS",
        ("US", "INTEREST") => "FEDFUNDS",
        ("US", "INFLATION") => "CPIAUCSL",
        ("", series) => series,
        _ => field_upper.as_str(),
    };
    Ok(id.to_string())
}

pub(super) fn parse_fred_csv(body: &str) -> Vec<TimeSeriesData> {
    let mut out = Vec::new();
    for (idx, line) in body.lines().enumerate() {
        if idx == 0 {
            continue;
        }
        let mut parts = line.split(',');
        let date_str = match parts.next() {
            Some(value) => value.trim(),
            None => continue,
        };
        let value_str = match parts.next() {
            Some(value) => value.trim(),
            None => continue,
        };
        if value_str == "." || value_str.is_empty() {
            continue;
        }
        let date = match NaiveDate::parse_from_str(date_str, "%Y-%m-%d") {
            Ok(date) => date,
            Err(_) => continue,
        };
        let value = match value_str.parse::<f64>() {
            Ok(value) => value,
            Err(_) => continue,
        };
        let time = NaiveDateTime::new(date, chrono::NaiveTime::from_hms_opt(0, 0, 0).unwrap())
            .and_utc()
            .timestamp_millis();
        out.push(TimeSeriesData { time, value });
    }
    out
}

pub(super) fn parse_quandl_dataset(payload: &serde_json::Value, index: i64) -> Vec<TimeSeriesData> {
    let mut out = Vec::new();
    let data = payload
        .get("dataset")
        .and_then(|v| v.get("data"))
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let value_idx = if index < 0 { 1 } else { 1 + index as usize };
    for row in data {
        let Some(items) = row.as_array() else {
            continue;
        };
        if items.len() <= value_idx {
            continue;
        }
        let date_str = items.get(0).and_then(|v| v.as_str()).unwrap_or("");
        let date = match NaiveDate::parse_from_str(date_str, "%Y-%m-%d") {
            Ok(date) => date,
            Err(_) => continue,
        };
        let value = items.get(value_idx).and_then(|v| v.as_f64()).unwrap_or(0.0);
        let time = NaiveDateTime::new(date, chrono::NaiveTime::from_hms_opt(0, 0, 0).unwrap())
            .and_utc()
            .timestamp_millis();
        out.push(TimeSeriesData { time, value });
    }
    out
}

pub(super) fn parse_exchange_rates(payload: &serde_json::Value) -> Vec<TimeSeriesData> {
    let mut out = Vec::new();
    let rates = payload.get("rates").and_then(|v| v.as_object());
    let Some(rates) = rates else {
        return out;
    };
    for (date_str, value_obj) in rates {
        let date = match NaiveDate::parse_from_str(date_str, "%Y-%m-%d") {
            Ok(date) => date,
            Err(_) => continue,
        };
        let value = value_obj
            .as_object()
            .and_then(|obj| obj.values().next())
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0);
        let time = NaiveDateTime::new(date, chrono::NaiveTime::from_hms_opt(0, 0, 0).unwrap())
            .and_utc()
            .timestamp_millis();
        out.push(TimeSeriesData { time, value });
    }
    out
}

pub(super) fn parse_seed_csv(body: &str) -> Vec<Bar> {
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
