use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Deserialize)]
pub struct RegisterRequest {
    pub email: String,
    pub password: String,
    pub display_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct BootstrapSuperAdminRequest {
    pub email: String,
    pub password: String,
    pub display_name: Option<String>,
    pub bootstrap_token: String,
}

#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub identifier: Option<String>,
    pub email: Option<String>,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct RefreshRequest {
    pub refresh_token: String,
}

#[derive(Debug, Deserialize)]
pub struct AcceptInviteRequest {
    pub token: String,
    pub password: String,
    pub display_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct PasswordResetRequest {
    pub email: String,
}

#[derive(Debug, Deserialize)]
pub struct CompletePasswordResetRequest {
    pub token: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct VerifyEmailRequest {
    pub token: String,
}

#[derive(Debug, Serialize)]
pub struct GenericSecurityResponse {
    pub ok: bool,
}

#[derive(Debug, Serialize)]
pub struct AuthResponse {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_in: i64,
}

#[derive(Debug, Serialize)]
pub struct BootstrapStatusResponse {
    pub super_admin_exists: bool,
    pub bootstrap_available: bool,
    pub token_configured: bool,
    pub owner_email_restricted: bool,
}

#[derive(Debug, Serialize)]
pub struct MeResponse {
    pub id: String,
    pub email: Option<String>,
    pub login_name: Option<String>,
    pub display_name: Option<String>,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
    pub is_admin: bool,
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
pub(crate) struct OAuthStateEntry {
    pub(crate) code_verifier: String,
    pub(crate) created_at: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct SessionCacheEntry {
    pub(crate) session_id: Uuid,
    pub(crate) user_id: Uuid,
    pub(crate) expires_at: i64,
}

#[derive(Debug, Clone, Default)]
pub struct AuthRequestContext {
    pub user_agent: Option<String>,
    pub ip_hash: Option<String>,
}
