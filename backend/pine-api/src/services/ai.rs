pub(crate) mod audit;
pub(crate) mod budget;
mod conversations;
pub(crate) mod envelope;
pub(crate) mod gateway;
pub(crate) mod intent;
mod openrouter;
mod settings;
pub(crate) mod usage;

pub use conversations::{
    add_assistant_message, add_message, add_user_message, create_conversation, delete_conversation,
    ensure_conversation, list_conversations, list_messages, touch_conversation,
    update_conversation, AddMessageRequest, ConversationResponse, ConversationsListResponse,
    CreateConversationRequest, MessageResponse, MessagesListResponse, UpdateConversationRequest,
};
pub(crate) use openrouter::{complete_chat, OpenRouterChatCompletionRequest};
pub use settings::{
    get_settings, list_models, require_openrouter_token, update_settings, AiSettingsResponse,
    UpdateAiSettingsRequest,
};
