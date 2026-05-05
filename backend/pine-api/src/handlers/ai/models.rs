use super::*;
use crate::services::ai as ai_service;

pub async fn list_ai_models(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<ErrorResponse>)> {
    ai_service::list_models(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}
