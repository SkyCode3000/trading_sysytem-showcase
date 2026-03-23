//! AI chat handlers — conversations, messages, OpenRouter proxy

use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::ai_contract::AiChatRequest;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::repositories::ai_repo::AiRepository;
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

// ─── Settings ────────────────────────────────────────────────────────────────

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

fn extract_ai_settings(settings: &serde_json::Value) -> AiSettings {
    settings
        .get("ai")
        .and_then(|v| serde_json::from_value(v.clone()).ok())
        .unwrap_or_default()
}

pub async fn get_ai_settings(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<AiSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = UserRepository::new(state.db().pool().clone());
    let profile = repo
        .get_profile(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .unwrap_or_else(|| crate::repositories::user_repo::UserProfileRecord {
            user_id: auth.id,
            display_name: None,
            locale: None,
            timezone: None,
            theme_id: None,
            settings: serde_json::Value::Object(Default::default()),
        });

    let ai = extract_ai_settings(&profile.settings);
    Ok(Json(AiSettingsResponse {
        openrouter_token: ai.openrouter_token,
        selected_model: ai.selected_model,
    }))
}

pub async fn update_ai_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateAiSettingsRequest>,
) -> Result<Json<AiSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = UserRepository::new(state.db().pool().clone());
    let profile = repo
        .get_profile(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let mut current_settings = profile
        .map(|p| p.settings)
        .unwrap_or_else(|| serde_json::Value::Object(Default::default()));

    let mut ai = extract_ai_settings(&current_settings);
    if let Some(token) = req.openrouter_token {
        ai.openrouter_token = if token.is_empty() { None } else { Some(token) };
    }
    if let Some(model) = req.selected_model {
        ai.selected_model = if model.is_empty() { None } else { Some(model) };
    }

    let ai_json =
        serde_json::to_value(&ai).map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    if let serde_json::Value::Object(ref mut map) = current_settings {
        map.insert("ai".to_string(), ai_json);
    }

    repo.update_profile(auth.id, None, None, None, None, Some(current_settings))
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(AiSettingsResponse {
        openrouter_token: ai.openrouter_token,
        selected_model: ai.selected_model,
    }))
}

// ─── Conversations ────────────────────────────────────────────────────────────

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

fn default_title() -> String {
    "New conversation".to_string()
}

#[derive(Debug, Deserialize)]
pub struct UpdateConversationRequest {
    pub title: String,
}

pub async fn list_conversations(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<ConversationsListResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = AiRepository::new(state.db().pool().clone());
    let rows = repo
        .list_conversations(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(ConversationsListResponse {
        conversations: rows
            .into_iter()
            .map(|r| ConversationResponse {
                id: r.id.to_string(),
                title: r.title,
                created_at: r.created_at.timestamp_millis(),
                updated_at: r.updated_at.timestamp_millis(),
            })
            .collect(),
    }))
}

pub async fn create_conversation(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateConversationRequest>,
) -> Result<Json<ConversationResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = AiRepository::new(state.db().pool().clone());
    let row = repo
        .create_conversation(auth.id, &req.title)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(ConversationResponse {
        id: row.id.to_string(),
        title: row.title,
        created_at: row.created_at.timestamp_millis(),
        updated_at: row.updated_at.timestamp_millis(),
    }))
}

pub async fn update_conversation(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateConversationRequest>,
) -> Result<Json<ConversationResponse>, (StatusCode, Json<ErrorResponse>)> {
    let conv_id = parse_uuid(&id)?;
    let repo = AiRepository::new(state.db().pool().clone());
    let row = repo
        .update_conversation_title(auth.id, conv_id, &req.title)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| not_found("Conversation not found"))?;

    Ok(Json(ConversationResponse {
        id: row.id.to_string(),
        title: row.title,
        created_at: row.created_at.timestamp_millis(),
        updated_at: row.updated_at.timestamp_millis(),
    }))
}

pub async fn delete_conversation(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, (StatusCode, Json<ErrorResponse>)> {
    let conv_id = parse_uuid(&id)?;
    let repo = AiRepository::new(state.db().pool().clone());
    repo.delete_conversation(auth.id, conv_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    Ok(StatusCode::NO_CONTENT)
}

// ─── Messages ────────────────────────────────────────────────────────────────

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

pub async fn list_messages(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<MessagesListResponse>, (StatusCode, Json<ErrorResponse>)> {
    let conv_id = parse_uuid(&id)?;
    let repo = AiRepository::new(state.db().pool().clone());
    let rows = repo
        .list_messages(auth.id, conv_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(MessagesListResponse {
        messages: rows
            .into_iter()
            .map(|r| MessageResponse {
                id: r.id.to_string(),
                role: r.role,
                content: r.content,
                tool_calls: r.tool_calls,
                tool_call_id: r.tool_call_id,
                name: r.name,
                created_at: r.created_at.timestamp_millis(),
            })
            .collect(),
    }))
}

// ─── Add message ─────────────────────────────────────────────────────────────

#[derive(Debug, Deserialize)]
pub struct AddMessageRequest {
    pub role: String,
    pub content: String,
    pub tool_calls: Option<serde_json::Value>,
    pub tool_call_id: Option<String>,
    pub name: Option<String>,
}

pub async fn add_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<AddMessageRequest>,
) -> Result<Json<MessageResponse>, (StatusCode, Json<ErrorResponse>)> {
    let conv_id = parse_uuid(&id)?;
    let repo = AiRepository::new(state.db().pool().clone());
    repo.get_conversation(auth.id, conv_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| not_found("Conversation not found"))?;
    let row = repo
        .add_message(
            conv_id,
            auth.id,
            &req.role,
            &req.content,
            req.tool_calls.as_ref(),
            req.tool_call_id.as_deref(),
            req.name.as_deref(),
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    Ok(Json(MessageResponse {
        id: row.id.to_string(),
        role: row.role,
        content: row.content,
        tool_calls: row.tool_calls,
        tool_call_id: row.tool_call_id,
        name: row.name,
        created_at: row.created_at.timestamp_millis(),
    }))
}

// ─── Chat (OpenRouter proxy) ──────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct AiChatResponse {
    pub message: MessageResponse,
    pub usage: Option<serde_json::Value>,
}

pub async fn ai_chat(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<AiChatRequest>,
) -> Result<Json<AiChatResponse>, (StatusCode, Json<ErrorResponse>)> {
    req.validate_basic().map_err(|message| {
        error_response_with_code(
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::ApiInvalidRequest,
            message.to_string(),
            ErrorMetadata::default(),
        )
    })?;
    let conv_id = parse_uuid(&req.conversation_id)?;

    // Get OpenRouter token from user settings
    let user_repo = UserRepository::new(state.db().pool().clone());
    let profile = user_repo
        .get_profile(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let ai_settings = profile
        .as_ref()
        .map(|p| extract_ai_settings(&p.settings))
        .unwrap_or_default();

    let token = ai_settings.openrouter_token.ok_or_else(|| {
        error_response_with_code(
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::ApiInvalidRequest,
            "OpenRouter token not configured. Set it in AI settings.".to_string(),
            ErrorMetadata::default(),
        )
    })?;

    let ai_repo = AiRepository::new(state.db().pool().clone());

    // Verify conversation belongs to user
    ai_repo
        .get_conversation(auth.id, conv_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| not_found("Conversation not found"))?;

    // Save the last user message
    if let Some(last_user) = req.messages.iter().rev().find(|m| m.role == "user") {
        let content = last_user.content.clone().unwrap_or_default();
        ai_repo
            .add_message(conv_id, auth.id, "user", &content, None, None, None)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    }

    // Build OpenRouter request body
    let mut or_body = serde_json::json!({
        "model": req.model,
        "messages": req.messages,
    });
    if let Some(tools) = &req.tools {
        or_body["tools"] = tools.clone();
        or_body["tool_choice"] = serde_json::json!("auto");
    }

    // Call OpenRouter
    let http = Client::new();
    let or_resp = http
        .post("https://openrouter.ai/api/v1/chat/completions")
        .bearer_auth(&token)
        .header("HTTP-Referer", "https://pine-terminal.app")
        .header("X-Title", "Pine Terminal")
        .json(&or_body)
        .send()
        .await
        .map_err(|e| {
            error_response(ApiError::internal(format!(
                "OpenRouter request failed: {e}"
            )))
        })?;

    if !or_resp.status().is_success() {
        let status = or_resp.status();
        let body = or_resp.text().await.unwrap_or_default();
        return Err(error_response_with_code(
            StatusCode::BAD_GATEWAY,
            ErrorCode::ApiInvalidRequest,
            format!("OpenRouter error {status}: {body}"),
            ErrorMetadata::default(),
        ));
    }

    let or_json: serde_json::Value = or_resp.json().await.map_err(|e| {
        error_response(ApiError::internal(format!(
            "Failed to parse OpenRouter response: {e}"
        )))
    })?;

    let choice = or_json
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .ok_or_else(|| {
            error_response(ApiError::internal(
                "Invalid OpenRouter response format".to_string(),
            ))
        })?;

    let role = choice
        .get("role")
        .and_then(|r| r.as_str())
        .unwrap_or("assistant")
        .to_string();
    let content = choice
        .get("content")
        .and_then(|c| c.as_str())
        .unwrap_or("")
        .to_string();
    let tool_calls = choice.get("tool_calls").cloned();

    // Save assistant message
    let saved = ai_repo
        .add_message(
            conv_id,
            auth.id,
            &role,
            &content,
            tool_calls.as_ref(),
            None,
            None,
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    // Touch conversation updated_at
    let _ = ai_repo.touch_conversation(conv_id).await;

    let usage = or_json.get("usage").cloned();

    Ok(Json(AiChatResponse {
        message: MessageResponse {
            id: saved.id.to_string(),
            role: saved.role,
            content: saved.content,
            tool_calls: saved.tool_calls,
            tool_call_id: saved.tool_call_id,
            name: saved.name,
            created_at: saved.created_at.timestamp_millis(),
        },
        usage,
    }))
}

// ─── OpenRouter models list ───────────────────────────────────────────────────

pub async fn list_ai_models(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<ErrorResponse>)> {
    let user_repo = UserRepository::new(state.db().pool().clone());
    let profile = user_repo
        .get_profile(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let token = profile
        .as_ref()
        .map(|p| extract_ai_settings(&p.settings))
        .unwrap_or_default()
        .openrouter_token;

    let http = Client::new();
    let mut req = http.get("https://openrouter.ai/api/v1/models");
    if let Some(t) = token {
        req = req.bearer_auth(t);
    }

    let resp = req.send().await.map_err(|e| {
        error_response(ApiError::internal(format!(
            "OpenRouter request failed: {e}"
        )))
    })?;

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| error_response(ApiError::internal(format!("Failed to parse models: {e}"))))?;

    Ok(Json(json))
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

fn parse_uuid(s: &str) -> Result<Uuid, (StatusCode, Json<ErrorResponse>)> {
    Uuid::parse_str(s).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Invalid ID".to_string(),
            ErrorMetadata::default(),
        )
    })
}

fn not_found(msg: &str) -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::NOT_FOUND,
        ErrorCode::ApiInvalidRequest,
        msg.to_string(),
        ErrorMetadata::default(),
    )
}
