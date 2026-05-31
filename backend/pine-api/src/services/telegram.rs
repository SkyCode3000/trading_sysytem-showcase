use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::delivery::{DeliveryAuditContext, DeliveryButton, DeliveryPayload};
use crate::error::ApiError;
use crate::notification_types::{merge_notification_preferences, parse_notification_preferences};
use crate::repositories::telegram_bot_link_session_repo::{
    is_current_telegram_bot_link_code, normalize_telegram_bot_link_code,
    TelegramBotLinkSessionRecord, TelegramBotLinkSessionRepository,
};
use crate::repositories::user_repo::{UserProfileRecord, UserRepository};
use crate::services::telegram_control::{TelegramControlMessage, TelegramControlUpdate};
use crate::services::telegram_control_commands::telegram_menu_photo;
use crate::state::AppState;
use crate::telegram_settings::{
    effective_bot_source, merge_telegram_settings, normalize_bot_mode, parse_telegram_settings,
    redact_secret, TelegramSettingsResponse,
};

const WORKSPACE_TELEGRAM_BOT_TOKEN_KEY: &str = "telegram.bot_token";
const TELEGRAM_LINK_TRANSFER_CALLBACK_PREFIX: &str = "tglink:xfer:";

#[derive(Debug, Deserialize)]
pub struct UpdateTelegramSettingsRequest {
    pub bot_token: Option<String>,
    pub bot_mode: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateAdminTelegramSettingsRequest {
    pub bot_token: Option<String>,
    #[serde(default)]
    pub clear_bot_token: bool,
}

#[derive(Debug, Deserialize, Default)]
pub struct TelegramSetupCheckRequest {
    pub bot_token: Option<String>,
    pub chat_id: Option<String>,
    pub send_test_message: Option<bool>,
    pub send_photo_test: Option<bool>,
}

#[derive(Debug, Deserialize, Default)]
pub struct TelegramBotLinkRequest {
    pub bot_token: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct TelegramSetupResponse {
    pub ready: bool,
    pub token_source: String,
    pub bot_token: Option<String>,
    pub chat_id: Option<String>,
    pub bot: Option<TelegramSetupBot>,
    pub chat: Option<TelegramSetupChat>,
    pub steps: Vec<TelegramSetupStep>,
    pub presets: Vec<TelegramSetupPreset>,
    pub instructions: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct TelegramSetupBot {
    pub id: i64,
    pub username: Option<String>,
    pub first_name: String,
    pub can_join_groups: Option<bool>,
    pub can_read_all_group_messages: Option<bool>,
    pub supports_inline_queries: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct TelegramSetupChat {
    pub id: String,
    pub kind: String,
    pub title: Option<String>,
    pub username: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct TelegramSetupStep {
    pub id: &'static str,
    pub label: &'static str,
    pub status: &'static str,
    pub code: Option<String>,
    pub message: String,
    pub hint: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct TelegramSetupPreset {
    pub id: &'static str,
    pub label: &'static str,
    pub description: &'static str,
    pub telegram_enabled: bool,
}

#[derive(Debug, Serialize)]
pub struct TelegramBotLinkResponse {
    pub session_id: Option<Uuid>,
    pub code: String,
    pub code_expires_at: Option<i64>,
    pub start_url: Option<String>,
    pub linked: bool,
    pub chat_id: Option<String>,
    pub bot: Option<TelegramSetupBot>,
    pub chat: Option<TelegramSetupChat>,
    pub message: String,
}

#[derive(Debug, Serialize)]
pub struct AdminTelegramSettingsResponse {
    pub workspace_bot_configured: bool,
    pub workspace_bot_source: String,
}

pub async fn get_settings(
    state: &AppState,
    user_id: Uuid,
) -> Result<TelegramSettingsResponse, ApiError> {
    let repo = UserRepository::new(state.db().pool().clone());
    let profile = repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .unwrap_or_else(|| empty_profile(user_id));

    Ok(TelegramSettingsResponse::from_settings(
        parse_telegram_settings(&profile.settings),
        workspace_bot_available(state),
    ))
}

pub async fn setup_status(
    state: &AppState,
    user_id: Uuid,
) -> Result<TelegramSetupResponse, ApiError> {
    check_setup(state, user_id, TelegramSetupCheckRequest::default()).await
}

pub async fn bot_link_status(
    state: &AppState,
    user_id: Uuid,
) -> Result<TelegramBotLinkResponse, ApiError> {
    build_bot_link_status(state, user_id, None, false, false).await
}

pub async fn refresh_bot_link(
    state: &AppState,
    user_id: Uuid,
    req: TelegramBotLinkRequest,
) -> Result<TelegramBotLinkResponse, ApiError> {
    build_bot_link_status(state, user_id, req.bot_token.as_deref(), false, true).await
}

pub async fn complete_bot_link(
    state: &AppState,
    user_id: Uuid,
    req: TelegramBotLinkRequest,
) -> Result<TelegramBotLinkResponse, ApiError> {
    build_bot_link_status(state, user_id, req.bot_token.as_deref(), true, false).await
}

pub async fn try_complete_bot_link_from_control_update(
    state: &AppState,
    update: &TelegramControlUpdate,
    bot_token_override: Option<&str>,
) -> Result<bool, ApiError> {
    if let Some(callback) = update.callback_query.as_ref() {
        let Some(session_id) = callback
            .data
            .as_deref()
            .and_then(transfer_callback_session_id)
        else {
            return Ok(false);
        };
        let Some(message) = callback.message.as_ref() else {
            answer_bot_link_callback(state, None, &callback.id).await;
            return Ok(true);
        };
        let link_repo = TelegramBotLinkSessionRepository::new(state.db().pool().clone());
        let Some(session) = link_repo
            .pending_by_id(session_id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
        else {
            answer_bot_link_callback(state, None, &callback.id).await;
            return Ok(true);
        };
        complete_bot_link_from_control_message(state, &link_repo, session, update, message, true)
            .await?;
        answer_bot_link_callback(state, None, &callback.id).await;
        return Ok(true);
    }

    let Some(message) = update.message.as_ref() else {
        return Ok(false);
    };
    let Some(candidate) = extract_link_code_candidate(message.text.as_deref()) else {
        return send_unlinked_bot_link_help(state, message, bot_token_override, update.update_id)
            .await;
    };
    if !looks_like_link_code_candidate(candidate) {
        return send_unlinked_bot_link_help(state, message, bot_token_override, update.update_id)
            .await;
    }

    let normalized = normalize_telegram_bot_link_code(candidate);
    let link_repo = TelegramBotLinkSessionRepository::new(state.db().pool().clone());
    let Some(session) = link_repo
        .latest_pending_for_code(candidate, &normalized)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return send_unlinked_bot_link_help(state, message, bot_token_override, update.update_id)
            .await;
    };

    complete_bot_link_from_control_message(state, &link_repo, session, update, message, false)
        .await?;
    Ok(true)
}

pub async fn check_setup(
    state: &AppState,
    user_id: Uuid,
    req: TelegramSetupCheckRequest,
) -> Result<TelegramSetupResponse, ApiError> {
    let profile = load_profile_or_empty(state, user_id).await?;
    let telegram = parse_telegram_settings(&profile.settings);
    let preferences = parse_notification_preferences(&profile.settings);
    let token = resolve_setup_token(
        req.bot_token.as_deref(),
        telegram.bot_token.as_deref(),
        telegram.bot_mode.as_deref(),
        workspace_bot_available(state),
    );
    let chat_id = req
        .chat_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
        .or(preferences.telegram_chat_id);
    let mut steps = Vec::new();
    let mut bot = None;
    let mut chat = None;

    if !token.available {
        steps.push(step(
            "bot_token",
            "Bot token",
            "error",
            Some("missing_token"),
            "Telegram bot token is not configured.",
            Some("Create a bot with BotFather and paste the token, or configure a workspace default token."),
        ));
        steps.push(pending_step(
            "chat",
            "Chat destination",
            "Add a token before checking chat access.",
        ));
        steps.push(pending_step(
            "text_permission",
            "Text permission",
            "Check chat access before sending a test message.",
        ));
        steps.push(pending_step(
            "photo_permission",
            "Photo permission",
            "Photo check is available after token and chat are valid.",
        ));
        return Ok(setup_response(false, token, chat_id, bot, chat, steps));
    }

    match state
        .notification_service()
        .verify_telegram_bot(&profile.settings, token.override_token.as_deref())
        .await
    {
        Ok(profile) => {
            steps.push(step(
                "bot_token",
                "Bot token",
                "ok",
                None,
                "Bot token is valid.",
                None,
            ));
            bot = Some(TelegramSetupBot {
                id: profile.id,
                username: profile.username,
                first_name: profile.first_name,
                can_join_groups: profile.can_join_groups,
                can_read_all_group_messages: profile.can_read_all_group_messages,
                supports_inline_queries: profile.supports_inline_queries,
            });
        }
        Err(error) => {
            let classified = classify_telegram_error(&error.message, error.provider_status);
            steps.push(step(
                "bot_token",
                "Bot token",
                "error",
                Some(&classified.code),
                classified.message,
                Some(&classified.hint),
            ));
            steps.push(pending_step(
                "chat",
                "Chat destination",
                "Fix the token before checking chat access.",
            ));
            steps.push(pending_step(
                "text_permission",
                "Text permission",
                "Fix the token before sending a test message.",
            ));
            steps.push(pending_step(
                "photo_permission",
                "Photo permission",
                "Fix the token before checking photo permission.",
            ));
            return Ok(setup_response(false, token, chat_id, bot, chat, steps));
        }
    }

    let Some(chat_id_value) = chat_id.as_deref() else {
        steps.push(step(
            "chat",
            "Chat destination",
            "pending",
            Some("missing_chat_id"),
            "Telegram chat_id is not configured.",
            Some("Send a message to the bot, add it to a group/channel, then provide the numeric chat_id or @channel username."),
        ));
        steps.push(pending_step(
            "text_permission",
            "Text permission",
            "Provide chat_id before sending a test message.",
        ));
        steps.push(pending_step(
            "photo_permission",
            "Photo permission",
            "Provide chat_id before checking photo permission.",
        ));
        return Ok(setup_response(false, token, chat_id, bot, chat, steps));
    };

    match state
        .notification_service()
        .inspect_telegram_chat(
            &profile.settings,
            token.override_token.as_deref(),
            chat_id_value,
        )
        .await
    {
        Ok(profile) => {
            steps.push(step(
                "chat",
                "Chat destination",
                "ok",
                None,
                "Chat destination is reachable.",
                None,
            ));
            chat = Some(TelegramSetupChat {
                id: profile.id,
                kind: profile.kind,
                title: profile.title,
                username: profile.username,
            });
        }
        Err(error) => {
            let classified = classify_telegram_error(&error.message, error.provider_status);
            steps.push(step(
                "chat",
                "Chat destination",
                "error",
                Some(&classified.code),
                classified.message,
                Some(&classified.hint),
            ));
            steps.push(pending_step(
                "text_permission",
                "Text permission",
                "Fix chat access before sending a test message.",
            ));
            steps.push(pending_step(
                "photo_permission",
                "Photo permission",
                "Fix chat access before checking photo permission.",
            ));
            return Ok(setup_response(false, token, chat_id, bot, chat, steps));
        }
    }

    let text_ok = if req.send_test_message.unwrap_or(false) {
        match state
            .notification_service()
            .send_telegram_setup_text_test(
                &profile.settings,
                token.override_token.as_deref(),
                chat_id_value,
            )
            .await
        {
            Ok(_) => {
                steps.push(step(
                    "text_permission",
                    "Text permission",
                    "ok",
                    None,
                    "Text test message was delivered.",
                    None,
                ));
                true
            }
            Err(error) => {
                let classified = classify_telegram_error(&error.message, error.provider_status);
                steps.push(step(
                    "text_permission",
                    "Text permission",
                    "error",
                    Some(&classified.code),
                    classified.message,
                    Some(&classified.hint),
                ));
                false
            }
        }
    } else {
        steps.push(step(
            "text_permission",
            "Text permission",
            "pending",
            Some("test_not_sent"),
            "Text delivery has not been tested yet.",
            Some("Run setup check with send_test_message=true. The message is clearly marked as a setup test, not a trading signal."),
        ));
        false
    };

    if req.send_photo_test.unwrap_or(false) {
        match state
            .notification_service()
            .send_telegram_setup_photo_test(
                &profile.settings,
                token.override_token.as_deref(),
                chat_id_value,
            )
            .await
        {
            Ok(_) => steps.push(step(
                "photo_permission",
                "Photo permission",
                "ok",
                None,
                "Photo test message was delivered.",
                None,
            )),
            Err(error) => {
                let classified = classify_telegram_error(&error.message, error.provider_status);
                steps.push(step(
                    "photo_permission",
                    "Photo permission",
                    "error",
                    Some(&classified.code),
                    classified.message,
                    Some(&classified.hint),
                ));
            }
        }
    } else {
        steps.push(step(
            "photo_permission",
            "Photo permission",
            "skipped",
            Some("photo_test_not_requested"),
            "Photo delivery was not tested.",
            Some("Run setup check with send_photo_test=true when Signal Cards or chart snapshots are enabled."),
        ));
    }

    Ok(setup_response(text_ok, token, chat_id, bot, chat, steps))
}

async fn build_bot_link_status(
    state: &AppState,
    user_id: Uuid,
    bot_token_override: Option<&str>,
    complete: bool,
    refresh: bool,
) -> Result<TelegramBotLinkResponse, ApiError> {
    let profile = load_profile_or_empty(state, user_id).await?;
    let telegram = parse_telegram_settings(&profile.settings);
    let preferences = parse_notification_preferences(&profile.settings);
    let token = resolve_setup_token(
        bot_token_override,
        telegram.bot_token.as_deref(),
        telegram.bot_mode.as_deref(),
        workspace_bot_available(state),
    );
    if !token.available {
        return Err(ApiError::invalid_request(
            "Telegram bot token is not configured.",
        ));
    }

    let bot_profile = state
        .notification_service()
        .verify_telegram_bot(&profile.settings, token.override_token.as_deref())
        .await
        .map_err(|error| ApiError::invalid_request(error.message))?;
    let bot = TelegramSetupBot {
        id: bot_profile.id,
        username: bot_profile.username.clone(),
        first_name: bot_profile.first_name,
        can_join_groups: bot_profile.can_join_groups,
        can_read_all_group_messages: bot_profile.can_read_all_group_messages,
        supports_inline_queries: bot_profile.supports_inline_queries,
    };
    let link_repo = TelegramBotLinkSessionRepository::new(state.db().pool().clone());
    if complete {
        if let Some(chat_id) = preferences.telegram_chat_id.as_ref() {
            let session = match link_repo
                .latest_pending_for_user(user_id)
                .await
                .map_err(|error| ApiError::internal(error.to_string()))?
            {
                Some(session) if is_current_telegram_bot_link_code(&session.code) => session,
                _ => create_bot_link_session(&link_repo, user_id).await?,
            };
            let code = session.code.clone();
            let start_url = bot
                .username
                .as_ref()
                .map(|username| format!("https://t.me/{username}?start={code}"));
            let chat = state
                .notification_service()
                .inspect_telegram_chat(&profile.settings, token.override_token.as_deref(), chat_id)
                .await
                .ok()
                .map(|profile| TelegramSetupChat {
                    id: profile.id,
                    kind: profile.kind,
                    title: profile.title,
                    username: profile.username,
                });

            return Ok(TelegramBotLinkResponse {
                session_id: Some(session.id),
                code,
                code_expires_at: Some(session.expires_at.timestamp_millis()),
                start_url,
                linked: true,
                chat_id: Some(chat_id.clone()),
                bot: Some(bot),
                chat,
                message: "Telegram chat is already linked.".to_string(),
            });
        }
    }

    let session = if complete {
        link_repo
            .latest_pending_for_user(user_id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
            .ok_or_else(|| {
                ApiError::invalid_request(
                    "No active Telegram link session. Open the bot link first.",
                )
            })?
    } else if refresh {
        create_bot_link_session(&link_repo, user_id).await?
    } else {
        match link_repo
            .latest_pending_for_user(user_id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
        {
            Some(session) if is_current_telegram_bot_link_code(&session.code) => session,
            None => create_bot_link_session(&link_repo, user_id).await?,
            Some(_) => create_bot_link_session(&link_repo, user_id).await?,
        }
    };
    let code = session.code.clone();
    let start_url = bot
        .username
        .as_ref()
        .map(|username| format!("https://t.me/{username}?start={code}"));

    if !complete {
        return Ok(TelegramBotLinkResponse {
            session_id: Some(session.id),
            code,
            code_expires_at: Some(session.expires_at.timestamp_millis()),
            start_url,
            linked: preferences.telegram_chat_id.is_some(),
            chat_id: preferences.telegram_chat_id,
            bot: Some(bot),
            chat: None,
            message: "Open the bot link, press Start, then run Link chat.".to_string(),
        });
    }

    let updates = state
        .notification_service()
        .poll_telegram_updates(&profile.settings, token.override_token.as_deref())
        .await
        .map_err(|error| ApiError::invalid_request(error.message))?;
    let Some(update) = updates
        .into_iter()
        .rev()
        .find(|update| update_matches_link_code(update.text.as_deref(), &code))
    else {
        return Err(ApiError::invalid_request(
            "No Telegram /start message with this link code was found yet.",
        ));
    };

    if let Some(existing) = UserRepository::new(state.db().pool().clone())
        .find_profile_by_telegram_chat_id(&update.chat.id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    {
        if existing.user_id != user_id {
            return Err(ApiError::conflict(
                "Telegram chat is already linked to another Stratix user.",
            ));
        }
    }

    let mut next_preferences = preferences;
    next_preferences.telegram_enabled = true;
    next_preferences.telegram_chat_id = Some(update.chat.id.clone());

    let mut merged = merge_notification_preferences(&profile.settings, &next_preferences);
    if let Some(override_token) = bot_token_override
        .map(str::trim)
        .filter(|value| !value.is_empty() && !value.starts_with("***"))
    {
        let mut next_telegram = telegram;
        next_telegram.bot_token = Some(override_token.to_string());
        merged = merge_telegram_settings(&merged, &next_telegram);
    }

    UserRepository::new(state.db().pool().clone())
        .update_profile(user_id, None, None, None, None, Some(merged))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;

    let session = link_repo
        .consume(session.id, &update.chat.id, update.update_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let chat = TelegramSetupChat {
        id: update.chat.id.clone(),
        kind: update.chat.kind,
        title: update.chat.title,
        username: update.chat.username,
    };

    Ok(TelegramBotLinkResponse {
        session_id: Some(session.id),
        code,
        code_expires_at: Some(session.expires_at.timestamp_millis()),
        start_url,
        linked: true,
        chat_id: Some(update.chat.id),
        bot: Some(bot),
        chat: Some(chat),
        message: format!(
            "Telegram chat linked from update {}. Test delivery can now send messages.",
            update.update_id
        ),
    })
}

async fn complete_bot_link_from_control_message(
    state: &AppState,
    link_repo: &TelegramBotLinkSessionRepository,
    session: TelegramBotLinkSessionRecord,
    update: &TelegramControlUpdate,
    message: &TelegramControlMessage,
    allow_transfer: bool,
) -> Result<(), ApiError> {
    let chat_id = control_chat_id(&message.chat.id);
    let user_repo = UserRepository::new(state.db().pool().clone());
    let profile = user_repo
        .get_profile(session.user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;

    if let Some(existing) = user_repo
        .find_profile_by_telegram_chat_id(&chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    {
        if existing.user_id != session.user_id {
            if !allow_transfer {
                send_bot_link_transfer_prompt(
                    state,
                    &profile.settings,
                    session.user_id,
                    &chat_id,
                    &session.id,
                    update.update_id,
                )
                .await;
                return Ok(());
            }
            unlink_existing_telegram_chat(&user_repo, existing).await?;
        }
    }

    let mut preferences = parse_notification_preferences(&profile.settings);
    preferences.telegram_enabled = true;
    preferences.telegram_chat_id = Some(chat_id.clone());
    let merged = merge_notification_preferences(&profile.settings, &preferences);

    user_repo
        .update_profile(
            session.user_id,
            None,
            None,
            None,
            None,
            Some(merged.clone()),
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;

    link_repo
        .consume(session.id, &chat_id, update.update_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    send_bot_link_reply(
        state,
        &merged,
        session.user_id,
        &chat_id,
        "Готово, Telegram подключен к Stratix.\nТеперь сюда будут приходить сигналы, статусы ботов и ответы AI.",
        &session.id,
        update.update_id,
        "linked",
    )
    .await;

    Ok(())
}

pub async fn update_settings(
    state: &AppState,
    user_id: Uuid,
    req: UpdateTelegramSettingsRequest,
) -> Result<TelegramSettingsResponse, ApiError> {
    let repo = UserRepository::new(state.db().pool().clone());
    let profile = repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let current_settings = profile
        .map(|profile| profile.settings)
        .unwrap_or_else(|| serde_json::Value::Object(Default::default()));

    let mut telegram = parse_telegram_settings(&current_settings);
    if let Some(token) = req.bot_token {
        let trimmed = token.trim();
        telegram.bot_token = if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        };
    }
    if let Some(mode) = req.bot_mode {
        telegram.bot_mode = Some(normalize_bot_mode(Some(&mode)));
    }

    let merged = merge_telegram_settings(&current_settings, &telegram);
    repo.update_profile(user_id, None, None, None, None, Some(merged))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;

    Ok(TelegramSettingsResponse::from_settings(
        telegram,
        workspace_bot_available(state),
    ))
}

pub async fn get_admin_settings(
    state: &AppState,
) -> Result<AdminTelegramSettingsResponse, ApiError> {
    let override_token = state
        .global_settings_repo()
        .get(WORKSPACE_TELEGRAM_BOT_TOKEN_KEY)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .and_then(|record| string_from_json(&record.value));
    let config_token = state
        .telegram_config()
        .bot_token
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let source = if override_token.is_some() {
        "override"
    } else if config_token.is_some() {
        "env"
    } else {
        "default"
    };

    Ok(AdminTelegramSettingsResponse {
        workspace_bot_configured: override_token.is_some() || config_token.is_some(),
        workspace_bot_source: source.to_string(),
    })
}

pub async fn update_admin_settings(
    state: &AppState,
    actor_id: Uuid,
    req: UpdateAdminTelegramSettingsRequest,
) -> Result<AdminTelegramSettingsResponse, ApiError> {
    if req.clear_bot_token {
        state
            .global_settings_repo()
            .delete(WORKSPACE_TELEGRAM_BOT_TOKEN_KEY)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
        state
            .notification_service()
            .set_telegram_default_bot_token_override(None);
    } else if let Some(token) = req.bot_token {
        if let Some(token) = trimmed_optional(token) {
            state
                .global_settings_repo()
                .upsert(
                    WORKSPACE_TELEGRAM_BOT_TOKEN_KEY,
                    &serde_json::json!(&token),
                    Some("Updated from admin Telegram settings"),
                    actor_id,
                )
                .await
                .map_err(|error| ApiError::internal(error.to_string()))?;
            state
                .notification_service()
                .set_telegram_default_bot_token_override(Some(token));
        }
    }

    get_admin_settings(state).await
}

fn workspace_bot_available(state: &AppState) -> bool {
    state.notification_service().telegram_available()
}

fn empty_profile(user_id: Uuid) -> UserProfileRecord {
    UserProfileRecord {
        user_id,
        display_name: None,
        locale: None,
        timezone: None,
        theme_id: None,
        settings: serde_json::Value::Object(Default::default()),
    }
}

async fn load_profile_or_empty(
    state: &AppState,
    user_id: Uuid,
) -> Result<UserProfileRecord, ApiError> {
    let repo = UserRepository::new(state.db().pool().clone());
    Ok(repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .unwrap_or_else(|| empty_profile(user_id)))
}

#[derive(Debug)]
struct ResolvedSetupToken {
    available: bool,
    source: String,
    redacted: Option<String>,
    override_token: Option<String>,
}

fn resolve_setup_token(
    request_token: Option<&str>,
    personal_token: Option<&str>,
    bot_mode: Option<&str>,
    workspace_default_available: bool,
) -> ResolvedSetupToken {
    if let Some(token) = request_token
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        return ResolvedSetupToken {
            available: true,
            source: "request_override".to_string(),
            redacted: redact_secret(Some(token)),
            override_token: Some(token.to_string()),
        };
    }
    let personal_token = personal_token
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let mode = normalize_bot_mode(bot_mode);
    let source = effective_bot_source(&mode, personal_token.is_some(), workspace_default_available);
    if source == "personal_bot" {
        return ResolvedSetupToken {
            available: true,
            source: "personal_bot".to_string(),
            redacted: redact_secret(personal_token),
            override_token: None,
        };
    }
    if source == "not_configured" {
        return ResolvedSetupToken {
            available: false,
            source: "not_configured".to_string(),
            redacted: None,
            override_token: None,
        };
    }
    ResolvedSetupToken {
        available: workspace_default_available,
        source: "workspace_default".to_string(),
        redacted: None,
        override_token: None,
    }
}

fn trimmed_optional(value: String) -> Option<String> {
    let trimmed = value.trim();
    (!trimmed.is_empty()).then(|| trimmed.to_string())
}

fn string_from_json(value: &serde_json::Value) -> Option<String> {
    value
        .as_str()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

async fn create_bot_link_session(
    repo: &TelegramBotLinkSessionRepository,
    user_id: Uuid,
) -> Result<TelegramBotLinkSessionRecord, ApiError> {
    repo.create_account_code(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))
}

async fn unlink_existing_telegram_chat(
    user_repo: &UserRepository,
    profile: UserProfileRecord,
) -> Result<(), ApiError> {
    let mut preferences = parse_notification_preferences(&profile.settings);
    preferences.telegram_enabled = false;
    preferences.telegram_chat_id = None;
    let merged = merge_notification_preferences(&profile.settings, &preferences);

    user_repo
        .update_profile(profile.user_id, None, None, None, None, Some(merged))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;

    Ok(())
}

fn update_matches_link_code(text: Option<&str>, code: &str) -> bool {
    extract_link_code_candidate(text)
        .map(|candidate| link_code_matches(candidate, code))
        .unwrap_or(false)
}

fn extract_link_code_candidate(text: Option<&str>) -> Option<&str> {
    let text = text.map(str::trim).filter(|value| !value.is_empty())?;
    let mut parts = text.split_whitespace();
    let first = parts.next()?;
    if first == "/start" || first.starts_with("/start@") {
        return parts
            .next()
            .map(str::trim)
            .filter(|value| !value.is_empty());
    }
    Some(text)
}

fn link_code_matches(candidate: &str, code: &str) -> bool {
    let candidate = candidate.trim();
    let code = code.trim();
    if candidate.eq_ignore_ascii_case(code) {
        return true;
    }
    let normalized_candidate = normalize_telegram_bot_link_code(candidate);
    !normalized_candidate.is_empty()
        && normalized_candidate == normalize_telegram_bot_link_code(code)
}

fn looks_like_link_code_candidate(candidate: &str) -> bool {
    let candidate = candidate.trim();
    if candidate.len() < 4 || candidate.len() > 64 {
        return false;
    }
    normalize_telegram_bot_link_code(candidate).len() >= 8
        || candidate.to_ascii_lowercase().starts_with("pine_")
}

fn control_chat_id(value: &Value) -> String {
    value
        .as_i64()
        .map(|id| id.to_string())
        .or_else(|| value.as_str().map(ToOwned::to_owned))
        .unwrap_or_else(|| value.to_string())
}

fn transfer_callback_data(session_id: &Uuid) -> String {
    format!("{TELEGRAM_LINK_TRANSFER_CALLBACK_PREFIX}{session_id}")
}

fn transfer_callback_session_id(value: &str) -> Option<Uuid> {
    value
        .trim()
        .strip_prefix(TELEGRAM_LINK_TRANSFER_CALLBACK_PREFIX)
        .and_then(|value| Uuid::parse_str(value).ok())
}

async fn send_unlinked_bot_link_help(
    state: &AppState,
    message: &TelegramControlMessage,
    bot_token_override: Option<&str>,
    _update_id: i64,
) -> Result<bool, ApiError> {
    let chat_id = control_chat_id(&message.chat.id);
    if UserRepository::new(state.db().pool().clone())
        .find_profile_by_telegram_chat_id(&chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .is_some()
    {
        return Ok(false);
    }

    let settings = Value::Object(Default::default());
    let payload = DeliveryPayload::telegram_card(
        "Я пока не вижу код подключения.\n\nОткройте Telegram в Stratix, скопируйте короткий код вида A7F4-C2D9 и отправьте его сюда.",
        Vec::new(),
        Some(telegram_menu_photo()),
    );
    if let Err(error) = state
        .notification_service()
        .send_telegram_payload_direct(&settings, bot_token_override, &chat_id, payload)
        .await
    {
        tracing::warn!(
            chat_id,
            error = %error.message,
            "Telegram unlinked bot help delivery failed"
        );
    }
    Ok(true)
}

async fn send_bot_link_transfer_prompt(
    state: &AppState,
    settings: &Value,
    user_id: Uuid,
    chat_id: &str,
    session_id: &Uuid,
    update_id: i64,
) {
    let text = "Этот Telegram-чат уже привязан к другому аккаунту Stratix.\n\nЕсли продолжить, чат отвяжется от прежнего аккаунта и подключится к этому.";
    send_bot_link_payload(
        state,
        settings,
        user_id,
        chat_id,
        DeliveryPayload::telegram_card(
            text,
            vec![DeliveryButton::callback(
                "Подключить здесь",
                transfer_callback_data(session_id),
            )],
            Some(telegram_menu_photo()),
        ),
        session_id,
        update_id,
        "transfer_prompt",
    )
    .await;
}

async fn send_bot_link_reply(
    state: &AppState,
    settings: &Value,
    user_id: Uuid,
    chat_id: &str,
    text: &str,
    session_id: &Uuid,
    update_id: i64,
    kind: &str,
) {
    send_bot_link_payload(
        state,
        settings,
        user_id,
        chat_id,
        DeliveryPayload::telegram_card(text, Vec::new(), Some(telegram_menu_photo())),
        session_id,
        update_id,
        kind,
    )
    .await;
}

async fn send_bot_link_payload(
    state: &AppState,
    settings: &Value,
    user_id: Uuid,
    chat_id: &str,
    payload: DeliveryPayload,
    session_id: &Uuid,
    update_id: i64,
    kind: &str,
) {
    let source_id = session_id.to_string();
    let correlation_id = update_id.to_string();
    let idempotency_key = format!("telegram-bot-link:{source_id}:{update_id}:{kind}");
    if let Err(error) = state
        .notification_service()
        .send_telegram_payload_destination(
            state.db().pool(),
            settings,
            user_id,
            "chat",
            chat_id,
            payload,
            DeliveryAuditContext {
                event_kind: "telegram_bot_link",
                source_kind: Some(kind),
                source_id: Some(&source_id),
                correlation_id: Some(&correlation_id),
                idempotency_key: Some(&idempotency_key),
            },
        )
        .await
    {
        tracing::warn!(error = %error, "Telegram bot link reply delivery failed");
    }
}

async fn answer_bot_link_callback(state: &AppState, settings: Option<&Value>, callback_id: &str) {
    let empty_settings = Value::Object(Default::default());
    let settings = settings.unwrap_or(&empty_settings);
    if let Err(error) = state
        .notification_service()
        .answer_telegram_callback_query(settings, callback_id)
        .await
    {
        tracing::warn!(
            callback_id,
            error = %error.message,
            "Telegram bot link callback answer failed"
        );
    }
}

fn setup_response(
    ready: bool,
    token: ResolvedSetupToken,
    chat_id: Option<String>,
    bot: Option<TelegramSetupBot>,
    chat: Option<TelegramSetupChat>,
    steps: Vec<TelegramSetupStep>,
) -> TelegramSetupResponse {
    TelegramSetupResponse {
        ready,
        token_source: token.source,
        bot_token: token.redacted,
        chat_id,
        bot,
        chat,
        steps,
        presets: setup_presets(),
        instructions: setup_instructions(),
    }
}

fn step(
    id: &'static str,
    label: &'static str,
    status: &'static str,
    code: Option<&str>,
    message: impl Into<String>,
    hint: Option<&str>,
) -> TelegramSetupStep {
    TelegramSetupStep {
        id,
        label,
        status,
        code: code.map(ToOwned::to_owned),
        message: message.into(),
        hint: hint.map(ToOwned::to_owned),
    }
}

fn pending_step(id: &'static str, label: &'static str, message: &'static str) -> TelegramSetupStep {
    step(id, label, "pending", None, message, None)
}

struct ClassifiedTelegramError {
    code: String,
    message: String,
    hint: String,
}

fn classify_telegram_error(message: &str, status: Option<i32>) -> ClassifiedTelegramError {
    let normalized = message.to_ascii_lowercase();
    let (code, hint) = if status == Some(401) || normalized.contains("unauthorized") {
        (
            "invalid_token",
            "Check that the token was copied from BotFather without extra spaces.",
        )
    } else if normalized.contains("chat not found") || normalized.contains("not found") {
        (
            "chat_not_found",
            "Open the chat, send a message to the bot, or add the bot to the group/channel before checking again.",
        )
    } else if status == Some(403) || normalized.contains("forbidden") {
        (
            "bot_not_allowed",
            "Add the bot to the destination and grant permission to post messages.",
        )
    } else if normalized.contains("not enough rights") || normalized.contains("permission") {
        (
            "missing_permissions",
            "Grant the bot permission to send messages in this chat or channel.",
        )
    } else {
        (
            "telegram_api_error",
            "Check the Telegram token, chat_id, network, and Telegram API availability.",
        )
    };
    ClassifiedTelegramError {
        code: code.to_string(),
        message: message.to_string(),
        hint: hint.to_string(),
    }
}

fn setup_presets() -> Vec<TelegramSetupPreset> {
    vec![
        TelegramSetupPreset {
            id: "owner_chat",
            label: "Owner chat",
            description: "Direct operational notifications for the account owner.",
            telegram_enabled: true,
        },
        TelegramSetupPreset {
            id: "sandbox",
            label: "Sandbox",
            description: "Test-only destination for setup checks and dry-run signals.",
            telegram_enabled: true,
        },
        TelegramSetupPreset {
            id: "critical_only",
            label: "Critical only",
            description:
                "Use Telegram only for failures, bot errors, and urgent operational events.",
            telegram_enabled: true,
        },
    ]
}

fn setup_instructions() -> Vec<String> {
    vec![
        "Create a bot with BotFather and paste the token into Telegram settings.".to_string(),
        "For a private chat, send any message to the bot before running the setup check.".to_string(),
        "For a group or channel, add the bot and grant permission to post messages.".to_string(),
        "Use a sandbox chat first; setup test messages are marked as delivery checks, not trading signals.".to_string(),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn request_token_takes_priority_over_personal_and_workspace_tokens() {
        let token =
            resolve_setup_token(Some(" request-token "), Some("personal-token"), None, true);

        assert!(token.available);
        assert_eq!(token.source, "request_override");
        assert_eq!(token.redacted.as_deref(), Some("***oken"));
        assert_eq!(token.override_token.as_deref(), Some("request-token"));
    }

    #[test]
    fn personal_token_takes_priority_over_workspace_default() {
        let token = resolve_setup_token(None, Some("personal-token"), None, true);

        assert!(token.available);
        assert_eq!(token.source, "personal_bot");
        assert_eq!(token.redacted.as_deref(), Some("***oken"));
        assert!(token.override_token.is_none());
    }

    #[test]
    fn telegram_errors_are_classified_for_setup_ui() {
        let invalid = classify_telegram_error("Unauthorized", Some(401));
        assert_eq!(invalid.code, "invalid_token");

        let forbidden = classify_telegram_error("Forbidden: bot was kicked", Some(403));
        assert_eq!(forbidden.code, "bot_not_allowed");

        let missing_chat = classify_telegram_error("Bad Request: chat not found", Some(400));
        assert_eq!(missing_chat.code, "chat_not_found");
    }

    #[test]
    fn telegram_link_code_matches_start_messages() {
        let code =
            crate::repositories::telegram_bot_link_session_repo::new_telegram_bot_link_code();

        assert_eq!(code.len(), 9);
        assert!(is_current_telegram_bot_link_code(&code));
        assert_eq!(normalize_telegram_bot_link_code(&code).len(), 8);
        assert!(update_matches_link_code(Some(&code), &code));
        assert!(update_matches_link_code(
            Some(&format!("/start {code}")),
            &code
        ));
        assert!(update_matches_link_code(
            Some(&code.replace('-', "").to_ascii_lowercase()),
            &code
        ));
        assert!(update_matches_link_code(
            Some(&format!(
                "/start@Stratix_general_bot {}",
                code.to_ascii_lowercase()
            )),
            &code
        ));
        assert!(!update_matches_link_code(Some("/start other"), &code));
    }

    #[test]
    fn telegram_link_transfer_callback_round_trips_inside_telegram_limit() {
        let session_id = Uuid::new_v4();
        let data = transfer_callback_data(&session_id);

        assert!(data.len() <= 64);
        assert_eq!(transfer_callback_session_id(&data), Some(session_id));
        assert_eq!(transfer_callback_session_id("tgctl:menu"), None);
    }
}
