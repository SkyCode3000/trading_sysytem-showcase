use super::*;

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
    pub(super) async fn send_telegram_message(
        &self,
        bot_token: Option<&str>,
        chat_id: &str,
        text: &str,
    ) -> Result<(), String> {
        let Some(bot_token) = bot_token else {
            return Err("Telegram bot token is not configured.".to_string());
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
            .map_err(|err| err.to_string())?;

        let status = response.status();
        let body: TelegramResponse = response.json().await.map_err(|err| err.to_string())?;
        if !status.is_success() || !body.ok {
            return Err(body
                .description
                .unwrap_or_else(|| "Telegram API request failed.".to_string()));
        }
        Ok(())
    }
}
