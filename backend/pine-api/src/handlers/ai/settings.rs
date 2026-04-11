use super::*;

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

pub(super) fn extract_ai_settings(settings: &serde_json::Value) -> AiSettings {
    settings
        .get("ai")
        .and_then(|v| serde_json::from_value(v.clone()).ok())
        .unwrap_or_default()
}

pub async fn get_ai_settings(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<AiSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = UserRepository::new(state.db().pool().clone());
    let profile = repo
        .get_profile(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .unwrap_or_else(|| crate::repositories::user_repo::UserProfileRecord {
            user_id: auth.id,
            display_name: None,
            locale: None,
            timezone: None,
            theme_id: None,
            settings: serde_json::Value::Object(Default::default()),
        });

    let ai = extract_ai_settings(&profile.settings);
    Ok(Json(AiSettingsResponse {
        openrouter_token: ai.openrouter_token,
        selected_model: ai.selected_model,
    }))
}

pub async fn update_ai_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateAiSettingsRequest>,
) -> Result<Json<AiSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = UserRepository::new(state.db().pool().clone());
    let profile = repo
        .get_profile(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let mut current_settings = profile
        .map(|p| p.settings)
        .unwrap_or_else(|| serde_json::Value::Object(Default::default()));

    let mut ai = extract_ai_settings(&current_settings);
    if let Some(token) = req.openrouter_token {
        ai.openrouter_token = if token.is_empty() { None } else { Some(token) };
    }
    if let Some(model) = req.selected_model {
        ai.selected_model = if model.is_empty() { None } else { Some(model) };
    }

    let ai_json =
        serde_json::to_value(&ai).map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    if let serde_json::Value::Object(ref mut map) = current_settings {
        map.insert("ai".to_string(), ai_json);
    }

    repo.update_profile(auth.id, None, None, None, None, Some(current_settings))
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(AiSettingsResponse {
        openrouter_token: ai.openrouter_token,
        selected_model: ai.selected_model,
    }))
}
