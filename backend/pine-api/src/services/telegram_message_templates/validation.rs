use serde_json::Value;

use crate::delivery::DeliveryButton;
use crate::error::ApiError;

use super::constants::{MAX_BUTTONS, MAX_TEMPLATE_BODY_CHARS};
use super::types::TelegramMessageTemplateButton;

pub(super) fn normalize_body(value: &str) -> Result<String, ApiError> {
    let body = normalize_required("body", value)?;
    if body.chars().count() > MAX_TEMPLATE_BODY_CHARS {
        return Err(ApiError::invalid_request(format!(
            "Telegram template body cannot be longer than {MAX_TEMPLATE_BODY_CHARS} characters."
        )));
    }
    Ok(body)
}

pub(super) fn normalize_buttons(
    buttons: Vec<TelegramMessageTemplateButton>,
) -> Result<Vec<TelegramMessageTemplateButton>, ApiError> {
    if buttons.len() > MAX_BUTTONS {
        return Err(ApiError::invalid_request(format!(
            "Telegram templates can have at most {MAX_BUTTONS} buttons."
        )));
    }

    buttons
        .into_iter()
        .map(|button| {
            let label = normalize_required("button.label", &button.label)?;
            let url = normalize_required("button.url", &button.url)?;
            if !is_absolute_url(&url) {
                return Err(ApiError::invalid_request(
                    "Telegram template button URLs must be absolute.".to_string(),
                ));
            }
            Ok(TelegramMessageTemplateButton { label, url })
        })
        .collect()
}

pub(super) fn validate_template_kind(value: &str) -> Result<(), ApiError> {
    match value {
        "signal_card" | "bot_status" | "optimizer" | "manual_test" => Ok(()),
        _ => Err(ApiError::invalid_request(format!(
            "Unsupported Telegram template kind: {value}"
        ))),
    }
}

pub(super) fn validate_parse_mode(value: &str) -> Result<(), ApiError> {
    match value {
        "plain" | "markdown" | "html" => Ok(()),
        _ => Err(ApiError::invalid_request(format!(
            "Unsupported Telegram parse mode: {value}"
        ))),
    }
}

pub(super) fn telegram_parse_mode(value: &str) -> Option<&'static str> {
    match value {
        "html" => Some("html"),
        "markdown" => Some("markdown"),
        _ => None,
    }
}

pub(super) fn validate_settings(value: &Value) -> Result<(), ApiError> {
    if value.is_object() {
        Ok(())
    } else {
        Err(ApiError::invalid_request(
            "Telegram template settings must be a JSON object.".to_string(),
        ))
    }
}

pub(super) fn normalize_required(field: &str, value: &str) -> Result<String, ApiError> {
    optional_trim(Some(value))
        .ok_or_else(|| ApiError::invalid_request(format!("{field} cannot be empty.")))
}

pub(super) fn optional_trim(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

pub(super) fn is_absolute_url(value: &str) -> bool {
    value.starts_with("https://") || value.starts_with("http://")
}

impl From<TelegramMessageTemplateButton> for DeliveryButton {
    fn from(value: TelegramMessageTemplateButton) -> Self {
        Self::url(value.label, value.url)
    }
}
