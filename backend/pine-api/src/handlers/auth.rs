//! Authentication handlers

use axum::{
    extract::{Query, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rand::RngCore;
use reqwest::Client;
use serde::Deserialize;
use sha2::{Digest, Sha256};

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::repositories::oauth_repo::OAuthRepository;
use crate::repositories::session_repo::SessionRepository;
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};
mod local;
mod oauth_google;
mod refresh;
mod shared;

#[allow(unused_imports)]
pub use crate::services::auth::{
    AcceptInviteRequest, AuthResponse, CompletePasswordResetRequest, GenericSecurityResponse,
    LoginRequest, MeResponse, OAuthCallbackQuery, OAuthStartResponse, PasswordResetRequest,
    RefreshRequest, RegisterRequest, VerifyEmailRequest,
};
pub(crate) use crate::services::auth::{OAuthStateEntry, SessionCacheEntry};
pub use local::{login, me, register};
pub use oauth_google::{oauth_google_callback, oauth_google_start};
pub use refresh::refresh;
pub(crate) use shared::request_context;
