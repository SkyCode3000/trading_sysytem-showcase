use axum::{extract::State, http::StatusCode, Json};

use crate::auth::AuthUser;
use crate::handlers::common::ErrorResponse;
use crate::services::ops as ops_service;
pub use crate::services::ops::OpsCapabilitiesResponse;
use crate::state::AppState;

pub async fn ops_capabilities(
    State(_state): State<AppState>,
    _auth: AuthUser,
) -> Result<Json<OpsCapabilitiesResponse>, (StatusCode, Json<ErrorResponse>)> {
    Ok(Json(ops_service::list_capabilities().await))
}
