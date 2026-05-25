use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::handlers::common::{error_response, ErrorResponse};
use crate::services::delivery_audit as delivery_audit_service;
pub use crate::services::delivery_audit::{
    DeliveryEventResponse, DeliveryEventsQuery, DeliveryEventsResponse,
};
use crate::state::AppState;

pub async fn list_delivery_events(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<DeliveryEventsQuery>,
) -> Result<Json<DeliveryEventsResponse>, (StatusCode, Json<ErrorResponse>)> {
    delivery_audit_service::list_events(&state, auth.id, query)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn get_delivery_event(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(event_id): Path<Uuid>,
) -> Result<Json<DeliveryEventResponse>, (StatusCode, Json<ErrorResponse>)> {
    delivery_audit_service::get_event(&state, auth.id, event_id)
        .await
        .map(Json)
        .map_err(error_response)
}
