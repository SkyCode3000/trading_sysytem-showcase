//! Authentication handlers

use axum::{
    extract::State,
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::repositories::session_repo::SessionRepository;
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

#[derive(Debug, Deserialize)]
pub struct RegisterRequest {
    pub email: String,
    pub password: String,
    pub display_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct RefreshRequest {
    pub refresh_token: String,
}

#[derive(Debug, Serialize)]
pub struct AuthResponse {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_in: i64,
}

#[derive(Debug, Serialize)]
pub struct MeResponse {
    pub id: String,
    pub email: String,
    pub display_name: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
struct SessionCacheEntry {
    session_id: Uuid,
    user_id: Uuid,
    expires_at: i64,
}

fn refresh_cache_key(token_hash: &str) -> String {
    format!("auth:refresh:{}", token_hash)
}

fn refresh_cache_ttl(state: &AppState) -> u64 {
    state.auth().refresh_ttl().num_seconds().max(1) as u64
}

pub async fn register(
    State(state): State<AppState>,
    Json(req): Json<RegisterRequest>,
) -> Result<Json<AuthResponse>, (StatusCode, Json<ErrorResponse>)> {
    let email = req.email.trim().to_lowercase();
    if email.is_empty() || !email.contains('@') {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Invalid email".to_string(),
            ErrorMetadata::default(),
        ));
    }
    if req.password.len() < 8 {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Password must be at least 8 characters".to_string(),
            ErrorMetadata::default(),
        ));
    }

    let user_repo = UserRepository::new(state.db().pool().clone());
    let existing = user_repo
        .get_by_email(&email)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    if existing.is_some() {
        return Err(error_response_with_code(
            StatusCode::CONFLICT,
            ErrorCode::ApiInvalidRequest,
            "Email already registered".to_string(),
            ErrorMetadata::default(),
        ));
    }

    let password_hash = state
        .passwords()
        .hash_password(&req.password)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let user = user_repo
        .create_user(&email, &password_hash, req.display_name.as_deref())
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let session_repo = SessionRepository::new(state.db().pool().clone());
    let access_token = state
        .auth()
        .sign_access_token(user.id)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let refresh_token = state.auth().new_refresh_token();
    let refresh_hash = state.auth().hash_refresh_token(&refresh_token);
    let expires_at = chrono::Utc::now() + state.auth().refresh_ttl();
    let session = session_repo
        .create(user.id, &refresh_hash, expires_at)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state
        .cache()
        .set_json(
            &refresh_cache_key(&refresh_hash),
            &SessionCacheEntry {
                session_id: session.id,
                user_id: session.user_id,
                expires_at: session.expires_at.timestamp(),
            },
            refresh_cache_ttl(&state),
        )
        .await;

    Ok(Json(AuthResponse {
        access_token,
        refresh_token,
        expires_in: state.auth().access_ttl().num_seconds(),
    }))
}

pub async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> Result<Json<AuthResponse>, (StatusCode, Json<ErrorResponse>)> {
    let email = req.email.trim().to_lowercase();
    let user_repo = UserRepository::new(state.db().pool().clone());
    let user = user_repo
        .get_by_email(&email)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::UNAUTHORIZED,
                ErrorCode::ApiInvalidRequest,
                "Invalid credentials".to_string(),
                ErrorMetadata::default(),
            )
        })?;

    let ok = state
        .passwords()
        .verify_password(&req.password, &user.password_hash)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    if !ok {
        return Err(error_response_with_code(
            StatusCode::UNAUTHORIZED,
            ErrorCode::ApiInvalidRequest,
            "Invalid credentials".to_string(),
            ErrorMetadata::default(),
        ));
    }

    let session_repo = SessionRepository::new(state.db().pool().clone());
    let access_token = state
        .auth()
        .sign_access_token(user.id)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let refresh_token = state.auth().new_refresh_token();
    let refresh_hash = state.auth().hash_refresh_token(&refresh_token);
    let expires_at = chrono::Utc::now() + state.auth().refresh_ttl();
    let session = session_repo
        .create(user.id, &refresh_hash, expires_at)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state
        .cache()
        .set_json(
            &refresh_cache_key(&refresh_hash),
            &SessionCacheEntry {
                session_id: session.id,
                user_id: session.user_id,
                expires_at: session.expires_at.timestamp(),
            },
            refresh_cache_ttl(&state),
        )
        .await;

    Ok(Json(AuthResponse {
        access_token,
        refresh_token,
        expires_in: state.auth().access_ttl().num_seconds(),
    }))
}

pub async fn refresh(
    State(state): State<AppState>,
    Json(req): Json<RefreshRequest>,
) -> Result<Json<AuthResponse>, (StatusCode, Json<ErrorResponse>)> {
    let session_repo = SessionRepository::new(state.db().pool().clone());
    let refresh_hash = state.auth().hash_refresh_token(&req.refresh_token);
    let cache_key = refresh_cache_key(&refresh_hash);
    let now = chrono::Utc::now().timestamp();
    let mut session_id = None;
    let mut session_user_id = None;
    if let Some(cached) = state
        .cache()
        .get_json::<SessionCacheEntry>(&cache_key, refresh_cache_ttl(&state))
        .await
    {
        if cached.expires_at > now {
            session_id = Some(cached.session_id);
            session_user_id = Some(cached.user_id);
        } else {
            state.cache().del(&cache_key).await;
        }
    }
    let (session_id, session_user_id) = if let (Some(id), Some(user_id)) = (session_id, session_user_id) {
        (id, user_id)
    } else {
        let session = session_repo
            .find_active_by_hash(&refresh_hash)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?
            .ok_or_else(|| {
                error_response_with_code(
                    StatusCode::UNAUTHORIZED,
                    ErrorCode::ApiInvalidRequest,
                    "Invalid refresh token".to_string(),
                    ErrorMetadata::default(),
                )
            })?;
        (session.id, session.user_id)
    };

    session_repo
        .revoke(session_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state.cache().del(&cache_key).await;

    let access_token = state
        .auth()
        .sign_access_token(session_user_id)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let refresh_token = state.auth().new_refresh_token();
    let refresh_hash = state.auth().hash_refresh_token(&refresh_token);
    let expires_at = chrono::Utc::now() + state.auth().refresh_ttl();
    let session = session_repo
        .create(session_user_id, &refresh_hash, expires_at)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    state
        .cache()
        .set_json(
            &refresh_cache_key(&refresh_hash),
            &SessionCacheEntry {
                session_id: session.id,
                user_id: session.user_id,
                expires_at: session.expires_at.timestamp(),
            },
            refresh_cache_ttl(&state),
        )
        .await;

    Ok(Json(AuthResponse {
        access_token,
        refresh_token,
        expires_in: state.auth().access_ttl().num_seconds(),
    }))
}

pub async fn me(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<MeResponse>, (StatusCode, Json<ErrorResponse>)> {
    let user_repo = UserRepository::new(state.db().pool().clone());
    let user = user_repo
        .get_by_id(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                "User not found".to_string(),
                ErrorMetadata::default(),
            )
        })?;
    let profile = user_repo
        .get_profile(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(MeResponse {
        id: user.id.to_string(),
        email: user.email,
        display_name: profile.and_then(|p| p.display_name),
    }))
}
