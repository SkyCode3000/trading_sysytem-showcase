use serde_json::{json, Value};

use super::budget::AiTokenBudget;

const RESPONSE_POLICY: &str = "adaptive";

pub(crate) fn build_usage_ledger(
    provider_usage: Option<&Value>,
    response_text: Option<&str>,
    tool_call_count: usize,
) -> Value {
    build_usage_ledger_with_budget(provider_usage, response_text, tool_call_count, None)
}

pub(crate) fn build_usage_ledger_with_budget(
    provider_usage: Option<&Value>,
    response_text: Option<&str>,
    tool_call_count: usize,
    token_budget: Option<&AiTokenBudget>,
) -> Value {
    let input_tokens = first_i64(
        provider_usage,
        &[
            &["prompt_tokens"],
            &["input_tokens"],
            &["usage", "prompt_tokens"],
            &["usage", "input_tokens"],
        ],
    );
    let output_tokens = first_i64(
        provider_usage,
        &[
            &["completion_tokens"],
            &["output_tokens"],
            &["usage", "completion_tokens"],
            &["usage", "output_tokens"],
        ],
    );
    let reasoning_tokens = first_i64(
        provider_usage,
        &[
            &["reasoning_tokens"],
            &["completion_tokens_details", "reasoning_tokens"],
            &["usage", "reasoning_tokens"],
        ],
    );
    let cache_read_tokens = first_i64(
        provider_usage,
        &[
            &["cache_read_tokens"],
            &["cached_tokens"],
            &["prompt_tokens_details", "cached_tokens"],
            &["usage", "cache_read_tokens"],
        ],
    );
    let cache_write_tokens = first_i64(
        provider_usage,
        &[
            &["cache_write_tokens"],
            &["prompt_tokens_details", "cache_write_tokens"],
            &["usage", "cache_write_tokens"],
        ],
    );
    let computed_total = input_tokens
        .saturating_add(output_tokens)
        .saturating_add(reasoning_tokens);
    let total_tokens = first_i64(
        provider_usage,
        &[
            &["total_tokens"],
            &["usage", "total_tokens"],
            &["usage", "tokens"],
        ],
    )
    .max(computed_total);
    let response_chars = response_text
        .map(|text| text.chars().count())
        .unwrap_or_default();
    let estimated_cost_usd = first_f64(
        provider_usage,
        &[
            &["estimated_cost_usd"],
            &["cost_usd"],
            &["cost"],
            &["usage", "estimated_cost_usd"],
            &["usage", "cost_usd"],
            &["usage", "cost"],
        ],
    );

    let mut ledger = json!({
        "policy": RESPONSE_POLICY,
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "reasoning_tokens": reasoning_tokens,
        "cache_read_tokens": cache_read_tokens,
        "cache_write_tokens": cache_write_tokens,
        "total_tokens": total_tokens,
        "estimated_cost_usd": estimated_cost_usd,
        "response_chars": response_chars,
        "tool_call_count": tool_call_count,
        "provider_usage": provider_usage.cloned().unwrap_or(Value::Null),
    });
    if let Some(token_budget) = token_budget {
        ledger["budget"] = json!({
            "policy": token_budget.policy,
            "surface": token_budget.surface,
            "task_type": token_budget.task_type,
            "max_output_tokens": token_budget.max_output_tokens,
        });
        ledger["max_output_tokens"] = json!(token_budget.max_output_tokens);
    }
    ledger
}

fn first_i64(root: Option<&Value>, paths: &[&[&str]]) -> i64 {
    let Some(root) = root else {
        return 0;
    };
    paths
        .iter()
        .find_map(|path| value_at_path(root, path).and_then(value_to_i64))
        .unwrap_or_default()
}

fn value_at_path<'a>(root: &'a Value, path: &[&str]) -> Option<&'a Value> {
    let mut current = root;
    for segment in path {
        current = current.get(*segment)?;
    }
    Some(current)
}

fn value_to_i64(value: &Value) -> Option<i64> {
    value
        .as_i64()
        .or_else(|| value.as_u64().and_then(|value| i64::try_from(value).ok()))
        .or_else(|| {
            value
                .as_str()
                .and_then(|text| text.trim().parse::<i64>().ok())
        })
}

fn first_f64(root: Option<&Value>, paths: &[&[&str]]) -> f64 {
    let Some(root) = root else {
        return 0.0;
    };
    paths
        .iter()
        .find_map(|path| value_at_path(root, path).and_then(value_to_f64))
        .filter(|value| value.is_finite() && *value >= 0.0)
        .unwrap_or_default()
}

fn value_to_f64(value: &Value) -> Option<f64> {
    value.as_f64().or_else(|| {
        value
            .as_str()
            .and_then(|text| text.trim().parse::<f64>().ok())
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn normalizes_openrouter_usage() {
        let usage = build_usage_ledger(
            Some(&json!({
                "prompt_tokens": 100,
                "completion_tokens": 25,
                "total_tokens": 130,
                "cost": "0.00031",
                "prompt_tokens_details": { "cached_tokens": 40 },
                "completion_tokens_details": { "reasoning_tokens": 5 }
            })),
            Some("answer"),
            2,
        );

        assert_eq!(usage["policy"], "adaptive");
        assert_eq!(usage["input_tokens"], 100);
        assert_eq!(usage["output_tokens"], 25);
        assert_eq!(usage["reasoning_tokens"], 5);
        assert_eq!(usage["cache_read_tokens"], 40);
        assert_eq!(usage["total_tokens"], 130);
        assert_eq!(usage["estimated_cost_usd"], 0.00031);
        assert_eq!(usage["response_chars"], 6);
        assert_eq!(usage["tool_call_count"], 2);
    }

    #[test]
    fn computes_total_when_provider_omits_it() {
        let usage = build_usage_ledger(
            Some(&json!({
                "input_tokens": "10",
                "output_tokens": "4",
                "reasoning_tokens": 1
            })),
            None,
            0,
        );

        assert_eq!(usage["total_tokens"], 15);
    }

    #[test]
    fn includes_adaptive_budget_metadata_when_available() {
        let budget = AiTokenBudget {
            policy: "adaptive",
            surface: "web",
            task_type: "research",
            max_output_tokens: 2400,
        };
        let usage = build_usage_ledger_with_budget(None, Some("answer"), 0, Some(&budget));

        assert_eq!(usage["budget"]["policy"], "adaptive");
        assert_eq!(usage["budget"]["surface"], "web");
        assert_eq!(usage["budget"]["task_type"], "research");
        assert_eq!(usage["max_output_tokens"], 2400);
    }
}
