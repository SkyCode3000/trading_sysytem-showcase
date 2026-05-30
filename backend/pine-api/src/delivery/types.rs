use serde::Serialize;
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
    Text {
        text: String,
        reply_keyboard: Option<DeliveryReplyKeyboard>,
    },
    TelegramCard {
        text: String,
        parse_mode: Option<String>,
        buttons: Vec<DeliveryButton>,
        photo: Option<DeliveryPhoto>,
        edit: Option<DeliveryEditTarget>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DeliveryButton {
    pub label: String,
    pub url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub callback_data: Option<String>,
    #[serde(skip_serializing)]
    pub layout: Option<DeliveryButtonLayoutHint>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum DeliveryButtonLayoutHint {
    Normal,
    Navigation,
    Market,
    Param,
    ParamBool,
    ParamText,
    PairManage,
    SettingsPair,
    SelectOption,
    TradeView,
    IconGrid,
    Pagination,
    Timeframe,
    MenuNav,
    Full,
}

impl DeliveryButton {
    pub fn url(label: impl Into<String>, url: impl Into<String>) -> Self {
        Self {
            label: label.into(),
            url: url.into(),
            callback_data: None,
            layout: None,
        }
    }

    pub fn callback(label: impl Into<String>, callback_data: impl Into<String>) -> Self {
        Self {
            label: label.into(),
            url: String::new(),
            callback_data: Some(callback_data.into()),
            layout: None,
        }
    }

    pub fn with_layout(mut self, layout: DeliveryButtonLayoutHint) -> Self {
        self.layout = Some(layout);
        self
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DeliveryReplyKeyboard {
    pub rows: Vec<Vec<String>>,
    pub resize_keyboard: bool,
    pub is_persistent: bool,
    pub one_time_keyboard: bool,
}

impl DeliveryReplyKeyboard {
    pub fn control() -> Self {
        Self::control_with_rows(vec![
            vec![
                "Strategies".to_string(),
                "Bots".to_string(),
                "Market".to_string(),
            ],
            vec![
                "Stats".to_string(),
                "Settings".to_string(),
                "New Card".to_string(),
            ],
        ])
    }

    pub fn control_with_rows(rows: Vec<Vec<String>>) -> Self {
        Self {
            rows,
            resize_keyboard: true,
            is_persistent: true,
            one_time_keyboard: false,
        }
    }

    pub fn cancel() -> Self {
        Self::cancel_with_label("Cancel")
    }

    pub fn cancel_with_label(label: impl Into<String>) -> Self {
        Self {
            rows: vec![vec![label.into()]],
            resize_keyboard: true,
            is_persistent: true,
            one_time_keyboard: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DeliveryPhoto {
    pub bytes_base64: String,
    pub filename: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeliveryEditTarget {
    pub message_id: i64,
    pub mode: DeliveryTelegramEditMode,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DeliveryTelegramEditMode {
    Text,
    Caption,
    Media,
}

impl DeliveryTelegramEditMode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Text => "text",
            Self::Caption => "caption",
            Self::Media => "media",
        }
    }

    pub fn from_str(value: &str) -> Option<Self> {
        match value {
            "text" => Some(Self::Text),
            "caption" => Some(Self::Caption),
            "media" => Some(Self::Media),
            _ => None,
        }
    }
}

impl DeliveryPayload {
    pub fn text(text: impl Into<String>) -> Self {
        Self::Text {
            text: text.into(),
            reply_keyboard: None,
        }
    }

    pub fn text_with_reply_keyboard(
        text: impl Into<String>,
        reply_keyboard: DeliveryReplyKeyboard,
    ) -> Self {
        Self::Text {
            text: text.into(),
            reply_keyboard: Some(reply_keyboard),
        }
    }

    pub fn telegram_card(
        text: impl Into<String>,
        buttons: Vec<DeliveryButton>,
        photo: Option<DeliveryPhoto>,
    ) -> Self {
        Self::TelegramCard {
            text: text.into(),
            parse_mode: None,
            buttons,
            photo,
            edit: None,
        }
    }

    pub fn telegram_card_formatted(
        text: impl Into<String>,
        buttons: Vec<DeliveryButton>,
        photo: Option<DeliveryPhoto>,
        parse_mode: Option<String>,
    ) -> Self {
        Self::TelegramCard {
            text: text.into(),
            parse_mode,
            buttons,
            photo,
            edit: None,
        }
    }

    pub fn telegram_card_edit(
        text: impl Into<String>,
        buttons: Vec<DeliveryButton>,
        message_id: i64,
        mode: DeliveryTelegramEditMode,
    ) -> Self {
        Self::TelegramCard {
            text: text.into(),
            parse_mode: None,
            buttons,
            photo: None,
            edit: Some(DeliveryEditTarget { message_id, mode }),
        }
    }

    pub fn telegram_card_edit_formatted(
        text: impl Into<String>,
        buttons: Vec<DeliveryButton>,
        message_id: i64,
        mode: DeliveryTelegramEditMode,
        parse_mode: Option<String>,
    ) -> Self {
        Self::TelegramCard {
            text: text.into(),
            parse_mode,
            buttons,
            photo: None,
            edit: Some(DeliveryEditTarget { message_id, mode }),
        }
    }

    pub fn telegram_card_media_edit(
        text: impl Into<String>,
        buttons: Vec<DeliveryButton>,
        photo: DeliveryPhoto,
        message_id: i64,
    ) -> Self {
        Self::TelegramCard {
            text: text.into(),
            parse_mode: None,
            buttons,
            photo: Some(photo),
            edit: Some(DeliveryEditTarget {
                message_id,
                mode: DeliveryTelegramEditMode::Media,
            }),
        }
    }

    pub fn telegram_card_media_edit_formatted(
        text: impl Into<String>,
        buttons: Vec<DeliveryButton>,
        photo: DeliveryPhoto,
        message_id: i64,
        parse_mode: Option<String>,
    ) -> Self {
        Self::TelegramCard {
            text: text.into(),
            parse_mode,
            buttons,
            photo: Some(photo),
            edit: Some(DeliveryEditTarget {
                message_id,
                mode: DeliveryTelegramEditMode::Media,
            }),
        }
    }

    pub fn preview(&self) -> Value {
        match self {
            Self::Text {
                text,
                reply_keyboard,
            } => {
                let mut value = json!({
                    "kind": "text",
                    "text": truncate_preview(text, 512),
                });
                if let Some(reply_keyboard) = reply_keyboard {
                    value["reply_keyboard"] = reply_keyboard_preview(reply_keyboard);
                }
                value
            }
            Self::TelegramCard {
                text,
                parse_mode,
                buttons,
                photo,
                edit,
            } => json!({
                "kind": "telegram_card",
                "text": truncate_preview(text, 512),
                "parse_mode": parse_mode,
                "buttons": buttons
                    .iter()
                    .map(|button| json!({
                        "label": button.label,
                        "url": button.url,
                        "callback_data": button.callback_data,
                    }))
                    .collect::<Vec<_>>(),
                "has_photo": photo.is_some(),
                "edit": edit.as_ref().map(|edit| json!({
                    "message_id": edit.message_id,
                    "mode": edit.mode.as_str(),
                })),
            }),
        }
    }

    pub fn to_json(&self) -> Value {
        match self {
            Self::Text {
                text,
                reply_keyboard,
            } => {
                let mut value = json!({
                    "kind": "text",
                    "text": text,
                });
                if let Some(reply_keyboard) = reply_keyboard {
                    value["reply_keyboard"] = reply_keyboard_to_json(reply_keyboard);
                }
                value
            }
            Self::TelegramCard {
                text,
                parse_mode,
                buttons,
                photo,
                edit,
            } => json!({
                "kind": "telegram_card",
                "text": text,
                "parse_mode": parse_mode,
                "buttons": buttons
                    .iter()
                    .map(|button| json!({
                        "label": button.label,
                        "url": button.url,
                        "callback_data": button.callback_data,
                    }))
                    .collect::<Vec<_>>(),
                "photo": photo.as_ref().map(|photo| json!({
                    "bytes_base64": photo.bytes_base64,
                    "filename": photo.filename,
                })),
                "edit": edit.as_ref().map(|edit| json!({
                    "message_id": edit.message_id,
                    "mode": edit.mode.as_str(),
                })),
            }),
        }
    }

    pub fn from_json(value: &Value) -> Option<Self> {
        match value.get("kind").and_then(Value::as_str) {
            Some("text") => {
                let text = value.get("text").and_then(Value::as_str)?.to_string();
                Some(Self::Text {
                    text,
                    reply_keyboard: value
                        .get("reply_keyboard")
                        .and_then(reply_keyboard_from_json),
                })
            }
            Some("telegram_card") => {
                let text = value.get("text").and_then(Value::as_str)?.to_string();
                let buttons = value
                    .get("buttons")
                    .and_then(Value::as_array)
                    .map(|values| {
                        values
                            .iter()
                            .filter_map(|value| {
                                Some(DeliveryButton {
                                    label: value.get("label")?.as_str()?.to_string(),
                                    url: value
                                        .get("url")
                                        .and_then(Value::as_str)
                                        .unwrap_or_default()
                                        .to_string(),
                                    callback_data: value
                                        .get("callback_data")
                                        .and_then(Value::as_str)
                                        .map(ToOwned::to_owned),
                                    layout: None,
                                })
                            })
                            .collect::<Vec<_>>()
                    })
                    .unwrap_or_default();
                let photo = value.get("photo").and_then(|value| {
                    Some(DeliveryPhoto {
                        bytes_base64: value.get("bytes_base64")?.as_str()?.to_string(),
                        filename: value.get("filename")?.as_str()?.to_string(),
                    })
                });
                let edit = value.get("edit").and_then(|value| {
                    Some(DeliveryEditTarget {
                        message_id: value.get("message_id")?.as_i64()?,
                        mode: DeliveryTelegramEditMode::from_str(value.get("mode")?.as_str()?)?,
                    })
                });
                Some(Self::TelegramCard {
                    text,
                    parse_mode: value
                        .get("parse_mode")
                        .and_then(Value::as_str)
                        .map(ToOwned::to_owned),
                    buttons,
                    photo,
                    edit,
                })
            }
            _ => None,
        }
    }

    pub fn hash(&self) -> String {
        let mut hasher = Sha256::new();
        match self {
            Self::Text {
                text,
                reply_keyboard,
            } => {
                hasher.update(b"text:");
                hasher.update(text.as_bytes());
                if let Some(reply_keyboard) = reply_keyboard {
                    for row in &reply_keyboard.rows {
                        for label in row {
                            hasher.update(b":key:");
                            hasher.update(label.as_bytes());
                        }
                    }
                }
            }
            Self::TelegramCard {
                text,
                parse_mode,
                buttons,
                photo,
                edit,
            } => {
                hasher.update(b"telegram_card:");
                hasher.update(text.as_bytes());
                if let Some(parse_mode) = parse_mode {
                    hasher.update(parse_mode.as_bytes());
                }
                for button in buttons {
                    hasher.update(button.label.as_bytes());
                    hasher.update(b":");
                    hasher.update(button.url.as_bytes());
                    if let Some(callback_data) = &button.callback_data {
                        hasher.update(b":callback:");
                        hasher.update(callback_data.as_bytes());
                    }
                }
                if let Some(photo) = photo {
                    hasher.update(photo.filename.as_bytes());
                    hasher.update(photo.bytes_base64.as_bytes());
                }
                if let Some(edit) = edit {
                    hasher.update(edit.message_id.to_string().as_bytes());
                    hasher.update(edit.mode.as_str().as_bytes());
                }
            }
        }
        hex::encode(hasher.finalize())
    }

    pub fn as_text(&self) -> Option<&str> {
        match self {
            Self::Text { text, .. } => Some(text),
            Self::TelegramCard { text, .. } => Some(text),
        }
    }

    pub fn buttons(&self) -> &[DeliveryButton] {
        match self {
            Self::Text { .. } => &[],
            Self::TelegramCard { buttons, .. } => buttons,
        }
    }

    pub fn parse_mode(&self) -> Option<&str> {
        match self {
            Self::Text { .. } => None,
            Self::TelegramCard { parse_mode, .. } => parse_mode.as_deref(),
        }
    }

    pub fn photo(&self) -> Option<&DeliveryPhoto> {
        match self {
            Self::Text { .. } => None,
            Self::TelegramCard { photo, .. } => photo.as_ref(),
        }
    }

    pub fn telegram_edit(&self) -> Option<&DeliveryEditTarget> {
        match self {
            Self::Text { .. } => None,
            Self::TelegramCard { edit, .. } => edit.as_ref(),
        }
    }

    pub fn reply_keyboard(&self) -> Option<&DeliveryReplyKeyboard> {
        match self {
            Self::Text { reply_keyboard, .. } => reply_keyboard.as_ref(),
            Self::TelegramCard { .. } => None,
        }
    }
}

fn reply_keyboard_preview(reply_keyboard: &DeliveryReplyKeyboard) -> Value {
    json!({
        "rows": &reply_keyboard.rows,
        "resize_keyboard": reply_keyboard.resize_keyboard,
        "is_persistent": reply_keyboard.is_persistent,
        "one_time_keyboard": reply_keyboard.one_time_keyboard,
    })
}

fn reply_keyboard_to_json(reply_keyboard: &DeliveryReplyKeyboard) -> Value {
    reply_keyboard_preview(reply_keyboard)
}

fn reply_keyboard_from_json(value: &Value) -> Option<DeliveryReplyKeyboard> {
    let rows = value
        .get("rows")
        .and_then(Value::as_array)?
        .iter()
        .map(|row| {
            row.as_array()
                .map(|items| {
                    items
                        .iter()
                        .filter_map(Value::as_str)
                        .map(ToOwned::to_owned)
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default()
        })
        .filter(|row| !row.is_empty())
        .collect::<Vec<_>>();
    if rows.is_empty() {
        return None;
    }
    Some(DeliveryReplyKeyboard {
        rows,
        resize_keyboard: value
            .get("resize_keyboard")
            .and_then(Value::as_bool)
            .unwrap_or(true),
        is_persistent: value
            .get("is_persistent")
            .and_then(Value::as_bool)
            .unwrap_or(true),
        one_time_keyboard: value
            .get("one_time_keyboard")
            .and_then(Value::as_bool)
            .unwrap_or(false),
    })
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
    pub provider_message_id: Option<String>,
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
    fn text_payload_round_trips_reply_keyboard() {
        let payload = DeliveryPayload::text_with_reply_keyboard(
            "Send a value",
            DeliveryReplyKeyboard::cancel(),
        );
        let encoded = payload.to_json();
        let restored = DeliveryPayload::from_json(&encoded).expect("payload");

        assert_eq!(
            restored
                .reply_keyboard()
                .expect("reply keyboard")
                .rows
                .as_slice(),
            &[vec!["Cancel".to_string()]]
        );
        assert_eq!(
            encoded["reply_keyboard"],
            json!({
                "rows": [["Cancel"]],
                "resize_keyboard": true,
                "is_persistent": true,
                "one_time_keyboard": false
            })
        );
    }

    #[test]
    fn text_payload_round_trips_control_reply_keyboard() {
        let payload = DeliveryPayload::text_with_reply_keyboard(
            "Keyboard ready.",
            DeliveryReplyKeyboard::control(),
        );
        let encoded = payload.to_json();
        let restored = DeliveryPayload::from_json(&encoded).expect("payload");

        assert_eq!(
            restored
                .reply_keyboard()
                .expect("reply keyboard")
                .rows
                .as_slice(),
            &[
                vec![
                    "Strategies".to_string(),
                    "Bots".to_string(),
                    "Market".to_string()
                ],
                vec![
                    "Stats".to_string(),
                    "Settings".to_string(),
                    "New Card".to_string()
                ]
            ]
        );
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

    #[test]
    fn telegram_card_payload_round_trips_for_retry_queue() {
        let payload = DeliveryPayload::telegram_card(
            "BTCUSDT / 15m\nSignal: LONG",
            vec![DeliveryButton::url(
                "Open Chart",
                "https://example.test/chart",
            )],
            Some(DeliveryPhoto {
                bytes_base64: "aGVsbG8=".to_string(),
                filename: "chart.png".to_string(),
            }),
        );
        let restored = DeliveryPayload::from_json(&payload.to_json()).expect("card payload");

        assert_eq!(restored.as_text(), Some("BTCUSDT / 15m\nSignal: LONG"));
        assert_eq!(restored.buttons().len(), 1);
        assert!(restored.photo().is_some());
        assert_eq!(restored.preview()["has_photo"], true);
    }

    #[test]
    fn telegram_card_edit_payload_round_trips_for_lifecycle_updates() {
        let payload = DeliveryPayload::telegram_card_edit(
            "BTCUSDT / 15m\nStatus: closed",
            vec![DeliveryButton::url(
                "Delivery Log",
                "https://example.test/delivery",
            )],
            42,
            DeliveryTelegramEditMode::Caption,
        );
        let restored = DeliveryPayload::from_json(&payload.to_json()).expect("edit payload");

        let edit = restored.telegram_edit().expect("edit target");
        assert_eq!(edit.message_id, 42);
        assert_eq!(edit.mode, DeliveryTelegramEditMode::Caption);
        assert_eq!(restored.preview()["edit"]["mode"], "caption");
        assert!(restored.photo().is_none());
    }

    #[test]
    fn telegram_card_media_edit_payload_round_trips_for_chart_updates() {
        let payload = DeliveryPayload::telegram_card_media_edit(
            "Strategy chart\n\nSOLUSDT / 15m",
            vec![DeliveryButton::callback("1h", "tgctl:chart:id:SOLUSDT:1h")],
            DeliveryPhoto {
                bytes_base64: "aGVsbG8=".to_string(),
                filename: "chart.png".to_string(),
            },
            77,
        );
        let restored = DeliveryPayload::from_json(&payload.to_json()).expect("media edit payload");

        let edit = restored.telegram_edit().expect("edit target");
        assert_eq!(edit.message_id, 77);
        assert_eq!(edit.mode, DeliveryTelegramEditMode::Media);
        assert!(restored.photo().is_some());
        assert_eq!(restored.preview()["edit"]["mode"], "media");
        assert_eq!(restored.preview()["has_photo"], true);
    }

    #[test]
    fn telegram_card_payload_preserves_callback_buttons() {
        let payload = DeliveryPayload::telegram_card(
            "Confirm action",
            vec![DeliveryButton::callback("Confirm", "ops_confirm:token-123")],
            None,
        );
        let restored = DeliveryPayload::from_json(&payload.to_json()).expect("card payload");

        assert_eq!(
            restored
                .buttons()
                .first()
                .and_then(|button| button.callback_data.as_deref()),
            Some("ops_confirm:token-123")
        );
        assert_eq!(
            restored.preview()["buttons"][0]["callback_data"],
            "ops_confirm:token-123"
        );
    }
}
