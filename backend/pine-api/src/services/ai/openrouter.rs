use axum::http::StatusCode;
use reqwest::Client;
use serde_json::Value;

use pine_ir::{ErrorCode, ErrorMetadata};

use crate::error::ApiError;
use crate::services::ai_context_budget::{
    budgeted_max_tokens, compact_tools_for_context, enforce_message_budget,
};

const OPENROUTER_MODELS_URL: &str = "https://openrouter.ai/api/v1/models";
const OPENROUTER_CHAT_COMPLETIONS_URL: &str = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_REFERER: &str = "https://strategy-lab.app";
const OPENROUTER_TITLE: &str = "Strategy Lab";

pub(crate) struct OpenRouterChatCompletionRequest {
    pub model: String,
    pub messages: Vec<serde_json::Value>,
    pub tools: Option<serde_json::Value>,
    pub max_tokens: Option<u32>,
}

#[derive(Debug)]
pub(crate) struct OpenRouterChatCompletion {
    pub role: String,
    pub content: String,
    pub tool_calls: Option<serde_json::Value>,
    pub usage: Option<serde_json::Value>,
}

pub(crate) async fn list_models(token: Option<&str>) -> Result<serde_json::Value, ApiError> {
    let http = Client::new();
    let mut request = http.get(OPENROUTER_MODELS_URL);
    if let Some(token) = token {
        request = request.bearer_auth(token);
    }

    let response = request
        .send()
        .await
        .map_err(|error| ApiError::internal(format!("OpenRouter request failed: {error}")))?;

    response
        .json()
        .await
        .map_err(|error| ApiError::internal(format!("Failed to parse models: {error}")))
}

pub(crate) async fn complete_chat(
    token: &str,
    req: OpenRouterChatCompletionRequest,
) -> Result<OpenRouterChatCompletion, ApiError> {
    let response = Client::new()
        .post(OPENROUTER_CHAT_COMPLETIONS_URL)
        .bearer_auth(token)
        .header("HTTP-Referer", OPENROUTER_REFERER)
        .header("X-Title", OPENROUTER_TITLE)
        .json(&openrouter_chat_body(req))
        .send()
        .await
        .map_err(|error| ApiError::internal(format!("OpenRouter request failed: {error}")))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(ApiError::new(
            StatusCode::BAD_GATEWAY,
            ErrorCode::ApiInvalidRequest,
            format!("OpenRouter error {status}: {body}"),
            ErrorMetadata::default(),
        ));
    }

    let response_json = response.json().await.map_err(|error| {
        ApiError::internal(format!("Failed to parse OpenRouter response: {error}"))
    })?;
    parse_openrouter_chat_response(response_json)
}

fn openrouter_chat_body(req: OpenRouterChatCompletionRequest) -> serde_json::Value {
    let messages = enforce_message_budget(&req.messages);
    let tools = compact_tools_for_context(&req.tools);
    let mut body = serde_json::json!({
        "model": req.model,
        "messages": messages,
        "max_tokens": budgeted_max_tokens(req.max_tokens),
    });
    if let Some(tools) = tools {
        body["tools"] = tools;
        body["tool_choice"] = serde_json::json!("auto");
    }
    body
}

fn parse_openrouter_chat_response(
    value: serde_json::Value,
) -> Result<OpenRouterChatCompletion, ApiError> {
    let choice = value
        .get("choices")
        .and_then(|choices| choices.get(0))
        .and_then(|choice| choice.get("message"))
        .ok_or_else(|| {
            ApiError::internal(format!(
                "Invalid OpenRouter response format: {}",
                openrouter_response_shape(&value)
            ))
        })?;

    Ok(OpenRouterChatCompletion {
        role: choice
            .get("role")
            .and_then(|role| role.as_str())
            .unwrap_or("assistant")
            .to_string(),
        content: choice
            .get("content")
            .and_then(|content| content.as_str())
            .unwrap_or("")
            .to_string(),
        tool_calls: choice.get("tool_calls").cloned(),
        usage: value.get("usage").cloned(),
    })
}

fn openrouter_response_shape(value: &Value) -> String {
    if let Some(error) = value.get("error") {
        return format!(
            "error={}",
            error
                .get("message")
                .and_then(Value::as_str)
                .or_else(|| error.as_str())
                .unwrap_or("unknown")
        );
    }
    let choices_len = value.get("choices").and_then(Value::as_array).map(Vec::len);
    let keys = value
        .as_object()
        .map(|object| object.keys().cloned().collect::<Vec<_>>().join(","))
        .unwrap_or_else(|| value_type_name(value).to_string());
    format!("keys=[{keys}], choices_len={choices_len:?}")
}

fn value_type_name(value: &Value) -> &'static str {
    match value {
        Value::Null => "null",
        Value::Bool(_) => "bool",
        Value::Number(_) => "number",
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn chat_body_applies_context_and_tool_budgets() {
        let body = openrouter_chat_body(OpenRouterChatCompletionRequest {
            model: "test/model".to_string(),
            messages: vec![json!({
                "role": "user",
                "content": "hello",
                "unused_frontend_state": "drop me",
            })],
            tools: Some(json!([{
                "type": "function",
                "frontend_only": true,
                "function": {
                    "name": "set_code",
                    "description": "Replace code. ".repeat(40),
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "code": {
                                "type": "string",
                                "description": "Complete Pine Script code. ".repeat(40),
                                "x-ui": "drop me",
                            },
                        },
                        "required": ["code"],
                        "examples": [{"code": "plot(close)"}],
                    },
                },
            }])),
            max_tokens: Some(20_000),
        });

        assert_eq!(body["model"], "test/model");
        assert_eq!(body["max_tokens"], 4_096);
        assert_eq!(body["tool_choice"], "auto");
        assert!(body["messages"][0].get("unused_frontend_state").is_none());
        assert!(body["tools"][0].get("frontend_only").is_none());
        assert!(body["tools"][0]["function"]["parameters"]
            .get("examples")
            .is_none());
        assert!(
            body["tools"][0]["function"]["parameters"]["properties"]["code"]
                .get("x-ui")
                .is_none()
        );
    }

    #[test]
    fn parses_chat_completion_response() {
        let completion = parse_openrouter_chat_response(json!({
            "choices": [{
                "message": {
                    "role": "assistant",
                    "content": "done",
                    "tool_calls": [{"id": "call_1"}],
                },
            }],
            "usage": {"prompt_tokens": 10, "completion_tokens": 2},
        }))
        .unwrap();

        assert_eq!(completion.role, "assistant");
        assert_eq!(completion.content, "done");
        assert_eq!(completion.tool_calls.unwrap()[0]["id"], "call_1");
        assert_eq!(completion.usage.unwrap()["prompt_tokens"], 10);
    }

    #[test]
    fn invalid_chat_completion_response_reports_shape() {
        let error = parse_openrouter_chat_response(json!({
            "id": "gen-1",
            "choices": [],
            "usage": {"prompt_tokens": 10}
        }))
        .unwrap_err();

        assert!(error.message.contains("choices_len=Some(0)"));
        assert!(error.message.contains("keys=["));
    }
}
