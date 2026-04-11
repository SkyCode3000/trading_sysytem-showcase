use super::*;

pub async fn list_ai_models(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<ErrorResponse>)> {
    let user_repo = UserRepository::new(state.db().pool().clone());
    let profile = user_repo
        .get_profile(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let token = profile
        .as_ref()
        .map(|p| extract_ai_settings(&p.settings))
        .unwrap_or_default()
        .openrouter_token;

    let http = Client::new();
    let mut req = http.get("https://openrouter.ai/api/v1/models");
    if let Some(t) = token {
        req = req.bearer_auth(t);
    }

    let resp = req.send().await.map_err(|e| {
        error_response(ApiError::internal(format!(
            "OpenRouter request failed: {e}"
        )))
    })?;

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| error_response(ApiError::internal(format!("Failed to parse models: {e}"))))?;

    Ok(Json(json))
}
