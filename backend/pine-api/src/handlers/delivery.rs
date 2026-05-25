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
use crate::services::delivery_destinations as delivery_destinations_service;
pub use crate::services::delivery_destinations::{
    CreateDeliveryDestinationRequest, DeliveryDestinationMutationResponse,
    DeliveryDestinationsQuery, DeliveryDestinationsResponse, UpdateDeliveryDestinationRequest,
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

pub async fn list_delivery_destinations(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<DeliveryDestinationsQuery>,
) -> Result<Json<DeliveryDestinationsResponse>, (StatusCode, Json<ErrorResponse>)> {
    delivery_destinations_service::list(&state, auth.id, query)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn create_delivery_destination(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateDeliveryDestinationRequest>,
) -> Result<Json<DeliveryDestinationMutationResponse>, (StatusCode, Json<ErrorResponse>)> {
    delivery_destinations_service::create(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn update_delivery_destination(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(destination_id): Path<Uuid>,
    Json(req): Json<UpdateDeliveryDestinationRequest>,
) -> Result<Json<DeliveryDestinationMutationResponse>, (StatusCode, Json<ErrorResponse>)> {
    delivery_destinations_service::update(&state, auth.id, destination_id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn delete_delivery_destination(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(destination_id): Path<Uuid>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    delivery_destinations_service::delete(&state, auth.id, destination_id)
        .await
        .map(|_| StatusCode::NO_CONTENT)
        .map_err(error_response)
}
