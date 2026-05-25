use super::*;
use std::time::Instant;

#[derive(Debug)]
pub(super) struct TelegramSendOutcome {
    pub provider_status: Option<i32>,
    pub provider_response: Value,
    pub latency_ms: i64,
}

#[derive(Debug)]
pub(super) struct TelegramSendError {
    pub message: String,
    pub provider_status: Option<i32>,
    pub provider_response: Value,
    pub latency_ms: i64,
}

impl NotificationService {
    pub(super) fn resolve_telegram_bot_token(&self, settings: &Value) -> Option<String> {
        parse_telegram_settings(settings)
            .bot_token
            .or_else(|| self.telegram.bot_token.clone())
            .filter(|value| !value.trim().is_empty())
    }

    pub(super) async fn should_emit_bot_status(
        &self,
        user_id: Uuid,
        bot_id: &str,
        status: &str,
    ) -> bool {
        let key = format!("{user_id}:{bot_id}");
        let mut cache = self.bot_status_cache.lock().await;
        match cache.get(&key) {
            Some(previous) if previous == status => false,
            _ => {
                cache.insert(key, status.to_string());
                true
            }
        }
    }
    pub(super) async fn send_telegram_message_raw(
        &self,
        bot_token: Option<&str>,
        chat_id: &str,
        text: &str,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        let started_at = Instant::now();
        let Some(bot_token) = bot_token else {
            return Err(TelegramSendError {
                message: "Telegram bot token is not configured.".to_string(),
                provider_status: None,
                provider_response: Value::Null,
                latency_ms: 0,
            });
        };
        let url = format!(
            "{}/bot{}/sendMessage",
            self.telegram.api_base_url.trim_end_matches('/'),
            bot_token
        );
        let response = self
            .client
            .post(url)
            .json(&json!({
                "chat_id": chat_id,
                "text": text,
                "disable_web_page_preview": true,
            }))
            .send()
            .await
            .map_err(|err| TelegramSendError {
                message: err.to_string(),
                provider_status: None,
                provider_response: Value::Null,
                latency_ms: started_at.elapsed().as_millis() as i64,
            })?;

        let status = response.status();
        let provider_status = Some(status.as_u16() as i32);
        let body: Value = response.json().await.map_err(|err| TelegramSendError {
            message: err.to_string(),
            provider_status,
            provider_response: Value::Null,
            latency_ms: started_at.elapsed().as_millis() as i64,
        })?;
        let latency_ms = started_at.elapsed().as_millis() as i64;
        let ok = body.get("ok").and_then(Value::as_bool).unwrap_or(false);
        if !status.is_success() || !ok {
            let message = body
                .get("description")
                .and_then(Value::as_str)
                .unwrap_or("Telegram API request failed.")
                .to_string();
            return Err(TelegramSendError {
                message,
                provider_status,
                provider_response: body,
                latency_ms,
            });
        }
        Ok(TelegramSendOutcome {
            provider_status,
            provider_response: body,
            latency_ms,
        })
    }
}
