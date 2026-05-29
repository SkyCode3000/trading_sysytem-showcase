use super::ai_chat::handle_ai_chat_stream;
use super::send::{send_ws_message, send_ws_value};
use super::*;

pub(super) async fn ws_gateway_socket(
    mut socket: WebSocket,
    state: AppState,
    query_token: Option<String>,
) {
    let mut seq: u64 = 0;
    let (out_tx, mut out_rx) = mpsc::channel::<OutboundMessage>(1024);
    let mut realtime_subs: HashMap<String, SubscriptionHandle> = HashMap::new();
    let mut app_events_sub: Option<SubscriptionHandle> = None;
    let mut system_monitor_sub: Option<SubscriptionHandle> = None;
    let mut server_logs_sub: Option<SubscriptionHandle> = None;
    let mut sql_queries_sub: Option<SubscriptionHandle> = None;
    let ai_tasks: Arc<Mutex<HashMap<String, tokio::task::JoinHandle<()>>>> =
        Arc::new(Mutex::new(HashMap::new()));
    counter!("ws_gateway_connections_total", "state" => "opened").increment(1);

    loop {
        tokio::select! {
            msg = socket.recv() => {
                let Some(msg) = msg else { break; };
                match msg {
                    Ok(Message::Text(text)) => {
                        match serde_json::from_str::<WsGatewayRequest>(&text) {
                            Ok(WsGatewayRequest::Ping) => {
                                let _ = send_ws_value(&mut socket, &mut seq, serde_json::json!({"type": "pong"})).await;
                            }
                            Ok(WsGatewayRequest::Subscribe { channel, session_id, token }) => {
                                handle_subscribe(
                                    &state,
                                    &channel,
                                    session_id,
                                    token,
                                    query_token.as_deref(),
                                    &out_tx,
                                    &mut realtime_subs,
                                    &mut app_events_sub,
                                    &mut system_monitor_sub,
                                    &mut server_logs_sub,
                                    &mut sql_queries_sub,
                                    &mut socket,
                                    &mut seq,
                                )
                                .await;
                            }
                            Ok(WsGatewayRequest::Unsubscribe { channel, session_id }) => {
                                handle_unsubscribe(
                                    &channel,
                                    session_id,
                                    &mut realtime_subs,
                                    &mut app_events_sub,
                                    &mut system_monitor_sub,
                                    &mut server_logs_sub,
                                    &mut sql_queries_sub,
                                    &mut socket,
                                    &mut seq,
                                )
                                .await;
                            }
                            Ok(WsGatewayRequest::AiChat { token, request_id, payload }) => {
                                let handle = handle_ai_chat_stream(
                                    &state,
                                    token,
                                    request_id.clone(),
                                    payload,
                                    &out_tx,
                                    ai_tasks.clone(),
                                );
                                if let Some(old_task) = ai_tasks.lock().await.insert(request_id, handle) {
                                    old_task.abort();
                                }
                            }
                            Ok(WsGatewayRequest::CancelAiChat { request_id }) => {
                                if let Some(task) = ai_tasks.lock().await.remove(&request_id) {
                                    task.abort();
                                }
                            }
                            Err(err) => {
                                let _ = send_ws_value(
                                    &mut socket,
                                    &mut seq,
                                    serde_json::json!({"type": "error", "message": format!("Invalid request: {err}")}),
                                )
                                .await;
                            }
                        }
                    }
                    Ok(Message::Ping(payload)) => {
                        let _ = socket.send(Message::Pong(payload)).await;
                    }
                    Ok(Message::Close(_)) => break,
                    Ok(_) => {}
                    Err(_) => break,
                }
            }
            outgoing = out_rx.recv() => {
                let Some(message) = outgoing else { break; };
                if send_ws_message(&mut socket, &mut seq, message).await.is_err() {
                    break;
                }
            }
        }
    }

    for (_, handle) in realtime_subs.drain() {
        handle.close();
    }
    if let Some(handle) = app_events_sub {
        handle.close();
    }
    if let Some(handle) = system_monitor_sub {
        handle.close();
    }
    if let Some(handle) = server_logs_sub {
        handle.close();
    }
    if let Some(handle) = sql_queries_sub {
        handle.close();
    }
    for (_, task) in ai_tasks.lock().await.drain() {
        task.abort();
    }
    counter!("ws_gateway_connections_total", "state" => "closed").increment(1);
}
