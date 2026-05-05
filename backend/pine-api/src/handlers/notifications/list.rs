use super::*;
use crate::services::notifications as notification_service;

pub async fn list_notifications(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<NotificationsQuery>,
) -> Result<Json<NotificationsResponse>, (StatusCode, Json<ErrorResponse>)> {
    notification_service::list(&state, auth.id, query.limit)
        .await
        .map(Json)
        .map_err(error_response)
}
