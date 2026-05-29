use super::*;

pub(in crate::handlers::ws_gateway) async fn handle_unsubscribe(
    channel: &str,
    session_id: Option<String>,
    realtime_subs: &mut HashMap<String, SubscriptionHandle>,
    app_events_sub: &mut Option<SubscriptionHandle>,
    system_monitor_sub: &mut Option<SubscriptionHandle>,
    server_logs_sub: &mut Option<SubscriptionHandle>,
    sql_queries_sub: &mut Option<SubscriptionHandle>,
    socket: &mut WebSocket,
    seq: &mut u64,
) {
    match channel {
        "realtime" => {
            let Some(session_id) = session_id else {
                let _ = send_ws_value(
                    socket,
                    seq,
                    serde_json::json!({"type": "error", "message": "session_id is required", "channel": "realtime"}),
                )
                .await;
                return;
            };
            if let Some(handle) = realtime_subs.remove(&session_id) {
                handle.close();
            }
        }
        "app_events" => {
            if let Some(handle) = app_events_sub.take() {
                handle.close();
            }
        }
        "system_monitor" => {
            if let Some(handle) = system_monitor_sub.take() {
                handle.close();
            }
        }
        "server_logs" => {
            if let Some(handle) = server_logs_sub.take() {
                handle.close();
            }
        }
        "sql_queries" => {
            if let Some(handle) = sql_queries_sub.take() {
                handle.close();
            }
        }
        _ => {
            let _ = send_ws_value(
                socket,
                seq,
                serde_json::json!({"type": "error", "message": "Unknown channel", "channel": channel}),
            )
            .await;
        }
    }
}
