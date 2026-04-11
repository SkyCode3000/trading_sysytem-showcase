use super::*;

#[derive(Debug, Deserialize)]
pub struct WsGatewayQuery {
    #[serde(default)]
    pub token: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub(super) enum WsGatewayRequest {
    Subscribe {
        channel: String,
        #[serde(default)]
        session_id: Option<String>,
        #[serde(default)]
        token: Option<String>,
    },
    Unsubscribe {
        channel: String,
        #[serde(default)]
        session_id: Option<String>,
    },
    AiChat {
        token: String,
        request_id: String,
        payload: serde_json::Value,
    },
    CancelAiChat {
        request_id: String,
    },
    Ping,
}

pub(super) struct SubscriptionHandle {
    pub(super) shutdown: oneshot::Sender<()>,
    pub(super) _task: tokio::task::JoinHandle<()>,
    pub(super) cleanup: Option<Box<dyn FnOnce() + Send>>,
}

impl SubscriptionHandle {
    pub(super) fn close(self) {
        let _ = self.shutdown.send(());
        if let Some(cleanup) = self.cleanup {
            cleanup();
        }
    }
}

pub(super) struct OutboundMessage {
    pub(super) value: serde_json::Value,
    pub(super) channel: &'static str,
    pub(super) target_kind: &'static str,
    pub(super) target_id: Option<String>,
    pub(super) enqueued_at: Instant,
}

impl OutboundMessage {
    pub(super) fn new(
        value: serde_json::Value,
        channel: &'static str,
        target_kind: &'static str,
        target_id: Option<String>,
    ) -> Self {
        Self {
            value,
            channel,
            target_kind,
            target_id,
            enqueued_at: Instant::now(),
        }
    }
}

pub(super) fn hash_label(value: &str) -> String {
    let mut hasher = DefaultHasher::new();
    value.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

pub(super) fn record_ws_send(
    channel: &'static str,
    target_kind: &'static str,
    target_id: Option<String>,
    lag_secs: f64,
) {
    let target_id = target_id.unwrap_or_else(|| "none".to_string());
    counter!(
        "ws_gateway_messages_total",
        "channel" => channel,
        "target_kind" => target_kind,
        "target_id" => target_id.clone()
    )
    .increment(1);
    histogram!(
        "ws_gateway_queue_lag_seconds",
        "channel" => channel,
        "target_kind" => target_kind,
        "target_id" => target_id
    )
    .record(lag_secs);
}

pub(super) fn record_ws_drop(
    channel: &'static str,
    target_kind: &'static str,
    target_id: &str,
    reason: &'static str,
    count: u64,
) {
    let target_id = target_id.to_string();
    counter!(
        "ws_gateway_dropped_total",
        "channel" => channel,
        "target_kind" => target_kind,
        "target_id" => target_id,
        "reason" => reason
    )
    .increment(count);
}
