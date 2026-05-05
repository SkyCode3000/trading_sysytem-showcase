use axum::http::StatusCode;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use pine_ir::{ErrorCode, ErrorMetadata};

use crate::error::ApiError;
use crate::repositories::ai_repo::{AiRepository, ConversationRecord, MessageRecord};
use crate::repositories::user_repo::UserRepository;
use crate::services::ai_context_budget::enforce_message_budget;
use crate::state::AppState;

const OPENROUTER_MODELS_URL: &str = "https://openrouter.ai/api/v1/models";
const OPENROUTER_CHAT_COMPLETIONS_URL: &str = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_REFERER: &str = "https://pine-terminal.app";
const OPENROUTER_TITLE: &str = "Pine Terminal";
const MAX_OPENROUTER_COMPLETION_TOKENS: u32 = 4_096;

#[derive(Debug, Serialize, Deserialize, Default, Clone)]
pub struct AiSettings {
    #[serde(default)]
    pub openrouter_token: Option<String>,
    #[serde(default)]
    pub selected_model: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateAiSettingsRequest {
    pub openrouter_token: Option<String>,
    pub selected_model: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct AiSettingsResponse {
    pub openrouter_token: Option<String>,
    pub selected_model: Option<String>,
}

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

pub struct OpenRouterChatCompletionRequest {
    pub model: String,
    pub messages: Vec<serde_json::Value>,
    pub tools: Option<serde_json::Value>,
    pub max_tokens: Option<u32>,
}

pub struct OpenRouterChatCompletion {
    pub role: String,
    pub content: String,
    pub tool_calls: Option<serde_json::Value>,
    pub usage: Option<serde_json::Value>,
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

pub async fn get_settings(state: &AppState, user_id: Uuid) -> Result<AiSettingsResponse, ApiError> {
    let settings = load_user_settings(state, user_id).await?;
    Ok(settings_response(extract_ai_settings(&settings)))
}

pub async fn update_settings(
    state: &AppState,
    user_id: Uuid,
    req: UpdateAiSettingsRequest,
) -> Result<AiSettingsResponse, ApiError> {
    let repo = user_repo(state);
    let profile = repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let mut current_settings = profile
        .map(|profile| profile.settings)
        .unwrap_or_else(empty_settings);

    let mut ai = extract_ai_settings(&current_settings);
    if let Some(token) = req.openrouter_token {
        ai.openrouter_token = if token.is_empty() { None } else { Some(token) };
    }
    if let Some(model) = req.selected_model {
        ai.selected_model = if model.is_empty() { None } else { Some(model) };
    }

    let ai_json =
        serde_json::to_value(&ai).map_err(|error| ApiError::internal(error.to_string()))?;
    if let serde_json::Value::Object(ref mut map) = current_settings {
        map.insert("ai".to_string(), ai_json);
    }

    repo.update_profile(user_id, None, None, None, None, Some(current_settings))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(settings_response(ai))
}

pub async fn list_models(state: &AppState, user_id: Uuid) -> Result<serde_json::Value, ApiError> {
    let token = load_ai_settings(state, user_id).await?.openrouter_token;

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

pub async fn complete_chat(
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

pub async fn require_openrouter_token(state: &AppState, user_id: Uuid) -> Result<String, ApiError> {
    load_ai_settings(state, user_id)
        .await?
        .openrouter_token
        .ok_or_else(|| {
            ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                ErrorCode::ApiInvalidRequest,
                "OpenRouter token not configured. Set it in AI settings.",
                ErrorMetadata::default(),
            )
        })
}

async fn load_ai_settings(state: &AppState, user_id: Uuid) -> Result<AiSettings, ApiError> {
    let settings = load_user_settings(state, user_id).await?;
    Ok(extract_ai_settings(&settings))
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

async fn load_user_settings(
    state: &AppState,
    user_id: Uuid,
) -> Result<serde_json::Value, ApiError> {
    let profile = user_repo(state)
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(profile
        .map(|profile| profile.settings)
        .unwrap_or_else(empty_settings))
}

fn ai_repo(state: &AppState) -> AiRepository {
    AiRepository::new(state.db().pool().clone())
}

fn user_repo(state: &AppState) -> UserRepository {
    UserRepository::new(state.db().pool().clone())
}

fn extract_ai_settings(settings: &serde_json::Value) -> AiSettings {
    settings
        .get("ai")
        .and_then(|value| serde_json::from_value(value.clone()).ok())
        .unwrap_or_default()
}

fn settings_response(ai: AiSettings) -> AiSettingsResponse {
    AiSettingsResponse {
        openrouter_token: ai.openrouter_token,
        selected_model: ai.selected_model,
    }
}

fn openrouter_chat_body(req: OpenRouterChatCompletionRequest) -> serde_json::Value {
    let messages = enforce_message_budget(&req.messages);
    let mut body = serde_json::json!({
        "model": req.model,
        "messages": messages,
    });
    if let Some(max_tokens) = req
        .max_tokens
        .filter(|value| *value > 0)
        .map(|value| value.min(MAX_OPENROUTER_COMPLETION_TOKENS))
    {
        body["max_tokens"] = serde_json::json!(max_tokens);
    }
    if let Some(tools) = req.tools {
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
        .ok_or_else(|| ApiError::internal("Invalid OpenRouter response format"))?;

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

fn empty_settings() -> serde_json::Value {
    serde_json::Value::Object(Default::default())
}
