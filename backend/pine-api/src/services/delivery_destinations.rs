use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::error::ErrorKind;
use uuid::Uuid;

use crate::error::ApiError;
use crate::notification_types::NotificationPreferences;
use crate::repositories::delivery_destination_repo::{
    CreateDeliveryDestinationParams, DeliveryDestinationRecord, DeliveryDestinationRepository,
    UpdateDeliveryDestinationParams,
};
use crate::state::AppState;

#[derive(Debug, Deserialize, Default)]
pub struct DeliveryDestinationsQuery {
    pub channel: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateDeliveryDestinationRequest {
    pub channel: Option<String>,
    pub destination_type: String,
    pub destination_ref: String,
    pub label: Option<String>,
    pub is_enabled: Option<bool>,
    pub is_default: Option<bool>,
    pub severity_min: Option<String>,
    pub quiet_hours: Option<Value>,
    pub mode: Option<String>,
    pub settings: Option<Value>,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateDeliveryDestinationRequest {
    pub destination_type: Option<String>,
    pub destination_ref: Option<String>,
    pub label: Option<String>,
    pub is_enabled: Option<bool>,
    pub is_default: Option<bool>,
    pub severity_min: Option<String>,
    pub quiet_hours: Option<Value>,
    pub mode: Option<String>,
    pub settings: Option<Value>,
}

#[derive(Debug, Serialize)]
pub struct DeliveryDestinationsResponse {
    pub destinations: Vec<DeliveryDestinationResponse>,
}

#[derive(Debug, Serialize)]
pub struct DeliveryDestinationResponse {
    pub id: String,
    pub channel: String,
    pub destination_type: String,
    pub destination_ref: String,
    pub label: String,
    pub is_enabled: bool,
    pub is_default: bool,
    pub severity_min: String,
    pub quiet_hours: Value,
    pub mode: String,
    pub settings: Value,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct DeliveryDestinationMutationResponse {
    pub destination: DeliveryDestinationResponse,
}

#[derive(Debug, Clone)]
pub struct ResolvedDeliveryDestination {
    pub id: Option<Uuid>,
    pub destination_type: String,
    pub destination_ref: String,
    pub label: String,
    pub is_legacy: bool,
}

pub async fn list(
    state: &AppState,
    user_id: Uuid,
    query: DeliveryDestinationsQuery,
) -> Result<DeliveryDestinationsResponse, ApiError> {
    let channel = optional_trim(query.channel.as_deref());
    if let Some(channel) = channel.as_deref() {
        validate_channel(channel)?;
    }

    let repo = repo(state);
    let destinations = repo
        .list_for_user(user_id, channel.as_deref())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(DeliveryDestinationsResponse {
        destinations: destinations.into_iter().map(destination_response).collect(),
    })
}

pub async fn create(
    state: &AppState,
    user_id: Uuid,
    req: CreateDeliveryDestinationRequest,
) -> Result<DeliveryDestinationMutationResponse, ApiError> {
    let channel = optional_trim(req.channel.as_deref()).unwrap_or_else(|| "telegram".to_string());
    let destination_type = normalize_required("destination_type", &req.destination_type)?;
    let destination_ref = normalize_required("destination_ref", &req.destination_ref)?;
    let severity_min =
        optional_trim(req.severity_min.as_deref()).unwrap_or_else(|| "info".to_string());
    let mode = optional_trim(req.mode.as_deref()).unwrap_or_else(|| "live".to_string());
    let quiet_hours = req.quiet_hours.unwrap_or_else(|| json!({}));
    let settings = req.settings.unwrap_or_else(|| json!({}));
    let label = optional_trim(req.label.as_deref())
        .unwrap_or_else(|| default_label(&destination_type, &destination_ref));

    validate_destination(&channel, &destination_type, &severity_min, &mode)?;

    let destination = repo(state)
        .create(CreateDeliveryDestinationParams {
            user_id,
            channel: &channel,
            destination_type: &destination_type,
            destination_ref: &destination_ref,
            label: &label,
            is_enabled: req.is_enabled.unwrap_or(true),
            is_default: req.is_default.unwrap_or(false),
            severity_min: &severity_min,
            quiet_hours: &quiet_hours,
            mode: &mode,
            settings: &settings,
        })
        .await
        .map_err(map_write_error)?;

    Ok(DeliveryDestinationMutationResponse {
        destination: destination_response(destination),
    })
}

pub async fn update(
    state: &AppState,
    user_id: Uuid,
    destination_id: Uuid,
    req: UpdateDeliveryDestinationRequest,
) -> Result<DeliveryDestinationMutationResponse, ApiError> {
    let destination_type = req
        .destination_type
        .as_deref()
        .map(|value| normalize_required("destination_type", value))
        .transpose()?;
    let destination_ref = req
        .destination_ref
        .as_deref()
        .map(|value| normalize_required("destination_ref", value))
        .transpose()?;
    let label = req
        .label
        .as_deref()
        .map(|value| normalize_required("label", value))
        .transpose()?;
    let severity_min = req
        .severity_min
        .as_deref()
        .map(|value| normalize_required("severity_min", value))
        .transpose()?;
    let mode = req
        .mode
        .as_deref()
        .map(|value| normalize_required("mode", value))
        .transpose()?;

    if let Some(value) = destination_type.as_deref() {
        validate_destination_type(value)?;
    }
    if let Some(value) = severity_min.as_deref() {
        validate_severity(value)?;
    }
    if let Some(value) = mode.as_deref() {
        validate_mode(value)?;
    }

    let destination = repo(state)
        .update(
            user_id,
            destination_id,
            UpdateDeliveryDestinationParams {
                destination_type,
                destination_ref,
                label,
                is_enabled: req.is_enabled,
                is_default: req.is_default,
                severity_min,
                quiet_hours: req.quiet_hours,
                mode,
                settings: req.settings,
            },
        )
        .await
        .map_err(map_write_error)?
        .ok_or_else(|| ApiError::not_found("Delivery destination not found"))?;

    Ok(DeliveryDestinationMutationResponse {
        destination: destination_response(destination),
    })
}

pub async fn delete(state: &AppState, user_id: Uuid, destination_id: Uuid) -> Result<(), ApiError> {
    let deleted = repo(state)
        .delete_for_user(user_id, destination_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if !deleted {
        return Err(ApiError::not_found("Delivery destination not found"));
    }
    Ok(())
}

pub async fn active_telegram_destinations_for_event(
    state: &AppState,
    user_id: Uuid,
    preferences: &NotificationPreferences,
    severity: &str,
) -> Result<Vec<ResolvedDeliveryDestination>, ApiError> {
    if !preferences.telegram_enabled {
        return Ok(Vec::new());
    }

    let repo = repo(state);
    let destinations = repo
        .list_for_user(user_id, Some("telegram"))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let has_profiles = !destinations.is_empty();
    let active = destinations
        .into_iter()
        .filter(|destination| destination.is_enabled)
        .filter(|destination| destination.mode != "muted")
        .filter(|destination| severity_allows(&destination.severity_min, severity))
        .map(resolved_destination)
        .collect::<Vec<_>>();

    if !active.is_empty() || has_profiles {
        return Ok(active);
    }

    Ok(preferences
        .telegram_chat_id
        .as_deref()
        .filter(|chat_id| !chat_id.trim().is_empty())
        .filter(|_| severity_allows("info", severity))
        .map(|chat_id| {
            vec![ResolvedDeliveryDestination {
                id: None,
                destination_type: "owner_chat".to_string(),
                destination_ref: chat_id.trim().to_string(),
                label: "Legacy Telegram chat".to_string(),
                is_legacy: true,
            }]
        })
        .unwrap_or_default())
}

fn repo(state: &AppState) -> DeliveryDestinationRepository {
    DeliveryDestinationRepository::new(state.db().pool().clone())
}

fn destination_response(record: DeliveryDestinationRecord) -> DeliveryDestinationResponse {
    DeliveryDestinationResponse {
        id: record.id.to_string(),
        channel: record.channel,
        destination_type: record.destination_type,
        destination_ref: record.destination_ref,
        label: record.label,
        is_enabled: record.is_enabled,
        is_default: record.is_default,
        severity_min: record.severity_min,
        quiet_hours: record.quiet_hours,
        mode: record.mode,
        settings: record.settings,
        created_at: record.created_at.timestamp_millis(),
        updated_at: record.updated_at.timestamp_millis(),
    }
}

fn resolved_destination(record: DeliveryDestinationRecord) -> ResolvedDeliveryDestination {
    ResolvedDeliveryDestination {
        id: Some(record.id),
        destination_type: record.destination_type,
        destination_ref: record.destination_ref,
        label: record.label,
        is_legacy: record
            .settings
            .get("legacy")
            .and_then(Value::as_bool)
            .unwrap_or(false),
    }
}

fn normalize_required(field: &str, value: &str) -> Result<String, ApiError> {
    optional_trim(Some(value))
        .ok_or_else(|| ApiError::invalid_request(format!("{field} cannot be empty.")))
}

fn optional_trim(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

fn default_label(destination_type: &str, destination_ref: &str) -> String {
    let prefix = match destination_type {
        "owner_chat" => "Owner chat",
        "private_group" => "Private group",
        "channel" => "Channel",
        "vip_room" => "VIP room",
        "sandbox" => "Sandbox",
        "webhook" => "Webhook",
        _ => "Destination",
    };
    format!("{prefix}: {destination_ref}")
}

fn validate_destination(
    channel: &str,
    destination_type: &str,
    severity_min: &str,
    mode: &str,
) -> Result<(), ApiError> {
    validate_channel(channel)?;
    validate_destination_type(destination_type)?;
    validate_severity(severity_min)?;
    validate_mode(mode)
}

fn validate_channel(value: &str) -> Result<(), ApiError> {
    match value {
        "telegram" | "webhook" | "email" | "discord" | "slack" => Ok(()),
        _ => Err(ApiError::invalid_request(format!(
            "Unsupported delivery channel: {value}"
        ))),
    }
}

fn validate_destination_type(value: &str) -> Result<(), ApiError> {
    match value {
        "owner_chat" | "private_group" | "channel" | "vip_room" | "sandbox" | "webhook" => Ok(()),
        _ => Err(ApiError::invalid_request(format!(
            "Unsupported destination type: {value}"
        ))),
    }
}

fn validate_severity(value: &str) -> Result<(), ApiError> {
    severity_rank(value)
        .map(|_| ())
        .ok_or_else(|| ApiError::invalid_request(format!("Unsupported severity_min: {value}")))
}

fn validate_mode(value: &str) -> Result<(), ApiError> {
    match value {
        "live" | "paper" | "test" | "muted" => Ok(()),
        _ => Err(ApiError::invalid_request(format!(
            "Unsupported destination mode: {value}"
        ))),
    }
}

fn severity_allows(destination_min: &str, event_severity: &str) -> bool {
    let destination_rank = severity_rank(destination_min).unwrap_or(1);
    let event_rank = severity_rank(event_severity).unwrap_or(1);
    event_rank >= destination_rank
}

fn severity_rank(value: &str) -> Option<i32> {
    match value {
        "debug" => Some(0),
        "info" | "success" => Some(1),
        "warning" => Some(2),
        "error" => Some(3),
        "critical" => Some(4),
        _ => None,
    }
}

fn map_write_error(error: sqlx::Error) -> ApiError {
    match &error {
        sqlx::Error::Database(db_error) => match db_error.kind() {
            ErrorKind::UniqueViolation => {
                ApiError::conflict("Delivery destination already exists.")
            }
            ErrorKind::CheckViolation => {
                ApiError::invalid_request("Delivery destination contains unsupported values.")
            }
            _ => ApiError::internal(error.to_string()),
        },
        _ => ApiError::internal(error.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn severity_filter_allows_equal_or_more_urgent_events() {
        assert!(severity_allows("warning", "warning"));
        assert!(severity_allows("warning", "error"));
        assert!(!severity_allows("error", "warning"));
        assert!(severity_allows("info", "success"));
    }

    #[test]
    fn default_label_uses_destination_type() {
        assert_eq!(
            default_label("sandbox", "-100123"),
            "Sandbox: -100123".to_string()
        );
    }

    #[test]
    fn validation_rejects_unsupported_mode() {
        assert!(validate_mode("live").is_ok());
        assert!(validate_mode("loud").is_err());
    }
}
