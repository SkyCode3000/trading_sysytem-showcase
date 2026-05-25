use super::*;

impl NotificationService {
    pub(super) async fn build_bot_draft(
        &self,
        state: &AppState,
        preferences: &NotificationPreferences,
        bot_id: &str,
        status: &str,
        stats: &Value,
    ) -> Option<NotificationDraft> {
        if !preferences.bot_status_enabled {
            return None;
        }

        let label = if let Ok(parsed) = Uuid::parse_str(bot_id) {
            let repo = BotRepository::new(state.db().pool().clone());
            match repo.get(parsed).await.ok().flatten() {
                Some(bot) => format!("{} {}", bot.symbol, bot.timeframe),
                None => format!("Bot {bot_id}"),
            }
        } else {
            format!("Bot {bot_id}")
        };

        let trades = stats
            .get("trades")
            .and_then(Value::as_u64)
            .unwrap_or_default();
        let net_pnl = stats
            .get("net_pnl")
            .and_then(Value::as_f64)
            .unwrap_or_default();

        match status {
            "running" => {
                if !preferences.bot_running_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "bot_status",
                    routing_kind: "bot_lifecycle",
                    severity: "info",
                    title: format!("Bot started: {label}"),
                    message: "Bot loop is active and monitoring the market.".to_string(),
                    source_kind: Some("bot".to_string()),
                    source_id: Some(bot_id.to_string()),
                    dedupe_key: None,
                    payload: json!({
                        "status": status,
                        "bot_id": bot_id,
                        "label": label,
                        "stats": stats,
                    }),
                })
            }
            "stopped" => {
                if !preferences.bot_stopped_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "bot_status",
                    routing_kind: "bot_lifecycle",
                    severity: "warning",
                    title: format!("Bot stopped: {label}"),
                    message: format!("Trades: {trades}. Net PnL: {net_pnl:.2}."),
                    source_kind: Some("bot".to_string()),
                    source_id: Some(bot_id.to_string()),
                    dedupe_key: None,
                    payload: json!({
                        "status": status,
                        "bot_id": bot_id,
                        "label": label,
                        "stats": stats,
                    }),
                })
            }
            "error" => {
                if !preferences.bot_error_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "bot_status",
                    routing_kind: "bot_error",
                    severity: "error",
                    title: format!("Bot error: {label}"),
                    message: "Bot switched to error state. Open bot logs to inspect the failure."
                        .to_string(),
                    source_kind: Some("bot".to_string()),
                    source_id: Some(bot_id.to_string()),
                    dedupe_key: None,
                    payload: json!({
                        "status": status,
                        "bot_id": bot_id,
                        "label": label,
                        "stats": stats,
                    }),
                })
            }
            _ => None,
        }
    }
}
