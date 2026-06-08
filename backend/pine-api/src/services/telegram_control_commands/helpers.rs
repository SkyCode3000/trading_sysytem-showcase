use serde_json::{Map, Value};
use uuid::Uuid;

use crate::services::query::optional_trimmed;

pub(super) fn command_request_id(update_id: i64, message_id: i64, command: &str) -> String {
    format!("telegram-command-{update_id}-{message_id}-{command}")
}

pub(super) fn is_uuid(value: &str) -> bool {
    Uuid::parse_str(value.trim()).is_ok()
}

pub(super) fn request_key_part(value: &str) -> String {
    value
        .chars()
        .map(|ch| if ch.is_ascii_alphanumeric() { ch } else { '-' })
        .collect()
}

pub(super) fn str_value(value: Option<&Value>) -> Option<&str> {
    value
        .and_then(Value::as_str)
        .and_then(|value| optional_trimmed(Some(value)))
}

pub(super) fn short_value(value: Option<&Value>) -> String {
    str_value(value)
        .map(|value| value.chars().take(8).collect::<String>())
        .unwrap_or_else(|| "-".to_string())
}

pub(super) fn short_text(value: &str) -> String {
    value.chars().take(8).collect()
}

pub(super) fn truncate_text(value: &str, max_chars: usize) -> String {
    if value.chars().count() <= max_chars {
        return value.to_string();
    }
    format!("{}...", value.chars().take(max_chars).collect::<String>())
}

pub(super) fn color_value_to_rgba(value: &Value) -> Option<u32> {
    if let Some(number) = value.as_u64() {
        return u32::try_from(number).ok();
    }
    if let Some(number) = value.as_i64() {
        return u32::try_from(number).ok();
    }
    let raw = value.as_str()?.trim().trim_start_matches('#');
    if raw.len() == 6 && raw.chars().all(|ch| ch.is_ascii_hexdigit()) {
        return u32::from_str_radix(raw, 16)
            .ok()
            .map(|rgb| (rgb << 8) | 0xff);
    }
    if raw.len() == 8 && raw.chars().all(|ch| ch.is_ascii_hexdigit()) {
        return u32::from_str_radix(raw, 16).ok();
    }
    None
}

pub(super) fn color_value_hex_and_alpha(value: &Value) -> Option<(String, u8)> {
    let rgba = color_value_to_rgba(value)?;
    let rgb = if rgba > 0x00ff_ffff { rgba >> 8 } else { rgba };
    let alpha = if rgba > 0x00ff_ffff {
        (rgba & 0xff) as u8
    } else {
        0xff
    };
    Some((format!("#{rgb:06X}"), alpha))
}

pub(super) fn color_name_for_hex(hex: &str) -> &'static str {
    match hex.trim_start_matches('#').to_ascii_lowercase().as_str() {
        "00bcd4" => "Aqua",
        "363a45" => "Black",
        "2962ff" => "Blue",
        "e040fb" => "Fuchsia",
        "787b86" => "Gray",
        "4caf50" => "Green",
        "00e676" => "Lime",
        "880e4f" => "Maroon",
        "311b92" => "Navy",
        "808000" => "Olive",
        "ff9800" => "Orange",
        "9c27b0" => "Purple",
        "ff5252" => "Red",
        "b2b5be" => "Silver",
        "00897b" => "Teal",
        "ffffff" => "White",
        "ffeb3b" => "Yellow",
        _ => "Color",
    }
}

pub(super) fn format_score(value: f64) -> String {
    format!("{value:.2}")
}

pub(super) fn render_stats_summary(stats: &Value) -> String {
    let Some(stats) = stats.as_object() else {
        return String::new();
    };
    ["orders", "trades", "pnl", "realized_pnl", "fees_paid"]
        .into_iter()
        .filter_map(|key| stats.get(key).map(|value| (key, value)))
        .map(|(key, value)| {
            if let Some(number) = value.as_f64() {
                format!("{key}={number:.2}")
            } else {
                format!("{key}={value}")
            }
        })
        .take(4)
        .collect::<Vec<_>>()
        .join(", ")
}

pub(super) fn merged_strategy_params(result: &Value, input_schema: Option<&Value>) -> Vec<Value> {
    let grid = result
        .pointer("/passport/evidence/parameter_grid")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let schema = input_schema
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    if schema.is_empty() {
        return grid.to_vec();
    }

    let mut params = Vec::new();
    for input in schema {
        let Some(id) = str_value(input.get("id")) else {
            continue;
        };
        let grid_param = grid
            .iter()
            .find(|param| str_value(param.get("id")) == Some(id));
        params.push(merge_strategy_param(grid_param, input));
    }

    for param in grid {
        let Some(id) = str_value(param.get("id")) else {
            continue;
        };
        if schema
            .iter()
            .any(|input| str_value(input.get("id")) == Some(id))
        {
            continue;
        }
        params.push(param.clone());
    }

    params
}

fn merge_strategy_param(grid_param: Option<&Value>, schema_param: &Value) -> Value {
    let mut object = grid_param
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    if let Some(schema_object) = schema_param.as_object() {
        for (key, value) in schema_object {
            if should_copy_schema_param_field(key, value) {
                object.insert(key.clone(), value.clone());
            }
        }
    }
    normalize_strategy_param_object(object)
}

fn should_copy_schema_param_field(key: &str, value: &Value) -> bool {
    if value.is_null() {
        return false;
    }
    if key == "options" {
        return value.as_array().is_some_and(|items| !items.is_empty());
    }
    true
}

fn normalize_strategy_param_object(mut object: Map<String, Value>) -> Value {
    if !object.contains_key("label") {
        if let Some(label) = object
            .get("title")
            .or_else(|| object.get("name"))
            .cloned()
            .filter(|value| !value.is_null())
        {
            object.insert("label".to_string(), label);
        }
    }
    if !object.contains_key("kind") {
        if let Some(kind) = object
            .get("input_kind")
            .or_else(|| object.get("type"))
            .cloned()
            .filter(|value| !value.is_null())
        {
            object.insert("kind".to_string(), kind);
        }
    }
    Value::Object(object)
}
