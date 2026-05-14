use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct ChatMessage {
    pub role: String,
    #[serde(default)]
    pub content: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_calls: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_call_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

#[derive(Debug, Deserialize, Clone)]
pub struct AiChatRequest {
    pub conversation_id: String,
    pub messages: Vec<ChatMessage>,
    pub model: String,
    #[serde(default)]
    pub tools: Option<Value>,
    #[serde(default)]
    pub max_tokens: Option<u32>,
    #[serde(default)]
    pub theme_id: Option<String>,
    #[serde(default)]
    pub is_continuation: bool,
}

impl AiChatRequest {
    pub(crate) fn validate_basic(&self) -> Result<(), &'static str> {
        if self.messages.is_empty() {
            return Err("At least one message is required");
        }
        if self.model.trim().is_empty() {
            return Err("Model is required");
        }
        Ok(())
    }

    pub(crate) fn messages_json(&self) -> Vec<Value> {
        self.messages.iter().map(|m| serde_json::json!(m)).collect()
    }
}

pub(crate) fn parse_and_validate_ai_request(payload: Value) -> Result<AiChatRequest, String> {
    let req: AiChatRequest =
        serde_json::from_value(payload).map_err(|err| format!("Invalid request: {err}"))?;
    req.validate_basic()
        .map_err(|message| message.to_string())?;
    Ok(req)
}
