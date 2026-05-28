use chrono::Utc;
use serde_json::json;
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::session_repo::SessionRepository;
use crate::repositories::user_action_log_repo::UserActionLogParams;
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;

mod types;

pub use types::{
    AuthResponse, LoginRequest, MeResponse, OAuthCallbackQuery, OAuthStartResponse, RefreshRequest,
    RegisterRequest,
};
pub(crate) use types::{OAuthStateEntry, SessionCacheEntry};

pub(crate) fn refresh_cache_key(token_hash: &str) -> String {
    format!("auth:refresh:{}", token_hash)
}

pub(crate) fn refresh_cache_ttl(state: &AppState) -> u64 {
    state.auth().refresh_ttl().num_seconds().max(1) as u64
}

pub async fn register(state: &AppState, req: RegisterRequest) -> Result<AuthResponse, ApiError> {
    let email = req.email.trim().to_lowercase();
    if email.is_empty() || !email.contains('@') {
        return Err(ApiError::invalid_request("Invalid email"));
    }
    if req.password.len() < 8 {
        return Err(ApiError::invalid_request(
            "Password must be at least 8 characters",
        ));
    }

    let user_repo = UserRepository::new(state.db().pool().clone());
    let existing = user_repo
        .get_by_email(&email)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if existing.is_some() {
        return Err(ApiError::conflict("Email already registered"));
    }

    let password_hash = state
        .passwords()
        .hash_password(&req.password)
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let user = user_repo
        .create_user(&email, &password_hash, req.display_name.as_deref())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    state
        .authorization_repo()
        .grant_default_workspace_role(user.id, Some(user.id))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    record_auth_action(state, Some(user.id), "auth.register", true, None).await;

    let session_repo = SessionRepository::new(state.db().pool().clone());
    issue_session(state, &session_repo, user.id).await
}

pub async fn login(state: &AppState, req: LoginRequest) -> Result<AuthResponse, ApiError> {
    let email = req.email.trim().to_lowercase();
    let user_repo = UserRepository::new(state.db().pool().clone());
    let user = user_repo
        .get_by_email(&email)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::unauthorized("Invalid credentials"))?;
    if user.status != "active" {
        record_auth_action(
            state,
            Some(user.id),
            "auth.login",
            false,
            Some("inactive_account"),
        )
        .await;
        return Err(ApiError::unauthorized("Invalid credentials"));
    }

    let ok = state
        .passwords()
        .verify_password(&req.password, &user.password_hash)
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if !ok {
        record_auth_action(
            state,
            Some(user.id),
            "auth.login",
            false,
            Some("bad_password"),
        )
        .await;
        return Err(ApiError::unauthorized("Invalid credentials"));
    }

    let session_repo = SessionRepository::new(state.db().pool().clone());
    let response = issue_session(state, &session_repo, user.id).await?;
    record_auth_action(state, Some(user.id), "auth.login", true, None).await;
    Ok(response)
}

pub async fn current_user(state: &AppState, user_id: Uuid) -> Result<MeResponse, ApiError> {
    let user_repo = UserRepository::new(state.db().pool().clone());
    let user = user_repo
        .get_by_id(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("User not found"))?;
    let profile = user_repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let access = state
        .authorization_repo()
        .snapshot_for_user(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(MeResponse {
        id: user.id.to_string(),
        email: user.email,
        display_name: profile.and_then(|profile| profile.display_name),
        roles: access.roles,
        permissions: access.permissions,
        is_admin: access.is_admin,
    })
}

pub async fn refresh(state: &AppState, req: RefreshRequest) -> Result<AuthResponse, ApiError> {
    let session_repo = SessionRepository::new(state.db().pool().clone());
    let refresh_hash = state.auth().hash_refresh_token(&req.refresh_token);
    let cache_key = refresh_cache_key(&refresh_hash);
    let now = Utc::now().timestamp();
    let mut session_id = None;
    let mut session_user_id = None;
    if let Some(cached) = state
        .cache()
        .get_json::<SessionCacheEntry>(&cache_key, refresh_cache_ttl(state))
        .await
    {
        if cached.expires_at > now {
            session_id = Some(cached.session_id);
            session_user_id = Some(cached.user_id);
        } else {
            state.cache().del(&cache_key).await;
        }
    }

    let (session_id, session_user_id) =
        if let (Some(id), Some(user_id)) = (session_id, session_user_id) {
            (id, user_id)
        } else {
            let session = session_repo
                .find_active_by_hash(&refresh_hash)
                .await
                .map_err(|error| ApiError::internal(error.to_string()))?
                .ok_or_else(|| ApiError::unauthorized("Invalid refresh token"))?;
            (session.id, session.user_id)
        };

    session_repo
        .revoke(session_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    state.cache().del(&cache_key).await;

    ensure_active_user(state, session_user_id).await?;
    issue_session(state, &session_repo, session_user_id).await
}

async fn issue_session(
    state: &AppState,
    session_repo: &SessionRepository,
    user_id: Uuid,
) -> Result<AuthResponse, ApiError> {
    let access_token = state
        .auth()
        .sign_access_token(user_id)
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let refresh_token = state.auth().new_refresh_token();
    let refresh_hash = state.auth().hash_refresh_token(&refresh_token);
    let expires_at = Utc::now() + state.auth().refresh_ttl();
    let session = session_repo
        .create(user_id, &refresh_hash, expires_at)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    state
        .cache()
        .set_json(
            &refresh_cache_key(&refresh_hash),
            &SessionCacheEntry {
                session_id: session.id,
                user_id: session.user_id,
                expires_at: session.expires_at.timestamp(),
            },
            refresh_cache_ttl(state),
        )
        .await;

    Ok(AuthResponse {
        access_token,
        refresh_token,
        expires_in: state.auth().access_ttl().num_seconds(),
    })
}

async fn ensure_active_user(state: &AppState, user_id: Uuid) -> Result<(), ApiError> {
    let user = state
        .user_repo()
        .get_by_id(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::unauthorized("Invalid refresh token"))?;
    if user.status == "active" {
        Ok(())
    } else {
        record_auth_action(
            state,
            Some(user_id),
            "auth.refresh",
            false,
            Some("inactive_account"),
        )
        .await;
        Err(ApiError::unauthorized("Invalid refresh token"))
    }
}

async fn record_auth_action(
    state: &AppState,
    user_id: Option<Uuid>,
    action: &'static str,
    success: bool,
    reason: Option<&'static str>,
) {
    let metadata = reason
        .map(|reason| json!({ "reason": reason }))
        .unwrap_or_else(|| json!({}));
    let target_id = user_id.map(|id| id.to_string());
    let _ = state
        .user_action_log_repo()
        .record(UserActionLogParams {
            user_id,
            action,
            category: "auth",
            risk_level: "low",
            method: None,
            path: None,
            status_code: None,
            success,
            source: "api",
            target_kind: Some("user"),
            target_id: target_id.as_deref(),
            request_id: None,
            ip_hash: None,
            user_agent: None,
            duration_ms: None,
            metadata,
        })
        .await;
}
