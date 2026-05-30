use super::*;
use crate::services::telegram_control::delivery;

pub(super) async fn ensure_control_reply_keyboard(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    update_id: i64,
    preview: &TelegramControlInboundPreviewResponse,
    settings: &Value,
) -> Result<(), ApiError> {
    let Some(command) = preview.command.as_ref() else {
        return Ok(());
    };
    let force_reply_keyboard_refresh = command
        .params
        .get("reply_keyboard_refresh")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let control_keyboard_already_sent =
        command.params.get("reply_keyboard").and_then(Value::as_str) == Some("control");
    let refresh_would_only_update_keyboard_editor_card =
        matches!(preview.kind, TelegramControlInboundKind::Callback)
            && matches!(
                command.command.as_str(),
                "keyboard_settings"
                    | "keyboard_button_edit"
                    | "keyboard_add_sources"
                    | "keyboard_source_categories"
                    | "keyboard_source_base"
                    | "keyboard_source_strategy"
                    | "keyboard_source_bot"
                    | "keyboard_source_pair"
                    | "keyboard_source_timeframe"
                    | "keyboard_source_tab"
            );
    if command.params.get("pending_input").is_some()
        || matches!(
            command.status.as_str(),
            "unsupported"
                | "missing_params"
                | "missing_context"
                | "invalid_params"
                | "invalid_confirmation"
                | "confirmation_blocked"
        )
    {
        return Ok(());
    }

    let repo = TelegramControlContextRepository::new(state.db().pool().clone());
    let Some(context) = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Ok(());
    };
    let (_, reply_keyboard_version) =
        delivery::load_control_reply_keyboard(state, user_id, chat_id).await?;
    if !force_reply_keyboard_refresh
        && context.reply_keyboard_version.as_deref() == Some(reply_keyboard_version.as_str())
    {
        return Ok(());
    }
    if !force_reply_keyboard_refresh
        && !control_keyboard_already_sent
        && refresh_would_only_update_keyboard_editor_card
    {
        return Ok(());
    }
    if !control_keyboard_already_sent
        && (!refresh_would_only_update_keyboard_editor_card || force_reply_keyboard_refresh)
    {
        let delivery =
            send_control_reply_keyboard(state, user_id, chat_id, update_id, settings).await?;
        if delivery.provider_message_id.is_none() {
            return Ok(());
        }
    }
    repo.upsert(UpsertTelegramControlContextParams {
        user_id,
        chat_id: chat_id.to_string(),
        last_command: context.last_command,
        last_message_id: context.last_message_id,
        last_strategy_id: context.last_strategy_id,
        last_bot_id: context.last_bot_id,
        last_ops_job_id: context.last_ops_job_id,
        active_message_id: context.active_message_id,
        active_route: None,
        last_control_message_at: Some(Utc::now()),
        reply_keyboard_version: Some(reply_keyboard_version),
        pending_input: context.pending_input,
        pending_input_expires_at: context.pending_input_expires_at,
        locale: context.locale,
        last_result_summary: context.last_result_summary,
    })
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(())
}

pub(super) async fn record_active_delivery_message_id(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    preview: &TelegramControlInboundPreviewResponse,
    delivery: TelegramControlDeliveryOutcome,
) -> Result<(), ApiError> {
    let Some(provider_message_id) = delivery.provider_message_id else {
        return Ok(());
    };
    let Some(command) = preview.command.as_ref() else {
        return Ok(());
    };
    if command.params.get("pending_input").is_some()
        || command.params.get("reply_keyboard").is_some()
    {
        return Ok(());
    }

    let repo = TelegramControlContextRepository::new(state.db().pool().clone());
    let Some(context) = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Ok(());
    };
    if context.active_screen.is_none() {
        return Ok(());
    }
    if context.active_message_id == Some(provider_message_id)
        && context.last_message_id == Some(provider_message_id)
    {
        return Ok(());
    }

    repo.upsert(UpsertTelegramControlContextParams {
        user_id,
        chat_id: chat_id.to_string(),
        last_command: context.last_command,
        last_message_id: Some(provider_message_id),
        last_strategy_id: context.last_strategy_id,
        last_bot_id: context.last_bot_id,
        last_ops_job_id: context.last_ops_job_id,
        active_message_id: Some(provider_message_id),
        active_route: None,
        last_control_message_at: context.last_control_message_at,
        reply_keyboard_version: context.reply_keyboard_version,
        pending_input: context.pending_input,
        pending_input_expires_at: context.pending_input_expires_at,
        locale: context.locale,
        last_result_summary: context.last_result_summary,
    })
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(())
}
