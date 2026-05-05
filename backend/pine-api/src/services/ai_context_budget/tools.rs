use serde_json::{json, Map, Value};

use super::{
    char_len, clip_text, normalize_text, stable_hash, MAX_SCHEMA_DESCRIPTION_CHARS,
    MAX_TOOL_ARGUMENT_CHARS, MAX_TOOL_DESCRIPTION_CHARS,
};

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

#[cfg(test)]
mod tests {
    use serde_json::json;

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
}
