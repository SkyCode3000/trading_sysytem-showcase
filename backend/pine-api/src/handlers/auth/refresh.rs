use super::shared::*;
use super::types::*;
use super::*;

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
    let (session_id, session_user_id) =
        if let (Some(id), Some(user_id)) = (session_id, session_user_id) {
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
