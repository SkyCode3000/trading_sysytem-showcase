use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::BTreeSet;
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::account_security_repo::{
    AccountInviteRecord, AccountSecurityRepository, LoginAttemptRecord,
};
use crate::repositories::session_repo::{SessionMetadata, SessionRecord};
use crate::repositories::user_action_log_repo::UserActionLogParams;
use crate::repositories::user_repo::UserRepository;
use crate::services::auth::{
    issue_session, AcceptInviteRequest, AuthRequestContext, AuthResponse,
    CompletePasswordResetRequest, GenericSecurityResponse, PasswordResetRequest,
    VerifyEmailRequest,
};
use crate::services::query::{bounded_days, bounded_limit};
use crate::state::AppState;

const DEFAULT_INVITE_DAYS: i64 = 7;
const MAX_INVITE_DAYS: i64 = 30;
const PASSWORD_RESET_HOURS: i64 = 2;
const EMAIL_VERIFY_DAYS: i64 = 3;

#[derive(Debug, Deserialize)]
pub struct ListInvitesQuery {
    pub include_closed: Option<bool>,
    pub limit: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct CreateInviteRequest {
    pub email: String,
    pub display_name: Option<String>,
    pub roles: Option<Vec<String>>,
    pub expires_in_days: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct InviteResponse {
    pub id: String,
    pub email: String,
    pub display_name: Option<String>,
    pub roles: Vec<String>,
    pub status: String,
    pub invited_by: Option<String>,
    pub user_id: Option<String>,
    pub expires_at: DateTime<Utc>,
    pub accepted_at: Option<DateTime<Utc>>,
    pub revoked_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub invite_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub invite_url: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct InvitesResponse {
    pub invites: Vec<InviteResponse>,
}

#[derive(Debug, Serialize)]
pub struct SecurityTokenResponse {
    pub token: String,
    pub url: String,
    pub expires_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct SessionResponse {
    pub id: String,
    pub user_id: String,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub revoked_at: Option<DateTime<Utc>>,
    pub user_agent: Option<String>,
    pub ip_hash: Option<String>,
    pub last_used_at: Option<DateTime<Utc>>,
    pub revoked_by: Option<String>,
    pub revoke_reason: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct SessionsResponse {
    pub sessions: Vec<SessionResponse>,
}

#[derive(Debug, Serialize)]
pub struct RevokeSessionsResponse {
    pub revoked: usize,
}

#[derive(Debug, Serialize)]
pub struct LoginAttemptResponse {
    pub id: String,
    pub email: String,
    pub user_id: Option<String>,
    pub success: bool,
    pub reason: Option<String>,
    pub ip_hash: Option<String>,
    pub user_agent: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct LoginHistoryResponse {
    pub attempts: Vec<LoginAttemptResponse>,
}

pub async fn list_own_sessions(
    state: &AppState,
    user_id: Uuid,
) -> Result<SessionsResponse, ApiError> {
    list_user_sessions(state, user_id).await
}

pub async fn list_user_sessions(
    state: &AppState,
    user_id: Uuid,
) -> Result<SessionsResponse, ApiError> {
    let sessions = state
        .session_repo()
        .list_by_user(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .map(session_response)
        .collect();
    Ok(SessionsResponse { sessions })
}

pub async fn revoke_own_session(
    state: &AppState,
    user_id: Uuid,
    session_id: Uuid,
) -> Result<(), ApiError> {
    revoke_user_session(state, user_id, session_id, Some(user_id), "self_revoked").await
}

pub async fn revoke_user_session(
    state: &AppState,
    user_id: Uuid,
    session_id: Uuid,
    actor_id: Option<Uuid>,
    reason: &'static str,
) -> Result<(), ApiError> {
    let session = state
        .session_repo()
        .get(session_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Session not found"))?;
    if session.user_id != user_id {
        return Err(ApiError::not_found("Session not found"));
    }
    state
        .session_repo()
        .revoke_with_reason(session_id, actor_id, Some(reason))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    state
        .cache()
        .del(&crate::services::auth::refresh_cache_key(
            &session.token_hash,
        ))
        .await;
    record_security_action(
        state,
        actor_id.or(Some(user_id)),
        "sessions.revoke",
        user_id,
        json!({ "session_id": session_id, "reason": reason }),
    )
    .await;
    Ok(())
}

pub async fn revoke_own_sessions(
    state: &AppState,
    user_id: Uuid,
) -> Result<RevokeSessionsResponse, ApiError> {
    revoke_user_sessions(state, user_id, Some(user_id), "self_logout_all").await
}

pub async fn revoke_user_sessions(
    state: &AppState,
    user_id: Uuid,
    actor_id: Option<Uuid>,
    reason: &'static str,
) -> Result<RevokeSessionsResponse, ApiError> {
    let sessions = state
        .session_repo()
        .revoke_active_for_user(user_id, actor_id, Some(reason))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    for session in &sessions {
        state
            .cache()
            .del(&crate::services::auth::refresh_cache_key(
                &session.token_hash,
            ))
            .await;
    }
    record_security_action(
        state,
        actor_id.or(Some(user_id)),
        "sessions.revoke_all",
        user_id,
        json!({ "revoked": sessions.len(), "reason": reason }),
    )
    .await;
    Ok(RevokeSessionsResponse {
        revoked: sessions.len(),
    })
}

pub async fn list_login_history(
    state: &AppState,
    user_id: Uuid,
) -> Result<LoginHistoryResponse, ApiError> {
    let repo = AccountSecurityRepository::new(state.db().pool().clone());
    let attempts = repo
        .list_login_attempts(user_id, 50)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .map(login_attempt_response)
        .collect();
    Ok(LoginHistoryResponse { attempts })
}

pub async fn list_invites(
    state: &AppState,
    query: ListInvitesQuery,
) -> Result<InvitesResponse, ApiError> {
    let repo = AccountSecurityRepository::new(state.db().pool().clone());
    let invites = repo
        .list_invites(
            bounded_limit(query.limit, 100, 200),
            query.include_closed.unwrap_or(false),
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .map(|invite| invite_response(invite, None))
        .collect();
    Ok(InvitesResponse { invites })
}

pub async fn create_invite(
    state: &AppState,
    actor_id: Uuid,
    request: CreateInviteRequest,
) -> Result<InviteResponse, ApiError> {
    let email = normalize_email(&request.email)?;
    let roles = normalize_roles(
        state,
        request
            .roles
            .unwrap_or_else(|| vec![crate::authorization::roles::VIEWER.to_string()]),
    )
    .await?;
    let expires_in_days = bounded_days(
        request.expires_in_days,
        DEFAULT_INVITE_DAYS,
        MAX_INVITE_DAYS,
    );
    let token = state.auth().new_refresh_token();
    let token_hash = state.auth().hash_refresh_token(&token);
    let expires_at = Utc::now() + Duration::days(expires_in_days);
    let repo = AccountSecurityRepository::new(state.db().pool().clone());
    let invite = repo
        .create_invite(
            &email,
            request.display_name.as_deref(),
            &token_hash,
            &roles,
            actor_id,
            expires_at,
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    record_security_action(
        state,
        Some(actor_id),
        "invites.create",
        actor_id,
        json!({ "email": email, "roles": roles, "expires_at": expires_at }),
    )
    .await;

    Ok(invite_response(invite, Some(token)))
}

pub async fn revoke_invite(
    state: &AppState,
    actor_id: Uuid,
    invite_id: Uuid,
) -> Result<(), ApiError> {
    let repo = AccountSecurityRepository::new(state.db().pool().clone());
    let changed = repo
        .revoke_invite(invite_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if !changed {
        return Err(ApiError::not_found("Invite not found"));
    }
    record_security_action(
        state,
        Some(actor_id),
        "invites.revoke",
        actor_id,
        json!({ "invite_id": invite_id }),
    )
    .await;
    Ok(())
}

pub async fn accept_invite(
    state: &AppState,
    request: AcceptInviteRequest,
    context: AuthRequestContext,
) -> Result<AuthResponse, ApiError> {
    if request.password.len() < 8 {
        return Err(ApiError::invalid_request(
            "Password must be at least 8 characters",
        ));
    }
    let token_hash = state.auth().hash_refresh_token(request.token.trim());
    let repo = AccountSecurityRepository::new(state.db().pool().clone());
    let invite = repo
        .find_active_invite_by_hash(&token_hash)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::invalid_request("Invalid or expired invite"))?;

    let user_repo = UserRepository::new(state.db().pool().clone());
    if user_repo
        .get_by_email(&invite.email)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .is_some()
    {
        return Err(ApiError::conflict("Email already registered"));
    }

    let password_hash = state
        .passwords()
        .hash_password(&request.password)
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let display_name = request
        .display_name
        .as_deref()
        .or(invite.display_name.as_deref());
    let user = user_repo
        .create_user(
            &invite.email,
            Some(&invite.email),
            &password_hash,
            display_name,
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    state
        .authorization_repo()
        .replace_user_roles(user.id, &invite.roles, invite.invited_by.unwrap_or(user.id))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    repo.accept_invite(invite.id, user.id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    record_security_action(
        state,
        Some(user.id),
        "invites.accept",
        user.id,
        json!({ "invite_id": invite.id, "roles": invite.roles }),
    )
    .await;

    let session_context = SessionMetadata {
        user_agent: context.user_agent.as_deref(),
        ip_hash: context.ip_hash.as_deref(),
    };
    issue_session_with_metadata(state, user.id, session_context).await
}

pub async fn request_password_reset(
    state: &AppState,
    request: PasswordResetRequest,
) -> Result<GenericSecurityResponse, ApiError> {
    let email = normalize_email(&request.email)?;
    let user_repo = UserRepository::new(state.db().pool().clone());
    if let Some(user) = user_repo
        .get_by_email(&email)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .filter(|user| user.status == "active")
    {
        let _ = create_security_token(
            state,
            "password_reset",
            user.id,
            user.email.as_deref().unwrap_or(&email),
            None,
            Duration::hours(PASSWORD_RESET_HOURS),
            json!({ "source": "self_request" }),
        )
        .await?;
    }
    Ok(GenericSecurityResponse { ok: true })
}

pub async fn create_password_reset_token(
    state: &AppState,
    actor_id: Uuid,
    user_id: Uuid,
) -> Result<SecurityTokenResponse, ApiError> {
    let user = state
        .user_repo()
        .get_by_id(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("User not found"))?;
    let token = create_security_token(
        state,
        "password_reset",
        user.id,
        user_identity_label(&user),
        Some(actor_id),
        Duration::hours(PASSWORD_RESET_HOURS),
        json!({ "source": "admin" }),
    )
    .await?;
    record_security_action(
        state,
        Some(actor_id),
        "password_reset.issue",
        user_id,
        json!({ "expires_at": token.expires_at }),
    )
    .await;
    Ok(token)
}

pub async fn complete_password_reset(
    state: &AppState,
    request: CompletePasswordResetRequest,
) -> Result<GenericSecurityResponse, ApiError> {
    if request.password.len() < 8 {
        return Err(ApiError::invalid_request(
            "Password must be at least 8 characters",
        ));
    }
    let token_hash = state.auth().hash_refresh_token(request.token.trim());
    let repo = AccountSecurityRepository::new(state.db().pool().clone());
    let token = repo
        .find_active_security_token("password_reset", &token_hash)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::invalid_request("Invalid or expired reset token"))?;
    let password_hash = state
        .passwords()
        .hash_password(&request.password)
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let user_repo = UserRepository::new(state.db().pool().clone());
    let updated = user_repo
        .update_user_account(
            token.user_id,
            None,
            None,
            Some(&password_hash),
            Some("active"),
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if !updated {
        return Err(ApiError::not_found("User not found"));
    }
    repo.mark_security_token_used(token.id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    revoke_user_sessions(state, token.user_id, None, "password_reset").await?;
    record_security_action(
        state,
        Some(token.user_id),
        "password_reset.complete",
        token.user_id,
        json!({ "token_id": token.id }),
    )
    .await;
    Ok(GenericSecurityResponse { ok: true })
}

pub async fn create_email_verification_token(
    state: &AppState,
    actor_id: Uuid,
    user_id: Uuid,
) -> Result<SecurityTokenResponse, ApiError> {
    let user = state
        .user_repo()
        .get_by_id(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("User not found"))?;
    let Some(email) = user.email.as_deref() else {
        return Err(ApiError::invalid_request(
            "User has no email address to verify",
        ));
    };
    let token = create_security_token(
        state,
        "email_verification",
        user.id,
        email,
        Some(actor_id),
        Duration::days(EMAIL_VERIFY_DAYS),
        json!({ "source": "admin" }),
    )
    .await?;
    record_security_action(
        state,
        Some(actor_id),
        "email_verification.issue",
        user_id,
        json!({ "expires_at": token.expires_at }),
    )
    .await;
    Ok(token)
}

pub async fn verify_email(
    state: &AppState,
    request: VerifyEmailRequest,
) -> Result<GenericSecurityResponse, ApiError> {
    let token_hash = state.auth().hash_refresh_token(request.token.trim());
    let repo = AccountSecurityRepository::new(state.db().pool().clone());
    let token = repo
        .find_active_security_token("email_verification", &token_hash)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::invalid_request("Invalid or expired verification token"))?;
    state
        .user_repo()
        .mark_email_verified(token.user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    repo.mark_security_token_used(token.id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    record_security_action(
        state,
        Some(token.user_id),
        "email_verification.complete",
        token.user_id,
        json!({ "token_id": token.id }),
    )
    .await;
    Ok(GenericSecurityResponse { ok: true })
}

async fn create_security_token(
    state: &AppState,
    token_type: &'static str,
    user_id: Uuid,
    email: &str,
    created_by: Option<Uuid>,
    ttl: Duration,
    metadata: serde_json::Value,
) -> Result<SecurityTokenResponse, ApiError> {
    let token = state.auth().new_refresh_token();
    let token_hash = state.auth().hash_refresh_token(&token);
    let expires_at = Utc::now() + ttl;
    AccountSecurityRepository::new(state.db().pool().clone())
        .create_security_token(
            token_type,
            &token_hash,
            user_id,
            email,
            created_by,
            expires_at,
            metadata,
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(SecurityTokenResponse {
        url: token_url(token_type, &token),
        token,
        expires_at,
    })
}

async fn issue_session_with_metadata(
    state: &AppState,
    user_id: Uuid,
    metadata: SessionMetadata<'_>,
) -> Result<AuthResponse, ApiError> {
    let context = AuthRequestContext {
        user_agent: metadata.user_agent.map(ToOwned::to_owned),
        ip_hash: metadata.ip_hash.map(ToOwned::to_owned),
    };
    issue_session(state, state.session_repo(), user_id, Some(&context)).await
}

fn token_url(token_type: &str, token: &str) -> String {
    match token_type {
        "password_reset" => format!("/reset-password?token={token}"),
        "email_verification" => format!("/verify-email?token={token}"),
        _ => format!("/accept-invite?token={token}"),
    }
}

fn invite_response(record: AccountInviteRecord, token: Option<String>) -> InviteResponse {
    let status = if record.accepted_at.is_some() {
        "accepted"
    } else if record.revoked_at.is_some() {
        "revoked"
    } else if record.expires_at <= Utc::now() {
        "expired"
    } else {
        "pending"
    }
    .to_string();
    InviteResponse {
        id: record.id.to_string(),
        email: record.email,
        display_name: record.display_name,
        roles: record.roles,
        status,
        invited_by: record.invited_by.map(|id| id.to_string()),
        user_id: record.user_id.map(|id| id.to_string()),
        expires_at: record.expires_at,
        accepted_at: record.accepted_at,
        revoked_at: record.revoked_at,
        created_at: record.created_at,
        invite_url: token
            .as_ref()
            .map(|token| format!("/accept-invite?token={token}")),
        invite_token: token,
    }
}

fn session_response(record: SessionRecord) -> SessionResponse {
    SessionResponse {
        id: record.id.to_string(),
        user_id: record.user_id.to_string(),
        created_at: record.created_at,
        expires_at: record.expires_at,
        revoked_at: record.revoked_at,
        user_agent: record.user_agent,
        ip_hash: record.ip_hash,
        last_used_at: record.last_used_at,
        revoked_by: record.revoked_by.map(|id| id.to_string()),
        revoke_reason: record.revoke_reason,
    }
}

fn login_attempt_response(record: LoginAttemptRecord) -> LoginAttemptResponse {
    LoginAttemptResponse {
        id: record.id.to_string(),
        email: record.email,
        user_id: record.user_id.map(|id| id.to_string()),
        success: record.success,
        reason: record.reason,
        ip_hash: record.ip_hash,
        user_agent: record.user_agent,
        created_at: record.created_at,
    }
}

fn normalize_email(email: &str) -> Result<String, ApiError> {
    let email = email.trim().to_lowercase();
    if email.is_empty() || !email.contains('@') {
        return Err(ApiError::invalid_request("Invalid email"));
    }
    Ok(email)
}

fn user_identity_label(user: &crate::repositories::user_repo::UserRecord) -> &str {
    user.email
        .as_deref()
        .or(user.login_name.as_deref())
        .unwrap_or("user")
}

async fn normalize_roles(state: &AppState, input: Vec<String>) -> Result<Vec<String>, ApiError> {
    let mut roles = BTreeSet::new();
    for role in input {
        let role = role.trim().to_ascii_lowercase();
        if role.is_empty() {
            continue;
        }
        roles.insert(role);
    }
    if roles.is_empty() {
        return Err(ApiError::invalid_request("At least one role is required"));
    }
    let roles = roles.into_iter().collect::<Vec<_>>();
    let existing = state
        .authorization_repo()
        .role_names_exist(&roles)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if let Some(unknown) = roles.iter().find(|role| !existing.contains(*role)) {
        return Err(ApiError::invalid_request(format!(
            "Unknown role '{}'",
            unknown
        )));
    }
    Ok(roles)
}

async fn record_security_action(
    state: &AppState,
    actor_id: Option<Uuid>,
    action: &'static str,
    target_user_id: Uuid,
    metadata: serde_json::Value,
) {
    let target_id = target_user_id.to_string();
    let _ = state
        .user_action_log_repo()
        .record(UserActionLogParams {
            user_id: actor_id,
            action,
            category: "account_security",
            risk_level: "high",
            method: None,
            path: None,
            status_code: None,
            success: true,
            source: "api",
            target_kind: Some("user"),
            target_id: Some(&target_id),
            request_id: None,
            ip_hash: None,
            user_agent: None,
            duration_ms: None,
            metadata,
        })
        .await;
}
