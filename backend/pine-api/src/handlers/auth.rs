//! Authentication handlers

use axum::{
    extract::{Query, State},
    http::StatusCode,
    Json,
};
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rand::RngCore;
use reqwest::Client;
use sha2::{Digest, Sha256};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::repositories::oauth_repo::OAuthRepository;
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

#[derive(Debug, Serialize)]
pub struct OAuthStartResponse {
    pub auth_url: String,
    pub state: String,
}

#[derive(Debug, Deserialize)]
pub struct OAuthCallbackQuery {
    pub code: String,
    pub state: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct OAuthStateEntry {
    code_verifier: String,
    created_at: i64,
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

fn oauth_state_key(provider: &str, state: &str) -> String {
    format!("oauth:{}:{}", provider, state)
}

fn random_urlsafe(len: usize) -> String {
    let mut bytes = vec![0u8; len];
    rand::thread_rng().fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

fn oauth_not_configured() -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::SERVICE_UNAVAILABLE,
        ErrorCode::ApiInvalidRequest,
        "OAuth not configured".to_string(),
        ErrorMetadata::default(),
    )
}

#[derive(Debug, Deserialize)]
struct GoogleTokenResponse {
    access_token: String,
    #[serde(default)]
    id_token: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GoogleUserInfo {
    sub: String,
    email: String,
    #[serde(default)]
    email_verified: Option<bool>,
    #[serde(default)]
    name: Option<String>,
}

pub async fn oauth_google_start(
    State(state): State<AppState>,
) -> Result<Json<OAuthStartResponse>, (StatusCode, Json<ErrorResponse>)> {
    let config = state.oauth_config();
    let client_id = match config.google_client_id.as_deref() {
        Some(value) => value,
        None => return Err(oauth_not_configured()),
    };
    let redirect_url = match config.google_redirect_url.as_deref() {
        Some(value) => value,
        None => return Err(oauth_not_configured()),
    };

    let state_token = random_urlsafe(24);
    let code_verifier = random_urlsafe(48);
    let challenge = {
        let mut hasher = Sha256::new();
        hasher.update(code_verifier.as_bytes());
        URL_SAFE_NO_PAD.encode(hasher.finalize())
    };

    let auth_url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope=openid%20email%20profile&state={}&code_challenge={}&code_challenge_method=S256",
        urlencoding::encode(client_id),
        urlencoding::encode(redirect_url),
        urlencoding::encode(&state_token),
        urlencoding::encode(&challenge),
    );

    state
        .cache()
        .set_json(
            &oauth_state_key("google", &state_token),
            &OAuthStateEntry {
                code_verifier,
                created_at: chrono::Utc::now().timestamp(),
            },
            300,
        )
        .await;

    Ok(Json(OAuthStartResponse {
        auth_url,
        state: state_token,
    }))
}

pub async fn oauth_google_callback(
    State(state): State<AppState>,
    Query(query): Query<OAuthCallbackQuery>,
) -> Result<Json<AuthResponse>, (StatusCode, Json<ErrorResponse>)> {
    let config = state.oauth_config();
    let client_id = match config.google_client_id.as_deref() {
        Some(value) => value,
        None => return Err(oauth_not_configured()),
    };
    let client_secret = match config.google_client_secret.as_deref() {
        Some(value) => value,
        None => return Err(oauth_not_configured()),
    };
    let redirect_url = match config.google_redirect_url.as_deref() {
        Some(value) => value,
        None => return Err(oauth_not_configured()),
    };

    let cache_key = oauth_state_key("google", &query.state);
    let state_entry = state
        .cache()
        .get_json::<OAuthStateEntry>(&cache_key, 300)
        .await
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::BAD_REQUEST,
                ErrorCode::ApiInvalidRequest,
                "Invalid OAuth state".to_string(),
                ErrorMetadata::default(),
            )
        })?;
    state.cache().del(&cache_key).await;

    let client = Client::new();
    let token = client
        .post("https://oauth2.googleapis.com/token")
        .form(&[
            ("client_id", client_id),
            ("client_secret", client_secret),
            ("code", query.code.as_str()),
            ("grant_type", "authorization_code"),
            ("redirect_uri", redirect_url),
            ("code_verifier", state_entry.code_verifier.as_str()),
        ])
        .send()
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    if !token.status().is_success() {
        let body = token.text().await.unwrap_or_default();
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            body,
            ErrorMetadata::default(),
        ));
    }

    let token_body: GoogleTokenResponse = token
        .json()
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let userinfo = client
        .get("https://www.googleapis.com/oauth2/v3/userinfo")
        .bearer_auth(&token_body.access_token)
        .send()
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    if !userinfo.status().is_success() {
        let body = userinfo.text().await.unwrap_or_default();
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            body,
            ErrorMetadata::default(),
        ));
    }

    let user_info: GoogleUserInfo = userinfo
        .json()
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    if matches!(user_info.email_verified, Some(false)) {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Email not verified".to_string(),
            ErrorMetadata::default(),
        ));
    }

    let user_repo = UserRepository::new(state.db().pool().clone());
    let oauth_repo = OAuthRepository::new(state.db().pool().clone());

    let user_id = if let Some(account) = oauth_repo
        .find_by_provider_user_id("google", &user_info.sub)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
    {
        account.user_id
    } else if let Some(user) = user_repo
        .get_by_email(&user_info.email)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
    {
        oauth_repo
            .create_account(
                user.id,
                "google",
                &user_info.sub,
                Some(&user_info.email),
            )
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        user.id
    } else {
        let random_password = random_urlsafe(32);
        let password_hash = state
            .passwords()
            .hash_password(&random_password)
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        let user = user_repo
            .create_user(&user_info.email, &password_hash, user_info.name.as_deref())
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        oauth_repo
            .create_account(
                user.id,
                "google",
                &user_info.sub,
                Some(&user_info.email),
            )
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        user.id
    };

    let session_repo = SessionRepository::new(state.db().pool().clone());
    let access_token = state
        .auth()
        .sign_access_token(user_id)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let refresh_token = state.auth().new_refresh_token();
    let refresh_hash = state.auth().hash_refresh_token(&refresh_token);
    let expires_at = chrono::Utc::now() + state.auth().refresh_ttl();
    let session = session_repo
        .create(user_id, &refresh_hash, expires_at)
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
