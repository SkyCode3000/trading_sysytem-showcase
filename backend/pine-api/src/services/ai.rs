use axum::http::StatusCode;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use pine_ir::{ErrorCode, ErrorMetadata};

use crate::error::ApiError;
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;

const OPENROUTER_MODELS_URL: &str = "https://openrouter.ai/api/v1/models";

#[derive(Debug, Serialize, Deserialize, Default, Clone)]
pub struct AiSettings {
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
}

pub async fn get_settings(state: &AppState, user_id: Uuid) -> Result<AiSettingsResponse, ApiError> {
    let settings = load_user_settings(state, user_id).await?;
    Ok(settings_response(extract_ai_settings(&settings)))
}

pub async fn update_settings(
    state: &AppState,
    user_id: Uuid,
    req: UpdateAiSettingsRequest,
) -> Result<AiSettingsResponse, ApiError> {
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
        ai.openrouter_token = if token.is_empty() { None } else { Some(token) };
    }
    if let Some(model) = req.selected_model {
        ai.selected_model = if model.is_empty() { None } else { Some(model) };
    }

    let ai_json =
        serde_json::to_value(&ai).map_err(|error| ApiError::internal(error.to_string()))?;
    if let serde_json::Value::Object(ref mut map) = current_settings {
        map.insert("ai".to_string(), ai_json);
    }

    repo.update_profile(user_id, None, None, None, None, Some(current_settings))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(settings_response(ai))
}

pub async fn list_models(state: &AppState, user_id: Uuid) -> Result<serde_json::Value, ApiError> {
    let token = load_ai_settings(state, user_id).await?.openrouter_token;

    let http = Client::new();
    let mut request = http.get(OPENROUTER_MODELS_URL);
    if let Some(token) = token {
        request = request.bearer_auth(token);
    }

    let response = request
        .send()
        .await
        .map_err(|error| ApiError::internal(format!("OpenRouter request failed: {error}")))?;

    response
        .json()
        .await
        .map_err(|error| ApiError::internal(format!("Failed to parse models: {error}")))
}

pub async fn require_openrouter_token(state: &AppState, user_id: Uuid) -> Result<String, ApiError> {
    load_ai_settings(state, user_id)
        .await?
        .openrouter_token
        .ok_or_else(|| {
            ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                ErrorCode::ApiInvalidRequest,
                "OpenRouter token not configured. Set it in AI settings.",
                ErrorMetadata::default(),
            )
        })
}

async fn load_ai_settings(state: &AppState, user_id: Uuid) -> Result<AiSettings, ApiError> {
    let settings = load_user_settings(state, user_id).await?;
    Ok(extract_ai_settings(&settings))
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

fn settings_response(ai: AiSettings) -> AiSettingsResponse {
    AiSettingsResponse {
        openrouter_token: ai.openrouter_token,
        selected_model: ai.selected_model,
    }
}

fn empty_settings() -> serde_json::Value {
    serde_json::Value::Object(Default::default())
}
