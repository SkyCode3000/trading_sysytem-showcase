use std::time::Instant;

use reqwest::Client;
use serde_json::{json, Value};

use crate::config::TelegramConfig;

const TELEGRAM_TIMEOUT_SECS: u64 = 10;

#[derive(Clone)]
pub(in crate::delivery) struct TelegramDeliveryClient {
    client: Client,
    config: TelegramConfig,
}

#[derive(Debug)]
pub(in crate::delivery) struct TelegramSendOutcome {
    pub provider_status: Option<i32>,
    pub provider_response: Value,
    pub latency_ms: i64,
}

#[derive(Debug)]
pub(in crate::delivery) struct TelegramSendError {
    pub message: String,
    pub provider_status: Option<i32>,
    pub provider_response: Value,
    pub latency_ms: i64,
}

impl TelegramDeliveryClient {
    pub fn new(config: TelegramConfig) -> Self {
        let client = Client::builder()
            .timeout(std::time::Duration::from_secs(TELEGRAM_TIMEOUT_SECS))
            .build()
            .unwrap_or_else(|_| Client::new());
        Self { client, config }
    }

    pub fn default_bot_available(&self) -> bool {
        self.config
            .bot_token
            .as_ref()
            .map(|value| !value.trim().is_empty())
            .unwrap_or(false)
    }

    pub fn default_bot_token(&self) -> Option<String> {
        self.config.bot_token.clone()
    }

    pub async fn send_message(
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
            self.config.api_base_url.trim_end_matches('/'),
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
