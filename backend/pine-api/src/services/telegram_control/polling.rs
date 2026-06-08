use std::collections::{HashMap, HashSet};
use std::time::Duration;

use reqwest::Client;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tokio::time::sleep;
use tracing::{info, warn};

use crate::notification_types::parse_notification_preferences;
use crate::repositories::user_repo::UserProfileRecord;
use crate::services::query::optional_trimmed_owned;
use crate::services::telegram::try_complete_bot_link_from_control_update;
use crate::state::AppState;
use crate::telegram_settings::{effective_bot_source, normalize_bot_mode, parse_telegram_settings};

use super::settings::parse_telegram_control_settings;
use super::types::TelegramControlUpdate;

const POLLING_HTTP_TIMEOUT_EXTRA_SECONDS: u64 = 10;

pub fn start_telegram_control_polling(state: AppState) {
    tokio::spawn(async move {
        let config = state.telegram_config().clone();
        let client = Client::builder()
            .timeout(Duration::from_secs(
                config.control_polling_timeout_seconds + POLLING_HTTP_TIMEOUT_EXTRA_SECONDS,
            ))
            .build()
            .unwrap_or_else(|_| Client::new());
        let interval = Duration::from_millis(config.control_polling_interval_ms);
        let mut offsets: HashMap<String, i64> = HashMap::new();

        info!(
            interval_ms = config.control_polling_interval_ms,
            timeout_seconds = config.control_polling_timeout_seconds,
            limit = config.control_polling_limit,
            "Telegram Control polling worker started"
        );

        loop {
            if let Err(error) = poll_once(&state, &client, &mut offsets).await {
                warn!("Telegram Control polling pass failed: {error}");
            }
            sleep(interval).await;
        }
    });
}

async fn poll_once(
    state: &AppState,
    client: &Client,
    offsets: &mut HashMap<String, i64>,
) -> Result<(), String> {
    let tokens = polling_tokens(state).await?;
    for (key, token) in tokens {
        let offset = offsets.get(&key).copied();
        let updates = get_updates(state, client, &token, offset).await?;
        for mut update in updates {
            update.bot_token_override = Some(token.clone());
            let next_offset = update.update_id.saturating_add(1);
            offsets
                .entry(key.clone())
                .and_modify(|value| *value = (*value).max(next_offset))
                .or_insert(next_offset);
            match try_complete_bot_link_from_control_update(state, &update, Some(&token)).await {
                Ok(true) => continue,
                Ok(false) => {}
                Err(error) => {
                    warn!(error = ?error, "Telegram bot link auto-complete failed");
                }
            }
            if let Err(error) = state.telegram_control_webhook_queue().try_enqueue(update) {
                warn!("Telegram Control polling queue enqueue failed: {error}");
            }
        }
    }
    Ok(())
}

async fn polling_tokens(state: &AppState) -> Result<Vec<(String, String)>, String> {
    let profiles = state
        .user_repo()
        .list_profiles_for_telegram_polling()
        .await
        .map_err(|error| error.to_string())?;
    let mut seen = HashSet::new();
    let mut tokens = Vec::new();
    let workspace_token = state.notification_service().telegram_default_bot_token();

    if let Some(token) = workspace_token.as_deref() {
        push_polling_token(&mut tokens, &mut seen, token);
    }

    for profile in profiles {
        let ready_for_control = profile_ready_for_polling(&profile);
        let telegram = parse_telegram_settings(&profile.settings);
        let preferences = parse_notification_preferences(&profile.settings);
        let personal_token = telegram
            .bot_token
            .and_then(|value| optional_trimmed_owned(Some(&value)));
        let source = effective_bot_source(
            normalize_bot_mode(telegram.bot_mode.as_deref()).as_str(),
            personal_token.is_some(),
            workspace_token.is_some(),
        );
        if source == "personal_bot" && (ready_for_control || preferences.telegram_chat_id.is_none())
        {
            if let Some(token) = personal_token.as_deref() {
                push_polling_token(&mut tokens, &mut seen, token);
            }
        }
    }

    Ok(tokens)
}

fn push_polling_token(tokens: &mut Vec<(String, String)>, seen: &mut HashSet<String>, token: &str) {
    let key = token_key(token);
    if seen.insert(key.clone()) {
        tokens.push((key, token.to_string()));
    }
}

fn profile_ready_for_polling(profile: &UserProfileRecord) -> bool {
    let preferences = parse_notification_preferences(&profile.settings);
    let control = parse_telegram_control_settings(&profile.settings);
    preferences.telegram_enabled && preferences.telegram_chat_id.is_some() && control.enabled
}

async fn get_updates(
    state: &AppState,
    client: &Client,
    bot_token: &str,
    offset: Option<i64>,
) -> Result<Vec<TelegramControlUpdate>, String> {
    let config = state.telegram_config();
    let url = format!(
        "{}/bot{}/getUpdates",
        config.api_base_url.trim_end_matches('/'),
        bot_token
    );
    let mut payload = json!({
        "limit": config.control_polling_limit,
        "timeout": config.control_polling_timeout_seconds,
        "allowed_updates": ["message", "callback_query"],
    });
    if let Some(offset) = offset {
        payload["offset"] = json!(offset);
    }

    let body: Value = client
        .post(url)
        .json(&payload)
        .send()
        .await
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())?;

    let ok = body.get("ok").and_then(Value::as_bool).unwrap_or(false);
    if !ok {
        return Err(body
            .get("description")
            .and_then(Value::as_str)
            .unwrap_or("Telegram getUpdates failed")
            .to_string());
    }

    Ok(parse_control_updates(&body))
}

fn parse_control_updates(body: &Value) -> Vec<TelegramControlUpdate> {
    body.get("result")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| serde_json::from_value(item.clone()).ok())
                .collect::<Vec<_>>()
        })
        .unwrap_or_default()
}

fn token_key(token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(token.as_bytes());
    hex::encode(hasher.finalize())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_text_and_voice_updates_for_control() {
        let body = json!({
            "ok": true,
            "result": [
                {
                    "update_id": 1,
                    "message": {
                        "message_id": 2,
                        "chat": {"id": 42, "type": "private"},
                        "text": "/help"
                    }
                },
                {
                    "update_id": 3,
                    "message": {
                        "message_id": 4,
                        "chat": {"id": "42", "type": "private"},
                        "voice": {"file_id": "file-1", "duration": 1}
                    }
                }
            ]
        });

        let updates = parse_control_updates(&body);

        assert_eq!(updates.len(), 2);
        assert_eq!(updates[0].update_id, 1);
        assert_eq!(
            updates[0]
                .message
                .as_ref()
                .and_then(|message| message.text.as_deref()),
            Some("/help")
        );
        assert_eq!(
            updates[1]
                .message
                .as_ref()
                .and_then(|message| message.voice.as_ref())
                .map(|voice| voice.file_id.as_str()),
            Some("file-1")
        );
    }

    #[test]
    fn token_key_does_not_expose_token_body() {
        let key = token_key("123456:secret");

        assert_eq!(key.len(), 64);
        assert!(!key.contains("secret"));
    }
}
