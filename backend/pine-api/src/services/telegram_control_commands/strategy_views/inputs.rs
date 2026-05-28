use serde_json::{json, Value};

use super::super::helpers::{color_value_to_rgba, merged_strategy_params, str_value};
use super::super::types::ParamAdjustDirection;

pub(in crate::services::telegram_control_commands) fn adjust_input_overrides(
    result: &Value,
    existing: Option<&Value>,
    input_schema: Option<&Value>,
    param_index: usize,
    direction: ParamAdjustDirection,
) -> Option<Value> {
    let params = merged_strategy_params(result, input_schema);
    let param = params.get(param_index)?;
    let id = str_value(param.get("id"))?;
    let mut inputs = current_input_map(result, existing, input_schema);
    let current = inputs.get(id);
    let adjusted = adjusted_input_value(param, schema_param(input_schema, id), current, direction)?;
    inputs.insert(id.to_string(), adjusted);
    Some(Value::Object(inputs))
}

pub(in crate::services::telegram_control_commands) fn toggle_bool_input_override(
    result: &Value,
    existing: Option<&Value>,
    input_schema: Option<&Value>,
    param_index: usize,
) -> Option<Value> {
    let params = merged_strategy_params(result, input_schema);
    let param = params.get(param_index)?;
    let id = str_value(param.get("id"))?;
    let schema = schema_param(input_schema, id);
    let kind = param_kind(param, schema);
    if !matches!(kind.as_str(), "bool" | "boolean") {
        return None;
    }
    let mut inputs = current_input_map(result, existing, input_schema);
    let current = inputs
        .get(id)
        .and_then(Value::as_bool)
        .or_else(|| param.get("default").and_then(Value::as_bool))
        .or_else(|| {
            schema
                .and_then(|value| value.get("default"))
                .and_then(Value::as_bool)
        })
        .unwrap_or(false);
    inputs.insert(id.to_string(), Value::Bool(!current));
    Some(Value::Object(inputs))
}

pub(in crate::services::telegram_control_commands) fn select_input_override(
    result: &Value,
    existing: Option<&Value>,
    input_schema: Option<&Value>,
    param_index: usize,
    option_index: usize,
) -> Option<Value> {
    let params = merged_strategy_params(result, input_schema);
    let param = params.get(param_index)?;
    let id = str_value(param.get("id"))?;
    let options = param_options(param, schema_param(input_schema, id))?;
    let option = options.get(option_index)?;
    let mut inputs = current_input_map(result, existing, input_schema);
    inputs.insert(id.to_string(), option_value(option));
    Some(Value::Object(inputs))
}

pub(in crate::services::telegram_control_commands) fn set_exact_input_override(
    result: &Value,
    existing: Option<&Value>,
    input_schema: Option<&Value>,
    param_index: usize,
    raw_value: &str,
) -> Result<Option<Value>, String> {
    let params = merged_strategy_params(result, input_schema);
    if params.is_empty() {
        return Err("No editable parameter grid is stored for this strategy yet.".to_string());
    }
    let param = params
        .get(param_index)
        .ok_or_else(|| "This parameter is unavailable. Open Params again.".to_string())?;
    let id = str_value(param.get("id"))
        .ok_or_else(|| "This parameter has no stable input id.".to_string())?;
    let value = parse_exact_input_value(param, schema_param(input_schema, id), raw_value)?;
    let mut inputs = current_input_map(result, existing, input_schema);
    inputs.insert(id.to_string(), value);
    Ok(Some(Value::Object(inputs)))
}

fn parse_exact_input_value(
    param: &Value,
    schema_param: Option<&Value>,
    raw_value: &str,
) -> Result<Value, String> {
    let raw_value = raw_value.trim();
    if raw_value.is_empty() {
        return Err("Send a non-empty value for this parameter.".to_string());
    }
    let kind = param_kind(param, schema_param);
    if let Some(options) = param_options(param, schema_param) {
        if !options.is_empty() {
            return parse_select_value(&options, raw_value);
        }
    }
    if matches!(kind.as_str(), "bool" | "boolean") {
        return parse_bool_value(raw_value);
    }
    if matches!(kind.as_str(), "color" | "colour") {
        return parse_color_value(raw_value);
    }
    if is_numeric_param(param, schema_param, &kind) {
        return parse_numeric_value(param, schema_param, &kind, raw_value);
    }
    Ok(json!(raw_value))
}

fn parse_select_value(options: &[Value], raw_value: &str) -> Result<Value, String> {
    for option in options {
        let label = option_label(option);
        if label.eq_ignore_ascii_case(raw_value) {
            return Ok(option_value(option));
        }
    }
    let choices = options
        .iter()
        .take(8)
        .map(option_label)
        .collect::<Vec<_>>()
        .join(", ");
    Err(format!("Choose one of the available values: {choices}"))
}

fn parse_bool_value(raw_value: &str) -> Result<Value, String> {
    match raw_value.to_ascii_lowercase().as_str() {
        "true" | "1" | "yes" | "y" | "on" => Ok(Value::Bool(true)),
        "false" | "0" | "no" | "n" | "off" => Ok(Value::Bool(false)),
        _ => Err("Send true/false, yes/no, on/off, or 1/0.".to_string()),
    }
}

fn is_numeric_param(param: &Value, schema_param: Option<&Value>, kind: &str) -> bool {
    matches!(kind, "numeric" | "number" | "float" | "integer" | "int")
        || param.get("min").and_then(Value::as_f64).is_some()
        || param.get("max").and_then(Value::as_f64).is_some()
        || param.get("step").and_then(Value::as_f64).is_some()
        || schema_param
            .and_then(|value| value.get("min"))
            .and_then(Value::as_f64)
            .is_some()
        || schema_param
            .and_then(|value| value.get("max"))
            .and_then(Value::as_f64)
            .is_some()
        || schema_param
            .and_then(|value| value.get("step"))
            .and_then(Value::as_f64)
            .is_some()
}

fn parse_color_value(raw_value: &str) -> Result<Value, String> {
    let normalized = raw_value.trim().trim_start_matches('#');
    if normalized.len() == 6 && normalized.chars().all(|ch| ch.is_ascii_hexdigit()) {
        let rgb = u32::from_str_radix(normalized, 16)
            .map_err(|_| "Send a color as #RRGGBB, for example #4CAF50.".to_string())?;
        return Ok(json!((rgb << 8) | 0xff));
    }
    if normalized.len() == 8 && normalized.chars().all(|ch| ch.is_ascii_hexdigit()) {
        let rgba = u32::from_str_radix(normalized, 16)
            .map_err(|_| "Send a color as #RRGGBB, for example #4CAF50.".to_string())?;
        return Ok(json!(rgba));
    }
    Err("Send a color as #RRGGBB, for example #4CAF50.".to_string())
}

fn parse_numeric_value(
    param: &Value,
    schema_param: Option<&Value>,
    kind: &str,
    raw_value: &str,
) -> Result<Value, String> {
    let value = raw_value
        .replace(',', ".")
        .parse::<f64>()
        .map_err(|_| "Send a numeric value, for example 12.5.".to_string())?;
    if !value.is_finite() {
        return Err("Send a finite numeric value.".to_string());
    }
    if let Some(min) = param_bound(param, schema_param, "min") {
        if value < min {
            return Err(format!("Value is below the minimum: {min}."));
        }
    }
    if let Some(max) = param_bound(param, schema_param, "max") {
        if value > max {
            return Err(format!("Value is above the maximum: {max}."));
        }
    }
    if matches!(kind, "integer" | "int") {
        if value.fract().abs() > f64::EPSILON {
            return Err("Send an integer value for this parameter.".to_string());
        }
        return Ok(json!(value as i64));
    }
    serde_json::Number::from_f64(value)
        .map(Value::Number)
        .ok_or_else(|| "Send a valid numeric value.".to_string())
}

fn option_value(option: &Value) -> Value {
    match option {
        Value::String(value) => json!(value),
        Value::Object(object) => object
            .get("value")
            .cloned()
            .unwrap_or_else(|| option.clone()),
        _ => option.clone(),
    }
}

fn option_label(option: &Value) -> String {
    match option {
        Value::String(value) => value.clone(),
        Value::Number(value) => value.to_string(),
        Value::Bool(value) => value.to_string(),
        Value::Object(object) => object
            .get("label")
            .or_else(|| object.get("name"))
            .or_else(|| object.get("value"))
            .and_then(|value| str_value(Some(value)))
            .map(ToOwned::to_owned)
            .unwrap_or_else(|| option.to_string()),
        Value::Null => "-".to_string(),
        other => other.to_string(),
    }
}

fn current_input_map(
    result: &Value,
    existing: Option<&Value>,
    input_schema: Option<&Value>,
) -> serde_json::Map<String, Value> {
    let mut inputs = serde_json::Map::new();
    if let Some(best_inputs) = result
        .pointer("/opportunity_radar/best_opportunity/inputs")
        .and_then(Value::as_array)
    {
        for input in best_inputs {
            let Some(id) = str_value(input.get("id")) else {
                continue;
            };
            let schema = schema_param(input_schema, id);
            if let Some(value) = input
                .get("value")
                .filter(|value| input_value_matches_schema(schema, value))
            {
                inputs.insert(id.to_string(), value.clone());
            }
        }
    }
    if let Some(schema) = input_schema.and_then(Value::as_array) {
        for input in schema {
            let Some(id) = str_value(input.get("id")) else {
                continue;
            };
            if inputs.contains_key(id) {
                continue;
            }
            if let Some(default) = input.get("default").filter(|value| !value.is_null()) {
                inputs.insert(id.to_string(), default.clone());
            }
        }
    }
    if let Some(object) = existing.and_then(Value::as_object) {
        for (id, value) in object {
            if !value.is_null() {
                inputs.insert(id.clone(), value.clone());
            }
        }
    }
    inputs
}

fn input_value_matches_schema(schema_param: Option<&Value>, value: &Value) -> bool {
    if value.is_null() {
        return false;
    }
    let kind = schema_param
        .and_then(|input| {
            str_value(input.get("input_kind")).or_else(|| str_value(input.get("type")))
        })
        .unwrap_or("")
        .to_ascii_lowercase();
    let has_options = schema_param
        .and_then(|input| input.get("options"))
        .and_then(Value::as_array)
        .is_some_and(|items| !items.is_empty());
    if has_options || kind == "select" {
        return true;
    }
    match kind.as_str() {
        "bool" | "boolean" => value.as_bool().is_some(),
        "color" | "colour" => color_value_to_rgba(value).is_some(),
        "numeric" | "number" | "float" | "integer" | "int" => {
            value.as_f64().is_some()
                || value
                    .as_str()
                    .is_some_and(|raw| raw.trim().replace(',', ".").parse::<f64>().is_ok())
        }
        "string" | "text" | "source" => value.as_str().is_some(),
        _ => true,
    }
}

fn adjusted_input_value(
    param: &Value,
    schema_param: Option<&Value>,
    current: Option<&Value>,
    direction: ParamAdjustDirection,
) -> Option<Value> {
    let kind = param_kind(param, schema_param);
    if matches!(kind.as_str(), "bool" | "boolean") {
        return Some(Value::Bool(match direction {
            ParamAdjustDirection::Decrease => false,
            ParamAdjustDirection::Increase => true,
        }));
    }
    if let Some(options) = param_options(param, schema_param).filter(|items| !items.is_empty()) {
        return adjusted_select_input_value(&options, current, direction);
    }

    let current = current
        .and_then(value_as_f64)
        .or_else(|| param.get("default").and_then(Value::as_f64))
        .or_else(|| {
            schema_param
                .and_then(|value| value.get("default"))
                .and_then(value_as_f64)
        })
        .or_else(|| param_bound(param, schema_param, "min"))
        .unwrap_or_default();
    let min = param_bound(param, schema_param, "min");
    let max = param_bound(param, schema_param, "max");
    let step = param
        .get("step")
        .and_then(Value::as_f64)
        .filter(|value| *value > 0.0)
        .or_else(|| {
            schema_param
                .and_then(|value| value.get("step"))
                .and_then(Value::as_f64)
                .filter(|value| *value > 0.0)
        })
        .or_else(|| {
            let points = param.get("points").and_then(Value::as_f64)?;
            let (Some(min), Some(max)) = (min, max) else {
                return None;
            };
            (points > 1.0).then_some((max - min).abs() / (points - 1.0))
        })
        .unwrap_or(1.0);
    let delta = match direction {
        ParamAdjustDirection::Decrease => -step,
        ParamAdjustDirection::Increase => step,
    };
    let mut next = current + delta;
    if let Some(min) = min {
        next = next.max(min);
    }
    if let Some(max) = max {
        next = next.min(max);
    }
    if matches!(kind.as_str(), "integer" | "int") {
        Some(json!(next.round() as i64))
    } else {
        next = round_to_step_precision(next, step);
        serde_json::Number::from_f64(next).map(Value::Number)
    }
}

fn adjusted_select_input_value(
    options: &[Value],
    current: Option<&Value>,
    direction: ParamAdjustDirection,
) -> Option<Value> {
    if options.is_empty() {
        return None;
    }
    let current_index = current
        .and_then(|value| {
            options
                .iter()
                .position(|option| input_values_match(value, &option_value(option)))
        })
        .unwrap_or_else(|| match direction {
            ParamAdjustDirection::Decrease => 0,
            ParamAdjustDirection::Increase => options.len().saturating_sub(1),
        });
    let next_index = match direction {
        ParamAdjustDirection::Decrease => current_index
            .checked_sub(1)
            .unwrap_or_else(|| options.len().saturating_sub(1)),
        ParamAdjustDirection::Increase => (current_index + 1) % options.len(),
    };
    options.get(next_index).map(option_value)
}

fn input_values_match(left: &Value, right: &Value) -> bool {
    left == right || option_label(left).eq_ignore_ascii_case(&option_label(right))
}

fn round_to_step_precision(value: f64, step: f64) -> f64 {
    if !value.is_finite() || !step.is_finite() || step <= 0.0 {
        return value;
    }
    let decimals = step_decimal_places(step).min(12);
    let factor = 10_f64.powi(decimals as i32);
    (value * factor).round() / factor
}

fn step_decimal_places(step: f64) -> u32 {
    let formatted = format!("{step:.12}");
    formatted
        .trim_end_matches('0')
        .split_once('.')
        .map(|(_, fraction)| fraction.len() as u32)
        .unwrap_or_default()
}

fn schema_param<'a>(input_schema: Option<&'a Value>, id: &str) -> Option<&'a Value> {
    input_schema
        .and_then(Value::as_array)?
        .iter()
        .find(|input| str_value(input.get("id")) == Some(id))
}

fn param_kind(param: &Value, schema_param: Option<&Value>) -> String {
    str_value(param.get("kind"))
        .or_else(|| schema_param.and_then(|value| str_value(value.get("input_kind"))))
        .or_else(|| schema_param.and_then(|value| str_value(value.get("type"))))
        .unwrap_or("")
        .to_ascii_lowercase()
}

fn param_bound(param: &Value, schema_param: Option<&Value>, key: &str) -> Option<f64> {
    param.get(key).and_then(Value::as_f64).or_else(|| {
        schema_param
            .and_then(|value| value.get(key))
            .and_then(Value::as_f64)
    })
}

fn param_options(param: &Value, schema_param: Option<&Value>) -> Option<Vec<Value>> {
    param
        .get("options")
        .and_then(Value::as_array)
        .filter(|items| !items.is_empty())
        .cloned()
        .or_else(|| {
            schema_param
                .and_then(|value| value.get("options"))
                .and_then(Value::as_array)
                .filter(|items| !items.is_empty())
                .cloned()
        })
}

fn value_as_f64(value: &Value) -> Option<f64> {
    value
        .as_f64()
        .or_else(|| value.as_str()?.trim().replace(',', ".").parse::<f64>().ok())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn select_adjustment_cycles_through_options() {
        let param = json!({
            "id": "bindingMode",
            "kind": "select",
            "options": ["low", "high", "open", "close", "hl2", "oc2", "ohlc4", "hlc3"]
        });
        let current = json!("hl2");
        assert_eq!(
            adjusted_input_value(&param, None, Some(&current), ParamAdjustDirection::Increase),
            Some(json!("oc2"))
        );
        assert_eq!(
            adjusted_input_value(&param, None, Some(&current), ParamAdjustDirection::Decrease),
            Some(json!("close"))
        );

        let first = json!("low");
        assert_eq!(
            adjusted_input_value(&param, None, Some(&first), ParamAdjustDirection::Decrease),
            Some(json!("hlc3"))
        );
        let last = json!("hlc3");
        assert_eq!(
            adjusted_input_value(&param, None, Some(&last), ParamAdjustDirection::Increase),
            Some(json!("low"))
        );
    }

    #[test]
    fn bool_toggle_flips_current_value() {
        let result = json!({
            "passport": {
                "evidence": {
                    "parameter_grid": []
                }
            }
        });
        let input_schema = json!([
            { "id": "isShort", "title": "Short Mode", "type": "bool", "input_kind": "bool", "default": false }
        ]);
        let first = toggle_bool_input_override(&result, None, Some(&input_schema), 0)
            .expect("toggle override");
        assert_eq!(first["isShort"], json!(true));

        let second = toggle_bool_input_override(&result, Some(&first), Some(&input_schema), 0)
            .expect("toggle override");
        assert_eq!(second["isShort"], json!(false));
    }

    #[test]
    fn numeric_adjustment_rounds_to_step_precision() {
        let param = json!({
            "id": "percentEnter",
            "kind": "float",
            "min": 0.0,
            "max": 25.0,
            "step": 0.1
        });
        let current = json!(1.2);
        assert_eq!(
            adjusted_input_value(&param, None, Some(&current), ParamAdjustDirection::Decrease),
            Some(json!(1.1))
        );
        assert_eq!(
            adjusted_input_value(&param, None, Some(&current), ParamAdjustDirection::Increase),
            Some(json!(1.3))
        );
    }

    #[test]
    fn exact_color_input_parses_hex_to_rgba() {
        let param = json!({
            "id": "plotColor",
            "kind": "color",
            "default": 1286557951
        });

        assert_eq!(
            parse_exact_input_value(&param, None, "#FF5252"),
            Ok(json!(0xff5252ff_u32))
        );
    }
}
