use std::sync::{Arc, RwLock};
use std::time::Instant;

use reqwest::Client;
use serde_json::{json, Value};

use crate::config::TelegramConfig;

const TELEGRAM_TIMEOUT_SECS: u64 = 10;

#[derive(Clone)]
pub(in crate::delivery) struct TelegramDeliveryClient {
    client: Client,
    config: TelegramConfig,
    default_bot_token_override: Arc<RwLock<Option<String>>>,
}

#[derive(Debug)]
pub(crate) struct TelegramSendOutcome {
    pub provider_status: Option<i32>,
    pub provider_response: Value,
    pub provider_message_id: Option<String>,
    pub latency_ms: i64,
}

#[derive(Debug)]
pub(crate) struct TelegramSendError {
    pub message: String,
    pub provider_status: Option<i32>,
    pub provider_response: Value,
    pub latency_ms: i64,
}

#[derive(Debug, Clone)]
pub(crate) struct TelegramBotProfile {
    pub id: i64,
    pub username: Option<String>,
    pub first_name: String,
    pub can_join_groups: Option<bool>,
    pub can_read_all_group_messages: Option<bool>,
    pub supports_inline_queries: Option<bool>,
}

#[derive(Debug, Clone)]
pub(crate) struct TelegramChatProfile {
    pub id: String,
    pub kind: String,
    pub title: Option<String>,
    pub username: Option<String>,
}

#[derive(Debug, Clone)]
pub(crate) struct TelegramBotUpdate {
    pub update_id: i64,
    pub chat: TelegramChatProfile,
    pub text: Option<String>,
}

#[derive(Debug, Clone)]
pub(crate) struct TelegramDownloadedFile {
    pub file_id: String,
    pub file_path: String,
    pub file_size: Option<u64>,
    pub bytes: Vec<u8>,
}

impl TelegramDeliveryClient {
    pub fn new(config: TelegramConfig) -> Self {
        let client = Client::builder()
            .timeout(std::time::Duration::from_secs(TELEGRAM_TIMEOUT_SECS))
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            client,
            config,
            default_bot_token_override: Arc::new(RwLock::new(None)),
        }
    }

    pub fn default_bot_available(&self) -> bool {
        self.default_bot_token()
            .map(|value| !value.trim().is_empty())
            .unwrap_or(false)
    }

    pub fn default_bot_token(&self) -> Option<String> {
        self.default_bot_token_override
            .read()
            .ok()
            .and_then(|guard| guard.clone())
            .or_else(|| self.config.bot_token.clone())
            .filter(|value| !value.trim().is_empty())
    }

    pub fn set_default_bot_token_override(&self, token: Option<String>) {
        if let Ok(mut guard) = self.default_bot_token_override.write() {
            *guard = token
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty());
        }
    }

    pub async fn send_message(
        &self,
        bot_token: Option<&str>,
        chat_id: &str,
        text: &str,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        self.send_message_with_markup(bot_token, chat_id, text, None, None)
            .await
    }

    pub async fn send_chat_action(
        &self,
        bot_token: Option<&str>,
        chat_id: &str,
        action: &str,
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
            "{}/bot{}/sendChatAction",
            self.config.api_base_url.trim_end_matches('/'),
            bot_token
        );
        let response = self
            .client
            .post(url)
            .json(&json!({
                "chat_id": chat_id,
                "action": action,
            }))
            .send()
            .await
            .map_err(|err| TelegramSendError {
                message: err.to_string(),
                provider_status: None,
                provider_response: Value::Null,
                latency_ms: started_at.elapsed().as_millis() as i64,
            })?;
        let provider_status = Some(response.status().as_u16() as i32);
        let body = self.parse_telegram_response(response, started_at).await?;
        Ok(TelegramSendOutcome {
            provider_status,
            provider_response: body,
            provider_message_id: None,
            latency_ms: started_at.elapsed().as_millis() as i64,
        })
    }

    pub async fn delete_message(
        &self,
        bot_token: Option<&str>,
        chat_id: &str,
        message_id: i64,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        let payload = json!({
            "chat_id": chat_id,
            "message_id": message_id,
        });
        self.call_json_outcome(bot_token, "deleteMessage", payload)
            .await
    }

    pub async fn answer_callback_query(
        &self,
        bot_token: Option<&str>,
        callback_query_id: &str,
        text: Option<&str>,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        let mut payload = json!({
            "callback_query_id": callback_query_id,
        });
        if let Some(text) = text.map(str::trim).filter(|value| !value.is_empty()) {
            payload["text"] = Value::String(text.to_string());
        }
        self.call_json_outcome(bot_token, "answerCallbackQuery", payload)
            .await
    }

    pub async fn send_message_with_markup(
        &self,
        bot_token: Option<&str>,
        chat_id: &str,
        text: &str,
        reply_markup: Option<&Value>,
        parse_mode: Option<&str>,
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
        let mut payload = json!({
            "chat_id": chat_id,
            "text": text,
            "disable_web_page_preview": true,
        });
        if let Some(reply_markup) = reply_markup {
            payload["reply_markup"] = reply_markup.clone();
        }
        if let Some(parse_mode) = telegram_parse_mode(parse_mode) {
            payload["parse_mode"] = Value::String(parse_mode.to_string());
        }
        let response = self
            .client
            .post(url)
            .json(&payload)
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
            provider_message_id: telegram_message_id(&body),
            provider_response: body,
            latency_ms,
        })
    }

    pub async fn send_photo_bytes(
        &self,
        bot_token: Option<&str>,
        chat_id: &str,
        photo_bytes: Vec<u8>,
        filename: &str,
        caption: &str,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        self.send_photo_bytes_with_markup(
            bot_token,
            chat_id,
            photo_bytes,
            filename,
            caption,
            None,
            None,
        )
        .await
    }

    pub async fn send_photo_bytes_with_markup(
        &self,
        bot_token: Option<&str>,
        chat_id: &str,
        photo_bytes: Vec<u8>,
        filename: &str,
        caption: &str,
        reply_markup: Option<&Value>,
        parse_mode: Option<&str>,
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
            "{}/bot{}/sendPhoto",
            self.config.api_base_url.trim_end_matches('/'),
            bot_token
        );
        let photo_part =
            reqwest::multipart::Part::bytes(photo_bytes).file_name(filename.to_string());
        let mut form = reqwest::multipart::Form::new()
            .text("chat_id", chat_id.to_string())
            .text("caption", caption.to_string())
            .part("photo", photo_part);
        if let Some(reply_markup) = reply_markup {
            form = form.text("reply_markup", reply_markup.to_string());
        }
        if let Some(parse_mode) = telegram_parse_mode(parse_mode) {
            form = form.text("parse_mode", parse_mode.to_string());
        }
        let response = self
            .client
            .post(url)
            .multipart(form)
            .send()
            .await
            .map_err(|err| TelegramSendError {
                message: err.to_string(),
                provider_status: None,
                provider_response: Value::Null,
                latency_ms: started_at.elapsed().as_millis() as i64,
            })?;

        let provider_status = Some(response.status().as_u16() as i32);
        let body = self.parse_telegram_response(response, started_at).await?;
        Ok(TelegramSendOutcome {
            provider_status,
            provider_message_id: telegram_message_id(&body),
            provider_response: body,
            latency_ms: started_at.elapsed().as_millis() as i64,
        })
    }

    pub async fn edit_message_text_with_markup(
        &self,
        bot_token: Option<&str>,
        chat_id: &str,
        message_id: i64,
        text: &str,
        reply_markup: Option<&Value>,
        parse_mode: Option<&str>,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        let mut payload = json!({
            "chat_id": chat_id,
            "message_id": message_id,
            "text": text,
            "disable_web_page_preview": true,
        });
        if let Some(reply_markup) = reply_markup {
            payload["reply_markup"] = reply_markup.clone();
        }
        if let Some(parse_mode) = telegram_parse_mode(parse_mode) {
            payload["parse_mode"] = Value::String(parse_mode.to_string());
        }
        let mut outcome = self
            .call_json_outcome(bot_token, "editMessageText", payload)
            .await?;
        if outcome.provider_message_id.is_none() {
            outcome.provider_message_id = Some(message_id.to_string());
        }
        Ok(outcome)
    }

    pub async fn edit_message_caption_with_markup(
        &self,
        bot_token: Option<&str>,
        chat_id: &str,
        message_id: i64,
        caption: &str,
        reply_markup: Option<&Value>,
        parse_mode: Option<&str>,
    ) -> Result<TelegramSendOutcome, TelegramSendError> {
        let mut payload = json!({
            "chat_id": chat_id,
            "message_id": message_id,
            "caption": caption,
        });
        if let Some(reply_markup) = reply_markup {
            payload["reply_markup"] = reply_markup.clone();
        }
        if let Some(parse_mode) = telegram_parse_mode(parse_mode) {
            payload["parse_mode"] = Value::String(parse_mode.to_string());
        }
        let mut outcome = self
            .call_json_outcome(bot_token, "editMessageCaption", payload)
            .await?;
        if outcome.provider_message_id.is_none() {
            outcome.provider_message_id = Some(message_id.to_string());
        }
        Ok(outcome)
    }

    pub async fn edit_message_photo_with_markup(
        &self,
        bot_token: Option<&str>,
        chat_id: &str,
        message_id: i64,
        photo_bytes: Vec<u8>,
        filename: &str,
        caption: &str,
        reply_markup: Option<&Value>,
        parse_mode: Option<&str>,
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
            "{}/bot{}/editMessageMedia",
            self.config.api_base_url.trim_end_matches('/'),
            bot_token
        );
        let mut media = json!({
            "type": "photo",
            "media": "attach://photo",
            "caption": caption,
        });
        if let Some(parse_mode) = telegram_parse_mode(parse_mode) {
            media["parse_mode"] = Value::String(parse_mode.to_string());
        }
        let photo_part =
            reqwest::multipart::Part::bytes(photo_bytes).file_name(filename.to_string());
        let mut form = reqwest::multipart::Form::new()
            .text("chat_id", chat_id.to_string())
            .text("message_id", message_id.to_string())
            .text("media", media.to_string())
            .part("photo", photo_part);
        if let Some(reply_markup) = reply_markup {
            form = form.text("reply_markup", reply_markup.to_string());
        }
        let response = self
            .client
            .post(url)
            .multipart(form)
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
            provider_message_id: telegram_message_id(&body)
                .or_else(|| Some(message_id.to_string())),
            provider_response: body,
            latency_ms,
        })
    }

    pub async fn get_me(
        &self,
        bot_token: Option<&str>,
    ) -> Result<TelegramBotProfile, TelegramSendError> {
        let body = self.call_json(bot_token, "getMe", json!({})).await?;
        let result = body.get("result").unwrap_or(&Value::Null);
        Ok(TelegramBotProfile {
            id: result.get("id").and_then(Value::as_i64).unwrap_or_default(),
            username: optional_string(result.get("username")),
            first_name: optional_string(result.get("first_name")).unwrap_or_default(),
            can_join_groups: result.get("can_join_groups").and_then(Value::as_bool),
            can_read_all_group_messages: result
                .get("can_read_all_group_messages")
                .and_then(Value::as_bool),
            supports_inline_queries: result
                .get("supports_inline_queries")
                .and_then(Value::as_bool),
        })
    }

    pub async fn get_chat(
        &self,
        bot_token: Option<&str>,
        chat_id: &str,
    ) -> Result<TelegramChatProfile, TelegramSendError> {
        let body = self
            .call_json(bot_token, "getChat", json!({ "chat_id": chat_id }))
            .await?;
        let result = body.get("result").unwrap_or(&Value::Null);
        Ok(TelegramChatProfile {
            id: result
                .get("id")
                .map(compact_json_value)
                .unwrap_or_else(|| chat_id.to_string()),
            kind: optional_string(result.get("type")).unwrap_or_else(|| "unknown".to_string()),
            title: optional_string(result.get("title")),
            username: optional_string(result.get("username")),
        })
    }

    pub async fn get_updates(
        &self,
        bot_token: Option<&str>,
    ) -> Result<Vec<TelegramBotUpdate>, TelegramSendError> {
        let body = self
            .call_json(
                bot_token,
                "getUpdates",
                json!({
                    "limit": 50,
                    "timeout": 0,
                    "allowed_updates": ["message"],
                }),
            )
            .await?;
        let updates = body
            .get("result")
            .and_then(Value::as_array)
            .map(|items| {
                items
                    .iter()
                    .filter_map(parse_bot_update)
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        Ok(updates)
    }

    pub async fn download_file(
        &self,
        bot_token: Option<&str>,
        file_id: &str,
    ) -> Result<TelegramDownloadedFile, TelegramSendError> {
        let body = self
            .call_json(bot_token, "getFile", json!({ "file_id": file_id }))
            .await?;
        let result = body.get("result").unwrap_or(&Value::Null);
        let file_path =
            optional_string(result.get("file_path")).ok_or_else(|| TelegramSendError {
                message: "Telegram getFile response did not include file_path.".to_string(),
                provider_status: None,
                provider_response: body.clone(),
                latency_ms: 0,
            })?;
        let file_size = result.get("file_size").and_then(Value::as_u64);
        let bytes = self
            .download_file_path(bot_token, &file_path)
            .await
            .map_err(|mut error| {
                if error.provider_response.is_null() {
                    error.provider_response = json!({
                        "file_id": file_id,
                        "file_path": file_path,
                    });
                }
                error
            })?;

        Ok(TelegramDownloadedFile {
            file_id: file_id.to_string(),
            file_path,
            file_size,
            bytes,
        })
    }

    async fn call_json(
        &self,
        bot_token: Option<&str>,
        method: &str,
        payload: Value,
    ) -> Result<Value, TelegramSendError> {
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
            "{}/bot{}/{}",
            self.config.api_base_url.trim_end_matches('/'),
            bot_token,
            method
        );
        let response = self
            .client
            .post(url)
            .json(&payload)
            .send()
            .await
            .map_err(|err| TelegramSendError {
                message: err.to_string(),
                provider_status: None,
                provider_response: Value::Null,
                latency_ms: started_at.elapsed().as_millis() as i64,
            })?;

        self.parse_telegram_response(response, started_at).await
    }

    async fn call_json_outcome(
        &self,
        bot_token: Option<&str>,
        method: &str,
        payload: Value,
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
            "{}/bot{}/{}",
            self.config.api_base_url.trim_end_matches('/'),
            bot_token,
            method
        );
        let response = self
            .client
            .post(url)
            .json(&payload)
            .send()
            .await
            .map_err(|err| TelegramSendError {
                message: err.to_string(),
                provider_status: None,
                provider_response: Value::Null,
                latency_ms: started_at.elapsed().as_millis() as i64,
            })?;

        let provider_status = Some(response.status().as_u16() as i32);
        let body = self.parse_telegram_response(response, started_at).await?;
        Ok(TelegramSendOutcome {
            provider_status,
            provider_message_id: telegram_message_id(&body),
            provider_response: body,
            latency_ms: started_at.elapsed().as_millis() as i64,
        })
    }

    async fn parse_telegram_response(
        &self,
        response: reqwest::Response,
        started_at: Instant,
    ) -> Result<Value, TelegramSendError> {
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
        Ok(body)
    }

    async fn download_file_path(
        &self,
        bot_token: Option<&str>,
        file_path: &str,
    ) -> Result<Vec<u8>, TelegramSendError> {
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
            "{}/file/bot{}/{}",
            self.config.api_base_url.trim_end_matches('/'),
            bot_token,
            file_path.trim_start_matches('/')
        );
        let response = self
            .client
            .get(url)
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
        if !status.is_success() {
            let body = response.text().await.unwrap_or_default();
            return Err(TelegramSendError {
                message: format!("Telegram file download failed: {body}"),
                provider_status,
                provider_response: json!({ "body": body }),
                latency_ms: started_at.elapsed().as_millis() as i64,
            });
        }
        response
            .bytes()
            .await
            .map(|bytes| bytes.to_vec())
            .map_err(|err| TelegramSendError {
                message: err.to_string(),
                provider_status,
                provider_response: Value::Null,
                latency_ms: started_at.elapsed().as_millis() as i64,
            })
    }
}

fn compact_json_value(value: &Value) -> String {
    value
        .as_str()
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| value.to_string())
}

fn parse_bot_update(value: &Value) -> Option<TelegramBotUpdate> {
    let update_id = value.get("update_id").and_then(Value::as_i64)?;
    let message = value.get("message")?;
    let chat = message.get("chat")?;
    Some(TelegramBotUpdate {
        update_id,
        chat: TelegramChatProfile {
            id: chat.get("id").map(compact_json_value)?,
            kind: optional_string(chat.get("type")).unwrap_or_else(|| "unknown".to_string()),
            title: optional_string(chat.get("title")),
            username: optional_string(chat.get("username")),
        },
        text: optional_string(message.get("text")),
    })
}

fn telegram_parse_mode(value: Option<&str>) -> Option<&'static str> {
    match value.map(str::trim).map(str::to_ascii_lowercase).as_deref() {
        Some("html") => Some("HTML"),
        Some("markdown") => Some("Markdown"),
        _ => None,
    }
}

fn optional_string(value: Option<&Value>) -> Option<String> {
    value
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

pub(in crate::delivery) fn telegram_message_id(value: &Value) -> Option<String> {
    let result = value.get("result")?;
    result
        .get("message_id")
        .and_then(Value::as_i64)
        .map(|message_id| message_id.to_string())
        .or_else(|| {
            result
                .get("message_id")
                .and_then(Value::as_str)
                .map(str::to_string)
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn telegram_message_id_extracts_result_message_id() {
        assert_eq!(
            telegram_message_id(&json!({"ok": true, "result": {"message_id": 42}})),
            Some("42".to_string())
        );
    }
}
