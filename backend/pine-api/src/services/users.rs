use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::BTreeSet;
use uuid::Uuid;

use crate::authorization::{self, PermissionDefinition, RoleDefinition};
use crate::error::ApiError;
use crate::repositories::authz_repo::UserAccessRecord;
use crate::repositories::user_action_log_repo::UserActionLogParams;
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct UserAccessResponse {
    pub id: String,
    pub email: String,
    pub status: String,
    pub display_name: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
    pub is_admin: bool,
}

#[derive(Debug, Serialize)]
pub struct UsersListResponse {
    pub users: Vec<UserAccessResponse>,
}

#[derive(Debug, Deserialize)]
pub struct ListUsersQuery {
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct CreateUserRequest {
    pub email: String,
    pub password: String,
    pub display_name: Option<String>,
    pub status: Option<String>,
    pub roles: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateUserRequest {
    pub email: Option<String>,
    pub password: Option<String>,
    pub display_name: Option<String>,
    pub status: Option<String>,
    pub roles: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateUserRolesRequest {
    pub roles: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateUserStatusRequest {
    pub status: String,
}

#[derive(Debug, Serialize)]
pub struct RolesResponse {
    pub roles: &'static [RoleDefinition],
}

#[derive(Debug, Serialize)]
pub struct PermissionsResponse {
    pub permissions: &'static [PermissionDefinition],
}

pub async fn list_users(
    state: &AppState,
    query: ListUsersQuery,
) -> Result<UsersListResponse, ApiError> {
    let limit = query.limit.unwrap_or(50).clamp(1, 200);
    let offset = query.offset.unwrap_or(0).max(0);
    let users = state
        .authorization_repo()
        .list_user_access(limit, offset)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .map(user_access_response)
        .collect();
    Ok(UsersListResponse { users })
}

pub async fn create_user(
    state: &AppState,
    actor_id: Uuid,
    request: CreateUserRequest,
) -> Result<UserAccessResponse, ApiError> {
    let email = normalize_email(&request.email)?;
    if request.password.len() < 8 {
        return Err(ApiError::invalid_request(
            "Password must be at least 8 characters",
        ));
    }
    let status = request
        .status
        .as_deref()
        .map(normalize_status)
        .transpose()?
        .unwrap_or_else(|| "active".to_string());
    let roles = request
        .roles
        .map(normalize_roles)
        .transpose()?
        .unwrap_or_else(|| vec![authorization::roles::VIEWER.to_string()]);

    let user_repo = UserRepository::new(state.db().pool().clone());
    let existing = user_repo
        .get_by_email(&email)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if existing.is_some() {
        return Err(ApiError::conflict("Email already registered"));
    }

    let password_hash = state
        .passwords()
        .hash_password(&request.password)
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let user = user_repo
        .create_user(&email, &password_hash, request.display_name.as_deref())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if status != "active" {
        user_repo
            .update_user_account(user.id, None, None, Some(&status))
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
    }
    state
        .authorization_repo()
        .replace_user_roles(user.id, &roles, actor_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    record_user_admin_action(
        state,
        actor_id,
        "users.create",
        user.id,
        true,
        json!({ "roles": roles, "status": status }),
    )
    .await;

    get_user_access(state, user.id).await
}

pub async fn get_user_access(
    state: &AppState,
    user_id: Uuid,
) -> Result<UserAccessResponse, ApiError> {
    state
        .authorization_repo()
        .get_user_access(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(user_access_response)
        .ok_or_else(|| ApiError::not_found("User not found"))
}

pub async fn update_user(
    state: &AppState,
    actor_id: Uuid,
    target_user_id: Uuid,
    request: UpdateUserRequest,
) -> Result<UserAccessResponse, ApiError> {
    let email = request.email.as_deref().map(normalize_email).transpose()?;
    let status = request
        .status
        .as_deref()
        .map(normalize_status)
        .transpose()?;
    if actor_id == target_user_id && matches!(status.as_deref(), Some("disabled" | "suspended")) {
        return Err(ApiError::forbidden(
            "Changing your own status is blocked to prevent accidental lockout",
        ));
    }
    let roles = request.roles.map(normalize_roles).transpose()?;
    if actor_id == target_user_id && roles.is_some() {
        return Err(ApiError::forbidden(
            "Changing your own roles is blocked to prevent accidental lockout",
        ));
    }
    let password_hash = match request.password {
        Some(password) if password.len() >= 8 => Some(
            state
                .passwords()
                .hash_password(&password)
                .map_err(|error| ApiError::internal(error.to_string()))?,
        ),
        Some(_) => {
            return Err(ApiError::invalid_request(
                "Password must be at least 8 characters",
            ))
        }
        None => None,
    };

    let user_repo = UserRepository::new(state.db().pool().clone());
    let updated = user_repo
        .update_user_account(
            target_user_id,
            email.as_deref(),
            password_hash.as_deref(),
            status.as_deref(),
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if !updated {
        return Err(ApiError::not_found("User not found"));
    }
    if request.display_name.is_some() {
        user_repo
            .update_profile(target_user_id, request.display_name, None, None, None, None)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
    }
    if let Some(roles) = roles.as_ref() {
        state
            .authorization_repo()
            .replace_user_roles(target_user_id, roles, actor_id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
    }

    record_user_admin_action(
        state,
        actor_id,
        "users.update",
        target_user_id,
        true,
        json!({
            "email_changed": email.is_some(),
            "password_changed": password_hash.is_some(),
            "status": status,
            "roles": roles,
        }),
    )
    .await;

    get_user_access(state, target_user_id).await
}

pub async fn update_user_roles(
    state: &AppState,
    actor_id: Uuid,
    target_user_id: Uuid,
    request: UpdateUserRolesRequest,
) -> Result<UserAccessResponse, ApiError> {
    if actor_id == target_user_id {
        return Err(ApiError::forbidden(
            "Changing your own roles is blocked to prevent accidental lockout",
        ));
    }

    let roles = normalize_roles(request.roles)?;
    state
        .authorization_repo()
        .replace_user_roles(target_user_id, &roles, actor_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    record_user_admin_action(
        state,
        actor_id,
        "users.roles.update",
        target_user_id,
        true,
        json!({ "roles": roles }),
    )
    .await;

    get_user_access(state, target_user_id).await
}

pub async fn update_user_status(
    state: &AppState,
    actor_id: Uuid,
    target_user_id: Uuid,
    request: UpdateUserStatusRequest,
) -> Result<UserAccessResponse, ApiError> {
    if actor_id == target_user_id {
        return Err(ApiError::forbidden(
            "Changing your own status is blocked to prevent accidental lockout",
        ));
    }

    let status = normalize_status(&request.status)?;

    let changed = state
        .authorization_repo()
        .update_user_status(target_user_id, &status)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if !changed {
        return Err(ApiError::not_found("User not found"));
    }

    record_user_admin_action(
        state,
        actor_id,
        "users.status.update",
        target_user_id,
        true,
        json!({ "status": status }),
    )
    .await;

    get_user_access(state, target_user_id).await
}

pub async fn delete_user(
    state: &AppState,
    actor_id: Uuid,
    target_user_id: Uuid,
) -> Result<UserAccessResponse, ApiError> {
    if actor_id == target_user_id {
        return Err(ApiError::forbidden(
            "Deleting your own user is blocked to prevent accidental lockout",
        ));
    }

    let changed = state
        .authorization_repo()
        .update_user_status(target_user_id, "disabled")
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if !changed {
        return Err(ApiError::not_found("User not found"));
    }

    record_user_admin_action(
        state,
        actor_id,
        "users.delete",
        target_user_id,
        true,
        json!({ "mode": "disabled" }),
    )
    .await;

    get_user_access(state, target_user_id).await
}

pub fn list_roles() -> RolesResponse {
    RolesResponse {
        roles: authorization::ROLE_CATALOG,
    }
}

pub fn list_permissions() -> PermissionsResponse {
    PermissionsResponse {
        permissions: authorization::PERMISSION_CATALOG,
    }
}

fn normalize_email(email: &str) -> Result<String, ApiError> {
    let email = email.trim().to_lowercase();
    if email.is_empty() || !email.contains('@') {
        return Err(ApiError::invalid_request("Invalid email"));
    }
    Ok(email)
}

fn normalize_status(status: &str) -> Result<String, ApiError> {
    let status = status.trim().to_ascii_lowercase();
    if !matches!(status.as_str(), "active" | "disabled" | "suspended") {
        return Err(ApiError::invalid_request(
            "Status must be one of: active, disabled, suspended",
        ));
    }
    Ok(status)
}

fn normalize_roles(input: Vec<String>) -> Result<Vec<String>, ApiError> {
    let mut roles = BTreeSet::new();
    for role in input {
        let role = role.trim().to_ascii_lowercase();
        if role.is_empty() {
            continue;
        }
        if !authorization::role_exists(&role) {
            return Err(ApiError::invalid_request(format!(
                "Unknown role '{}'",
                role
            )));
        }
        roles.insert(role);
    }
    if roles.is_empty() {
        return Err(ApiError::invalid_request("At least one role is required"));
    }
    Ok(roles.into_iter().collect())
}

fn user_access_response(record: UserAccessRecord) -> UserAccessResponse {
    UserAccessResponse {
        id: record.id.to_string(),
        email: record.email,
        status: record.status,
        display_name: record.display_name,
        created_at: record.created_at,
        updated_at: record.updated_at,
        roles: record.roles,
        permissions: record.permissions,
        is_admin: record.is_admin,
    }
}

async fn record_user_admin_action(
    state: &AppState,
    actor_id: Uuid,
    action: &'static str,
    target_user_id: Uuid,
    success: bool,
    metadata: serde_json::Value,
) {
    let target_id = target_user_id.to_string();
    let _ = state
        .user_action_log_repo()
        .record(UserActionLogParams {
            user_id: Some(actor_id),
            action,
            category: "users",
            risk_level: "high",
            method: None,
            path: None,
            status_code: None,
            success,
            source: "api",
            target_kind: Some("user"),
            target_id: Some(&target_id),
            request_id: None,
            ip_hash: None,
            user_agent: None,
            duration_ms: None,
            metadata,
        })
        .await;
}
