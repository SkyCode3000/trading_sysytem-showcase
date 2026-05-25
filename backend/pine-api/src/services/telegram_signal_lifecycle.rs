use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::delivery::{
    DeliveryAuditContext, DeliveryButton, DeliveryPayload, DeliveryTelegramEditMode,
};
use crate::error::ApiError;
use crate::repositories::outbound_delivery_repo::{
    ListOutboundDeliverySourceMessagesParams, OutboundDeliveryEventRecord,
    OutboundDeliveryRepository,
};
use crate::repositories::user_repo::UserRepository;
use crate::services::delivery_audit::{delivery_event_summary, DeliveryEventSummary};
use crate::state::AppState;

const SIGNAL_EVENT_KIND: &str = "signal";
const SIGNAL_SOURCE_KIND: &str = "signal";
const LIFECYCLE_NOTICE: &str = "Signal lifecycle update. Not trade execution.";

#[derive(Debug, Deserialize, Clone)]
pub struct TelegramSignalLifecycleUpdateRequest {
    pub signal_id: String,
    pub lifecycle_status: String,
    pub lifecycle_event_id: Option<String>,
    pub symbol: Option<String>,
    pub timeframe: Option<String>,
    pub signal: Option<String>,
    pub strategy_name: Option<String>,
    pub price: Option<f64>,
    pub signal_time: Option<String>,
    pub result_summary: Option<String>,
    pub notes: Option<String>,
    pub chart_url: Option<String>,
    pub app_base_url: Option<String>,
    pub bot_id: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct TelegramSignalLifecycleUpdateResponse {
    pub updated: usize,
    pub skipped: usize,
    pub events: Vec<DeliveryEventSummary>,
    pub lifecycle: TelegramSignalLifecyclePreview,
}

#[derive(Debug, Serialize, Clone)]
pub struct TelegramSignalLifecyclePreview {
    pub signal_id: String,
    pub lifecycle_status: String,
    pub text: String,
    pub buttons: Vec<TelegramSignalLifecycleButton>,
    pub metadata: Value,
}

#[derive(Debug, Serialize, Clone, PartialEq, Eq)]
pub struct TelegramSignalLifecycleButton {
    pub label: String,
    pub url: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SignalLifecycleStatus {
    Created,
    Delivered,
    Invalidated,
    Closed,
    ResultKnown,
}

#[derive(Debug, Clone)]
struct LifecycleCard {
    signal_id: String,
    status: SignalLifecycleStatus,
    dedupe_key: String,
    text: String,
    buttons: Vec<DeliveryButton>,
    metadata: Value,
}

#[derive(Debug, Clone)]
struct MessageTarget {
    destination_type: String,
    destination_ref: String,
    provider_message_id: i64,
    edit_mode: DeliveryTelegramEditMode,
}

pub async fn update_signal_lifecycle(
    state: &AppState,
    user_id: Uuid,
    req: TelegramSignalLifecycleUpdateRequest,
) -> Result<TelegramSignalLifecycleUpdateResponse, ApiError> {
    let card = build_lifecycle_card(req)?;
    let repo = UserRepository::new(state.db().pool().clone());
    let profile = repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;
    let delivery_repo = OutboundDeliveryRepository::new(state.db().pool().clone());
    let records = delivery_repo
        .list_sent_provider_messages_for_source(ListOutboundDeliverySourceMessagesParams {
            user_id,
            channel: "telegram",
            source_kind: SIGNAL_SOURCE_KIND,
            source_id: &card.signal_id,
            limit: 100,
        })
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let targets = message_targets(records);

    let mut updated = 0;
    let mut events = Vec::new();
    let mut skipped = 0;
    for target in targets {
        let idempotency_key = format!(
            "{}:{}:{}",
            card.dedupe_key, target.destination_ref, target.provider_message_id
        );
        let result = state
            .notification_service()
            .send_telegram_payload_destination(
                state.db().pool(),
                &profile.settings,
                user_id,
                &target.destination_type,
                &target.destination_ref,
                DeliveryPayload::telegram_card_edit(
                    card.text.clone(),
                    card.buttons.clone(),
                    target.provider_message_id,
                    target.edit_mode,
                ),
                DeliveryAuditContext {
                    event_kind: SIGNAL_EVENT_KIND,
                    source_kind: Some(SIGNAL_SOURCE_KIND),
                    source_id: Some(&card.signal_id),
                    correlation_id: Some(&card.dedupe_key),
                    idempotency_key: Some(&idempotency_key),
                },
            )
            .await
            .map_err(ApiError::internal)?;
        if result.is_sent() {
            updated += 1;
        } else {
            skipped += 1;
        }
        if let Some(record) = delivery_repo
            .get_for_user(user_id, result.event_id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
        {
            events.push(delivery_event_summary(record));
        }
    }

    Ok(TelegramSignalLifecycleUpdateResponse {
        updated,
        skipped,
        events,
        lifecycle: lifecycle_preview(&card),
    })
}

fn build_lifecycle_card(
    req: TelegramSignalLifecycleUpdateRequest,
) -> Result<LifecycleCard, ApiError> {
    let signal_id = normalize_required("signal_id", &req.signal_id)?;
    let status = SignalLifecycleStatus::parse(&req.lifecycle_status)?;
    let lifecycle_event_id = optional_trim(req.lifecycle_event_id.as_deref())
        .unwrap_or_else(|| status.as_str().to_string());
    let dedupe_key = format!("signal:{signal_id}:lifecycle:{lifecycle_event_id}");
    let buttons = build_buttons(&signal_id, &req);
    let text = render_lifecycle_text(&signal_id, status, &req);
    let metadata = json!({
        "passport_ready": true,
        "public_verified": false,
        "verified_claim": null,
        "signal_id": signal_id,
        "event_kind": SIGNAL_EVENT_KIND,
        "source_kind": SIGNAL_SOURCE_KIND,
        "lifecycle_status": status.as_str(),
        "delivery_notice": LIFECYCLE_NOTICE,
        "strategy_passport_bridge": {
            "ready": true,
            "source": "delivery_audit",
            "signal_id": signal_id,
            "lifecycle_status": status.as_str(),
        },
    });

    Ok(LifecycleCard {
        signal_id,
        status,
        dedupe_key,
        text,
        buttons,
        metadata,
    })
}

fn render_lifecycle_text(
    signal_id: &str,
    status: SignalLifecycleStatus,
    req: &TelegramSignalLifecycleUpdateRequest,
) -> String {
    let mut lines = Vec::new();
    lines.push("Signal lifecycle".to_string());
    if let Some(symbol) = optional_trim(req.symbol.as_deref()) {
        let timeframe = optional_trim(req.timeframe.as_deref());
        lines.push(match timeframe {
            Some(timeframe) => format!("{} / {}", symbol.to_ascii_uppercase(), timeframe),
            None => symbol.to_ascii_uppercase(),
        });
    }
    if let Some(signal) = optional_trim(req.signal.as_deref()) {
        lines.push(format!("Signal: {}", signal.to_ascii_uppercase()));
    }
    if let Some(strategy_name) = optional_trim(req.strategy_name.as_deref()) {
        lines.push(format!("Strategy: {strategy_name}"));
    }
    lines.push(format!("Lifecycle: {}", status.as_str()));
    if let Some(price) = req.price {
        lines.push(format!("Price: {price}"));
    }
    if let Some(signal_time) = optional_trim(req.signal_time.as_deref()) {
        lines.push(format!("Time: {signal_time}"));
    }
    if let Some(result_summary) = optional_trim(req.result_summary.as_deref()) {
        lines.push(format!("Result: {result_summary}"));
    }
    if let Some(notes) = optional_trim(req.notes.as_deref()) {
        lines.push(format!("Notes: {notes}"));
    }
    lines.push(format!("Signal ID: {signal_id}"));
    lines.push("Delivery: message updated".to_string());
    lines.push(LIFECYCLE_NOTICE.to_string());
    lines.join("\n")
}

fn build_buttons(
    signal_id: &str,
    req: &TelegramSignalLifecycleUpdateRequest,
) -> Vec<DeliveryButton> {
    let mut buttons = Vec::new();
    push_button(&mut buttons, "Open Chart", req.chart_url.as_deref());
    let app_base = req.app_base_url.as_deref().and_then(normalize_base_url);
    if let Some(base) = app_base.as_deref() {
        push_button(
            &mut buttons,
            "Delivery Log",
            Some(&format!(
                "{base}/delivery/events?source_kind=signal&source_id={}",
                urlencoding::encode(signal_id)
            )),
        );
        if let Some(bot_id) = optional_trim(req.bot_id.as_deref()) {
            push_button(
                &mut buttons,
                "Bot Status",
                Some(&format!("{base}/bots/{}", urlencoding::encode(&bot_id))),
            );
        }
    }
    buttons
}

fn message_targets(records: Vec<OutboundDeliveryEventRecord>) -> Vec<MessageTarget> {
    let mut seen = HashSet::new();
    let mut targets = Vec::new();
    for record in records {
        let Some(provider_message_id) = record
            .provider_message_id
            .as_deref()
            .and_then(|value| value.parse::<i64>().ok())
        else {
            continue;
        };
        let key = format!("{}:{provider_message_id}", record.destination_ref);
        if !seen.insert(key) {
            continue;
        }
        targets.push(MessageTarget {
            destination_type: destination_type_for_kind(&record.destination_kind).to_string(),
            destination_ref: record.destination_ref.clone(),
            provider_message_id,
            edit_mode: edit_mode_for_record(&record),
        });
    }
    targets
}

fn edit_mode_for_record(record: &OutboundDeliveryEventRecord) -> DeliveryTelegramEditMode {
    let Some(payload) = DeliveryPayload::from_json(&record.payload) else {
        return DeliveryTelegramEditMode::Text;
    };
    if let Some(edit) = payload.telegram_edit() {
        return edit.mode;
    }
    if payload.photo().is_some() {
        DeliveryTelegramEditMode::Caption
    } else {
        DeliveryTelegramEditMode::Text
    }
}

fn destination_type_for_kind(kind: &str) -> &'static str {
    match kind {
        "channel" => "channel",
        "group" => "private_group",
        _ => "owner_chat",
    }
}

fn lifecycle_preview(card: &LifecycleCard) -> TelegramSignalLifecyclePreview {
    TelegramSignalLifecyclePreview {
        signal_id: card.signal_id.clone(),
        lifecycle_status: card.status.as_str().to_string(),
        text: card.text.clone(),
        buttons: card
            .buttons
            .iter()
            .map(|button| TelegramSignalLifecycleButton {
                label: button.label.clone(),
                url: button.url.clone(),
            })
            .collect(),
        metadata: card.metadata.clone(),
    }
}

impl SignalLifecycleStatus {
    fn parse(value: &str) -> Result<Self, ApiError> {
        match value.trim().to_ascii_lowercase().as_str() {
            "created" => Ok(Self::Created),
            "delivered" => Ok(Self::Delivered),
            "invalidated" => Ok(Self::Invalidated),
            "closed" => Ok(Self::Closed),
            "result_known" => Ok(Self::ResultKnown),
            value => Err(ApiError::invalid_request(format!(
                "Unsupported signal lifecycle status: {value}"
            ))),
        }
    }

    fn as_str(self) -> &'static str {
        match self {
            Self::Created => "created",
            Self::Delivered => "delivered",
            Self::Invalidated => "invalidated",
            Self::Closed => "closed",
            Self::ResultKnown => "result_known",
        }
    }
}

fn push_button(buttons: &mut Vec<DeliveryButton>, label: &str, url: Option<&str>) {
    let Some(url) = optional_trim(url) else {
        return;
    };
    if !is_absolute_url(&url) {
        return;
    }
    buttons.push(DeliveryButton {
        label: label.to_string(),
        url,
    });
}

fn normalize_base_url(value: &str) -> Option<String> {
    let trimmed = value.trim().trim_end_matches('/');
    is_absolute_url(trimmed).then(|| trimmed.to_string())
}

fn is_absolute_url(value: &str) -> bool {
    value.starts_with("https://") || value.starts_with("http://")
}

fn normalize_required(field: &str, value: &str) -> Result<String, ApiError> {
    optional_trim(Some(value))
        .ok_or_else(|| ApiError::invalid_request(format!("{field} cannot be empty.")))
}

fn optional_trim(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;

    #[test]
    fn lifecycle_text_keeps_delivery_separate_from_trade_execution() {
        let card = build_lifecycle_card(request("result_known")).expect("lifecycle card");

        assert!(card.text.contains("Lifecycle: result_known"));
        assert!(card.text.contains("Delivery: message updated"));
        assert!(card.text.contains("Not trade execution."));
        assert!(!card.text.contains("Trade executed"));
        assert_eq!(card.metadata["public_verified"], false);
        assert_eq!(card.metadata["strategy_passport_bridge"]["ready"], true);
    }

    #[test]
    fn lifecycle_status_rejects_execution_language() {
        assert!(SignalLifecycleStatus::parse("closed").is_ok());
        assert!(SignalLifecycleStatus::parse("executed").is_err());
    }

    #[test]
    fn lifecycle_targets_use_caption_for_photo_cards() {
        let target = message_targets(vec![record(
            "photo",
            Some("42"),
            DeliveryPayload::telegram_card(
                "hello",
                Vec::new(),
                Some(crate::delivery::DeliveryPhoto {
                    bytes_base64: "aGVsbG8=".to_string(),
                    filename: "chart.png".to_string(),
                }),
            ),
        )]);

        assert_eq!(target.len(), 1);
        assert_eq!(target[0].edit_mode, DeliveryTelegramEditMode::Caption);
    }

    fn request(status: &str) -> TelegramSignalLifecycleUpdateRequest {
        TelegramSignalLifecycleUpdateRequest {
            signal_id: "sig_01J".to_string(),
            lifecycle_status: status.to_string(),
            lifecycle_event_id: None,
            symbol: Some("btcusdt".to_string()),
            timeframe: Some("15m".to_string()),
            signal: Some("long".to_string()),
            strategy_name: Some("Breakout v12".to_string()),
            price: Some(68120.5),
            signal_time: Some("2026-05-24 14:32 UTC".to_string()),
            result_summary: Some("Target reached in paper tracking".to_string()),
            notes: Some("Lifecycle only".to_string()),
            chart_url: Some("https://charts.example.test/sig_01J".to_string()),
            app_base_url: Some("https://app.example.test".to_string()),
            bot_id: Some("bot-1".to_string()),
        }
    }

    fn record(
        kind: &str,
        provider_message_id: Option<&str>,
        payload: DeliveryPayload,
    ) -> OutboundDeliveryEventRecord {
        let at = chrono::DateTime::<Utc>::from_timestamp_millis(0).expect("epoch");
        OutboundDeliveryEventRecord {
            id: Uuid::nil(),
            user_id: Uuid::nil(),
            channel: "telegram".to_string(),
            destination_kind: if kind == "photo" {
                "chat".to_string()
            } else {
                kind.to_string()
            },
            destination_ref: "chat-1".to_string(),
            event_kind: SIGNAL_EVENT_KIND.to_string(),
            source_kind: Some(SIGNAL_SOURCE_KIND.to_string()),
            source_id: Some("sig_01J".to_string()),
            correlation_id: Some("corr-1".to_string()),
            idempotency_key: Some("idem-1".to_string()),
            payload_hash: payload.hash(),
            payload_preview: payload.preview(),
            payload: payload.to_json(),
            status: "sent".to_string(),
            attempt_count: 1,
            retryable: false,
            max_attempts: 3,
            provider_status: Some(200),
            provider_message_id: provider_message_id.map(ToOwned::to_owned),
            provider_response: Some(json!({"ok": true})),
            error_message: None,
            latency_ms: Some(12),
            next_attempt_at: None,
            last_attempt_at: Some(at),
            created_at: at,
            updated_at: at,
            sent_at: Some(at),
            failed_at: None,
            canceled_at: None,
        }
    }
}
