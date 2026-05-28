use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::error::ErrorKind;
use uuid::Uuid;

use crate::error::ApiError;
use crate::notification_types::{parse_notification_preferences, NotificationPreferences};
use crate::repositories::delivery_destination_repo::{
    DeliveryDestinationRecord, DeliveryDestinationRepository,
};
use crate::repositories::delivery_route_repo::{
    CreateDeliveryRouteParams, DeliveryRouteRecord, DeliveryRouteRepository,
    UpdateDeliveryRouteParams,
};
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;

const TELEGRAM: &str = "telegram";
const DEFAULT_DEDUPE_WINDOW_SECONDS: i32 = 300;

#[derive(Debug, Deserialize, Default)]
pub struct DeliveryRoutesQuery {
    pub channel: Option<String>,
    pub event_kind: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateDeliveryRouteRequest {
    pub channel: Option<String>,
    pub event_kind: String,
    pub destination_id: Option<Uuid>,
    pub label: Option<String>,
    pub is_enabled: Option<bool>,
    pub severity_min: Option<String>,
    pub dedupe_window_seconds: Option<i32>,
    pub group_key: Option<String>,
    pub settings: Option<Value>,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateDeliveryRouteRequest {
    pub destination_id: Option<Uuid>,
    pub label: Option<String>,
    pub is_enabled: Option<bool>,
    pub severity_min: Option<String>,
    pub dedupe_window_seconds: Option<i32>,
    pub group_key: Option<String>,
    pub settings: Option<Value>,
}

#[derive(Debug, Deserialize)]
pub struct DeliveryRoutePreviewRequest {
    pub channel: Option<String>,
    pub event_kind: String,
    pub severity: Option<String>,
    pub source_kind: Option<String>,
    pub source_id: Option<String>,
    pub dedupe_key: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct DeliveryRoutesResponse {
    pub routes: Vec<DeliveryRouteResponse>,
}

#[derive(Debug, Serialize)]
pub struct DeliveryRouteMutationResponse {
    pub route: DeliveryRouteResponse,
}

#[derive(Debug, Serialize)]
pub struct DeliveryRoutePreviewResponse {
    pub channel: String,
    pub event_kind: String,
    pub severity: String,
    pub matched_routes: Vec<DeliveryRouteResponse>,
    pub destinations: Vec<RoutedDeliveryDestinationResponse>,
    pub would_deliver: bool,
    pub fallback_used: bool,
}

#[derive(Debug, Serialize)]
pub struct DeliveryRouteResponse {
    pub id: String,
    pub channel: String,
    pub event_kind: String,
    pub destination_id: Option<String>,
    pub label: String,
    pub is_enabled: bool,
    pub severity_min: String,
    pub dedupe_window_seconds: i32,
    pub group_key: String,
    pub settings: Value,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct RoutedDeliveryDestinationResponse {
    pub destination_id: Option<String>,
    pub destination_type: String,
    pub destination_ref: String,
    pub label: String,
    pub route_id: Option<String>,
    pub route_label: String,
    pub is_legacy: bool,
    pub dedupe_window_seconds: i32,
    pub group_key: String,
}

#[derive(Debug, Clone)]
pub struct RoutedDeliveryDestination {
    pub destination_id: Option<Uuid>,
    pub destination_type: String,
    pub destination_ref: String,
    pub label: String,
    pub route_id: Option<Uuid>,
    pub route_label: String,
    pub is_legacy: bool,
    pub dedupe_window_seconds: i32,
    pub group_key: String,
}

pub async fn list(
    state: &AppState,
    user_id: Uuid,
    query: DeliveryRoutesQuery,
) -> Result<DeliveryRoutesResponse, ApiError> {
    let channel = optional_trim(query.channel.as_deref());
    let event_kind = optional_trim(query.event_kind.as_deref());
    if let Some(channel) = channel.as_deref() {
        validate_channel(channel)?;
    }
    if let Some(event_kind) = event_kind.as_deref() {
        validate_event_kind(event_kind)?;
    }

    let routes = route_repo(state)
        .list_for_user(user_id, channel.as_deref(), event_kind.as_deref())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(DeliveryRoutesResponse {
        routes: routes.into_iter().map(route_response).collect(),
    })
}

pub async fn create(
    state: &AppState,
    user_id: Uuid,
    req: CreateDeliveryRouteRequest,
) -> Result<DeliveryRouteMutationResponse, ApiError> {
    let channel = optional_trim(req.channel.as_deref()).unwrap_or_else(|| TELEGRAM.to_string());
    let event_kind = normalize_required("event_kind", &req.event_kind)?;
    let severity_min =
        optional_trim(req.severity_min.as_deref()).unwrap_or_else(|| "info".to_string());
    let group_key = optional_trim(req.group_key.as_deref()).unwrap_or_else(|| "source".to_string());
    let dedupe_window_seconds = req
        .dedupe_window_seconds
        .unwrap_or(DEFAULT_DEDUPE_WINDOW_SECONDS);
    let label = optional_trim(req.label.as_deref())
        .unwrap_or_else(|| default_route_label(&channel, &event_kind, req.destination_id));
    let settings = req.settings.unwrap_or_else(|| json!({}));

    validate_route(
        &channel,
        &event_kind,
        &severity_min,
        dedupe_window_seconds,
        &group_key,
    )?;
    validate_destination_owner(state, user_id, req.destination_id).await?;

    let route = route_repo(state)
        .create(CreateDeliveryRouteParams {
            user_id,
            channel: &channel,
            event_kind: &event_kind,
            destination_id: req.destination_id,
            label: &label,
            is_enabled: req.is_enabled.unwrap_or(true),
            severity_min: &severity_min,
            dedupe_window_seconds,
            group_key: &group_key,
            settings: &settings,
        })
        .await
        .map_err(map_write_error)?;

    Ok(DeliveryRouteMutationResponse {
        route: route_response(route),
    })
}

pub async fn update(
    state: &AppState,
    user_id: Uuid,
    route_id: Uuid,
    req: UpdateDeliveryRouteRequest,
) -> Result<DeliveryRouteMutationResponse, ApiError> {
    validate_destination_owner(state, user_id, req.destination_id).await?;
    let severity_min = req
        .severity_min
        .as_deref()
        .map(|value| normalize_required("severity_min", value))
        .transpose()?;
    let group_key = req
        .group_key
        .as_deref()
        .map(|value| normalize_required("group_key", value))
        .transpose()?;
    let label = req
        .label
        .as_deref()
        .map(|value| normalize_required("label", value))
        .transpose()?;

    if let Some(value) = severity_min.as_deref() {
        validate_severity(value)?;
    }
    if let Some(value) = group_key.as_deref() {
        validate_group_key(value)?;
    }
    if let Some(value) = req.dedupe_window_seconds {
        validate_dedupe_window(value)?;
    }

    let route = route_repo(state)
        .update(
            user_id,
            route_id,
            UpdateDeliveryRouteParams {
                destination_id: req.destination_id.map(Some),
                label,
                is_enabled: req.is_enabled,
                severity_min,
                dedupe_window_seconds: req.dedupe_window_seconds,
                group_key,
                settings: req.settings,
            },
        )
        .await
        .map_err(map_write_error)?
        .ok_or_else(|| ApiError::not_found("Delivery route not found"))?;

    Ok(DeliveryRouteMutationResponse {
        route: route_response(route),
    })
}

pub async fn delete(state: &AppState, user_id: Uuid, route_id: Uuid) -> Result<(), ApiError> {
    let deleted = route_repo(state)
        .delete_for_user(user_id, route_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if !deleted {
        return Err(ApiError::not_found("Delivery route not found"));
    }
    Ok(())
}

pub async fn preview(
    state: &AppState,
    user_id: Uuid,
    req: DeliveryRoutePreviewRequest,
) -> Result<DeliveryRoutePreviewResponse, ApiError> {
    let channel = optional_trim(req.channel.as_deref()).unwrap_or_else(|| TELEGRAM.to_string());
    let event_kind = normalize_required("event_kind", &req.event_kind)?;
    let severity = optional_trim(req.severity.as_deref()).unwrap_or_else(|| "info".to_string());
    validate_channel(&channel)?;
    validate_event_kind(&event_kind)?;
    validate_severity(&severity)?;

    let preferences = load_preferences(state, user_id).await?;
    let resolved = resolve_routes_for_event(
        state,
        user_id,
        &preferences,
        &channel,
        &event_kind,
        &severity,
    )
    .await?;
    let matched_routes = route_repo(state)
        .list_for_event(user_id, &channel, &event_kind)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .filter(|route| route.is_enabled)
        .filter(|route| severity_allows(&route.severity_min, &severity))
        .map(route_response)
        .collect::<Vec<_>>();
    let fallback_used = resolved
        .iter()
        .any(|destination| destination.route_id.is_none());

    Ok(DeliveryRoutePreviewResponse {
        channel,
        event_kind,
        severity,
        matched_routes,
        would_deliver: !resolved.is_empty(),
        destinations: resolved.into_iter().map(routed_response).collect(),
        fallback_used,
    })
}

pub async fn resolve_telegram_destinations_for_event(
    state: &AppState,
    user_id: Uuid,
    preferences: &NotificationPreferences,
    event_kind: &str,
    severity: &str,
) -> Result<Vec<RoutedDeliveryDestination>, ApiError> {
    resolve_routes_for_event(state, user_id, preferences, TELEGRAM, event_kind, severity).await
}

pub fn route_idempotency_key(
    event_kind: &str,
    source_kind: Option<&str>,
    source_id: Option<&str>,
    dedupe_key: Option<&str>,
    destination: &RoutedDeliveryDestination,
) -> Option<String> {
    route_idempotency_key_at(
        event_kind,
        source_kind,
        source_id,
        dedupe_key,
        destination,
        chrono::Utc::now().timestamp(),
    )
}

fn route_idempotency_key_at(
    event_kind: &str,
    source_kind: Option<&str>,
    source_id: Option<&str>,
    dedupe_key: Option<&str>,
    destination: &RoutedDeliveryDestination,
    now_seconds: i64,
) -> Option<String> {
    let group_value = match destination.group_key.as_str() {
        "dedupe_key" => dedupe_key.map(ToOwned::to_owned),
        "event_kind" => Some(event_kind.to_string()),
        _ => dedupe_key
            .map(ToOwned::to_owned)
            .or_else(|| match (source_kind, source_id) {
                (Some(kind), Some(id)) => Some(format!("{kind}:{id}")),
                _ => None,
            }),
    }?;
    let destination_key = destination
        .destination_id
        .map_or_else(|| "legacy".to_string(), |value| value.to_string());
    if destination.dedupe_window_seconds > 0 {
        let bucket = now_seconds / i64::from(destination.dedupe_window_seconds);
        Some(format!(
            "{event_kind}:{group_value}:{destination_key}:w{bucket}"
        ))
    } else {
        Some(format!("{event_kind}:{group_value}:{destination_key}"))
    }
}

async fn resolve_routes_for_event(
    state: &AppState,
    user_id: Uuid,
    preferences: &NotificationPreferences,
    channel: &str,
    event_kind: &str,
    severity: &str,
) -> Result<Vec<RoutedDeliveryDestination>, ApiError> {
    if channel == TELEGRAM && !preferences.telegram_enabled {
        return Ok(Vec::new());
    }

    let destination_repo = destination_repo(state);
    let destinations = destination_repo
        .list_for_user(user_id, Some(channel))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let active_destinations = destinations
        .iter()
        .filter(|destination| destination.is_enabled)
        .filter(|destination| destination.mode != "muted")
        .filter(|destination| severity_allows(&destination.severity_min, severity))
        .cloned()
        .collect::<Vec<_>>();
    let active_by_id = active_destinations
        .iter()
        .map(|destination| (destination.id, destination.clone()))
        .collect::<HashMap<_, _>>();
    let preference_dedupe_window = preferences.telegram_dedupe_window_seconds.clamp(0, 86_400);

    let routes = route_repo(state)
        .list_for_event(user_id, channel, event_kind)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if !routes.is_empty() {
        return Ok(resolve_explicit_routes(
            routes,
            &active_destinations,
            &active_by_id,
            severity,
        ));
    }

    if !active_destinations.is_empty() || !destinations.is_empty() {
        return Ok(active_destinations
            .into_iter()
            .map(|destination| {
                fallback_destination(
                    destination,
                    "default_destination_profile",
                    preference_dedupe_window,
                )
            })
            .collect());
    }

    if channel == TELEGRAM {
        return Ok(preferences
            .telegram_chat_id
            .as_deref()
            .filter(|chat_id| !chat_id.trim().is_empty())
            .filter(|_| severity_allows("info", severity))
            .map(|chat_id| {
                vec![RoutedDeliveryDestination {
                    destination_id: None,
                    destination_type: "owner_chat".to_string(),
                    destination_ref: chat_id.trim().to_string(),
                    label: "Legacy Telegram chat".to_string(),
                    route_id: None,
                    route_label: "legacy_notification_preferences".to_string(),
                    is_legacy: true,
                    dedupe_window_seconds: preference_dedupe_window,
                    group_key: "source".to_string(),
                }]
            })
            .unwrap_or_default());
    }

    Ok(Vec::new())
}

fn resolve_explicit_routes(
    routes: Vec<DeliveryRouteRecord>,
    active_destinations: &[DeliveryDestinationRecord],
    active_by_id: &HashMap<Uuid, DeliveryDestinationRecord>,
    severity: &str,
) -> Vec<RoutedDeliveryDestination> {
    let mut seen = HashSet::new();
    let mut resolved = Vec::new();
    for route in routes
        .into_iter()
        .filter(|route| route.is_enabled)
        .filter(|route| severity_allows(&route.severity_min, severity))
    {
        if let Some(destination_id) = route.destination_id {
            if let Some(destination) = active_by_id.get(&destination_id) {
                push_unique_route(&mut seen, &mut resolved, &route, destination.clone());
            }
        } else {
            for destination in active_destinations {
                push_unique_route(&mut seen, &mut resolved, &route, destination.clone());
            }
        }
    }
    resolved
}

fn push_unique_route(
    seen: &mut HashSet<Uuid>,
    resolved: &mut Vec<RoutedDeliveryDestination>,
    route: &DeliveryRouteRecord,
    destination: DeliveryDestinationRecord,
) {
    if !seen.insert(destination.id) {
        return;
    }
    resolved.push(RoutedDeliveryDestination {
        destination_id: Some(destination.id),
        destination_type: destination.destination_type,
        destination_ref: destination.destination_ref,
        label: destination.label,
        route_id: Some(route.id),
        route_label: route.label.clone(),
        is_legacy: destination
            .settings
            .get("legacy")
            .and_then(Value::as_bool)
            .unwrap_or(false),
        dedupe_window_seconds: route.dedupe_window_seconds,
        group_key: route.group_key.clone(),
    });
}

fn fallback_destination(
    destination: DeliveryDestinationRecord,
    route_label: &'static str,
    dedupe_window_seconds: i32,
) -> RoutedDeliveryDestination {
    RoutedDeliveryDestination {
        destination_id: Some(destination.id),
        destination_type: destination.destination_type,
        destination_ref: destination.destination_ref,
        label: destination.label,
        route_id: None,
        route_label: route_label.to_string(),
        is_legacy: destination
            .settings
            .get("legacy")
            .and_then(Value::as_bool)
            .unwrap_or(false),
        dedupe_window_seconds,
        group_key: "source".to_string(),
    }
}

fn route_response(record: DeliveryRouteRecord) -> DeliveryRouteResponse {
    DeliveryRouteResponse {
        id: record.id.to_string(),
        channel: record.channel,
        event_kind: record.event_kind,
        destination_id: record.destination_id.map(|value| value.to_string()),
        label: record.label,
        is_enabled: record.is_enabled,
        severity_min: record.severity_min,
        dedupe_window_seconds: record.dedupe_window_seconds,
        group_key: record.group_key,
        settings: record.settings,
        created_at: record.created_at.timestamp_millis(),
        updated_at: record.updated_at.timestamp_millis(),
    }
}

fn routed_response(destination: RoutedDeliveryDestination) -> RoutedDeliveryDestinationResponse {
    RoutedDeliveryDestinationResponse {
        destination_id: destination.destination_id.map(|value| value.to_string()),
        destination_type: destination.destination_type,
        destination_ref: destination.destination_ref,
        label: destination.label,
        route_id: destination.route_id.map(|value| value.to_string()),
        route_label: destination.route_label,
        is_legacy: destination.is_legacy,
        dedupe_window_seconds: destination.dedupe_window_seconds,
        group_key: destination.group_key,
    }
}

async fn load_preferences(
    state: &AppState,
    user_id: Uuid,
) -> Result<NotificationPreferences, ApiError> {
    let repo = UserRepository::new(state.db().pool().clone());
    let profile = repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;
    Ok(parse_notification_preferences(&profile.settings))
}

async fn validate_destination_owner(
    state: &AppState,
    user_id: Uuid,
    destination_id: Option<Uuid>,
) -> Result<(), ApiError> {
    let Some(destination_id) = destination_id else {
        return Ok(());
    };
    destination_repo(state)
        .get_for_user(user_id, destination_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::invalid_request("Delivery destination not found."))?;
    Ok(())
}

fn destination_repo(state: &AppState) -> DeliveryDestinationRepository {
    DeliveryDestinationRepository::new(state.db().pool().clone())
}

fn route_repo(state: &AppState) -> DeliveryRouteRepository {
    DeliveryRouteRepository::new(state.db().pool().clone())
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

fn default_route_label(channel: &str, event_kind: &str, destination_id: Option<Uuid>) -> String {
    match destination_id {
        Some(destination_id) => format!("{channel}:{event_kind}:{destination_id}"),
        None => format!("{channel}:{event_kind}:all"),
    }
}

fn validate_route(
    channel: &str,
    event_kind: &str,
    severity_min: &str,
    dedupe_window_seconds: i32,
    group_key: &str,
) -> Result<(), ApiError> {
    validate_channel(channel)?;
    validate_event_kind(event_kind)?;
    validate_severity(severity_min)?;
    validate_dedupe_window(dedupe_window_seconds)?;
    validate_group_key(group_key)
}

fn validate_channel(value: &str) -> Result<(), ApiError> {
    match value {
        "telegram" | "webhook" | "email" | "discord" | "slack" => Ok(()),
        _ => Err(ApiError::invalid_request(format!(
            "Unsupported delivery channel: {value}"
        ))),
    }
}

fn validate_event_kind(value: &str) -> Result<(), ApiError> {
    match value {
        "signal" | "bot_lifecycle" | "bot_error" | "optimizer" | "health" | "manual_test" => Ok(()),
        _ => Err(ApiError::invalid_request(format!(
            "Unsupported event kind: {value}"
        ))),
    }
}

fn validate_severity(value: &str) -> Result<(), ApiError> {
    severity_rank(value)
        .map(|_| ())
        .ok_or_else(|| ApiError::invalid_request(format!("Unsupported severity_min: {value}")))
}

fn validate_dedupe_window(value: i32) -> Result<(), ApiError> {
    if (0..=86400).contains(&value) {
        Ok(())
    } else {
        Err(ApiError::invalid_request(
            "dedupe_window_seconds must be between 0 and 86400.",
        ))
    }
}

fn validate_group_key(value: &str) -> Result<(), ApiError> {
    match value {
        "source" | "event_kind" | "dedupe_key" => Ok(()),
        _ => Err(ApiError::invalid_request(format!(
            "Unsupported group_key: {value}"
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
            ErrorKind::UniqueViolation => ApiError::conflict("Delivery route already exists."),
            ErrorKind::CheckViolation => {
                ApiError::invalid_request("Delivery route contains unsupported values.")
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
    fn route_idempotency_uses_source_when_no_dedupe_key() {
        let destination = destination("dest-1", "source");
        assert_eq!(
            route_idempotency_key_at(
                "bot_lifecycle",
                Some("bot"),
                Some("bot-1"),
                None,
                &destination,
                900
            ),
            Some(format!("bot_lifecycle:bot:bot-1:{}:w3", Uuid::nil()))
        );
    }

    #[test]
    fn route_idempotency_prefers_dedupe_key_for_source_group() {
        let destination = destination("dest-1", "source");
        assert_eq!(
            route_idempotency_key_at(
                "optimizer",
                Some("optimizer_run"),
                Some("run-1"),
                Some("optimizer:run-1:completed"),
                &destination,
                900
            ),
            Some(format!(
                "optimizer:optimizer:run-1:completed:{}:w3",
                Uuid::nil()
            ))
        );
    }

    #[test]
    fn event_taxonomy_rejects_old_notification_category_names() {
        assert!(validate_event_kind("optimizer").is_ok());
        assert!(validate_event_kind("script_compile").is_err());
    }

    #[test]
    fn dedupe_window_is_bounded() {
        assert!(validate_dedupe_window(0).is_ok());
        assert!(validate_dedupe_window(86400).is_ok());
        assert!(validate_dedupe_window(86401).is_err());
    }

    fn destination(destination_ref: &str, group_key: &str) -> RoutedDeliveryDestination {
        RoutedDeliveryDestination {
            destination_id: Some(Uuid::nil()),
            destination_type: "owner_chat".to_string(),
            destination_ref: destination_ref.to_string(),
            label: "Test".to_string(),
            route_id: None,
            route_label: "test".to_string(),
            is_legacy: false,
            dedupe_window_seconds: DEFAULT_DEDUPE_WINDOW_SECONDS,
            group_key: group_key.to_string(),
        }
    }
}
