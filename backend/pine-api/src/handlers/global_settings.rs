use std::collections::HashMap;

use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::{json, Value};

use crate::auth::AuthUser;
use crate::authorization::permissions;
use crate::config::{
    find_global_setting_spec, global_setting_specs, normalize_global_setting_value, AppConfig,
    GlobalSettingMutationRequest, GlobalSettingSpec,
};
use crate::error::ApiError;
use crate::handlers::common::{error_response, ErrorResponse};
use crate::repositories::global_settings_repo::GlobalSettingRecord;
use crate::repositories::user_action_log_repo::UserActionLogParams;
use crate::services::query::{has_trimmed_value, optional_trimmed_owned};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct GlobalSettingsResponse {
    pub settings: Vec<GlobalSettingResponse>,
}

#[derive(Debug, Serialize)]
pub struct GlobalSettingResponse {
    pub key: String,
    pub category: String,
    pub label: String,
    pub description: String,
    pub value_type: String,
    pub env_vars: Vec<String>,
    pub source_file: String,
    pub default_value: Value,
    pub env_value: Value,
    pub override_value: Option<Value>,
    pub effective_value: Value,
    pub source: &'static str,
    pub editable: bool,
    pub restart_required: bool,
    pub secret: bool,
    pub configured: bool,
    pub min: Option<f64>,
    pub max: Option<f64>,
    pub note: Option<String>,
    pub updated_by: Option<String>,
    pub updated_at: Option<DateTime<Utc>>,
}

pub async fn admin_list_global_settings(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<GlobalSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::SYSTEM_READ)
        .map_err(error_response)?;
    list_global_settings(&state)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_update_global_setting(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(key): Path<String>,
    Json(request): Json<GlobalSettingMutationRequest>,
) -> Result<Json<GlobalSettingResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::SYSTEM_MAINTAIN)
        .map_err(error_response)?;
    let config = AppConfig::from_env();
    let spec = find_global_setting_spec(&key, &config)
        .ok_or_else(|| error_response(ApiError::not_found("Unknown global setting")))?;
    if !spec.editable {
        return Err(error_response(ApiError::forbidden(
            "This global setting is read-only",
        )));
    }
    let normalized = normalize_global_setting_value(&spec, request.value)
        .map_err(|message| error_response(ApiError::invalid_request(message)))?;
    let record = state
        .global_settings_repo()
        .upsert(&key, &normalized, request.note.as_deref(), auth.id)
        .await
        .map_err(|error| error_response(ApiError::internal(error.to_string())))?;
    record_global_settings_action(
        &state,
        auth.id,
        "global_settings.update",
        &spec,
        Some(&record.value),
        request.note.as_deref(),
    )
    .await;
    apply_runtime_setting(&state, &config, &spec.key, Some(&record.value)).await;
    Ok(Json(setting_response(spec, Some(&record))))
}

pub async fn admin_reset_global_setting(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(key): Path<String>,
) -> Result<Json<GlobalSettingResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::SYSTEM_MAINTAIN)
        .map_err(error_response)?;
    let config = AppConfig::from_env();
    let spec = find_global_setting_spec(&key, &config)
        .ok_or_else(|| error_response(ApiError::not_found("Unknown global setting")))?;
    let deleted = state
        .global_settings_repo()
        .delete(&key)
        .await
        .map_err(|error| error_response(ApiError::internal(error.to_string())))?;
    record_global_settings_action(
        &state,
        auth.id,
        "global_settings.reset",
        &spec,
        deleted.as_ref().map(|record| &record.value),
        None,
    )
    .await;
    apply_runtime_setting(&state, &config, &spec.key, None).await;
    Ok(Json(setting_response(spec, None)))
}

async fn list_global_settings(state: &AppState) -> Result<GlobalSettingsResponse, ApiError> {
    let config = AppConfig::from_env();
    let overrides = state
        .global_settings_repo()
        .list()
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let override_map = overrides
        .iter()
        .map(|record| (record.key.as_str(), record))
        .collect::<HashMap<_, _>>();
    let settings = global_setting_specs(&config)
        .into_iter()
        .map(|spec| {
            let key = spec.key.clone();
            setting_response(spec, override_map.get(key.as_str()).copied())
        })
        .collect();
    Ok(GlobalSettingsResponse { settings })
}

fn setting_response(
    spec: GlobalSettingSpec,
    override_record: Option<&GlobalSettingRecord>,
) -> GlobalSettingResponse {
    let override_value = override_record.map(|record| record.value.clone());
    let effective_raw = override_value
        .clone()
        .unwrap_or_else(|| spec.env_value.clone());
    let source = if override_record.is_some() {
        "override"
    } else if spec.env_value != spec.default_value {
        "env"
    } else {
        "default"
    };
    let configured = value_configured(&effective_raw);
    let default_value = visible_value(&spec, &spec.default_value);
    let env_value = visible_value(&spec, &spec.env_value);
    let override_value = override_value
        .as_ref()
        .map(|value| visible_value(&spec, value));
    let effective_value = visible_value(&spec, &effective_raw);
    GlobalSettingResponse {
        key: spec.key.clone(),
        category: spec.category.clone(),
        label: spec.label.clone(),
        description: spec.description.clone(),
        value_type: spec.value_type.as_str().to_string(),
        env_vars: spec.env_vars.clone(),
        source_file: spec.source_file.clone(),
        default_value,
        env_value,
        override_value,
        effective_value,
        source,
        editable: spec.editable,
        restart_required: spec.restart_required,
        secret: spec.secret,
        configured,
        min: spec.min,
        max: spec.max,
        note: override_record.and_then(|record| record.note.clone()),
        updated_by: override_record
            .and_then(|record| record.updated_by)
            .map(|id| id.to_string()),
        updated_at: override_record.map(|record| record.updated_at),
    }
}

fn visible_value(spec: &GlobalSettingSpec, value: &Value) -> Value {
    if !spec.secret {
        return value.clone();
    }
    json!({
        "redacted": true,
        "configured": value_configured(value),
    })
}

fn value_configured(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::String(value) => has_trimmed_value(Some(value)),
        Value::Array(items) => !items.is_empty(),
        Value::Object(items) => !items.is_empty(),
        _ => true,
    }
}

async fn record_global_settings_action(
    state: &AppState,
    actor_id: uuid::Uuid,
    action: &'static str,
    spec: &GlobalSettingSpec,
    value: Option<&Value>,
    note: Option<&str>,
) {
    let _ = state
        .user_action_log_repo()
        .record(UserActionLogParams {
            user_id: Some(actor_id),
            action,
            category: "global_settings",
            risk_level: if spec.secret { "high" } else { "medium" },
            method: Some(if action.ends_with(".reset") {
                "DELETE"
            } else {
                "PATCH"
            }),
            path: Some("/v1/admin/settings/:key"),
            status_code: None,
            success: true,
            source: "api",
            target_kind: Some("global_setting"),
            target_id: Some(&spec.key),
            request_id: None,
            ip_hash: None,
            user_agent: None,
            duration_ms: None,
            metadata: json!({
                "key": &spec.key,
                "category": &spec.category,
                "value_type": spec.value_type.as_str(),
                "secret": spec.secret,
                "restart_required": spec.restart_required,
                "note": note,
                "value": value.map(|item| visible_value(spec, item)),
            }),
        })
        .await;
}

async fn apply_runtime_setting(
    state: &AppState,
    config: &AppConfig,
    key: &str,
    value: Option<&Value>,
) {
    if key == "telegram.bot_token" {
        state
            .notification_service()
            .set_telegram_default_bot_token_override(value.and_then(read_string_setting));
        return;
    }

    let Some(limit) = value
        .and_then(read_limit_value)
        .or_else(|| default_observability_limit(config, key))
    else {
        return;
    };
    match key {
        "observability.server_log_history_limit" => {
            state.observability().set_server_log_limit(limit);
        }
        "observability.sql_query_history_limit" => {
            state.observability().set_sql_query_limit(limit);
        }
        _ => {}
    }
}

fn default_observability_limit(config: &AppConfig, key: &str) -> Option<usize> {
    match key {
        "observability.server_log_history_limit" => {
            Some(config.observability.server_log_history_limit)
        }
        "observability.sql_query_history_limit" => {
            Some(config.observability.sql_query_history_limit)
        }
        _ => None,
    }
}

fn read_limit_value(value: &Value) -> Option<usize> {
    let value = value
        .as_u64()
        .or_else(|| value.as_i64()?.try_into().ok())
        .or_else(|| value.as_str()?.trim().parse::<u64>().ok())?;
    usize::try_from(value)
        .ok()
        .map(crate::config::clamp_observability_history_limit)
}

fn read_string_setting(value: &Value) -> Option<String> {
    value
        .as_str()
        .and_then(|value| optional_trimmed_owned(Some(value)))
}
