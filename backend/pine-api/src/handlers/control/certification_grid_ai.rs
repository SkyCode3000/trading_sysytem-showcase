use serde_json::Value;
use std::collections::HashMap;
use uuid::Uuid;

use super::certification_grid::CertificationScanDepth;
use crate::handlers::gpu::{InputSchemaItem, ParamRangeOverride};
use crate::services::ai as ai_service;
use crate::state::AppState;

const DEFAULT_AI_GRID_MODEL: &str = "google/gemini-2.5-pro-exp-03-25";
const AI_GRID_MAX_NUMERIC_POINTS: usize = 41;
const AI_GRID_MAX_ENABLED_PARAMS: usize = 6;
const AI_GRID_TARGET_MIN_INPUT_COMBINATIONS: usize = 500;
const AI_GRID_TARGET_PREFERRED_INPUT_COMBINATIONS: usize = 2_000;
const AI_GRID_TARGET_MAX_INPUT_COMBINATIONS: usize = 8_000;
const AI_GRID_TARGET_MAX_TOTAL_CONFIGS: usize = 50_000;
const AI_GRID_MAX_SOURCE_CHARS: usize = 12_000;

#[derive(Debug, Clone)]
pub(super) struct AiGridPlan {
    pub overrides: HashMap<String, ParamRangeOverride>,
    pub input_configs: usize,
    pub summary: String,
}

#[derive(Debug, Clone, Copy)]
struct AiGridTarget {
    min_input_combinations: usize,
    preferred_input_combinations: usize,
    max_input_combinations: usize,
    market_slots: usize,
    max_total_configs: usize,
}

pub(super) async fn maybe_build_ai_grid_plan(
    state: &AppState,
    user_id: Uuid,
    script_name: &str,
    script_code: &str,
    inputs: &[InputSchemaItem],
    symbols: &[String],
    timeframes: &[String],
    depth: CertificationScanDepth,
) -> Option<AiGridPlan> {
    let candidates = inputs
        .iter()
        .filter(|input| !is_utility_input(input))
        .cloned()
        .collect::<Vec<_>>();
    if candidates.is_empty() {
        return None;
    }
    let settings = ai_service::get_settings(state, user_id).await.ok()?;
    let token = settings.openrouter_token?;
    let model = settings
        .selected_model
        .filter(|model| !model.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_AI_GRID_MODEL.to_string());
    let target = ai_grid_target(symbols, timeframes);
    let messages = ai_grid_messages(
        script_name,
        script_code,
        &candidates,
        symbols,
        timeframes,
        depth,
        target,
    );
    let completion = ai_service::complete_chat(
        &token,
        ai_service::OpenRouterChatCompletionRequest {
            model,
            messages,
            tools: None,
            max_tokens: Some(1_000),
        },
    )
    .await
    .ok()?;
    let value = parse_json_object(&completion.content).ok()?;
    normalize_ai_grid(&candidates, &value, target)
}

fn ai_grid_target(symbols: &[String], timeframes: &[String]) -> AiGridTarget {
    let market_slots = symbols.len().max(1).saturating_mul(timeframes.len().max(1));
    let max_by_total = (AI_GRID_TARGET_MAX_TOTAL_CONFIGS / market_slots).max(1);
    let max_input_combinations = AI_GRID_TARGET_MAX_INPUT_COMBINATIONS
        .min(max_by_total)
        .max(1);
    let min_input_combinations = AI_GRID_TARGET_MIN_INPUT_COMBINATIONS
        .min((max_input_combinations as f64 * 0.35).floor().max(1.0) as usize);
    let preferred_input_combinations = AI_GRID_TARGET_PREFERRED_INPUT_COMBINATIONS
        .clamp(min_input_combinations, max_input_combinations);
    AiGridTarget {
        min_input_combinations,
        preferred_input_combinations,
        max_input_combinations,
        market_slots,
        max_total_configs: AI_GRID_TARGET_MAX_TOTAL_CONFIGS,
    }
}

fn ai_grid_messages(
    script_name: &str,
    script_code: &str,
    inputs: &[InputSchemaItem],
    symbols: &[String],
    timeframes: &[String],
    depth: CertificationScanDepth,
    target: AiGridTarget,
) -> Vec<Value> {
    let source = compact_strategy_source(script_code);
    let payload = serde_json::json!({
        "task": "Fill a safe optimizer parameter grid for automatic Pine strategy certification.",
        "script_name": script_name,
        "strategy_source": source.source,
        "strategy_source_meta": {
            "included": source.source.is_some(),
            "chars": source.chars,
            "truncated": source.truncated,
        },
        "scan_depth": match depth {
            CertificationScanDepth::Deep => "deep",
            CertificationScanDepth::MarketFit => "market_fit",
        },
        "scope": {
            "symbols": symbols,
            "timeframes": timeframes,
            "sort_by": "total_return",
            "execution_mode": "cpu_adaptive",
        },
        "target_grid_density": {
            "min_input_combinations": target.min_input_combinations,
            "preferred_input_combinations": target.preferred_input_combinations,
            "max_input_combinations": target.max_input_combinations,
            "market_slots": target.market_slots,
            "max_total_configs": target.max_total_configs,
        },
        "allowed_input_ids": inputs.iter().map(|input| input.id.as_str()).collect::<Vec<_>>(),
        "rules": [
            "Return JSON only. No markdown.",
            "Use strategy_source to understand the actual entry, exit, risk, filter, and position-management logic before choosing parameters.",
            "Prefer inputs that directly affect strategy.entry, strategy.order, strategy.exit, strategy.close, risk controls, filters, or regime detection.",
            "CRITICAL: params[].id must be copied exactly from allowed_input_ids / inputs[].id.",
            "Never put input title, Pine variable name, display label, or translated label in params[].id.",
            "If unsure, choose fewer parameters but keep every params[].id exact.",
            "Choose only important strategy parameters.",
            "Prefer 2 to 6 enabled parameters.",
            "Final enabled grid must stay under max_input_combinations.",
            "Aim near preferred_input_combinations without exceeding max_input_combinations.",
            "For numeric params return min, max, step.",
            "For enum and bool params return options.",
            "Avoid date, source, color, and display-only controls.",
            "Avoid single-value numeric params unless intentionally fixed."
        ],
        "response_schema": {
            "summary": "short explanation",
            "params": [{
                "id": inputs.first().map(|input| input.id.as_str()).unwrap_or("copy_exact_id_from_allowed_input_ids"),
                "enabled": true,
                "min": 1,
                "max": 10,
                "step": 1,
                "options": ["optional for enum/bool"]
            }]
        },
        "bad_examples": [
            {"id": "Entry Offset %", "reason": "title was used instead of exact id"},
            {"id": "percentEnter variable", "reason": "Pine variable/label was used instead of exact id"}
        ],
        "inputs": compact_inputs(inputs),
    });
    vec![
        serde_json::json!({
            "role": "system",
            "content": "You are a cautious quant optimization assistant. Produce compact JSON for an optimizer grid. Never return prose outside JSON."
        }),
        serde_json::json!({
            "role": "user",
            "content": payload.to_string(),
        }),
    ]
}

struct CompactStrategySource {
    source: Option<String>,
    chars: usize,
    truncated: bool,
}

fn compact_strategy_source(code: &str) -> CompactStrategySource {
    let normalized = code.replace("\r\n", "\n");
    let trimmed = normalized.trim();
    if trimmed.is_empty() {
        return CompactStrategySource {
            source: None,
            chars: 0,
            truncated: false,
        };
    }
    if trimmed.len() <= AI_GRID_MAX_SOURCE_CHARS {
        return CompactStrategySource {
            source: Some(trimmed.to_string()),
            chars: trimmed.len(),
            truncated: false,
        };
    }

    let half = (AI_GRID_MAX_SOURCE_CHARS.saturating_sub(96)) / 2;
    let head = trimmed
        .char_indices()
        .take_while(|(index, _)| *index <= half)
        .last()
        .map(|(index, ch)| &trimmed[..index + ch.len_utf8()])
        .unwrap_or("");
    let tail_start = trimmed
        .char_indices()
        .rev()
        .take_while(|(index, _)| trimmed.len().saturating_sub(*index) <= half)
        .last()
        .map(|(index, _)| index)
        .unwrap_or(trimmed.len());
    let tail = &trimmed[tail_start..];

    CompactStrategySource {
        source: Some(format!(
            "{}\n\n/* source truncated for token budget */\n\n{}",
            head.trim_end(),
            tail.trim_start()
        )),
        chars: trimmed.len(),
        truncated: true,
    }
}

fn compact_inputs(inputs: &[InputSchemaItem]) -> Vec<Value> {
    inputs
        .iter()
        .take(40)
        .map(|input| {
            serde_json::json!({
                "id": input.id,
                "title": input.title,
                "type": input.param_type,
                "default": input.default_value,
                "min": input.min,
                "max": input.max,
                "step": input.step,
                "options": input.options,
            })
        })
        .collect()
}

fn parse_json_object(content: &str) -> Result<Value, serde_json::Error> {
    let trimmed = content.trim();
    serde_json::from_str(trimmed).or_else(|_| {
        let start = trimmed.find('{').unwrap_or(0);
        let end = trimmed
            .rfind('}')
            .map(|index| index + 1)
            .unwrap_or(trimmed.len());
        serde_json::from_str(&trimmed[start..end])
    })
}

fn normalize_ai_grid(
    inputs: &[InputSchemaItem],
    suggestion: &Value,
    target: AiGridTarget,
) -> Option<AiGridPlan> {
    let suggestions = read_param_suggestions(suggestion);
    let input_by_id = inputs
        .iter()
        .map(|input| (input.id.as_str(), input))
        .collect::<HashMap<_, _>>();
    let aliases = input_aliases(inputs);
    let mut overrides = HashMap::new();
    let mut input_configs = 1usize;
    for suggestion in suggestions.iter() {
        if overrides.len() >= AI_GRID_MAX_ENABLED_PARAMS {
            break;
        }
        if suggestion
            .get("enabled")
            .and_then(Value::as_bool)
            .is_some_and(|enabled| !enabled)
        {
            continue;
        }
        let Some(id) = resolve_suggestion_input_id(suggestion, &input_by_id, &aliases) else {
            continue;
        };
        let Some(input) = input_by_id.get(id.as_str()) else {
            continue;
        };
        let Some((override_value, count)) = normalize_override(input, suggestion) else {
            continue;
        };
        if count == 0 || input_configs.saturating_mul(count) > target.max_input_combinations {
            continue;
        }
        input_configs = input_configs.saturating_mul(count);
        overrides.insert(input.id.clone(), override_value);
    }
    if overrides.is_empty() {
        return None;
    }
    let summary = suggestion
        .get("summary")
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .map(str::trim)
        .unwrap_or("AI selected certification grid parameters.");
    Some(AiGridPlan {
        overrides,
        input_configs,
        summary: format!(
            "{} Grid: {} input combinations across {} market slots.",
            summary, input_configs, target.market_slots
        ),
    })
}

fn alias_key(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    let mut prev_was_alnum = false;
    let mut prev_was_lower_or_digit = false;
    for ch in value.chars() {
        if ch.is_ascii_uppercase() && prev_was_lower_or_digit {
            if prev_was_alnum {
                out.push(' ');
            }
            out.push(ch.to_ascii_lowercase());
            prev_was_alnum = true;
            prev_was_lower_or_digit = false;
            continue;
        }
        if ch.is_ascii_alphanumeric() || ch == '%' {
            out.push(ch.to_ascii_lowercase());
            prev_was_alnum = true;
            prev_was_lower_or_digit = ch.is_ascii_lowercase() || ch.is_ascii_digit();
        } else if prev_was_alnum {
            out.push(' ');
            prev_was_alnum = false;
            prev_was_lower_or_digit = false;
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn input_aliases(inputs: &[InputSchemaItem]) -> HashMap<String, String> {
    let mut aliases = HashMap::new();
    for input in inputs {
        let combined = format!("{} {}", input.id, input.title);
        for key in [input.id.as_str(), input.title.as_str(), combined.as_str()] {
            let normalized = alias_key(key);
            if !normalized.is_empty() {
                aliases.insert(normalized.clone(), input.id.clone());
                aliases.insert(normalized.replace(' ', ""), input.id.clone());
            }
        }
    }
    aliases
}

fn suggestion_alias(suggestion: &serde_json::Map<String, Value>) -> Option<&str> {
    [
        "id",
        "input_id",
        "param_id",
        "name",
        "title",
        "label",
        "parameter",
    ]
    .iter()
    .find_map(|key| suggestion.get(*key).and_then(Value::as_str))
}

fn resolve_suggestion_input_id<'a>(
    suggestion: &serde_json::Map<String, Value>,
    input_by_id: &HashMap<&'a str, &'a InputSchemaItem>,
    aliases: &HashMap<String, String>,
) -> Option<String> {
    let Some(raw) = suggestion_alias(suggestion) else {
        return None;
    };
    if input_by_id.contains_key(raw) {
        return Some(raw.to_string());
    }
    let normalized = alias_key(raw);
    aliases
        .get(&normalized)
        .or_else(|| aliases.get(&normalized.replace(' ', "")))
        .cloned()
}

fn read_param_suggestions(value: &Value) -> Vec<serde_json::Map<String, Value>> {
    let raw = value
        .get("params")
        .or_else(|| value.get("parameters"))
        .or_else(|| value.get("overrides"))
        .or_else(|| value.get("grid").and_then(|grid| grid.get("params")))
        .or_else(|| value.get("grid").and_then(|grid| grid.get("inputs")));
    match raw {
        Some(Value::Array(items)) => items.iter().filter_map(Value::as_object).cloned().collect(),
        Some(Value::Object(map)) => map
            .iter()
            .filter_map(|(id, value)| {
                let mut object = value.as_object()?.clone();
                object
                    .entry("id")
                    .or_insert_with(|| Value::String(id.clone()));
                Some(object)
            })
            .collect(),
        _ => Vec::new(),
    }
}

fn normalize_override(
    input: &InputSchemaItem,
    suggestion: &serde_json::Map<String, Value>,
) -> Option<(ParamRangeOverride, usize)> {
    let param_type = input.param_type.to_lowercase();
    if matches!(
        param_type.as_str(),
        "int" | "integer" | "float" | "float64" | "number"
    ) {
        return normalize_numeric_override(
            input,
            suggestion,
            matches!(param_type.as_str(), "int" | "integer"),
        );
    }
    normalize_select_override(input, suggestion)
}

fn normalize_numeric_override(
    input: &InputSchemaItem,
    suggestion: &serde_json::Map<String, Value>,
    integer_like: bool,
) -> Option<(ParamRangeOverride, usize)> {
    let default = finite_json_number(&input.default_value).unwrap_or(1.0);
    let fallback_step = input.step.unwrap_or_else(|| {
        if integer_like {
            1.0
        } else {
            (default.abs() * 0.10).max(0.10)
        }
    });
    let suggested_step = suggestion
        .get("step")
        .and_then(finite_json_number)
        .map(f64::abs)
        .filter(|value| *value > f64::EPSILON);
    let fallback_span = suggested_step.unwrap_or(fallback_step);
    let mut min = suggestion
        .get("min")
        .and_then(finite_json_number)
        .unwrap_or(default - fallback_span);
    let mut max = suggestion
        .get("max")
        .and_then(finite_json_number)
        .unwrap_or(default + fallback_span);
    if max < min {
        std::mem::swap(&mut min, &mut max);
    }
    min = min.max(input.min.unwrap_or(f64::NEG_INFINITY));
    max = max.min(input.max.unwrap_or(f64::INFINITY));
    if integer_like {
        min = min.round();
        max = max.round();
    }
    let mut step = suggested_step
        .unwrap_or(fallback_step)
        .abs()
        .max(f64::EPSILON);
    if integer_like {
        step = step.round().max(1.0);
    }
    if !min.is_finite() || !max.is_finite() || max < min {
        return None;
    }
    let mut count = numeric_count(min, max, step);
    if count > AI_GRID_MAX_NUMERIC_POINTS && max > min {
        step = ((max - min) / (AI_GRID_MAX_NUMERIC_POINTS - 1) as f64).max(f64::EPSILON);
        if integer_like {
            step = step.ceil().max(1.0);
        }
        count = numeric_count(min, max, step);
    }
    Some((ParamRangeOverride::Numeric { min, max, step }, count.max(1)))
}

fn normalize_select_override(
    input: &InputSchemaItem,
    suggestion: &serde_json::Map<String, Value>,
) -> Option<(ParamRangeOverride, usize)> {
    let options = suggestion.get("options").and_then(Value::as_array)?;
    let param_type = input.param_type.to_lowercase();
    let available = input.options.clone().unwrap_or_else(|| {
        if matches!(param_type.as_str(), "bool" | "boolean") {
            vec![Value::Bool(true), Value::Bool(false)]
        } else {
            Vec::new()
        }
    });
    if available.is_empty() {
        return None;
    }
    let mut selected = Vec::new();
    for option in options {
        if available.iter().any(|candidate| candidate == option)
            && !selected.iter().any(|value| value == option)
        {
            selected.push(option.clone());
        }
    }
    if selected.is_empty() {
        return None;
    }
    let count = selected.len();
    Some((ParamRangeOverride::Select { options: selected }, count))
}

fn numeric_count(min: f64, max: f64, step: f64) -> usize {
    if step <= 0.0 || max < min {
        return 0;
    }
    (((max - min) / step) + 1e-9).floor() as usize + 1
}

fn finite_json_number(value: &Value) -> Option<f64> {
    value
        .as_f64()
        .or_else(|| value.as_str().and_then(|value| value.parse::<f64>().ok()))
        .filter(|value| value.is_finite())
}

fn is_utility_input(input: &InputSchemaItem) -> bool {
    let label = format!("{} {}", input.id, input.title).to_lowercase();
    [
        "backtest",
        "back test",
        "from",
        "to",
        "start",
        "end",
        "month",
        "day",
        "year",
        "date",
        "config",
        "source",
        "color",
    ]
    .iter()
    .any(|needle| label.contains(needle))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn input(id: &str, title: &str, param_type: &str, default_value: Value) -> InputSchemaItem {
        InputSchemaItem {
            id: id.to_string(),
            title: title.to_string(),
            param_type: param_type.to_string(),
            input_kind: "input".to_string(),
            default_value,
            min: None,
            max: None,
            step: None,
            options: None,
            tooltip: None,
            inline: None,
            group: None,
            display: None,
            confirm: None,
            active: None,
        }
    }

    #[test]
    fn ai_grid_normalizes_safe_numeric_and_bool_params() {
        let mut fast = input("fast", "Fast", "int", json!(10));
        fast.min = Some(1.0);
        fast.max = Some(100.0);
        let enabled = input("enabled", "Enabled", "bool", json!(true));
        let suggestion = json!({
            "summary": "Use trend controls.",
            "params": [
                {"id": "fast", "enabled": true, "min": 5, "max": 25, "step": 5},
                {"id": "enabled", "enabled": true, "options": [true, false]}
            ]
        });
        let plan = normalize_ai_grid(
            &[fast, enabled],
            &suggestion,
            AiGridTarget {
                min_input_combinations: 1,
                preferred_input_combinations: 20,
                max_input_combinations: 100,
                market_slots: 16,
                max_total_configs: 50_000,
            },
        )
        .unwrap();

        assert_eq!(plan.input_configs, 10);
        assert!(plan.overrides.contains_key("fast"));
        assert!(plan.overrides.contains_key("enabled"));
        assert!(plan.summary.contains("Use trend controls."));
    }

    #[test]
    fn ai_grid_messages_include_strategy_source_context() {
        let messages = ai_grid_messages(
            "Trend Strategy",
            r#"//@version=5
strategy("Trend Strategy")
fast = input.int(10, "Fast")
if ta.crossover(close, ta.sma(close, fast))
    strategy.entry("L", strategy.long)"#,
            &[input("fast", "Fast", "int", json!(10))],
            &["BTCUSDT".to_string()],
            &["1h".to_string()],
            CertificationScanDepth::Deep,
            ai_grid_target(&["BTCUSDT".to_string()], &["1h".to_string()]),
        );
        let content = messages[1].get("content").and_then(Value::as_str).unwrap();
        let payload: Value = serde_json::from_str(content).unwrap();

        assert!(payload["strategy_source"]
            .as_str()
            .unwrap()
            .contains("strategy.entry"));
        assert_eq!(payload["strategy_source_meta"]["included"], json!(true));
        assert_eq!(payload["allowed_input_ids"], json!(["fast"]));
        assert_eq!(payload["response_schema"]["params"][0]["id"], json!("fast"));
        assert!(payload["rules"]
            .as_array()
            .unwrap()
            .iter()
            .any(|rule| rule
                .as_str()
                .unwrap()
                .contains("params[].id must be copied exactly")));
    }

    #[test]
    fn ai_grid_falls_back_around_default_for_incomplete_numeric_bounds() {
        let mut length = input("length", "Length", "int", json!(20));
        length.min = Some(1.0);
        length.max = Some(100.0);
        let suggestion = json!({
            "params": [{"id": "length", "step": 5}]
        });

        let plan = normalize_ai_grid(
            &[length],
            &suggestion,
            ai_grid_target(&["BTCUSDT".to_string()], &["1h".to_string()]),
        )
        .unwrap();

        assert_eq!(plan.input_configs, 3);
        assert!(plan.overrides.contains_key("length"));
    }

    #[test]
    fn ai_grid_rejects_unknown_params() {
        let suggestion = json!({
            "params": [{"id": "missing", "min": 1, "max": 2, "step": 1}]
        });
        assert!(normalize_ai_grid(
            &[input("fast", "Fast", "int", json!(10))],
            &suggestion,
            ai_grid_target(&["BTCUSDT".to_string()], &["1h".to_string()])
        )
        .is_none());
    }

    #[test]
    fn ai_grid_matches_label_aliases_for_squeeze_params() {
        let mut entry = input("percentEnter", "Entry Offset %", "float", json!(1.2));
        entry.min = Some(0.0);
        entry.max = Some(25.0);
        entry.step = Some(0.1);
        let mut stop = input("stopLossPercent", "Stop Loss %", "float", json!(0.8));
        stop.min = Some(0.0);
        stop.max = Some(25.0);
        stop.step = Some(0.1);
        let mut mode = input("bindingMode", "Binding Mode", "string", json!("hl2"));
        mode.options = Some(vec![json!("low"), json!("close"), json!("hl2"), json!("hlc3")]);
        let suggestion = json!({
            "params": [
                {"title": "Entry Offset %", "min": 0.5, "max": 5, "step": 0.5},
                {"label": "Stop Loss %", "min": 0.5, "max": 3, "step": 0.25},
                {"name": "Binding Mode", "options": ["hl2", "hlc3"]}
            ]
        });
        let plan = normalize_ai_grid(
            &[entry, stop, mode],
            &suggestion,
            AiGridTarget {
                min_input_combinations: 1,
                preferred_input_combinations: 100,
                max_input_combinations: 1_000,
                market_slots: 1,
                max_total_configs: 50_000,
            },
        )
        .unwrap();

        assert!(plan.overrides.contains_key("percentEnter"));
        assert!(plan.overrides.contains_key("stopLossPercent"));
        assert!(plan.overrides.contains_key("bindingMode"));
    }
}
