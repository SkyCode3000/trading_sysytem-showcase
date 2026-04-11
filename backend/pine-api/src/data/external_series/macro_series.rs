use super::*;

pub(in crate::data) fn fred_series_id(
    country_code: &str,
    field: &str,
) -> Result<String, DataError> {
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

pub(in crate::data) fn parse_fred_csv(body: &str) -> Vec<TimeSeriesData> {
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
        out.push(TimeSeriesData {
            time: date_to_millis(date),
            value,
        });
    }
    out
}

pub(in crate::data) fn parse_quandl_dataset(
    payload: &serde_json::Value,
    index: i64,
) -> Vec<TimeSeriesData> {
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
        out.push(TimeSeriesData {
            time: date_to_millis(date),
            value,
        });
    }
    out
}

pub(in crate::data) fn parse_exchange_rates(payload: &serde_json::Value) -> Vec<TimeSeriesData> {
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
        out.push(TimeSeriesData {
            time: date_to_millis(date),
            value,
        });
    }
    out
}

fn date_to_millis(date: NaiveDate) -> i64 {
    NaiveDateTime::new(date, chrono::NaiveTime::from_hms_opt(0, 0, 0).unwrap())
        .and_utc()
        .timestamp_millis()
}
