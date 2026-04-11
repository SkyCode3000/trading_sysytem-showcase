use super::*;

#[derive(Debug, Clone)]
pub struct OAuthConfig {
    pub google_client_id: Option<String>,
    pub google_client_secret: Option<String>,
    pub google_redirect_url: Option<String>,
}

impl Default for OAuthConfig {
    fn default() -> Self {
        Self {
            google_client_id: None,
            google_client_secret: None,
            google_redirect_url: None,
        }
    }
}

impl OAuthConfig {
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Ok(value) = env::var("PINE_GOOGLE_OAUTH_CLIENT_ID") {
            if !value.trim().is_empty() {
                config.google_client_id = Some(value);
            }
        }
        if let Ok(value) = env::var("PINE_GOOGLE_OAUTH_CLIENT_SECRET") {
            if !value.trim().is_empty() {
                config.google_client_secret = Some(value);
            }
        }
        if let Ok(value) = env::var("PINE_GOOGLE_OAUTH_REDIRECT_URL") {
            if !value.trim().is_empty() {
                config.google_redirect_url = Some(value);
            }
        }
        config
    }
}
