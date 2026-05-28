use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::authorization::permissions;
use crate::handlers::auth::request_context;
use crate::handlers::common::{error_response, ErrorResponse};
use crate::services::account_security as security_service;
use crate::services::auth::{
    AcceptInviteRequest, AuthResponse, CompletePasswordResetRequest, GenericSecurityResponse,
    PasswordResetRequest, VerifyEmailRequest,
};
use crate::state::AppState;

pub use security_service::{
    CreateInviteRequest, InviteResponse, InvitesResponse, ListInvitesQuery, LoginHistoryResponse,
    RevokeSessionsResponse, SecurityTokenResponse, SessionsResponse,
};

pub async fn list_own_sessions(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<SessionsResponse>, (StatusCode, Json<ErrorResponse>)> {
    security_service::list_own_sessions(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn revoke_own_session(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(session_id): Path<Uuid>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    security_service::revoke_own_session(&state, auth.id, session_id)
        .await
        .map(|_| StatusCode::NO_CONTENT)
        .map_err(error_response)
}

pub async fn revoke_own_sessions(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<RevokeSessionsResponse>, (StatusCode, Json<ErrorResponse>)> {
    security_service::revoke_own_sessions(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn list_own_login_history(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<LoginHistoryResponse>, (StatusCode, Json<ErrorResponse>)> {
    security_service::list_login_history(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn accept_invite(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<AcceptInviteRequest>,
) -> Result<Json<AuthResponse>, (StatusCode, Json<ErrorResponse>)> {
    security_service::accept_invite(&state, request, request_context(&headers))
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn request_password_reset(
    State(state): State<AppState>,
    Json(request): Json<PasswordResetRequest>,
) -> Result<Json<GenericSecurityResponse>, (StatusCode, Json<ErrorResponse>)> {
    security_service::request_password_reset(&state, request)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn complete_password_reset(
    State(state): State<AppState>,
    Json(request): Json<CompletePasswordResetRequest>,
) -> Result<Json<GenericSecurityResponse>, (StatusCode, Json<ErrorResponse>)> {
    security_service::complete_password_reset(&state, request)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn verify_email(
    State(state): State<AppState>,
    Json(request): Json<VerifyEmailRequest>,
) -> Result<Json<GenericSecurityResponse>, (StatusCode, Json<ErrorResponse>)> {
    security_service::verify_email(&state, request)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_list_user_sessions(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
) -> Result<Json<SessionsResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE)
        .map_err(error_response)?;
    security_service::list_user_sessions(&state, user_id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_revoke_user_session(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((user_id, session_id)): Path<(Uuid, Uuid)>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE)
        .map_err(error_response)?;
    security_service::revoke_user_session(
        &state,
        user_id,
        session_id,
        Some(auth.id),
        "admin_revoked",
    )
    .await
    .map(|_| StatusCode::NO_CONTENT)
    .map_err(error_response)
}

pub async fn admin_revoke_user_sessions(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
) -> Result<Json<RevokeSessionsResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE)
        .map_err(error_response)?;
    security_service::revoke_user_sessions(&state, user_id, Some(auth.id), "admin_logout_all")
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_list_user_login_history(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
) -> Result<Json<LoginHistoryResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_AUDIT)
        .map_err(error_response)?;
    security_service::list_login_history(&state, user_id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_create_password_reset(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
) -> Result<Json<SecurityTokenResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE)
        .map_err(error_response)?;
    security_service::create_password_reset_token(&state, auth.id, user_id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_create_email_verification(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
) -> Result<Json<SecurityTokenResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE)
        .map_err(error_response)?;
    security_service::create_email_verification_token(&state, auth.id, user_id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_list_invites(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<ListInvitesQuery>,
) -> Result<Json<InvitesResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_READ)
        .map_err(error_response)?;
    security_service::list_invites(&state, query)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_create_invite(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(request): Json<CreateInviteRequest>,
) -> Result<Json<InviteResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE)
        .map_err(error_response)?;
    if request.roles.is_some() {
        auth.require_permission(permissions::USERS_MANAGE_ROLES)
            .map_err(error_response)?;
    }
    security_service::create_invite(&state, auth.id, request)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_revoke_invite(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(invite_id): Path<Uuid>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE)
        .map_err(error_response)?;
    security_service::revoke_invite(&state, auth.id, invite_id)
        .await
        .map(|_| StatusCode::NO_CONTENT)
        .map_err(error_response)
}
