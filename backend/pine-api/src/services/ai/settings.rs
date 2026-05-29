use std::env;

use axum::http::StatusCode;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use pine_ir::{ErrorCode, ErrorMetadata};

use super::openrouter;
use crate::authorization::permissions;
use crate::error::ApiError;
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;

pub const DEFAULT_OPENROUTER_MODEL: &str = "google/gemini-2.5-pro-exp-03-25";

const PROJECT_OPENROUTER_TOKEN_KEY: &str = "ai.openrouter_token";
const PROJECT_OPENROUTER_MODEL_KEY: &str = "ai.openrouter_model";
const PROJECT_OPENROUTER_TOKEN_ENVS: &[&str] = &[
    "PINE_OPENROUTER_TOKEN",
    "PINE_OPENROUTER_API_KEY",
    "OPENROUTER_API_KEY",
    "OPENROUTER_TOKEN",
];
const PROJECT_OPENROUTER_MODEL_ENVS: &[&str] = &["PINE_OPENROUTER_MODEL", "OPENROUTER_MODEL"];

#[derive(Debug, Serialize, Deserialize, Default, Clone)]
struct AiSettings {
    #[serde(default)]
    pub openrouter_token: Option<String>,
    #[serde(default)]
    pub selected_model: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateAiSettingsRequest {
    pub openrouter_token: Option<String>,
    pub selected_model: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct AiSettingsResponse {
    pub openrouter_token: Option<String>,
    pub selected_model: Option<String>,
    pub token_configured: bool,
    pub effective_model: Option<String>,
    pub effective_token_source: String,
    pub can_use_project_gateway: bool,
    pub project_gateway_available: bool,
    pub using_project_gateway: bool,
    pub personal_token_configured: bool,
    pub project_model: Option<String>,
    pub project_model_source: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateAdminAiSettingsRequest {
    pub openrouter_token: Option<String>,
    pub selected_model: Option<String>,
    #[serde(default)]
    pub clear_openrouter_token: bool,
}

#[derive(Debug, Serialize)]
pub struct AdminAiSettingsResponse {
    pub project_openrouter_token_configured: bool,
    pub project_openrouter_token_source: String,
    pub selected_model: String,
    pub selected_model_source: String,
}

#[derive(Debug, Clone)]
pub struct OpenRouterRoute {
    pub token: String,
    pub model: String,
    pub token_source: &'static str,
}

#[derive(Debug, Clone)]
struct ProjectAiSettings {
    openrouter_token: Option<String>,
    token_source: SettingSource,
    selected_model: String,
    model_source: SettingSource,
}

#[derive(Debug, Clone, Copy)]
enum SettingSource {
    Override,
    Env,
    Default,
}

impl SettingSource {
    fn as_str(self) -> &'static str {
        match self {
            Self::Override => "override",
            Self::Env => "env",
            Self::Default => "default",
        }
    }
}

struct ResolvedStringSetting {
    value: Option<String>,
    source: SettingSource,
}

pub async fn get_settings(state: &AppState, user_id: Uuid) -> Result<AiSettingsResponse, ApiError> {
    let settings = load_ai_settings(state, user_id).await?;
    let project = load_project_ai_settings(state).await?;
    let can_use_project_gateway =
        user_has_permission(state, user_id, permissions::AI_USE_PROJECT_GATEWAY).await?;
    Ok(settings_response(
        settings,
        project,
        can_use_project_gateway,
    ))
}

pub async fn update_settings(
    state: &AppState,
    user_id: Uuid,
    req: UpdateAiSettingsRequest,
) -> Result<AiSettingsResponse, ApiError> {
    let project = load_project_ai_settings(state).await?;
    let can_use_project_gateway =
        user_has_permission(state, user_id, permissions::AI_USE_PROJECT_GATEWAY).await?;
    if can_use_project_gateway && project.openrouter_token.is_some() {
        return Err(ApiError::forbidden(
            "AI settings are managed by the workspace project gateway.",
        ));
    }

    let repo = user_repo(state);
    let profile = repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let mut current_settings = profile
        .map(|profile| profile.settings)
        .unwrap_or_else(empty_settings);

    let mut ai = extract_ai_settings(&current_settings);
    if let Some(token) = req.openrouter_token {
        ai.openrouter_token = trimmed_optional(token);
    }
    if let Some(model) = req.selected_model {
        ai.selected_model = trimmed_optional(model);
    }

    let ai_json =
        serde_json::to_value(&ai).map_err(|error| ApiError::internal(error.to_string()))?;
    if let serde_json::Value::Object(ref mut map) = current_settings {
        map.insert("ai".to_string(), ai_json);
    }

    repo.update_profile(user_id, None, None, None, None, Some(current_settings))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(settings_response(ai, project, can_use_project_gateway))
}

pub async fn list_models(state: &AppState, user_id: Uuid) -> Result<serde_json::Value, ApiError> {
    let project = load_project_ai_settings(state).await?;
    let token = if user_has_permission(state, user_id, permissions::AI_USE_PROJECT_GATEWAY).await?
        && project.openrouter_token.is_some()
    {
        project.openrouter_token
    } else {
        load_ai_settings(state, user_id).await?.openrouter_token
    };
    openrouter::list_models(token.as_deref()).await
}

pub async fn require_openrouter_token(state: &AppState, user_id: Uuid) -> Result<String, ApiError> {
    resolve_openrouter_route(state, user_id, None)
        .await
        .map(|route| route.token)
}

pub async fn resolve_openrouter_route(
    state: &AppState,
    user_id: Uuid,
    requested_model: Option<&str>,
) -> Result<OpenRouterRoute, ApiError> {
    let project = load_project_ai_settings(state).await?;
    if user_has_permission(state, user_id, permissions::AI_USE_PROJECT_GATEWAY).await? {
        if let Some(token) = project.openrouter_token {
            return Ok(OpenRouterRoute {
                token,
                model: project.selected_model,
                token_source: "project",
            });
        }
    }

    let ai = load_ai_settings(state, user_id).await?;
    let token = ai.openrouter_token.ok_or_else(openrouter_missing_error)?;
    let model = requested_model
        .and_then(trimmed_str)
        .map(ToOwned::to_owned)
        .or(ai.selected_model)
        .unwrap_or_else(|| DEFAULT_OPENROUTER_MODEL.to_string());
    Ok(OpenRouterRoute {
        token,
        model,
        token_source: "personal",
    })
}

pub async fn get_admin_settings(state: &AppState) -> Result<AdminAiSettingsResponse, ApiError> {
    let project = load_project_ai_settings(state).await?;
    Ok(AdminAiSettingsResponse {
        project_openrouter_token_configured: project.openrouter_token.is_some(),
        project_openrouter_token_source: project.token_source.as_str().to_string(),
        selected_model: project.selected_model,
        selected_model_source: project.model_source.as_str().to_string(),
    })
}

pub async fn update_admin_settings(
    state: &AppState,
    actor_id: Uuid,
    req: UpdateAdminAiSettingsRequest,
) -> Result<AdminAiSettingsResponse, ApiError> {
    if req.clear_openrouter_token {
        state
            .global_settings_repo()
            .delete(PROJECT_OPENROUTER_TOKEN_KEY)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
    } else if let Some(token) = req.openrouter_token {
        if let Some(token) = trimmed_optional(token) {
            state
                .global_settings_repo()
                .upsert(
                    PROJECT_OPENROUTER_TOKEN_KEY,
                    &json!(token),
                    Some("Updated from admin AI settings"),
                    actor_id,
                )
                .await
                .map_err(|error| ApiError::internal(error.to_string()))?;
        }
    }

    if let Some(model) = req.selected_model {
        if let Some(model) = trimmed_optional(model) {
            state
                .global_settings_repo()
                .upsert(
                    PROJECT_OPENROUTER_MODEL_KEY,
                    &json!(model),
                    Some("Updated from admin AI settings"),
                    actor_id,
                )
                .await
                .map_err(|error| ApiError::internal(error.to_string()))?;
        } else {
            state
                .global_settings_repo()
                .delete(PROJECT_OPENROUTER_MODEL_KEY)
                .await
                .map_err(|error| ApiError::internal(error.to_string()))?;
        }
    }

    get_admin_settings(state).await
}

async fn load_ai_settings(state: &AppState, user_id: Uuid) -> Result<AiSettings, ApiError> {
    let settings = load_user_settings(state, user_id).await?;
    Ok(extract_ai_settings(&settings))
}

async fn load_project_ai_settings(state: &AppState) -> Result<ProjectAiSettings, ApiError> {
    let token = effective_global_string_setting(
        state,
        PROJECT_OPENROUTER_TOKEN_KEY,
        PROJECT_OPENROUTER_TOKEN_ENVS,
        None,
    )
    .await?;
    let model = effective_global_string_setting(
        state,
        PROJECT_OPENROUTER_MODEL_KEY,
        PROJECT_OPENROUTER_MODEL_ENVS,
        Some(DEFAULT_OPENROUTER_MODEL),
    )
    .await?;
    Ok(ProjectAiSettings {
        openrouter_token: token.value,
        token_source: token.source,
        selected_model: model
            .value
            .unwrap_or_else(|| DEFAULT_OPENROUTER_MODEL.to_string()),
        model_source: model.source,
    })
}

async fn effective_global_string_setting(
    state: &AppState,
    key: &str,
    env_vars: &[&str],
    default: Option<&str>,
) -> Result<ResolvedStringSetting, ApiError> {
    let override_value = state
        .global_settings_repo()
        .get(key)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .and_then(|record| string_from_json(&record.value));
    if override_value.is_some() {
        return Ok(ResolvedStringSetting {
            value: override_value,
            source: SettingSource::Override,
        });
    }

    if let Some(value) = first_env_value(env_vars) {
        return Ok(ResolvedStringSetting {
            value: Some(value),
            source: SettingSource::Env,
        });
    }

    Ok(ResolvedStringSetting {
        value: default.map(ToOwned::to_owned),
        source: SettingSource::Default,
    })
}

async fn user_has_permission(
    state: &AppState,
    user_id: Uuid,
    permission: &str,
) -> Result<bool, ApiError> {
    let snapshot = state
        .authorization_repo()
        .snapshot_for_user(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(snapshot.has_permission(permission))
}

async fn load_user_settings(
    state: &AppState,
    user_id: Uuid,
) -> Result<serde_json::Value, ApiError> {
    let profile = user_repo(state)
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(profile
        .map(|profile| profile.settings)
        .unwrap_or_else(empty_settings))
}

fn user_repo(state: &AppState) -> UserRepository {
    UserRepository::new(state.db().pool().clone())
}

fn extract_ai_settings(settings: &serde_json::Value) -> AiSettings {
    settings
        .get("ai")
        .and_then(|value| serde_json::from_value(value.clone()).ok())
        .unwrap_or_default()
}

fn settings_response(
    ai: AiSettings,
    project: ProjectAiSettings,
    can_use_project_gateway: bool,
) -> AiSettingsResponse {
    let personal_token_configured = ai
        .openrouter_token
        .as_ref()
        .map(|value| !value.trim().is_empty())
        .unwrap_or(false);
    let project_gateway_available = project.openrouter_token.is_some();
    let using_project_gateway = can_use_project_gateway && project_gateway_available;
    let personal_model = ai.selected_model.clone();
    let effective_model = if using_project_gateway {
        Some(project.selected_model.clone())
    } else {
        personal_model
            .clone()
            .or_else(|| Some(DEFAULT_OPENROUTER_MODEL.to_string()))
    };

    AiSettingsResponse {
        openrouter_token: if using_project_gateway {
            None
        } else {
            ai.openrouter_token
        },
        selected_model: if using_project_gateway {
            Some(project.selected_model.clone())
        } else {
            personal_model
        },
        token_configured: if using_project_gateway {
            true
        } else {
            personal_token_configured
        },
        effective_model,
        effective_token_source: if using_project_gateway {
            "project"
        } else if personal_token_configured {
            "personal"
        } else {
            "not_configured"
        }
        .to_string(),
        can_use_project_gateway,
        project_gateway_available,
        using_project_gateway,
        personal_token_configured,
        project_model: Some(project.selected_model),
        project_model_source: project.model_source.as_str().to_string(),
    }
}

fn empty_settings() -> serde_json::Value {
    serde_json::Value::Object(Default::default())
}

fn trimmed_optional(value: String) -> Option<String> {
    let trimmed = value.trim();
    (!trimmed.is_empty()).then(|| trimmed.to_string())
}

fn trimmed_str(value: &str) -> Option<&str> {
    let trimmed = value.trim();
    (!trimmed.is_empty()).then_some(trimmed)
}

fn string_from_json(value: &Value) -> Option<String> {
    value
        .as_str()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

fn first_env_value(env_vars: &[&str]) -> Option<String> {
    env_vars.iter().find_map(|name| {
        env::var(name)
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
    })
}

fn openrouter_missing_error() -> ApiError {
    ApiError::new(
        StatusCode::UNPROCESSABLE_ENTITY,
        ErrorCode::ApiInvalidRequest,
        "OpenRouter token not configured. Set it in AI settings or ask an admin to enable the project AI gateway.",
        ErrorMetadata::default(),
    )
}
