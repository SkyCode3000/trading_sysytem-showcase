use super::*;

pub(super) async fn save_initial_chat_messages(
    ai_repo: &AiRepository,
    conv_id: uuid::Uuid,
    user_id: uuid::Uuid,
    messages: &[serde_json::Value],
    is_continuation: bool,
) {
    if is_continuation {
        save_frontend_tool_messages(ai_repo, conv_id, user_id, messages).await;
    } else {
        save_last_user_message(ai_repo, conv_id, user_id, messages).await;
    }
}

pub(super) async fn save_assistant_message(
    ai_repo: &AiRepository,
    conv_id: uuid::Uuid,
    user_id: uuid::Uuid,
    full_content: &str,
    tool_calls: &[serde_json::Value],
) {
    let tool_calls_json = (!tool_calls.is_empty()).then(|| serde_json::json!(tool_calls));
    if let Err(error) = ai_repo
        .add_message(
            conv_id,
            user_id,
            "assistant",
            full_content,
            tool_calls_json.as_ref(),
            None,
            None,
        )
        .await
    {
        tracing::error!("[ai] failed to save assistant message: {error}");
    }
}

pub(super) async fn save_tool_message(
    ai_repo: &AiRepository,
    conv_id: uuid::Uuid,
    user_id: uuid::Uuid,
    tool_text: &str,
    images: &[String],
    tables: &[serde_json::Value],
    tool_call_id: &str,
    tool_name: &str,
) {
    let metadata = if !images.is_empty() || !tables.is_empty() {
        Some(serde_json::json!({"_images": images, "_tables": tables}))
    } else {
        None
    };
    if let Err(error) = ai_repo
        .add_message(
            conv_id,
            user_id,
            "tool",
            tool_text,
            metadata.as_ref(),
            Some(tool_call_id),
            Some(tool_name),
        )
        .await
    {
        tracing::error!("[ai] failed to save tool message {tool_call_id}: {error}");
    }
}

async fn save_last_user_message(
    ai_repo: &AiRepository,
    conv_id: uuid::Uuid,
    user_id: uuid::Uuid,
    messages: &[serde_json::Value],
) {
    let Some(last_user) = messages
        .iter()
        .rev()
        .find(|msg| msg.get("role").and_then(|role| role.as_str()) == Some("user"))
    else {
        return;
    };
    let content = last_user
        .get("content")
        .and_then(|content| content.as_str())
        .unwrap_or("");
    if let Err(error) = ai_repo
        .add_message(conv_id, user_id, "user", content, None, None, None)
        .await
    {
        tracing::error!("[ai] failed to save user message: {error}");
    }
}

async fn save_frontend_tool_messages(
    ai_repo: &AiRepository,
    conv_id: uuid::Uuid,
    user_id: uuid::Uuid,
    messages: &[serde_json::Value],
) {
    for msg in messages.iter().rev() {
        let role = msg.get("role").and_then(|role| role.as_str()).unwrap_or("");
        if role != "tool" {
            break;
        }
        let content = msg
            .get("content")
            .and_then(|content| content.as_str())
            .unwrap_or("");
        let tool_call_id = msg.get("tool_call_id").and_then(|value| value.as_str());
        let name = msg.get("name").and_then(|value| value.as_str());
        if let Err(error) = ai_repo
            .add_message(conv_id, user_id, "tool", content, None, tool_call_id, name)
            .await
        {
            tracing::error!("[ai] failed to save frontend tool message: {error}");
        }
    }
}
