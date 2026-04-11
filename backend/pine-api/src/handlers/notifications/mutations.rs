use super::responses::NotificationMutationResponse;
use super::*;

pub async fn mark_notification_read(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<NotificationMutationResponse>, (StatusCode, Json<ErrorResponse>)> {
    let notification_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Invalid notification id".to_string(),
            ErrorMetadata::default(),
        )
    })?;
    let repo = NotificationRepository::new(state.db().pool().clone());
    let updated = repo
        .mark_read(auth.id, notification_id)
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?;
    if !updated {
        return Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            "Notification not found".to_string(),
            ErrorMetadata::default(),
        ));
    }
    let unread_count = repo
        .count_unread(auth.id)
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?;
    Ok(Json(NotificationMutationResponse { unread_count }))
}

pub async fn mark_all_notifications_read(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<NotificationMutationResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = NotificationRepository::new(state.db().pool().clone());
    repo.mark_all_read(auth.id)
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?;
    Ok(Json(NotificationMutationResponse { unread_count: 0 }))
}
