use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};

use serde_json::{json, Map, Value};

const MAX_CONTEXT_CHARS: usize = 16_000;
const MAX_CONTEXT_BODY_MESSAGES: usize = 14;
const MAX_SYSTEM_CONTENT_CHARS: usize = 5_000;
const MAX_MESSAGE_CONTENT_CHARS: usize = 3_000;
const MAX_TOOL_CONTENT_CHARS: usize = 2_000;
const MAX_TOOL_ARGUMENT_CHARS: usize = 500;
const MAX_TOOL_DESCRIPTION_CHARS: usize = 160;
const MAX_SCHEMA_DESCRIPTION_CHARS: usize = 96;
pub(crate) const DEFAULT_MAX_COMPLETION_TOKENS: u32 = 1_536;
pub(crate) const MAX_COMPLETION_TOKENS: u32 = 4_096;

fn stable_hash(text: &str) -> String {
    let mut hasher = DefaultHasher::new();
    text.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

fn char_len(text: &str) -> usize {
    text.chars().count()
}

fn clip_text(text: &str, max_chars: usize) -> String {
    let total = char_len(text);
    if total <= max_chars {
        return text.to_string();
    }
    let kept = max_chars.saturating_sub(48);
    let clipped: String = text.chars().take(kept).collect();
    format!(
        "{} [trimmed {} chars]",
        clipped.trim_end(),
        total.saturating_sub(kept)
    )
}

fn normalize_text(text: &str) -> String {
    let mut output = String::new();
    let mut pending_blank = false;

    for line in text.lines() {
        let trimmed_end = line.trim_end();
        if trimmed_end.trim().is_empty() {
            if !output.is_empty() {
                pending_blank = true;
            }
            continue;
        }

        if !output.is_empty() {
            output.push('\n');
            if pending_blank {
                output.push('\n');
            }
        }
        output.push_str(trimmed_end);
        pending_blank = false;
    }

    output
}

fn compact_code_value(code: &str) -> Value {
    json!({
        "omitted": "large code argument compacted by backend token budget",
        "code_chars": char_len(code),
        "code_lines": code.lines().count(),
        "code_hash": stable_hash(code),
    })
}

fn compact_string_argument(key: Option<&str>, value: &str) -> Value {
    if key == Some("code") {
        return compact_code_value(value);
    }
    if char_len(value) <= MAX_TOOL_ARGUMENT_CHARS {
        return Value::String(value.to_string());
    }
    json!({
        "omitted": "large string argument compacted by backend token budget",
        "chars": char_len(value),
        "hash": stable_hash(value),
        "preview": clip_text(value, 180),
    })
}

fn compact_argument_value(key: Option<&str>, value: &mut Value) {
    match value {
        Value::String(text) => {
            *value = compact_string_argument(key, text);
        }
        Value::Array(items) => {
            for item in items {
                compact_argument_value(None, item);
            }
        }
        Value::Object(map) => {
            for (child_key, child_value) in map {
                compact_argument_value(Some(child_key.as_str()), child_value);
            }
        }
        _ => {}
    }
}

fn compact_arguments_string(arguments: &str) -> String {
    if arguments.trim().is_empty() {
        return "{}".to_string();
    }

    let Ok(mut parsed) = serde_json::from_str::<Value>(arguments) else {
        return json!({
            "omitted": "non-json function arguments compacted by backend token budget",
            "chars": char_len(arguments),
            "hash": stable_hash(arguments),
            "preview": clip_text(arguments, 180),
        })
        .to_string();
    };

    if let Some(map) = parsed.as_object_mut() {
        for (key, value) in map.iter_mut() {
            compact_argument_value(Some(key.as_str()), value);
        }
    }

    let serialized = parsed.to_string();
    if char_len(&serialized) <= MAX_TOOL_ARGUMENT_CHARS {
        serialized
    } else {
        json!({
            "omitted": "large function arguments compacted by backend token budget",
            "chars": char_len(&serialized),
            "hash": stable_hash(&serialized),
            "preview": clip_text(&serialized, 180),
        })
        .to_string()
    }
}

pub(crate) fn compact_tool_calls_for_context(tool_calls: &[Value]) -> Vec<Value> {
    tool_calls
        .iter()
        .map(|tool_call| {
            let mut compact = tool_call.clone();
            if let Some(function) = compact.get_mut("function").and_then(Value::as_object_mut) {
                if let Some(arguments) = function.get("arguments").and_then(Value::as_str) {
                    function.insert(
                        "arguments".to_string(),
                        Value::String(compact_arguments_string(arguments)),
                    );
                }
            }
            compact
        })
        .collect()
}

fn compact_description(value: Option<&Value>, max_chars: usize) -> Option<Value> {
    let normalized = normalize_text(value?.as_str()?);
    if normalized.is_empty() {
        None
    } else {
        Some(Value::String(clip_text(&normalized, max_chars)))
    }
}

fn is_schema_name_map(key: Option<&str>) -> bool {
    matches!(
        key,
        Some(
            "properties"
                | "patternProperties"
                | "$defs"
                | "definitions"
                | "dependentRequired"
                | "dependentSchemas",
        )
    )
}

fn keep_schema_key(key: &str) -> bool {
    matches!(
        key,
        "$defs"
            | "additionalProperties"
            | "allOf"
            | "anyOf"
            | "const"
            | "definitions"
            | "dependentRequired"
            | "dependentSchemas"
            | "description"
            | "else"
            | "enum"
            | "exclusiveMaximum"
            | "exclusiveMinimum"
            | "format"
            | "if"
            | "items"
            | "maxItems"
            | "maxLength"
            | "maxProperties"
            | "maximum"
            | "minItems"
            | "minLength"
            | "minProperties"
            | "minimum"
            | "multipleOf"
            | "not"
            | "nullable"
            | "oneOf"
            | "pattern"
            | "patternProperties"
            | "prefixItems"
            | "properties"
            | "propertyNames"
            | "required"
            | "then"
            | "type"
            | "uniqueItems"
    )
}

fn compact_schema_value(parent_key: Option<&str>, value: &Value) -> Value {
    match value {
        Value::Object(map) => {
            let mut compact = Map::new();
            if is_schema_name_map(parent_key) {
                for (key, child_value) in map {
                    compact.insert(key.clone(), compact_schema_value(None, child_value));
                }
                return Value::Object(compact);
            }

            for (key, child_value) in map {
                if key == "description" {
                    if let Some(description) =
                        compact_description(Some(child_value), MAX_SCHEMA_DESCRIPTION_CHARS)
                    {
                        compact.insert(key.clone(), description);
                    }
                    continue;
                }
                if keep_schema_key(key) {
                    compact.insert(
                        key.clone(),
                        compact_schema_value(Some(key.as_str()), child_value),
                    );
                }
            }
            Value::Object(compact)
        }
        Value::Array(items) => Value::Array(
            items
                .iter()
                .map(|item| compact_schema_value(parent_key, item))
                .collect(),
        ),
        _ => value.clone(),
    }
}

fn compact_tool_definition(tool: &Value) -> Value {
    let Some(tool_map) = tool.as_object() else {
        return tool.clone();
    };
    let Some(function) = tool_map.get("function").and_then(Value::as_object) else {
        return tool.clone();
    };
    let Some(name) = function
        .get("name")
        .and_then(Value::as_str)
        .filter(|name| !name.is_empty())
    else {
        return tool.clone();
    };

    let mut compact_function = Map::new();
    compact_function.insert("name".to_string(), Value::String(name.to_string()));
    if let Some(description) =
        compact_description(function.get("description"), MAX_TOOL_DESCRIPTION_CHARS)
    {
        compact_function.insert("description".to_string(), description);
    }
    if let Some(parameters) = function.get("parameters") {
        compact_function.insert(
            "parameters".to_string(),
            compact_schema_value(None, parameters),
        );
    }
    if let Some(strict) = function.get("strict") {
        compact_function.insert("strict".to_string(), strict.clone());
    }

    let mut compact = Map::new();
    if let Some(tool_type) = tool_map
        .get("type")
        .and_then(Value::as_str)
        .filter(|tool_type| !tool_type.is_empty())
    {
        compact.insert("type".to_string(), Value::String(tool_type.to_string()));
    }
    compact.insert("function".to_string(), Value::Object(compact_function));
    Value::Object(compact)
}

pub(crate) fn compact_tools_for_context(tools: &Option<Value>) -> Option<Value> {
    match tools {
        Some(Value::Array(items)) => {
            if items.is_empty() {
                None
            } else {
                Some(Value::Array(
                    items.iter().map(compact_tool_definition).collect(),
                ))
            }
        }
        Some(tool) => Some(compact_tool_definition(tool)),
        None => None,
    }
}

fn compact_message(message: &Value) -> Value {
    let role = message
        .get("role")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    let mut compact = json!({ "role": role.clone() });

    if let Some(content) = message.get("content").and_then(Value::as_str) {
        let max_chars = match role.as_str() {
            "system" => MAX_SYSTEM_CONTENT_CHARS,
            "tool" => MAX_TOOL_CONTENT_CHARS,
            _ => MAX_MESSAGE_CONTENT_CHARS,
        };
        let normalized = normalize_text(content);
        if !normalized.is_empty() || role == "tool" {
            compact["content"] = Value::String(clip_text(&normalized, max_chars));
        }
    }

    if let Some(tool_calls) = message.get("tool_calls").and_then(Value::as_array) {
        compact["tool_calls"] = Value::Array(compact_tool_calls_for_context(tool_calls));
    }
    if let Some(tool_call_id) = message
        .get("tool_call_id")
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
    {
        compact["tool_call_id"] = Value::String(tool_call_id.to_string());
    }
    if let Some(name) = message
        .get("name")
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
    {
        compact["name"] = Value::String(name.to_string());
    }

    compact
}

fn message_json_chars(message: &Value) -> usize {
    serde_json::to_string(message)
        .map(|text| char_len(&text))
        .unwrap_or_default()
}

fn messages_json_chars(messages: &[Value]) -> usize {
    messages.iter().map(message_json_chars).sum()
}

fn role_of(message: &Value) -> &str {
    message
        .get("role")
        .and_then(Value::as_str)
        .unwrap_or_default()
}

fn append_budget_note(system: Option<Value>, omitted_count: usize) -> Value {
    let note = format!(
        "Backend token budget omitted {omitted_count} older message(s). Use available tools if exact details are needed."
    );

    match system {
        Some(mut message) => {
            let content = message
                .get("content")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let separator_chars = if content.trim().is_empty() { 0 } else { 2 };
            let remaining_content_chars = MAX_SYSTEM_CONTENT_CHARS
                .saturating_sub(char_len(&note))
                .saturating_sub(separator_chars);
            let content = clip_text(content, remaining_content_chars);
            let content = content.trim();
            message["content"] = Value::String(if content.is_empty() {
                note
            } else {
                format!("{note}\n\n{content}")
            });
            message
        }
        None => json!({
            "role": "system",
            "content": note,
        }),
    }
}

pub(crate) fn budgeted_max_tokens(requested: Option<u32>) -> u32 {
    requested
        .filter(|value| *value > 0)
        .unwrap_or(DEFAULT_MAX_COMPLETION_TOKENS)
        .min(MAX_COMPLETION_TOKENS)
}

pub(crate) fn enforce_message_budget(messages: &[Value]) -> Vec<Value> {
    let compacted: Vec<Value> = messages.iter().map(compact_message).collect();
    if messages_json_chars(&compacted) <= MAX_CONTEXT_CHARS
        && compacted
            .iter()
            .filter(|message| role_of(message) != "system")
            .count()
            <= MAX_CONTEXT_BODY_MESSAGES
    {
        return compacted;
    }

    let first_system_index = compacted
        .iter()
        .position(|message| role_of(message) == "system");
    let first_system = first_system_index.map(|index| compacted[index].clone());
    let body: Vec<Value> = compacted
        .iter()
        .enumerate()
        .filter_map(|(index, message)| {
            if Some(index) == first_system_index {
                None
            } else {
                Some(message.clone())
            }
        })
        .collect();

    let mut selected_reversed = Vec::new();
    let mut used_chars = first_system
        .as_ref()
        .map(message_json_chars)
        .unwrap_or_default();

    for message in body.iter().rev() {
        if selected_reversed.len() >= MAX_CONTEXT_BODY_MESSAGES {
            break;
        }
        let message_chars = message_json_chars(message);
        if !selected_reversed.is_empty() && used_chars + message_chars > MAX_CONTEXT_CHARS {
            break;
        }
        selected_reversed.push(message.clone());
        used_chars += message_chars;
    }

    selected_reversed.reverse();
    while selected_reversed
        .first()
        .map(|message| role_of(message) == "tool")
        .unwrap_or(false)
    {
        selected_reversed.remove(0);
    }

    let omitted_count = body.len().saturating_sub(selected_reversed.len());
    let mut budgeted = Vec::new();
    budgeted.push(append_budget_note(first_system, omitted_count));
    budgeted.extend(selected_reversed);
    while messages_json_chars(&budgeted) > MAX_CONTEXT_CHARS && budgeted.len() > 1 {
        budgeted.remove(1);
    }
    while budgeted
        .get(1)
        .map(|message| role_of(message) == "tool")
        .unwrap_or(false)
    {
        budgeted.remove(1);
    }
    budgeted
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compacts_large_tool_call_arguments() {
        let tool_calls = vec![json!({
            "id": "call_1",
            "type": "function",
            "function": {
                "name": "set_code",
                "arguments": json!({"code": "plot(close)\n".repeat(2000)}).to_string(),
            },
        })];

        let compacted = compact_tool_calls_for_context(&tool_calls);
        let args = compacted[0]["function"]["arguments"].as_str().unwrap();

        assert!(args.contains("code_hash"));
        assert!(!args.contains("plot(close)\\nplot(close)"));
    }

    #[test]
    fn compacts_nested_patch_replacement_arguments() {
        let tool_calls = vec![json!({
            "id": "call_1",
            "type": "function",
            "function": {
                "name": "set_code_patch",
                "arguments": json!({
                    "replacements": [{
                        "find": "plot(close)",
                        "replace": "plot(close)\n".repeat(1200),
                    }],
                }).to_string(),
            },
        })];

        let compacted = compact_tool_calls_for_context(&tool_calls);
        let args = compacted[0]["function"]["arguments"].as_str().unwrap();

        assert!(
            args.contains("large function arguments compacted")
                || args.contains("large string argument compacted")
        );
        assert!(args.len() < 900);
    }

    #[test]
    fn compacts_tool_schemas_before_model_calls() {
        let tools = Some(json!([{
            "type": "function",
            "frontend_only": true,
            "function": {
                "name": "set_code_patch",
                "description": "Apply localized exact replacements to the current editor code. ".repeat(12),
                "internal_metadata": {"drop": true},
                "strict": true,
                "parameters": {
                    "type": "object",
                    "title": "Patch request",
                    "properties": {
                        "replacements": {
                            "type": "array",
                            "description": "Sequential exact text replacements. ".repeat(12),
                            "items": {
                                "type": "object",
                                "properties": {
                                    "find": {
                                        "type": "string",
                                        "description": "Exact text to find in the current editor code. ".repeat(12),
                                        "examples": ["plot(close)"],
                                        "x-ui": "drop",
                                    },
                                    "replace": {
                                        "type": "string",
                                        "description": "Replacement text.",
                                    },
                                },
                                "required": ["find", "replace"],
                                "additionalProperties": false,
                            },
                        },
                    },
                    "required": ["replacements"],
                    "examples": [{"replacements": []}],
                },
            },
        }]));

        let compacted = compact_tools_for_context(&tools).unwrap();
        let tool = &compacted[0];
        let description = tool["function"]["description"].as_str().unwrap();
        let property_description = tool["function"]["parameters"]["properties"]["replacements"]
            ["items"]["properties"]["find"]["description"]
            .as_str()
            .unwrap();

        assert_eq!(tool["function"]["name"], "set_code_patch");
        assert_eq!(tool["function"]["strict"], true);
        assert_eq!(
            tool["function"]["parameters"]["properties"]["replacements"]["items"]["required"],
            json!(["find", "replace"])
        );
        assert!(char_len(description) <= MAX_TOOL_DESCRIPTION_CHARS);
        assert!(char_len(property_description) <= MAX_SCHEMA_DESCRIPTION_CHARS);
        assert!(tool.get("frontend_only").is_none());
        assert!(tool["function"].get("internal_metadata").is_none());
        assert!(tool["function"]["parameters"].get("title").is_none());
        assert!(tool["function"]["parameters"].get("examples").is_none());
        assert!(
            tool["function"]["parameters"]["properties"]["replacements"]["items"]["properties"]
                ["find"]
                .get("x-ui")
                .is_none()
        );
    }

    #[test]
    fn drops_empty_tool_lists() {
        assert!(compact_tools_for_context(&Some(json!([]))).is_none());
    }

    #[test]
    fn trims_old_messages_to_context_budget_without_leading_tool_messages() {
        let mut messages = vec![json!({"role": "system", "content": "rules"})];
        for index in 0..80 {
            messages.push(
                json!({"role": "user", "content": format!("user {index} {}", "x".repeat(1200))}),
            );
            messages.push(json!({"role": "assistant", "content": format!("assistant {index} {}", "y".repeat(1200))}));
        }

        let budgeted = enforce_message_budget(&messages);

        assert!(messages_json_chars(&budgeted) <= MAX_CONTEXT_CHARS);
        assert_eq!(role_of(&budgeted[0]), "system");
        assert_ne!(role_of(&budgeted[1]), "tool");
        assert!(budgeted[0]["content"].as_str().unwrap().contains("omitted"));
    }

    #[test]
    fn removes_empty_and_unknown_message_fields() {
        let messages = vec![json!({
            "role": "user",
            "content": "  hello\n\n\nworld  ",
            "name": "",
            "unused_frontend_state": "drop me",
            "tool_calls": null,
        })];

        let budgeted = enforce_message_budget(&messages);
        let message = budgeted.first().unwrap();

        assert_eq!(message["content"], "  hello\n\nworld");
        assert!(message.get("unused_frontend_state").is_none());
        assert!(message.get("name").is_none());
        assert!(message.get("tool_calls").is_none());
    }

    #[test]
    fn keeps_one_blank_line_for_code_readability() {
        let messages = vec![json!({
            "role": "user",
            "content": "if condition\n\n\n    strategy.entry(\"L\", strategy.long)\n",
        })];

        let budgeted = enforce_message_budget(&messages);
        let message = budgeted.first().unwrap();

        assert_eq!(
            message["content"],
            "if condition\n\n    strategy.entry(\"L\", strategy.long)"
        );
    }

    #[test]
    fn budget_note_survives_long_system_prompt() {
        let mut messages = vec![json!({"role": "system", "content": "x".repeat(20_000)})];
        for index in 0..40 {
            messages.push(json!({"role": "user", "content": format!("message {index}")}));
        }

        let budgeted = enforce_message_budget(&messages);
        let system_content = budgeted[0]["content"].as_str().unwrap();

        assert!(system_content.starts_with("Backend token budget omitted"));
        assert!(char_len(system_content) <= MAX_SYSTEM_CONTENT_CHARS);
    }

    #[test]
    fn applies_economical_completion_token_cap() {
        assert_eq!(budgeted_max_tokens(None), DEFAULT_MAX_COMPLETION_TOKENS);
        assert_eq!(budgeted_max_tokens(Some(0)), DEFAULT_MAX_COMPLETION_TOKENS);
        assert_eq!(budgeted_max_tokens(Some(512)), 512);
        assert_eq!(budgeted_max_tokens(Some(20_000)), MAX_COMPLETION_TOKENS);
    }
}
