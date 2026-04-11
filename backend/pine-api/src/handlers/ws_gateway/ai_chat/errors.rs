use super::*;

pub(super) async fn send_ai_error(
    out_tx: &mpsc::Sender<OutboundMessage>,
    request_id: &str,
    message: impl Into<String>,
) {
    let _ = out_tx
        .send(OutboundMessage::new(
            serde_json::json!({
                "type": "ai_error",
                "request_id": request_id,
                "message": message.into(),
            }),
            "ai_chat",
            "request",
            None,
        ))
        .await;
}
