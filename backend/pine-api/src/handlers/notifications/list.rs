use super::helpers::notification_from_record;
use super::responses::NotificationsResponse;
use super::*;

pub async fn list_notifications(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<NotificationsQuery>,
) -> Result<Json<NotificationsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = NotificationRepository::new(state.db().pool().clone());
    let limit = query.limit.unwrap_or(50).clamp(1, 200);
    let notifications = repo
        .list_for_user(auth.id, limit)
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?;
    let unread_count = repo
        .count_unread(auth.id)
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?;

    Ok(Json(NotificationsResponse {
        notifications: notifications
            .into_iter()
            .map(notification_from_record)
            .collect(),
        unread_count,
    }))
}
