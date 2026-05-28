use serde::Serialize;
use serde_json::{json, Value};

use crate::services::telegram_control::{
    TelegramControlCallbackQuery, TelegramControlMessage, TelegramControlUpdate,
};

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum IntegrationSurface {
    Telegram,
    Discord,
    Web,
    Webhook,
    Scheduler,
}

impl IntegrationSurface {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Telegram => "telegram",
            Self::Discord => "discord",
            Self::Web => "web",
            Self::Webhook => "webhook",
            Self::Scheduler => "scheduler",
        }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum InboundIntegrationKind {
    Text,
    Voice,
    File,
    Callback,
    Ignored,
}

impl InboundIntegrationKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Text => "text",
            Self::Voice => "voice",
            Self::File => "file",
            Self::Callback => "callback",
            Self::Ignored => "ignored",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct InboundIntegrationEvent {
    pub surface: IntegrationSurface,
    pub provider_event_id: String,
    pub provider_chat_id: Option<String>,
    pub provider_message_id: Option<String>,
    pub provider_thread_id: Option<String>,
    pub kind: InboundIntegrationKind,
    pub text_preview: Option<String>,
    pub actor_provider_id: Option<String>,
    pub chat_kind: Option<String>,
    pub has_voice: bool,
    pub has_file: bool,
    pub has_callback: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct IntegrationReplyTarget {
    pub surface: IntegrationSurface,
    pub provider_chat_id: String,
    pub provider_thread_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct IntegrationReply {
    pub target: IntegrationReplyTarget,
    pub text: String,
    pub parse_mode: Option<String>,
    pub correlation_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiscordInboundEventInput {
    pub event_id: String,
    pub channel_id: String,
    pub message_id: Option<String>,
    pub thread_id: Option<String>,
    pub guild_id: Option<String>,
    pub author_id: Option<String>,
    pub content: Option<String>,
    pub interaction_custom_id: Option<String>,
    pub has_voice_attachment: bool,
}

impl InboundIntegrationEvent {
    pub fn payload_preview(&self) -> Value {
        json!({
            "surface": self.surface.as_str(),
            "provider_event_id": self.provider_event_id,
            "provider_chat_id": self.provider_chat_id,
            "provider_message_id": self.provider_message_id,
            "provider_thread_id": self.provider_thread_id,
            "kind": self.kind.as_str(),
            "actor_provider_id": self.actor_provider_id,
            "chat_kind": self.chat_kind,
            "has_voice": self.has_voice,
            "has_file": self.has_file,
            "has_callback": self.has_callback,
        })
    }

    pub fn reply_target(&self) -> Option<IntegrationReplyTarget> {
        self.provider_chat_id
            .as_ref()
            .map(|provider_chat_id| IntegrationReplyTarget {
                surface: self.surface,
                provider_chat_id: provider_chat_id.clone(),
                provider_thread_id: self.provider_thread_id.clone(),
            })
    }
}

pub fn telegram_update_to_inbound_event(
    update: &TelegramControlUpdate,
    chat_id: Option<String>,
    text_preview: Option<String>,
) -> InboundIntegrationEvent {
    let message = update.message.as_ref().or_else(|| callback_message(update));
    let callback = update.callback_query.as_ref();
    let kind = if callback.is_some() {
        InboundIntegrationKind::Callback
    } else if message.and_then(|message| message.voice.as_ref()).is_some() {
        InboundIntegrationKind::Voice
    } else if message
        .and_then(|message| message.document.as_ref())
        .is_some()
    {
        InboundIntegrationKind::File
    } else if message.and_then(|message| message.text.as_ref()).is_some() {
        InboundIntegrationKind::Text
    } else {
        InboundIntegrationKind::Ignored
    };

    InboundIntegrationEvent {
        surface: IntegrationSurface::Telegram,
        provider_event_id: update.update_id.to_string(),
        provider_chat_id: chat_id,
        provider_message_id: message.map(|message| message.message_id.to_string()),
        provider_thread_id: None,
        kind,
        text_preview,
        actor_provider_id: telegram_actor_id(message, callback),
        chat_kind: message.map(|message| message.chat.kind.clone()),
        has_voice: message.and_then(|message| message.voice.as_ref()).is_some(),
        has_file: message
            .and_then(|message| message.document.as_ref())
            .is_some(),
        has_callback: callback.is_some(),
    }
}

pub fn discord_input_to_inbound_event(input: DiscordInboundEventInput) -> InboundIntegrationEvent {
    let text_preview = input.content.as_deref().and_then(text_preview);
    let kind = if input.interaction_custom_id.is_some() {
        InboundIntegrationKind::Callback
    } else if input.has_voice_attachment {
        InboundIntegrationKind::Voice
    } else if input
        .content
        .as_deref()
        .is_some_and(|value| !value.trim().is_empty())
    {
        InboundIntegrationKind::Text
    } else {
        InboundIntegrationKind::Ignored
    };

    InboundIntegrationEvent {
        surface: IntegrationSurface::Discord,
        provider_event_id: input.event_id,
        provider_chat_id: Some(input.channel_id),
        provider_message_id: input.message_id,
        provider_thread_id: input.thread_id,
        kind,
        text_preview,
        actor_provider_id: input.author_id,
        chat_kind: input.guild_id.map(|guild_id| format!("guild:{guild_id}")),
        has_voice: input.has_voice_attachment,
        has_file: false,
        has_callback: input.interaction_custom_id.is_some(),
    }
}

fn text_preview(text: &str) -> Option<String> {
    let normalized = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if normalized.is_empty() {
        None
    } else {
        Some(normalized.chars().take(240).collect())
    }
}

fn callback_message(update: &TelegramControlUpdate) -> Option<&TelegramControlMessage> {
    update
        .callback_query
        .as_ref()
        .and_then(|callback| callback.message.as_ref())
}

fn telegram_actor_id(
    message: Option<&TelegramControlMessage>,
    callback: Option<&TelegramControlCallbackQuery>,
) -> Option<String> {
    message
        .and_then(|message| message.from.as_ref())
        .map(|user| user.id.to_string())
        .or_else(|| {
            callback
                .and_then(|callback| callback.from.as_ref())
                .map(|user| user.id.to_string())
        })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use crate::services::telegram_control::TelegramControlUpdate;

    use super::*;

    #[test]
    fn normalizes_telegram_text_update_to_provider_neutral_event() {
        let update: TelegramControlUpdate = serde_json::from_value(json!({
            "update_id": 42,
            "message": {
                "message_id": 7,
                "chat": {"id": 100, "type": "private"},
                "from": {"id": 55, "username": "alice"},
                "text": "/help"
            }
        }))
        .unwrap();

        let event = telegram_update_to_inbound_event(
            &update,
            Some("100".to_string()),
            Some("/help".to_string()),
        );

        assert_eq!(event.surface, IntegrationSurface::Telegram);
        assert_eq!(event.kind, InboundIntegrationKind::Text);
        assert_eq!(event.provider_event_id, "42");
        assert_eq!(event.provider_message_id.as_deref(), Some("7"));
        assert_eq!(event.actor_provider_id.as_deref(), Some("55"));
        assert_eq!(event.chat_kind.as_deref(), Some("private"));
        assert_eq!(event.payload_preview()["surface"], "telegram");
        assert_eq!(
            event.reply_target().map(|target| target.provider_chat_id),
            Some("100".to_string())
        );
    }

    #[test]
    fn normalizes_discord_message_to_provider_neutral_event() {
        let event = discord_input_to_inbound_event(DiscordInboundEventInput {
            event_id: "evt-1".to_string(),
            channel_id: "channel-1".to_string(),
            message_id: Some("message-1".to_string()),
            thread_id: Some("thread-1".to_string()),
            guild_id: Some("guild-1".to_string()),
            author_id: Some("user-1".to_string()),
            content: Some("  /help   now  ".to_string()),
            interaction_custom_id: None,
            has_voice_attachment: false,
        });

        assert_eq!(event.surface, IntegrationSurface::Discord);
        assert_eq!(event.kind, InboundIntegrationKind::Text);
        assert_eq!(event.provider_chat_id.as_deref(), Some("channel-1"));
        assert_eq!(event.provider_thread_id.as_deref(), Some("thread-1"));
        assert_eq!(event.text_preview.as_deref(), Some("/help now"));
        assert_eq!(
            event
                .reply_target()
                .and_then(|target| target.provider_thread_id),
            Some("thread-1".to_string())
        );
    }

    #[test]
    fn normalizes_discord_interactions_and_voice_attachments() {
        let callback = discord_input_to_inbound_event(DiscordInboundEventInput {
            event_id: "interaction-1".to_string(),
            channel_id: "channel-1".to_string(),
            message_id: None,
            thread_id: None,
            guild_id: None,
            author_id: Some("user-1".to_string()),
            content: None,
            interaction_custom_id: Some("tgctl:jobs:10".to_string()),
            has_voice_attachment: false,
        });
        assert_eq!(callback.kind, InboundIntegrationKind::Callback);
        assert!(callback.has_callback);

        let voice = discord_input_to_inbound_event(DiscordInboundEventInput {
            event_id: "message-2".to_string(),
            channel_id: "channel-1".to_string(),
            message_id: Some("message-2".to_string()),
            thread_id: None,
            guild_id: None,
            author_id: Some("user-1".to_string()),
            content: None,
            interaction_custom_id: None,
            has_voice_attachment: true,
        });
        assert_eq!(voice.kind, InboundIntegrationKind::Voice);
        assert!(voice.has_voice);
    }
}
