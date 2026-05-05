use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::ai_repo::{AiRepository, ConversationRecord, MessageRecord};
use crate::state::AppState;

mod openrouter;
mod settings;

pub(crate) use openrouter::{complete_chat, OpenRouterChatCompletionRequest};
pub use settings::{
    get_settings, list_models, require_openrouter_token, update_settings, AiSettingsResponse,
    UpdateAiSettingsRequest,
};

#[derive(Debug, Serialize)]
pub struct ConversationResponse {
    pub id: String,
    pub title: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct ConversationsListResponse {
    pub conversations: Vec<ConversationResponse>,
}

#[derive(Debug, Deserialize)]
pub struct CreateConversationRequest {
    #[serde(default = "default_title")]
    pub title: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateConversationRequest {
    pub title: String,
}

#[derive(Debug, Serialize)]
pub struct MessageResponse {
    pub id: String,
    pub role: String,
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_calls: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_call_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Serialize)]
pub struct MessagesListResponse {
    pub messages: Vec<MessageResponse>,
}

#[derive(Debug, Deserialize)]
pub struct AddMessageRequest {
    pub role: String,
    pub content: String,
    pub tool_calls: Option<serde_json::Value>,
    pub tool_call_id: Option<String>,
    pub name: Option<String>,
}

pub async fn list_conversations(
    state: &AppState,
    user_id: Uuid,
) -> Result<ConversationsListResponse, ApiError> {
    let rows = ai_repo(state)
        .list_conversations(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(ConversationsListResponse {
        conversations: rows.into_iter().map(conversation_response).collect(),
    })
}

pub async fn create_conversation(
    state: &AppState,
    user_id: Uuid,
    req: CreateConversationRequest,
) -> Result<ConversationResponse, ApiError> {
    ai_repo(state)
        .create_conversation(user_id, &req.title)
        .await
        .map(conversation_response)
        .map_err(|error| ApiError::internal(error.to_string()))
}

pub async fn update_conversation(
    state: &AppState,
    user_id: Uuid,
    conversation_id: Uuid,
    req: UpdateConversationRequest,
) -> Result<ConversationResponse, ApiError> {
    ai_repo(state)
        .update_conversation_title(user_id, conversation_id, &req.title)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(conversation_response)
        .ok_or_else(|| ApiError::not_found("Conversation not found"))
}

pub async fn delete_conversation(
    state: &AppState,
    user_id: Uuid,
    conversation_id: Uuid,
) -> Result<(), ApiError> {
    ai_repo(state)
        .delete_conversation(user_id, conversation_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(())
}

pub async fn list_messages(
    state: &AppState,
    user_id: Uuid,
    conversation_id: Uuid,
) -> Result<MessagesListResponse, ApiError> {
    let rows = ai_repo(state)
        .list_messages(user_id, conversation_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(MessagesListResponse {
        messages: rows.into_iter().map(message_response).collect(),
    })
}

pub async fn add_message(
    state: &AppState,
    user_id: Uuid,
    conversation_id: Uuid,
    req: AddMessageRequest,
) -> Result<MessageResponse, ApiError> {
    ensure_conversation(state, user_id, conversation_id).await?;
    add_message_record(
        state,
        user_id,
        conversation_id,
        &req.role,
        &req.content,
        req.tool_calls.as_ref(),
        req.tool_call_id.as_deref(),
        req.name.as_deref(),
    )
    .await
}

pub async fn ensure_conversation(
    state: &AppState,
    user_id: Uuid,
    conversation_id: Uuid,
) -> Result<(), ApiError> {
    ai_repo(state)
        .get_conversation(user_id, conversation_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Conversation not found"))?;
    Ok(())
}

pub async fn add_user_message(
    state: &AppState,
    user_id: Uuid,
    conversation_id: Uuid,
    content: &str,
) -> Result<MessageResponse, ApiError> {
    add_message_record(
        state,
        user_id,
        conversation_id,
        "user",
        content,
        None,
        None,
        None,
    )
    .await
}

pub async fn add_assistant_message(
    state: &AppState,
    user_id: Uuid,
    conversation_id: Uuid,
    role: &str,
    content: &str,
    tool_calls: Option<&serde_json::Value>,
) -> Result<MessageResponse, ApiError> {
    add_message_record(
        state,
        user_id,
        conversation_id,
        role,
        content,
        tool_calls,
        None,
        None,
    )
    .await
}

pub async fn touch_conversation(state: &AppState, conversation_id: Uuid) -> Result<(), ApiError> {
    ai_repo(state)
        .touch_conversation(conversation_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))
}

async fn add_message_record(
    state: &AppState,
    user_id: Uuid,
    conversation_id: Uuid,
    role: &str,
    content: &str,
    tool_calls: Option<&serde_json::Value>,
    tool_call_id: Option<&str>,
    name: Option<&str>,
) -> Result<MessageResponse, ApiError> {
    ai_repo(state)
        .add_message(
            conversation_id,
            user_id,
            role,
            content,
            tool_calls,
            tool_call_id,
            name,
        )
        .await
        .map(message_response)
        .map_err(|error| ApiError::internal(error.to_string()))
}

fn ai_repo(state: &AppState) -> AiRepository {
    AiRepository::new(state.db().pool().clone())
}

fn conversation_response(record: ConversationRecord) -> ConversationResponse {
    ConversationResponse {
        id: record.id.to_string(),
        title: record.title,
        created_at: record.created_at.timestamp_millis(),
        updated_at: record.updated_at.timestamp_millis(),
    }
}

fn message_response(record: MessageRecord) -> MessageResponse {
    MessageResponse {
        id: record.id.to_string(),
        role: record.role,
        content: record.content,
        tool_calls: record.tool_calls,
        tool_call_id: record.tool_call_id,
        name: record.name,
        created_at: record.created_at.timestamp_millis(),
    }
}

fn default_title() -> String {
    "New conversation".to_string()
}
