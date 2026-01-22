//! WebSocket helpers

use chrono::Utc;
use serde_json::{Map, Value};

pub(crate) fn build_ws_envelope(value: Value, seq: &mut u64) -> Value {
    let mut event_type: Option<String> = None;
    let payload = match value {
        Value::Object(mut obj) => {
            event_type = obj
                .remove("type")
                .and_then(|val| val.as_str().map(|s| s.to_string()));
            Value::Object(obj)
        }
        other => other,
    };

    let event_type = event_type.unwrap_or_else(|| "message".to_string());
    *seq = seq.saturating_add(1);

    let mut envelope = Map::new();
    envelope.insert("type".to_string(), Value::String(event_type));
    envelope.insert("payload".to_string(), payload);
    envelope.insert(
        "server_time".to_string(),
        serde_json::json!(Utc::now().timestamp_millis()),
    );
    envelope.insert("seq".to_string(), serde_json::json!(*seq));
    Value::Object(envelope)
}
