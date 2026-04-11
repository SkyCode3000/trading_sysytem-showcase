use super::helpers::load_preferences;
use super::*;

pub async fn get_notification_settings(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<NotificationSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let (preferences, settings) = load_preferences(&state, auth.id).await?;
    Ok(Json(NotificationSettingsResponse::from_preferences(
        preferences,
        state
            .notification_service()
            .telegram_available_for_settings(&settings),
        state
            .notification_service()
            .telegram_source_for_settings(&settings),
    )))
}

pub async fn update_notification_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateNotificationSettingsRequest>,
) -> Result<Json<NotificationSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let (mut preferences, current_settings) = load_preferences(&state, auth.id).await?;
    apply_channel_updates(&mut preferences, req.channels);
    apply_group_updates(&mut preferences, req.groups);
    apply_event_updates(&mut preferences, req.events);

    let merged = merge_notification_preferences(&current_settings, &preferences);
    let user_repo = UserRepository::new(state.db().pool().clone());
    user_repo
        .update_profile(auth.id, None, None, None, None, Some(merged.clone()))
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

    Ok(Json(NotificationSettingsResponse::from_preferences(
        preferences,
        state
            .notification_service()
            .telegram_available_for_settings(&merged),
        state
            .notification_service()
            .telegram_source_for_settings(&merged),
    )))
}

fn apply_channel_updates(
    preferences: &mut NotificationPreferences,
    channels: Option<UpdateNotificationChannelsRequest>,
) {
    let Some(channels) = channels else {
        return;
    };
    if let Some(value) = channels.in_app_enabled {
        preferences.in_app_enabled = value;
    }
    if let Some(value) = channels.telegram_enabled {
        preferences.telegram_enabled = value;
    }
    if let Some(value) = channels.telegram_chat_id {
        let trimmed = value.trim();
        preferences.telegram_chat_id = if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        };
    }
}

fn apply_group_updates(
    preferences: &mut NotificationPreferences,
    groups: Option<UpdateNotificationGroupsRequest>,
) {
    let Some(groups) = groups else {
        return;
    };
    if let Some(value) = groups.script_compile_enabled {
        preferences.script_compile_enabled = value;
    }
    if let Some(value) = groups.optimizer_enabled {
        preferences.optimizer_enabled = value;
    }
    if let Some(value) = groups.bot_status_enabled {
        preferences.bot_status_enabled = value;
    }
}

fn apply_event_updates(
    preferences: &mut NotificationPreferences,
    events: Option<UpdateNotificationEventsRequest>,
) {
    let Some(events) = events else {
        return;
    };
    if let Some(value) = events.script_compile_queued_enabled {
        preferences.script_compile_queued_enabled = value;
    }
    if let Some(value) = events.script_compile_started_enabled {
        preferences.script_compile_started_enabled = value;
    }
    if let Some(value) = events.script_compile_completed_enabled {
        preferences.script_compile_completed_enabled = value;
    }
    if let Some(value) = events.script_compile_failed_enabled {
        preferences.script_compile_failed_enabled = value;
    }
    if let Some(value) = events.optimizer_queued_enabled {
        preferences.optimizer_queued_enabled = value;
    }
    if let Some(value) = events.optimizer_started_enabled {
        preferences.optimizer_started_enabled = value;
    }
    if let Some(value) = events.optimizer_canceling_enabled {
        preferences.optimizer_canceling_enabled = value;
    }
    if let Some(value) = events.optimizer_completed_enabled {
        preferences.optimizer_completed_enabled = value;
    }
    if let Some(value) = events.optimizer_failed_enabled {
        preferences.optimizer_failed_enabled = value;
    }
    if let Some(value) = events.optimizer_canceled_enabled {
        preferences.optimizer_canceled_enabled = value;
    }
    if let Some(value) = events.bot_running_enabled {
        preferences.bot_running_enabled = value;
    }
    if let Some(value) = events.bot_stopped_enabled {
        preferences.bot_stopped_enabled = value;
    }
    if let Some(value) = events.bot_error_enabled {
        preferences.bot_error_enabled = value;
    }
}
