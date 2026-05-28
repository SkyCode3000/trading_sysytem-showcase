use axum::{extract::Query, extract::State, http::StatusCode, Json};

use crate::auth::AuthUser;
use crate::authorization::permissions;
use crate::handlers::common::{error_response, ErrorResponse};
use crate::services::audit as audit_service;
use crate::state::AppState;

pub use audit_service::{
    UserActionAnalyticsQuery, UserActionAnalyticsResponse, UserActionEventsQuery,
    UserActionEventsResponse, UserActionSummaryQuery, UserActionSummaryResponse,
};

pub async fn admin_list_user_action_events(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<UserActionEventsQuery>,
) -> Result<Json<UserActionEventsResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_AUDIT)
        .map_err(error_response)?;
    audit_service::list_user_action_events(&state, query)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_user_action_summary(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<UserActionSummaryQuery>,
) -> Result<Json<UserActionSummaryResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_AUDIT)
        .map_err(error_response)?;
    audit_service::user_action_summary(&state, query)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_user_action_analytics(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<UserActionAnalyticsQuery>,
) -> Result<Json<UserActionAnalyticsResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_AUDIT)
        .map_err(error_response)?;
    audit_service::user_action_analytics(&state, query)
        .await
        .map(Json)
        .map_err(error_response)
}
