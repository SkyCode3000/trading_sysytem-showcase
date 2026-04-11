use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::handlers::gpu::{RelativeTimeRange, TimeRange};
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

#[derive(Debug, Deserialize)]
pub struct OptimizerGridPresetsQuery {
    pub script_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OptimizerGridPresetScope {
    #[serde(default)]
    pub symbols: Vec<String>,
    #[serde(default)]
    pub timeframes: Vec<String>,
    #[serde(default)]
    pub range: Option<TimeRange>,
    #[serde(default)]
    pub lookback: Option<RelativeTimeRange>,
    pub execution_mode: String,
    pub sort_by: String,
    pub top_k: usize,
}

#[derive(Debug, Deserialize)]
pub struct CreateOptimizerGridPresetRequest {
    pub script_id: String,
    pub name: String,
    pub param_overrides: Value,
    pub scope: OptimizerGridPresetScope,
}

#[derive(Debug, Deserialize)]
pub struct UpdateOptimizerGridPresetRequest {
    pub name: String,
    pub param_overrides: Value,
    pub scope: OptimizerGridPresetScope,
}

#[derive(Debug, Serialize)]
pub struct OptimizerGridPresetResponse {
    pub id: String,
    pub script_id: String,
    pub name: String,
    pub param_overrides: Value,
    pub scope: OptimizerGridPresetScope,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct OptimizerGridPresetListResponse {
    pub presets: Vec<OptimizerGridPresetResponse>,
}

fn parse_uuid(value: &str, field_name: &str) -> Result<Uuid, (StatusCode, Json<ErrorResponse>)> {
    Uuid::parse_str(value).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid {field_name}"),
            ErrorMetadata::default(),
        )
    })
}

fn normalize_name(name: &str) -> Result<String, (StatusCode, Json<ErrorResponse>)> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Preset name cannot be empty",
            ErrorMetadata::default(),
        ));
    }
    if trimmed.chars().count() > 120 {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Preset name is too long",
            ErrorMetadata::default(),
        ));
    }
    Ok(trimmed.to_string())
}

fn ensure_param_overrides_shape(value: &Value) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    if value.is_object() {
        Ok(())
    } else {
        Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "param_overrides must be a JSON object",
            ErrorMetadata::default(),
        ))
    }
}

fn ensure_scope_shape(
    scope: &OptimizerGridPresetScope,
) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    if scope.symbols.is_empty() {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Preset scope must include at least one symbol",
            ErrorMetadata::default(),
        ));
    }
    if scope.timeframes.is_empty() {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Preset scope must include at least one timeframe",
            ErrorMetadata::default(),
        ));
    }
    if scope.top_k == 0 {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Preset scope top_k must be greater than zero",
            ErrorMetadata::default(),
        ));
    }
    if scope.execution_mode.trim().is_empty() || scope.sort_by.trim().is_empty() {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Preset scope must include execution mode and sort order",
            ErrorMetadata::default(),
        ));
    }
    Ok(())
}

async fn ensure_visible_script(
    state: &AppState,
    auth: &AuthUser,
    script_id: Uuid,
) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    let script = state
        .script_repo()
        .get(script_id)
        .await
        .map_err(|e| error_response(crate::error::ApiError::internal(e.to_string())))?;

    match script {
        Some(script) if script.script.is_public || script.script.owner_id == auth.id => {
            Ok(())
        }
        _ => Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Script {script_id} not found"),
            ErrorMetadata::default(),
        )),
    }
}

fn to_response(
    record: crate::repositories::optimizer_grid_preset_repo::OptimizerGridPresetRecord,
) -> OptimizerGridPresetResponse {
    OptimizerGridPresetResponse {
        id: record.id.to_string(),
        script_id: record.script_id.to_string(),
        name: record.name,
        param_overrides: record.param_overrides,
        scope: serde_json::from_value(record.scope).unwrap_or(OptimizerGridPresetScope {
            symbols: Vec::new(),
            timeframes: Vec::new(),
            range: None,
            lookback: None,
            execution_mode: "gpu_fast".to_string(),
            sort_by: "total_return".to_string(),
            top_k: 20,
        }),
        created_at: record.created_at.timestamp_millis(),
        updated_at: record.updated_at.timestamp_millis(),
    }
}

pub async fn optimizer_list_presets(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<OptimizerGridPresetsQuery>,
) -> Result<Json<OptimizerGridPresetListResponse>, (StatusCode, Json<ErrorResponse>)> {
    let script_id = parse_uuid(&query.script_id, "script_id")?;
    ensure_visible_script(&state, &auth, script_id).await?;

    let presets = state
        .optimizer_grid_preset_repo()
        .list_for_script(auth.id, script_id)
        .await
        .map_err(|e| error_response(crate::error::ApiError::internal(e.to_string())))?;

    Ok(Json(OptimizerGridPresetListResponse {
        presets: presets.into_iter().map(to_response).collect(),
    }))
}

pub async fn optimizer_create_preset(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<CreateOptimizerGridPresetRequest>,
) -> Result<Json<OptimizerGridPresetResponse>, (StatusCode, Json<ErrorResponse>)> {
    let script_id = parse_uuid(&body.script_id, "script_id")?;
    ensure_visible_script(&state, &auth, script_id).await?;
    let name = normalize_name(&body.name)?;
    ensure_param_overrides_shape(&body.param_overrides)?;
    ensure_scope_shape(&body.scope)?;
    let scope_json = serde_json::to_value(&body.scope)
        .map_err(|e| error_response(crate::error::ApiError::internal(e.to_string())))?;

    let preset = state
        .optimizer_grid_preset_repo()
        .create(
            auth.id,
            script_id,
            &name,
            &body.param_overrides,
            &scope_json,
        )
        .await
        .map_err(|e| error_response(crate::error::ApiError::internal(e.to_string())))?;

    Ok(Json(to_response(preset)))
}

pub async fn optimizer_update_preset(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(body): Json<UpdateOptimizerGridPresetRequest>,
) -> Result<Json<OptimizerGridPresetResponse>, (StatusCode, Json<ErrorResponse>)> {
    let preset_id = parse_uuid(&id, "preset id")?;
    let existing = state
        .optimizer_grid_preset_repo()
        .get_owned(auth.id, preset_id)
        .await
        .map_err(|e| error_response(crate::error::ApiError::internal(e.to_string())))?;

    let Some(existing) = existing else {
        return Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Optimizer preset {preset_id} not found"),
            ErrorMetadata::default(),
        ));
    };

    ensure_visible_script(&state, &auth, existing.script_id).await?;
    let name = normalize_name(&body.name)?;
    ensure_param_overrides_shape(&body.param_overrides)?;
    ensure_scope_shape(&body.scope)?;
    let scope_json = serde_json::to_value(&body.scope)
        .map_err(|e| error_response(crate::error::ApiError::internal(e.to_string())))?;

    let updated = state
        .optimizer_grid_preset_repo()
        .update(
            auth.id,
            preset_id,
            &name,
            &body.param_overrides,
            &scope_json,
        )
        .await
        .map_err(|e| error_response(crate::error::ApiError::internal(e.to_string())))?;

    let Some(updated) = updated else {
        return Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Optimizer preset {preset_id} not found"),
            ErrorMetadata::default(),
        ));
    };

    Ok(Json(to_response(updated)))
}

pub async fn optimizer_delete_preset(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    let preset_id = parse_uuid(&id, "preset id")?;
    let deleted = state
        .optimizer_grid_preset_repo()
        .delete(auth.id, preset_id)
        .await
        .map_err(|e| error_response(crate::error::ApiError::internal(e.to_string())))?;

    if deleted {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Optimizer preset {preset_id} not found"),
            ErrorMetadata::default(),
        ))
    }
}
