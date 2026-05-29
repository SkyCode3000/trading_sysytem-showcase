//! AI chat handlers: conversations, messages, and OpenRouter proxy.

use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::Serialize;
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::handlers::ai_contract::AiChatRequest;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
pub use crate::services::ai::{
    AddMessageRequest, AdminAiSettingsResponse, AiSettingsResponse, ConversationResponse,
    ConversationsListResponse, CreateConversationRequest, MessageResponse, MessagesListResponse,
    UpdateAdminAiSettingsRequest, UpdateAiSettingsRequest, UpdateConversationRequest,
};
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

mod chat;
mod conversations;
mod messages;
mod models;
mod settings;
mod shared;

pub use chat::ai_chat;
pub use conversations::{
    create_conversation, delete_conversation, list_conversations, update_conversation,
};
pub use messages::{add_message, list_messages};
pub use models::list_ai_models;
pub use settings::{
    get_admin_ai_settings, get_ai_settings, update_admin_ai_settings, update_ai_settings,
};
use shared::parse_uuid;
