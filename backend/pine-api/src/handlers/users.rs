use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::authorization::permissions;
use crate::handlers::common::{error_response, ErrorResponse};
use crate::services::users as user_service;
use crate::state::AppState;

pub use user_service::{
    CreateRoleRequest, CreateUserRequest, ListUsersQuery, PermissionsResponse, RoleResponse,
    RolesResponse, UpdateRoleRequest, UpdateUserRequest, UpdateUserRolesRequest,
    UpdateUserStatusRequest, UserAccessResponse, UsersListResponse,
};

pub async fn admin_list_users(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<ListUsersQuery>,
) -> Result<Json<UsersListResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_READ)
        .map_err(error_response)?;
    user_service::list_users(&state, query)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_create_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(request): Json<CreateUserRequest>,
) -> Result<Json<UserAccessResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE)
        .map_err(error_response)?;
    if request.roles.is_some() {
        auth.require_permission(permissions::USERS_MANAGE_ROLES)
            .map_err(error_response)?;
    }
    user_service::create_user(&state, auth.id, request)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_get_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
) -> Result<Json<UserAccessResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_READ)
        .map_err(error_response)?;
    user_service::get_user_access(&state, user_id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_update_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
    Json(request): Json<UpdateUserRequest>,
) -> Result<Json<UserAccessResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE)
        .map_err(error_response)?;
    if request.roles.is_some() {
        auth.require_permission(permissions::USERS_MANAGE_ROLES)
            .map_err(error_response)?;
    }
    user_service::update_user(&state, auth.id, user_id, request)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_delete_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
) -> Result<Json<UserAccessResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE)
        .map_err(error_response)?;
    user_service::delete_user(&state, auth.id, user_id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_update_user_roles(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
    Json(request): Json<UpdateUserRolesRequest>,
) -> Result<Json<UserAccessResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE_ROLES)
        .map_err(error_response)?;
    user_service::update_user_roles(&state, auth.id, user_id, request)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_update_user_status(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(user_id): Path<Uuid>,
    Json(request): Json<UpdateUserStatusRequest>,
) -> Result<Json<UserAccessResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE)
        .map_err(error_response)?;
    user_service::update_user_status(&state, auth.id, user_id, request)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_list_roles(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<RolesResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_READ)
        .map_err(error_response)?;
    user_service::list_roles(&state)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_create_role(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(request): Json<CreateRoleRequest>,
) -> Result<Json<RoleResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE_ROLES)
        .map_err(error_response)?;
    user_service::create_role(&state, auth.id, request)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_update_role(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(role_name): Path<String>,
    Json(request): Json<UpdateRoleRequest>,
) -> Result<Json<RoleResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE_ROLES)
        .map_err(error_response)?;
    user_service::update_role(&state, auth.id, role_name, request)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_delete_role(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(role_name): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_MANAGE_ROLES)
        .map_err(error_response)?;
    user_service::delete_role(&state, auth.id, role_name)
        .await
        .map(|_| StatusCode::NO_CONTENT)
        .map_err(error_response)
}

pub async fn admin_list_permissions(
    auth: AuthUser,
) -> Result<Json<PermissionsResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::USERS_READ)
        .map_err(error_response)?;
    Ok(Json(user_service::list_permissions()))
}
