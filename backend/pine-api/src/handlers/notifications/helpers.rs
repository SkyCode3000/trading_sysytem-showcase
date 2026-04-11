use super::*;

pub(super) async fn load_preferences(
    state: &AppState,
    user_id: Uuid,
) -> Result<(NotificationPreferences, Value), (StatusCode, Json<ErrorResponse>)> {
    let user_repo = UserRepository::new(state.db().pool().clone());
    let profile = user_repo
        .get_profile(user_id)
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                "Profile not found".to_string(),
                ErrorMetadata::default(),
            )
        })?;
    let settings = profile.settings;
    let preferences = parse_notification_preferences(&settings);
    Ok((preferences, settings))
}

pub(super) fn notification_from_record(
    record: crate::repositories::notification_repo::NotificationRecord,
) -> UserNotification {
    UserNotification {
        id: record.id.to_string(),
        category: record.category,
        severity: record.severity,
        title: record.title,
        message: record.message,
        source_kind: record.source_kind,
        source_id: record.source_id,
        payload: record.payload,
        read_at: record.read_at.map(|value| value.timestamp_millis()),
        created_at: record.created_at.timestamp_millis(),
    }
}
