use super::shared::*;
use super::types::*;
use super::*;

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
