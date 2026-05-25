use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DeliveryChannel {
    Telegram,
}

impl DeliveryChannel {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Telegram => "telegram",
        }
    }

    pub fn from_str(value: &str) -> Option<Self> {
        match value {
            "telegram" => Some(Self::Telegram),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DeliveryDestinationKind {
    Chat,
    Channel,
    Group,
    Webhook,
}

impl DeliveryDestinationKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Chat => "chat",
            Self::Channel => "channel",
            Self::Group => "group",
            Self::Webhook => "webhook",
        }
    }

    pub fn from_str(value: &str) -> Option<Self> {
        match value {
            "chat" => Some(Self::Chat),
            "channel" => Some(Self::Channel),
            "group" => Some(Self::Group),
            "webhook" => Some(Self::Webhook),
            _ => None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct DeliveryDestination {
    pub kind: DeliveryDestinationKind,
    pub reference: String,
}

impl DeliveryDestination {
    pub fn telegram(kind: DeliveryDestinationKind, reference: impl Into<String>) -> Self {
        Self {
            kind,
            reference: reference.into(),
        }
    }

    pub fn telegram_chat(chat_id: impl Into<String>) -> Self {
        Self::telegram(DeliveryDestinationKind::Chat, chat_id)
    }
}

#[derive(Debug, Clone)]
pub enum DeliveryPayload {
    Text { text: String },
}

impl DeliveryPayload {
    pub fn text(text: impl Into<String>) -> Self {
        Self::Text { text: text.into() }
    }

    pub fn preview(&self) -> Value {
        match self {
            Self::Text { text } => json!({
                "kind": "text",
                "text": truncate_preview(text, 512),
            }),
        }
    }

    pub fn to_json(&self) -> Value {
        match self {
            Self::Text { text } => json!({
                "kind": "text",
                "text": text,
            }),
        }
    }

    pub fn from_json(value: &Value) -> Option<Self> {
        match value.get("kind").and_then(Value::as_str) {
            Some("text") => value.get("text").and_then(Value::as_str).map(Self::text),
            _ => None,
        }
    }

    pub fn hash(&self) -> String {
        let mut hasher = Sha256::new();
        match self {
            Self::Text { text } => {
                hasher.update(b"text:");
                hasher.update(text.as_bytes());
            }
        }
        hex::encode(hasher.finalize())
    }

    pub fn as_text(&self) -> Option<&str> {
        match self {
            Self::Text { text } => Some(text),
        }
    }
}

#[derive(Debug, Clone)]
pub struct DeliveryRequest {
    pub user_id: Uuid,
    pub channel: DeliveryChannel,
    pub destination: DeliveryDestination,
    pub payload: DeliveryPayload,
    pub event_kind: String,
    pub source_kind: Option<String>,
    pub source_id: Option<String>,
    pub correlation_id: Option<String>,
    pub idempotency_key: Option<String>,
}

impl DeliveryRequest {
    pub fn telegram_text(
        user_id: Uuid,
        chat_id: impl Into<String>,
        text: impl Into<String>,
        audit: DeliveryAudit,
    ) -> Self {
        Self::telegram_text_to_destination(
            user_id,
            DeliveryDestinationKind::Chat,
            chat_id,
            text,
            audit,
        )
    }

    pub fn telegram_text_to_destination(
        user_id: Uuid,
        destination_kind: DeliveryDestinationKind,
        destination_ref: impl Into<String>,
        text: impl Into<String>,
        audit: DeliveryAudit,
    ) -> Self {
        Self {
            user_id,
            channel: DeliveryChannel::Telegram,
            destination: DeliveryDestination::telegram(destination_kind, destination_ref),
            payload: DeliveryPayload::text(text),
            event_kind: audit.event_kind,
            source_kind: audit.source_kind,
            source_id: audit.source_id,
            correlation_id: audit.correlation_id,
            idempotency_key: audit.idempotency_key,
        }
    }
}

#[derive(Debug, Clone)]
pub struct DeliveryAudit {
    pub event_kind: String,
    pub source_kind: Option<String>,
    pub source_id: Option<String>,
    pub correlation_id: Option<String>,
    pub idempotency_key: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DeliveryStatus {
    Queued,
    Sent,
    Failed,
    Retrying,
    Canceled,
}

impl DeliveryStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Queued => "queued",
            Self::Sent => "sent",
            Self::Failed => "failed",
            Self::Retrying => "retrying",
            Self::Canceled => "canceled",
        }
    }

    pub fn from_str(value: &str) -> Self {
        match value {
            "queued" => Self::Queued,
            "sent" => Self::Sent,
            "retrying" => Self::Retrying,
            "canceled" => Self::Canceled,
            _ => Self::Failed,
        }
    }
}

#[derive(Debug, Clone)]
pub struct DeliveryResult {
    pub event_id: Uuid,
    pub status: DeliveryStatus,
    pub attempt_count: i32,
    pub provider_status: Option<i32>,
    pub provider_response: Value,
    pub error_message: Option<String>,
    pub latency_ms: Option<i64>,
}

impl DeliveryResult {
    pub fn is_sent(&self) -> bool {
        self.status == DeliveryStatus::Sent
    }

    pub fn is_terminal_failure(&self) -> bool {
        self.status == DeliveryStatus::Failed || self.status == DeliveryStatus::Canceled
    }
}

fn truncate_preview(value: &str, max_chars: usize) -> String {
    let mut chars = value.chars();
    let preview: String = chars.by_ref().take(max_chars).collect();
    if chars.next().is_some() {
        format!("{preview}...")
    } else {
        preview
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn text_payload_preview_is_sanitized_and_bounded() {
        let payload = DeliveryPayload::text("x".repeat(600));

        assert_eq!(payload.preview()["kind"], "text");
        assert_eq!(
            payload.preview()["text"]
                .as_str()
                .expect("text preview")
                .chars()
                .count(),
            515
        );
        assert!(payload.preview()["text"]
            .as_str()
            .expect("text preview")
            .ends_with("..."));
    }

    #[test]
    fn telegram_text_request_uses_common_contract() {
        let user_id = Uuid::nil();
        let request = DeliveryRequest::telegram_text(
            user_id,
            "chat-1",
            "hello",
            DeliveryAudit {
                event_kind: "manual_test".to_string(),
                source_kind: Some("notification_settings".to_string()),
                source_id: None,
                correlation_id: Some("corr-1".to_string()),
                idempotency_key: Some("idem-1".to_string()),
            },
        );

        assert_eq!(request.user_id, user_id);
        assert_eq!(request.channel.as_str(), "telegram");
        assert_eq!(request.destination.kind.as_str(), "chat");
        assert_eq!(request.destination.reference, "chat-1");
        assert_eq!(
            request.payload.preview(),
            json!({"kind": "text", "text": "hello"})
        );
        assert_eq!(request.payload.as_text(), Some("hello"));
        assert_eq!(request.correlation_id.as_deref(), Some("corr-1"));
        assert_eq!(request.idempotency_key.as_deref(), Some("idem-1"));
    }

    #[test]
    fn telegram_text_request_can_target_channel_destination() {
        let user_id = Uuid::nil();
        let request = DeliveryRequest::telegram_text_to_destination(
            user_id,
            DeliveryDestinationKind::Channel,
            "@signals",
            "hello",
            DeliveryAudit {
                event_kind: "manual_test".to_string(),
                source_kind: None,
                source_id: None,
                correlation_id: None,
                idempotency_key: None,
            },
        );

        assert_eq!(request.destination.kind.as_str(), "channel");
        assert_eq!(request.destination.reference, "@signals");
    }

    #[test]
    fn text_payload_round_trips_for_retry_queue() {
        let payload = DeliveryPayload::text("hello retry");
        assert_eq!(
            DeliveryPayload::from_json(&payload.to_json())
                .and_then(|value| { value.as_text().map(ToOwned::to_owned) }),
            Some("hello retry".to_string())
        );
    }
}
