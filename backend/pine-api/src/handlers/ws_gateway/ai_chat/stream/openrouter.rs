use futures_util::StreamExt;

use super::*;
use crate::services::ai_context_budget::{
    budgeted_max_tokens, compact_tools_for_context, enforce_message_budget,
};

pub(super) struct OpenRouterStream {
    pub(super) full_content: String,
    pub(super) tool_calls: Vec<serde_json::Value>,
    pub(super) usage: Option<serde_json::Value>,
}

pub(super) async fn stream_openrouter_round(
    http: &Client,
    ai_token: &str,
    model: &str,
    messages: &[serde_json::Value],
    tools: &Option<serde_json::Value>,
    max_tokens: Option<u32>,
    out_tx: &mpsc::Sender<OutboundMessage>,
    request_id: &str,
) -> Result<OpenRouterStream, String> {
    let messages = enforce_message_budget(messages);
    let mut body = serde_json::json!({
        "model": model,
        "messages": messages,
        "stream": true,
        "stream_options": {
            "include_usage": true
        },
        "max_tokens": budgeted_max_tokens(max_tokens),
    });
    if let Some(t) = compact_tools_for_context(tools) {
        body["tools"] = t;
        body["tool_choice"] = serde_json::json!("auto");
    }
    let response = http
        .post("https://openrouter.ai/api/v1/chat/completions")
        .bearer_auth(ai_token)
        .header("HTTP-Referer", "https://strategy-lab.app")
        .header("X-Title", "Strategy Lab")
        .json(&body)
        .send()
        .await
        .map_err(|error| error.to_string())?;

    if !response.status().is_success() {
        let status = response.status();
        let body_text = response.text().await.unwrap_or_default();
        return Err(format!("OpenRouter {status}: {body_text}"));
    }

    stream_sse_response(response, out_tx, request_id).await
}

async fn stream_sse_response(
    response: reqwest::Response,
    out_tx: &mpsc::Sender<OutboundMessage>,
    request_id: &str,
) -> Result<OpenRouterStream, String> {
    let mut full_content = String::new();
    let mut tool_calls = Vec::new();
    let mut usage = None;
    let mut text_buf = String::new();
    let mut byte_stream = response.bytes_stream();

    while let Some(chunk) = byte_stream.next().await {
        let Ok(bytes) = chunk else { break };
        let text = String::from_utf8_lossy(&bytes);
        text_buf.push_str(&text);
        while let Some(pos) = text_buf.find('\n') {
            let line = text_buf[..pos].trim_end_matches('\r').to_string();
            text_buf = text_buf[pos + 1..].to_string();
            let Some(data) = line.strip_prefix("data: ") else {
                continue;
            };
            append_stream_delta(
                data.trim(),
                &mut full_content,
                &mut tool_calls,
                &mut usage,
                out_tx,
                request_id,
            )
            .await;
        }
    }

    Ok(OpenRouterStream {
        full_content,
        tool_calls,
        usage,
    })
}

async fn append_stream_delta(
    data: &str,
    full_content: &mut String,
    tool_calls: &mut Vec<serde_json::Value>,
    usage: &mut Option<serde_json::Value>,
    out_tx: &mpsc::Sender<OutboundMessage>,
    request_id: &str,
) {
    if data == "[DONE]" {
        return;
    }
    let Ok(val) = serde_json::from_str::<serde_json::Value>(data) else {
        return;
    };
    if let Some(provider_usage) = val.get("usage").filter(|value| !value.is_null()) {
        *usage = Some(provider_usage.clone());
    }
    let Some(delta) = val
        .get("choices")
        .and_then(|choices| choices.get(0))
        .and_then(|choice| choice.get("delta"))
    else {
        return;
    };

    if let Some(content) = delta.get("content").and_then(|content| content.as_str()) {
        if !content.is_empty() {
            full_content.push_str(content);
            let _ = out_tx
                .send(OutboundMessage::new(
                    serde_json::json!({
                        "type": "ai_chunk",
                        "request_id": request_id,
                        "delta": content
                    }),
                    "ai_chat",
                    "request",
                    None,
                ))
                .await;
        }
    }

    if let Some(arr) = delta.get("tool_calls").and_then(|tc| tc.as_array()) {
        for item in arr {
            append_tool_call_delta(tool_calls, item);
        }
    }
}

fn append_tool_call_delta(tool_calls: &mut Vec<serde_json::Value>, item: &serde_json::Value) {
    let idx = item
        .get("index")
        .and_then(|index| index.as_u64())
        .unwrap_or(0) as usize;
    while tool_calls.len() <= idx {
        tool_calls.push(serde_json::json!({
            "id": "",
            "type": "function",
            "function": {
                "name": "",
                "arguments": ""
            }
        }));
    }

    if let Some(id) = item.get("id").and_then(|value| value.as_str()) {
        tool_calls[idx]["id"] = serde_json::json!(id);
    }
    let Some(function) = item.get("function") else {
        return;
    };
    append_string_fragment(
        &mut tool_calls[idx]["function"]["name"],
        function.get("name"),
    );
    append_string_fragment(
        &mut tool_calls[idx]["function"]["arguments"],
        function.get("arguments"),
    );
}

fn append_string_fragment(target: &mut serde_json::Value, fragment: Option<&serde_json::Value>) {
    let Some(fragment) = fragment
        .and_then(|value| value.as_str())
        .filter(|value| !value.is_empty())
    else {
        return;
    };
    let current = target.as_str().unwrap_or("");
    *target = serde_json::json!(format!("{current}{fragment}"));
}
