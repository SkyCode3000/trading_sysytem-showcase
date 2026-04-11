use super::*;

pub(super) async fn send_ws_value(
    socket: &mut WebSocket,
    seq: &mut u64,
    value: serde_json::Value,
) -> Result<(), ()> {
    let value = build_ws_envelope(value, seq);
    let Ok(text) = serde_json::to_string(&value) else {
        return Err(());
    };
    socket.send(Message::Text(text)).await.map_err(|_| ())
}

pub(super) async fn send_ws_message(
    socket: &mut WebSocket,
    seq: &mut u64,
    message: OutboundMessage,
) -> Result<(), ()> {
    let lag = message.enqueued_at.elapsed().as_secs_f64();
    let channel = message.channel;
    let target_kind = message.target_kind;
    let target_id = message.target_id.clone();
    let value = build_ws_envelope(message.value, seq);
    let Ok(text) = serde_json::to_string(&value) else {
        return Err(());
    };
    socket.send(Message::Text(text)).await.map_err(|_| ())?;
    record_ws_send(channel, target_kind, target_id, lag);
    Ok(())
}
