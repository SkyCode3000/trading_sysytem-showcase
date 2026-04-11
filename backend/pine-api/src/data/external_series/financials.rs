use super::*;

pub(in crate::data) fn collect_financial_section(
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

pub(in crate::data) fn collect_financial_point(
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

fn extract_raw_number(value: &serde_json::Value) -> Option<f64> {
    if let Some(raw) = value.get("raw").and_then(|v| v.as_f64()) {
        return Some(raw);
    }
    if let Some(raw) = value.as_f64() {
        return Some(raw);
    }
    None
}

fn camel_to_upper_snake(raw: &str) -> String {
    let mut out = String::new();
    for (idx, ch) in raw.chars().enumerate() {
        if ch.is_ascii_uppercase() && idx > 0 {
            out.push('_');
        }
        out.push(ch.to_ascii_uppercase());
    }
    out
}
