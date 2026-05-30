//! Authentication utilities and extractors

use axum::async_trait;
use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum::http::HeaderMap;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use base64::Engine;
use chrono::{Duration, Utc};
use jsonwebtoken::{DecodingKey, EncodingKey, Header, Validation};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::authorization::AuthorizationSnapshot;
use crate::config::AuthConfig;
use crate::error::ApiError;
use crate::state::AppState;

#[derive(Clone)]
pub struct AuthService {
    encoding: EncodingKey,
    decoding: DecodingKey,
    access_ttl: Duration,
    refresh_ttl: Duration,
    bootstrap_admin_token_hash: Option<[u8; 32]>,
    bootstrap_admin_email: Option<String>,
}

impl AuthService {
    pub fn new(config: &AuthConfig) -> Self {
        Self {
            encoding: EncodingKey::from_secret(config.jwt_secret.as_bytes()),
            decoding: DecodingKey::from_secret(config.jwt_secret.as_bytes()),
            access_ttl: Duration::minutes(config.access_ttl_minutes),
            refresh_ttl: Duration::days(config.refresh_ttl_days),
            bootstrap_admin_token_hash: config
                .bootstrap_admin_token
                .as_deref()
                .map(hash_secret_bytes),
            bootstrap_admin_email: config.bootstrap_admin_email.clone(),
        }
    }

    pub fn access_ttl(&self) -> Duration {
        self.access_ttl
    }

    pub fn refresh_ttl(&self) -> Duration {
        self.refresh_ttl
    }

    pub fn sign_access_token(&self, user_id: Uuid) -> Result<String, jsonwebtoken::errors::Error> {
        let now = Utc::now();
        let exp = now + self.access_ttl;
        let claims = AccessClaims {
            sub: user_id,
            iat: now.timestamp(),
            exp: exp.timestamp(),
        };
        jsonwebtoken::encode(&Header::default(), &claims, &self.encoding)
    }

    pub fn verify_access_token(
        &self,
        token: &str,
    ) -> Result<AccessClaims, jsonwebtoken::errors::Error> {
        jsonwebtoken::decode::<AccessClaims>(token, &self.decoding, &Validation::default())
            .map(|data| data.claims)
    }

    pub fn new_refresh_token(&self) -> String {
        let mut bytes = [0u8; 32];
        rand::thread_rng().fill_bytes(&mut bytes);
        base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
    }

    pub fn hash_refresh_token(&self, token: &str) -> String {
        let mut hasher = Sha256::new();
        hasher.update(token.as_bytes());
        hex::encode(hasher.finalize())
    }

    pub fn bootstrap_admin_token_configured(&self) -> bool {
        self.bootstrap_admin_token_hash.is_some()
    }

    pub fn bootstrap_admin_email(&self) -> Option<&str> {
        self.bootstrap_admin_email.as_deref()
    }

    pub fn verify_bootstrap_admin_token(&self, token: &str) -> bool {
        let Some(expected) = self.bootstrap_admin_token_hash else {
            return false;
        };
        constant_time_eq(&expected, &hash_secret_bytes(token.trim()))
    }
}

fn hash_secret_bytes(value: &str) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(value.as_bytes());
    hasher.finalize().into()
}

fn constant_time_eq(left: &[u8; 32], right: &[u8; 32]) -> bool {
    let mut diff = 0u8;
    for index in 0..left.len() {
        diff |= left[index] ^ right[index];
    }
    diff == 0
}

#[derive(Debug, Serialize, Deserialize)]
pub struct AccessClaims {
    pub sub: Uuid,
    pub iat: i64,
    pub exp: i64,
}

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub id: Uuid,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
    pub is_admin: bool,
}

#[derive(Debug, Clone)]
pub struct OptionalAuthUser {
    pub id: Option<Uuid>,
}

#[derive(Debug)]
pub enum AuthError {
    Missing,
    Invalid,
    Forbidden,
    Internal,
}

impl AuthError {
    pub fn status_message(&self) -> &'static str {
        match self {
            AuthError::Missing => "Missing authorization token",
            AuthError::Invalid => "Invalid authorization token",
            AuthError::Forbidden => "Forbidden",
            AuthError::Internal => "Authorization check failed",
        }
    }
}

impl IntoResponse for AuthError {
    fn into_response(self) -> Response {
        let status = match self {
            AuthError::Forbidden => StatusCode::FORBIDDEN,
            AuthError::Internal => StatusCode::INTERNAL_SERVER_ERROR,
            AuthError::Missing | AuthError::Invalid => StatusCode::UNAUTHORIZED,
        };
        let body = serde_json::json!({
            "error": self.status_message(),
        });
        (status, Json(body)).into_response()
    }
}

fn extract_bearer(headers: &HeaderMap) -> Option<&str> {
    let value = headers
        .get(axum::http::header::AUTHORIZATION)?
        .to_str()
        .ok()?;
    value
        .strip_prefix("Bearer ")
        .or_else(|| value.strip_prefix("bearer "))
}

fn authenticate_token(state: &AppState, headers: &HeaderMap) -> Result<Uuid, AuthError> {
    let token = extract_bearer(headers).ok_or(AuthError::Missing)?;
    let claims = state
        .auth()
        .verify_access_token(token)
        .map_err(|_| AuthError::Invalid)?;
    Ok(claims.sub)
}

async fn authenticate_user(state: &AppState, headers: &HeaderMap) -> Result<AuthUser, AuthError> {
    let user_id = authenticate_token(state, headers)?;
    let user = state
        .user_repo()
        .get_by_id(user_id)
        .await
        .map_err(|_| AuthError::Internal)?
        .ok_or(AuthError::Invalid)?;
    if user.status != "active" && user.status != "system" {
        return Err(AuthError::Forbidden);
    }

    let snapshot = state
        .authorization_repo()
        .snapshot_for_user(user_id)
        .await
        .map_err(|_| AuthError::Internal)?;
    Ok(AuthUser::from_snapshot(snapshot))
}

impl AuthUser {
    fn from_snapshot(snapshot: AuthorizationSnapshot) -> Self {
        Self {
            id: snapshot.user_id,
            roles: snapshot.roles,
            permissions: snapshot.permissions,
            is_admin: snapshot.is_admin,
        }
    }

    pub fn has_permission(&self, permission: &str) -> bool {
        self.permissions.iter().any(|item| item == permission)
    }

    pub fn require_permission(&self, permission: &str) -> Result<(), ApiError> {
        if self.has_permission(permission) {
            return Ok(());
        }
        Err(ApiError::forbidden(format!(
            "Missing permission '{}'",
            permission
        )))
    }
}

#[async_trait]
impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AuthError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        authenticate_user(state, &parts.headers).await
    }
}

#[async_trait]
impl FromRequestParts<AppState> for OptionalAuthUser {
    type Rejection = AuthError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        match authenticate_user(state, &parts.headers).await {
            Ok(user) => Ok(Self { id: Some(user.id) }),
            Err(AuthError::Missing) => Ok(Self { id: None }),
            Err(AuthError::Invalid) => Err(AuthError::Invalid),
            Err(AuthError::Forbidden) => Err(AuthError::Forbidden),
            Err(AuthError::Internal) => Err(AuthError::Internal),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn auth_config_with_bootstrap_token(token: Option<&str>) -> AuthConfig {
        AuthConfig {
            jwt_secret: "test-secret".to_string(),
            access_ttl_minutes: 15,
            refresh_ttl_days: 30,
            bootstrap_admin_token: token.map(str::to_string),
            bootstrap_admin_email: Some("owner@example.com".to_string()),
        }
    }

    #[test]
    fn bootstrap_token_verification_requires_configured_token() {
        let service = AuthService::new(&auth_config_with_bootstrap_token(None));

        assert!(!service.bootstrap_admin_token_configured());
        assert!(!service.verify_bootstrap_admin_token("anything"));
    }

    #[test]
    fn bootstrap_token_verification_accepts_only_matching_token() {
        let service = AuthService::new(&auth_config_with_bootstrap_token(Some(
            "server-generated-bootstrap-token",
        )));

        assert!(service.bootstrap_admin_token_configured());
        assert!(service.verify_bootstrap_admin_token("server-generated-bootstrap-token"));
        assert!(!service.verify_bootstrap_admin_token("wrong-token"));
        assert_eq!(service.bootstrap_admin_email(), Some("owner@example.com"));
    }
}
