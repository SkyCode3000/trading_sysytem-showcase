//! AI chat handlers: conversations, messages, and OpenRouter proxy.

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
pub use messages::{add_message, list_messages, MessageResponse};
pub use models::list_ai_models;
use settings::extract_ai_settings;
pub use settings::{get_ai_settings, update_ai_settings};
use shared::{not_found, parse_uuid};
