use super::shared::*;
use super::*;
use crate::repositories::user_action_log_repo::UserActionLogParams;
use serde_json::json;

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
            .create_account(user.id, "google", &user_info.sub, Some(&user_info.email))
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
            .create_user(
                &user_info.email,
                Some(&user_info.email),
                &password_hash,
                user_info.name.as_deref(),
            )
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        state
            .authorization_repo()
            .grant_default_workspace_role(user.id, Some(user.id))
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        oauth_repo
            .create_account(user.id, "google", &user_info.sub, Some(&user_info.email))
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        user.id
    };

    let target_id = user_id.to_string();
    let _ = state
        .user_action_log_repo()
        .record(UserActionLogParams {
            user_id: Some(user_id),
            action: "auth.oauth_google",
            category: "auth",
            risk_level: "low",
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
            metadata: json!({ "provider": "google" }),
        })
        .await;

    let session_repo = SessionRepository::new(state.db().pool().clone());
    let access_token = state
        .auth()
        .sign_access_token(user_id)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let refresh_token = state.auth().new_refresh_token();
    let refresh_hash = state.auth().hash_refresh_token(&refresh_token);
    let expires_at = chrono::Utc::now() + state.auth().refresh_ttl();
    let session = session_repo
        .create(user_id, &refresh_hash, expires_at, None)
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
