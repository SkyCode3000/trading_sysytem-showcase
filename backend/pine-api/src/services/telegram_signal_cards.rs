use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::delivery::{DeliveryAuditContext, DeliveryButton, DeliveryPayload, DeliveryPhoto};
use crate::error::ApiError;
use crate::notification_types::parse_notification_preferences;
use crate::repositories::outbound_delivery_repo::OutboundDeliveryRepository;
use crate::repositories::user_repo::UserRepository;
use crate::services::chart_snapshots;
use crate::services::delivery_audit::{delivery_event_summary, DeliveryEventSummary};
use crate::services::delivery_routes::{
    resolve_telegram_destinations_for_event, route_idempotency_key,
};
use crate::state::AppState;

const SIGNAL_EVENT_KIND: &str = "signal";
const SIGNAL_SOURCE_KIND: &str = "signal";
const DELIVERY_NOTICE: &str = "Signal delivered, not trade executed.";

#[derive(Debug, Deserialize, Clone)]
pub struct TelegramSignalCardRequest {
    pub signal_id: String,
    pub symbol: String,
    pub timeframe: String,
    pub signal: String,
    pub strategy_name: String,
    pub price: Option<f64>,
    pub signal_time: Option<String>,
    pub template: Option<String>,
    pub mode: Option<String>,
    pub confidence: Option<f64>,
    pub notes: Option<String>,
    pub chart_url: Option<String>,
    pub app_base_url: Option<String>,
    pub bot_id: Option<String>,
    pub chart_snapshot_base64: Option<String>,
    pub chart_snapshot_filename: Option<String>,
    pub chart_render_payload: Option<Value>,
}

#[derive(Debug, Serialize)]
pub struct TelegramSignalCardPreviewResponse {
    pub card: TelegramSignalCardPreview,
}

#[derive(Debug, Serialize)]
pub struct TelegramSignalCardSendResponse {
    pub delivered: usize,
    pub events: Vec<DeliveryEventSummary>,
    pub card: TelegramSignalCardPreview,
}

#[derive(Debug, Serialize, Clone)]
pub struct TelegramSignalCardPreview {
    pub template: String,
    pub severity: String,
    pub text: String,
    pub buttons: Vec<TelegramSignalCardButton>,
    pub has_photo: bool,
    pub payload_preview: Value,
    pub metadata: Value,
}

#[derive(Debug, Serialize, Clone, PartialEq, Eq)]
pub struct TelegramSignalCardButton {
    pub label: String,
    pub url: String,
}

#[derive(Debug, Clone)]
struct SignalCard {
    signal_id: String,
    template: SignalCardTemplate,
    severity: &'static str,
    text: String,
    buttons: Vec<DeliveryButton>,
    photo: Option<DeliveryPhoto>,
    metadata: Value,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SignalCardTemplate {
    Compact,
    Detailed,
    Urgent,
}

pub fn preview_signal_card(
    req: TelegramSignalCardRequest,
) -> Result<TelegramSignalCardPreviewResponse, ApiError> {
    let card = build_signal_card(req)?;
    Ok(TelegramSignalCardPreviewResponse {
        card: card_preview(&card),
    })
}

pub async fn send_signal_card(
    state: &AppState,
    user_id: Uuid,
    req: TelegramSignalCardRequest,
) -> Result<TelegramSignalCardSendResponse, ApiError> {
    let mut card = build_signal_card(req.clone())?;
    if card.photo.is_none() {
        if let Some(payload) = req.chart_render_payload {
            let filename = optional_trim(req.chart_snapshot_filename.as_deref())
                .unwrap_or_else(|| "stratix-signal-chart.png".to_string());
            card.photo = Some(DeliveryPhoto {
                bytes_base64: chart_snapshots::render_chart_payload_base64(payload).await?,
                filename,
            });
        }
    }
    let repo = UserRepository::new(state.db().pool().clone());
    let profile = repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;
    let preferences = parse_notification_preferences(&profile.settings);
    let destinations = resolve_telegram_destinations_for_event(
        state,
        user_id,
        &preferences,
        SIGNAL_EVENT_KIND,
        card.severity,
    )
    .await?;

    let delivery_repo = OutboundDeliveryRepository::new(state.db().pool().clone());
    let mut delivered = 0;
    let mut events = Vec::new();
    for destination in destinations {
        let dedupe_key = format!("signal:{}:created", card.signal_id);
        let idempotency_key = route_idempotency_key(
            SIGNAL_EVENT_KIND,
            Some(SIGNAL_SOURCE_KIND),
            Some(&card.signal_id),
            Some(&dedupe_key),
            &destination,
        );
        let result = state
            .notification_service()
            .send_telegram_payload_destination(
                state.db().pool(),
                &profile.settings,
                user_id,
                &destination.destination_type,
                &destination.destination_ref,
                DeliveryPayload::telegram_card(
                    card.text.clone(),
                    card.buttons.clone(),
                    card.photo.clone(),
                ),
                DeliveryAuditContext {
                    event_kind: SIGNAL_EVENT_KIND,
                    source_kind: Some(SIGNAL_SOURCE_KIND),
                    source_id: Some(&card.signal_id),
                    correlation_id: Some(&dedupe_key),
                    idempotency_key: idempotency_key.as_deref(),
                },
            )
            .await
            .map_err(ApiError::internal)?;
        if result.is_sent() {
            delivered += 1;
        }

        if let Some(record) = delivery_repo
            .get_for_user(user_id, result.event_id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
        {
            events.push(delivery_event_summary(record));
        }
    }

    Ok(TelegramSignalCardSendResponse {
        delivered,
        events,
        card: card_preview(&card),
    })
}

fn build_signal_card(req: TelegramSignalCardRequest) -> Result<SignalCard, ApiError> {
    let signal_id = normalize_required("signal_id", &req.signal_id)?;
    let symbol = normalize_required("symbol", &req.symbol)?.to_ascii_uppercase();
    let timeframe = normalize_required("timeframe", &req.timeframe)?;
    let signal = normalize_required("signal", &req.signal)?.to_ascii_uppercase();
    let strategy_name = normalize_required("strategy_name", &req.strategy_name)?;
    let template = SignalCardTemplate::parse(req.template.as_deref())?;
    let severity = template.severity();
    let buttons = build_buttons(&req);
    let photo = optional_trim(req.chart_snapshot_base64.as_deref()).map(|bytes_base64| {
        let filename = optional_trim(req.chart_snapshot_filename.as_deref())
            .unwrap_or_else(|| "stratix-signal-chart.png".to_string());
        DeliveryPhoto {
            bytes_base64,
            filename,
        }
    });
    let text = render_text(
        template,
        SignalCardText {
            signal_id: &signal_id,
            symbol: &symbol,
            timeframe: &timeframe,
            signal: &signal,
            strategy_name: &strategy_name,
            price: req.price,
            signal_time: req.signal_time.as_deref(),
            mode: req.mode.as_deref(),
            confidence: req.confidence,
            notes: req.notes.as_deref(),
        },
    );
    let metadata = json!({
        "passport_ready": true,
        "public_verified": false,
        "verified_claim": null,
        "signal_id": signal_id,
        "event_kind": SIGNAL_EVENT_KIND,
        "source_kind": SIGNAL_SOURCE_KIND,
        "template": template.as_str(),
        "severity": severity,
        "delivery_notice": DELIVERY_NOTICE,
        "lifecycle_status": "created",
    });

    Ok(SignalCard {
        signal_id,
        template,
        severity,
        text,
        buttons,
        photo,
        metadata,
    })
}

struct SignalCardText<'a> {
    signal_id: &'a str,
    symbol: &'a str,
    timeframe: &'a str,
    signal: &'a str,
    strategy_name: &'a str,
    price: Option<f64>,
    signal_time: Option<&'a str>,
    mode: Option<&'a str>,
    confidence: Option<f64>,
    notes: Option<&'a str>,
}

fn render_text(template: SignalCardTemplate, ctx: SignalCardText<'_>) -> String {
    let mut lines = Vec::new();
    if template == SignalCardTemplate::Urgent {
        lines.push("URGENT SIGNAL".to_string());
    }
    lines.push(format!("{} / {}", ctx.symbol, ctx.timeframe));
    lines.push(format!("Signal: {}", ctx.signal));
    lines.push(format!("Strategy: {}", ctx.strategy_name));
    if let Some(price) = ctx.price {
        lines.push(format!("Price: {price}"));
    }
    if let Some(signal_time) = optional_trim(ctx.signal_time) {
        lines.push(format!("Time: {signal_time}"));
    }
    if matches!(
        template,
        SignalCardTemplate::Detailed | SignalCardTemplate::Urgent
    ) {
        if let Some(mode) = optional_trim(ctx.mode) {
            lines.push(format!("Mode: {mode}"));
        }
        if let Some(confidence) = ctx.confidence {
            lines.push(format!("Confidence: {:.1}%", confidence * 100.0));
        }
        if let Some(notes) = optional_trim(ctx.notes) {
            lines.push(format!("Notes: {notes}"));
        }
    }
    lines.push(format!("Signal ID: {}", ctx.signal_id));
    lines.push("Delivery: sent".to_string());
    lines.push(DELIVERY_NOTICE.to_string());
    lines.join("\n")
}

fn build_buttons(req: &TelegramSignalCardRequest) -> Vec<DeliveryButton> {
    let mut buttons = Vec::new();
    push_button(&mut buttons, "Open Chart", req.chart_url.as_deref());
    let app_base = req.app_base_url.as_deref().and_then(normalize_base_url);
    if let Some(base) = app_base.as_deref() {
        push_button(
            &mut buttons,
            "Delivery Log",
            Some(&format!(
                "{base}/delivery/events?source_kind=signal&source_id={}",
                urlencoding::encode(req.signal_id.trim())
            )),
        );
        push_button(
            &mut buttons,
            "Mute",
            Some(&format!("{base}/delivery/routes?event_kind=signal")),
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

fn card_preview(card: &SignalCard) -> TelegramSignalCardPreview {
    let payload =
        DeliveryPayload::telegram_card(card.text.clone(), card.buttons.clone(), card.photo.clone());
    TelegramSignalCardPreview {
        template: card.template.as_str().to_string(),
        severity: card.severity.to_string(),
        text: card.text.clone(),
        buttons: card
            .buttons
            .iter()
            .map(|button| TelegramSignalCardButton {
                label: button.label.clone(),
                url: button.url.clone(),
            })
            .collect(),
        has_photo: card.photo.is_some(),
        payload_preview: payload.preview(),
        metadata: card.metadata.clone(),
    }
}

impl SignalCardTemplate {
    fn parse(value: Option<&str>) -> Result<Self, ApiError> {
        match value
            .unwrap_or("compact")
            .trim()
            .to_ascii_lowercase()
            .as_str()
        {
            "" | "compact" => Ok(Self::Compact),
            "detailed" => Ok(Self::Detailed),
            "urgent" => Ok(Self::Urgent),
            value => Err(ApiError::invalid_request(format!(
                "Unsupported Telegram signal card template: {value}"
            ))),
        }
    }

    fn as_str(self) -> &'static str {
        match self {
            Self::Compact => "compact",
            Self::Detailed => "detailed",
            Self::Urgent => "urgent",
        }
    }

    fn severity(self) -> &'static str {
        match self {
            Self::Urgent => "critical",
            Self::Compact | Self::Detailed => "info",
        }
    }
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

    #[test]
    fn compact_signal_card_contains_delivery_not_execution_guard() {
        let card = build_signal_card(request(Some("compact"))).expect("signal card");

        assert!(card.text.contains("Delivery: sent"));
        assert!(card.text.contains("Signal delivered, not trade executed."));
        assert!(!card.text.contains("Trade executed"));
        assert_eq!(card.severity, "info");
        assert_eq!(card.metadata["public_verified"], false);
    }

    #[test]
    fn urgent_template_uses_critical_severity() {
        let card = build_signal_card(request(Some("urgent"))).expect("signal card");

        assert!(card.text.starts_with("URGENT SIGNAL\n"));
        assert_eq!(card.severity, "critical");
    }

    #[test]
    fn signal_card_buttons_require_absolute_urls() {
        let mut req = request(Some("detailed"));
        req.chart_url = Some("/relative/chart".to_string());
        req.app_base_url = Some("https://app.example.test/".to_string());
        req.bot_id = Some("bot-1".to_string());
        let card = build_signal_card(req).expect("signal card");
        let labels = card
            .buttons
            .iter()
            .map(|button| button.label.as_str())
            .collect::<Vec<_>>();

        assert_eq!(labels, vec!["Delivery Log", "Mute", "Bot Status"]);
        assert!(card
            .buttons
            .iter()
            .all(|button| is_absolute_url(&button.url)));
    }

    fn request(template: Option<&str>) -> TelegramSignalCardRequest {
        TelegramSignalCardRequest {
            signal_id: "sig_01J".to_string(),
            symbol: "btcusdt".to_string(),
            timeframe: "15m".to_string(),
            signal: "long".to_string(),
            strategy_name: "Breakout v12".to_string(),
            price: Some(68120.5),
            signal_time: Some("2026-05-24 14:32 UTC".to_string()),
            template: template.map(ToOwned::to_owned),
            mode: Some("paper".to_string()),
            confidence: Some(0.82),
            notes: Some("Momentum confirmed".to_string()),
            chart_url: Some("https://charts.example.test/sig_01J".to_string()),
            app_base_url: None,
            bot_id: None,
            chart_snapshot_base64: None,
            chart_snapshot_filename: None,
            chart_render_payload: None,
        }
    }
}
