use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::BTreeSet;
use uuid::Uuid;

use crate::authorization::{self, PermissionDefinition};
use crate::error::ApiError;
use crate::repositories::authz_repo::{RoleAccessRecord, UserAccessRecord};
use crate::repositories::user_action_log_repo::UserActionLogParams;
use crate::repositories::user_repo::UserRepository;
use crate::services::query::BoundedPagination;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct UserAccessResponse {
    pub id: String,
    pub email: Option<String>,
    pub login_name: Option<String>,
    pub status: String,
    pub display_name: Option<String>,
    pub email_verified_at: Option<DateTime<Utc>>,
    pub last_login_at: Option<DateTime<Utc>>,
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
    pub login_name: String,
    pub email: Option<String>,
    pub password: String,
    pub display_name: Option<String>,
    pub status: Option<String>,
    pub roles: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateUserRequest {
    pub login_name: Option<String>,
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
    pub roles: Vec<RoleResponse>,
}

#[derive(Debug, Serialize)]
pub struct PermissionsResponse {
    pub permissions: &'static [PermissionDefinition],
}

#[derive(Debug, Serialize)]
pub struct RoleResponse {
    pub id: String,
    pub name: String,
    pub display_name: String,
    pub description: String,
    pub system_role: bool,
    pub rank: i32,
    pub permissions: Vec<String>,
    pub active_users: i64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct CreateRoleRequest {
    pub name: String,
    pub display_name: String,
    pub description: String,
    pub rank: Option<i32>,
    pub permissions: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateRoleRequest {
    pub display_name: Option<String>,
    pub description: Option<String>,
    pub rank: Option<i32>,
    pub permissions: Option<Vec<String>>,
}

pub async fn list_users(
    state: &AppState,
    query: ListUsersQuery,
) -> Result<UsersListResponse, ApiError> {
    let pagination = BoundedPagination::from_query(query.limit, query.offset, 50, 200);
    let users = state
        .authorization_repo()
        .list_user_access(pagination.limit, pagination.offset)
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
    let login_name = normalize_login_name(&request.login_name)?;
    let email = normalize_optional_email(request.email.as_deref())?;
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
    let roles = match request.roles {
        Some(roles) => normalize_roles(state, roles).await?,
        None => vec![authorization::roles::VIEWER.to_string()],
    };

    let user_repo = UserRepository::new(state.db().pool().clone());
    if user_repo
        .get_by_login_name(&login_name)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .is_some()
    {
        return Err(ApiError::conflict("Login already exists"));
    }
    if let Some(email) = email.as_deref() {
        if user_repo
            .get_by_email(email)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
            .is_some()
        {
            return Err(ApiError::conflict("Email already registered"));
        }
    }

    let password_hash = state
        .passwords()
        .hash_password(&request.password)
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let user = user_repo
        .create_user(
            &login_name,
            email.as_deref(),
            &password_hash,
            request.display_name.as_deref(),
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if status != "active" {
        user_repo
            .update_user_account(user.id, None, None, None, Some(&status))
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
        json!({ "login_name": login_name, "email": email, "roles": roles, "status": status }),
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
    let user_repo = UserRepository::new(state.db().pool().clone());
    let existing_user = user_repo
        .get_by_id(target_user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("User not found"))?;
    let login_name = normalize_login_name_update(
        existing_user.login_name.as_deref(),
        request.login_name.as_deref(),
    )?;
    let email = normalize_optional_email(request.email.as_deref())?;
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
    let roles = match request.roles {
        Some(roles) => Some(normalize_roles(state, roles).await?),
        None => None,
    };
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

    if let Some(login_name) = login_name.as_deref() {
        if let Some(existing) = user_repo
            .get_by_login_name(login_name)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
        {
            if existing.id != target_user_id {
                return Err(ApiError::conflict("Login already exists"));
            }
        }
    }
    if let Some(email) = email.as_deref() {
        if let Some(existing) = user_repo
            .get_by_email(email)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?
        {
            if existing.id != target_user_id {
                return Err(ApiError::conflict("Email already registered"));
            }
        }
    }
    let updated = user_repo
        .update_user_account(
            target_user_id,
            login_name.as_deref(),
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
            "login_changed": login_name.is_some(),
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

    let roles = normalize_roles(state, request.roles).await?;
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

pub async fn list_roles(state: &AppState) -> Result<RolesResponse, ApiError> {
    let roles = state
        .authorization_repo()
        .list_roles()
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .map(role_response)
        .collect();
    Ok(RolesResponse { roles })
}

pub fn list_permissions() -> PermissionsResponse {
    PermissionsResponse {
        permissions: authorization::PERMISSION_CATALOG,
    }
}

pub async fn create_role(
    state: &AppState,
    actor_id: Uuid,
    request: CreateRoleRequest,
) -> Result<RoleResponse, ApiError> {
    let name = normalize_role_name(&request.name)?;
    let display_name = normalize_role_display_name(&request.display_name)?;
    let description = normalize_role_description(&request.description)?;
    let rank = normalize_custom_role_rank(request.rank.unwrap_or(400))?;
    let permissions = normalize_permissions(request.permissions)?;

    if state
        .authorization_repo()
        .get_role(&name)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .is_some()
    {
        return Err(ApiError::conflict("Role already exists"));
    }

    let role = state
        .authorization_repo()
        .create_role(&name, &display_name, &description, rank, &permissions)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    record_role_admin_action(
        state,
        actor_id,
        "roles.create",
        &name,
        true,
        json!({ "rank": rank, "permissions": permissions }),
    )
    .await;

    Ok(role_response(role))
}

pub async fn update_role(
    state: &AppState,
    actor_id: Uuid,
    role_name: String,
    request: UpdateRoleRequest,
) -> Result<RoleResponse, ApiError> {
    let role_name = normalize_role_name(&role_name)?;
    let existing = state
        .authorization_repo()
        .get_role(&role_name)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Role not found"))?;
    if existing.system_role {
        return Err(ApiError::forbidden(
            "System roles are read-only. Create a custom role to change permissions.",
        ));
    }

    let display_name = request
        .display_name
        .as_deref()
        .map(normalize_role_display_name)
        .transpose()?;
    let description = request
        .description
        .as_deref()
        .map(normalize_role_description)
        .transpose()?;
    let rank = request.rank.map(normalize_custom_role_rank).transpose()?;
    let permissions = request.permissions.map(normalize_permissions).transpose()?;

    let role = state
        .authorization_repo()
        .update_role(
            &role_name,
            display_name.as_deref(),
            description.as_deref(),
            rank,
            permissions.as_deref(),
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Role not found"))?;

    record_role_admin_action(
        state,
        actor_id,
        "roles.update",
        &role_name,
        true,
        json!({
            "display_name_changed": display_name.is_some(),
            "description_changed": description.is_some(),
            "rank": rank,
            "permissions": permissions,
        }),
    )
    .await;

    Ok(role_response(role))
}

pub async fn delete_role(
    state: &AppState,
    actor_id: Uuid,
    role_name: String,
) -> Result<(), ApiError> {
    let role_name = normalize_role_name(&role_name)?;
    let existing = state
        .authorization_repo()
        .get_role(&role_name)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Role not found"))?;
    if existing.system_role {
        return Err(ApiError::forbidden("System roles cannot be deleted"));
    }

    let active_users = state
        .authorization_repo()
        .active_role_assignment_count(&role_name)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if active_users > 0 {
        return Err(ApiError::conflict(
            "Role is assigned to active users and cannot be deleted",
        ));
    }

    let deleted = state
        .authorization_repo()
        .delete_role(&role_name)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if !deleted {
        return Err(ApiError::not_found("Role not found"));
    }

    record_role_admin_action(
        state,
        actor_id,
        "roles.delete",
        &role_name,
        true,
        json!({ "active_users": active_users }),
    )
    .await;

    Ok(())
}

fn normalize_email(email: &str) -> Result<String, ApiError> {
    let email = email.trim().to_lowercase();
    if email.is_empty() || !email.contains('@') {
        return Err(ApiError::invalid_request("Invalid email"));
    }
    Ok(email)
}

fn normalize_optional_email(email: Option<&str>) -> Result<Option<String>, ApiError> {
    let Some(email) = email else {
        return Ok(None);
    };
    let email = email.trim();
    if email.is_empty() {
        return Ok(None);
    }
    normalize_email(email).map(Some)
}

fn normalize_login_name(login_name: &str) -> Result<String, ApiError> {
    let login_name = login_name.trim().to_ascii_lowercase();
    if login_name.is_empty() {
        return Err(ApiError::invalid_request("Login is required"));
    }
    if login_name.len() < 3 || login_name.len() > 64 {
        return Err(ApiError::invalid_request(
            "Login must be between 3 and 64 characters",
        ));
    }
    if login_name.contains('@') {
        return Err(ApiError::invalid_request(
            "Login cannot contain '@'. Use the email field for emails.",
        ));
    }
    if !login_name.chars().all(|ch| {
        ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == '_' || ch == '-' || ch == '.'
    }) {
        return Err(ApiError::invalid_request(
            "Login can use lowercase letters, digits, '.', '-', and '_'",
        ));
    }
    Ok(login_name)
}

fn normalize_login_name_update(
    current_login_name: Option<&str>,
    requested_login_name: Option<&str>,
) -> Result<Option<String>, ApiError> {
    let Some(requested_login_name) = requested_login_name else {
        return Ok(None);
    };

    let requested_login_name = requested_login_name.trim().to_ascii_lowercase();
    if current_login_name
        .map(|current| current.trim().eq_ignore_ascii_case(&requested_login_name))
        .unwrap_or(false)
    {
        return Ok(None);
    }

    normalize_login_name(&requested_login_name).map(Some)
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unchanged_legacy_email_login_is_not_revalidated_on_update() {
        let normalized =
            normalize_login_name_update(Some("owner@example.com"), Some("owner@example.com"))
                .expect("unchanged legacy login should be preserved");

        assert_eq!(normalized, None);
    }

    #[test]
    fn changed_login_still_rejects_email_values() {
        let error =
            normalize_login_name_update(Some("owner@example.com"), Some("other@example.com"))
                .expect_err("changed login must still use login validation");

        assert_eq!(
            error.message,
            "Login cannot contain '@'. Use the email field for emails."
        );
    }

    #[test]
    fn changed_legacy_email_login_can_be_migrated_to_plain_login() {
        let normalized = normalize_login_name_update(Some("owner@example.com"), Some("owner"))
            .expect("plain login should be accepted");

        assert_eq!(normalized.as_deref(), Some("owner"));
    }
}

async fn normalize_roles(state: &AppState, input: Vec<String>) -> Result<Vec<String>, ApiError> {
    let mut roles = BTreeSet::new();
    for role in input {
        let role = normalize_optional_role_name(&role)?;
        let Some(role) = role else { continue };
        roles.insert(role);
    }
    if roles.is_empty() {
        return Err(ApiError::invalid_request("At least one role is required"));
    }
    let roles = roles.into_iter().collect::<Vec<_>>();
    let existing = state
        .authorization_repo()
        .role_names_exist(&roles)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if let Some(unknown) = roles.iter().find(|role| !existing.contains(*role)) {
        return Err(ApiError::invalid_request(format!(
            "Unknown role '{}'",
            unknown
        )));
    }
    Ok(roles)
}

fn normalize_role_name(role: &str) -> Result<String, ApiError> {
    normalize_optional_role_name(role)?
        .ok_or_else(|| ApiError::invalid_request("Role name is required"))
}

fn normalize_optional_role_name(role: &str) -> Result<Option<String>, ApiError> {
    let role = role.trim().to_ascii_lowercase();
    if role.is_empty() {
        return Ok(None);
    }
    if role.len() > 64 {
        return Err(ApiError::invalid_request(
            "Role name must be 64 characters or less",
        ));
    }
    if !role.chars().all(|ch| {
        ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == '_' || ch == '-' || ch == '.'
    }) {
        return Err(ApiError::invalid_request(
            "Role name can use lowercase letters, digits, '.', '-', and '_'",
        ));
    }
    Ok(Some(role))
}

fn normalize_role_display_name(display_name: &str) -> Result<String, ApiError> {
    let display_name = display_name.trim();
    if display_name.is_empty() {
        return Err(ApiError::invalid_request("Role display name is required"));
    }
    if display_name.len() > 120 {
        return Err(ApiError::invalid_request(
            "Role display name must be 120 characters or less",
        ));
    }
    Ok(display_name.to_string())
}

fn normalize_role_description(description: &str) -> Result<String, ApiError> {
    let description = description.trim();
    if description.is_empty() {
        return Err(ApiError::invalid_request("Role description is required"));
    }
    if description.len() > 600 {
        return Err(ApiError::invalid_request(
            "Role description must be 600 characters or less",
        ));
    }
    Ok(description.to_string())
}

fn normalize_custom_role_rank(rank: i32) -> Result<i32, ApiError> {
    if !(0..=850).contains(&rank) {
        return Err(ApiError::invalid_request(
            "Custom role rank must be between 0 and 850",
        ));
    }
    Ok(rank)
}

fn normalize_permissions(input: Vec<String>) -> Result<Vec<String>, ApiError> {
    let mut permissions = BTreeSet::new();
    for permission in input {
        let permission = permission.trim().to_ascii_lowercase();
        if permission.is_empty() {
            continue;
        }
        if !authorization::permission_exists(&permission) {
            return Err(ApiError::invalid_request(format!(
                "Unknown permission '{}'",
                permission
            )));
        }
        permissions.insert(permission);
    }
    if permissions.is_empty() {
        return Err(ApiError::invalid_request(
            "At least one permission is required",
        ));
    }
    Ok(permissions.into_iter().collect())
}

fn user_access_response(record: UserAccessRecord) -> UserAccessResponse {
    UserAccessResponse {
        id: record.id.to_string(),
        email: record.email,
        login_name: record.login_name,
        status: record.status,
        display_name: record.display_name,
        email_verified_at: record.email_verified_at,
        last_login_at: record.last_login_at,
        created_at: record.created_at,
        updated_at: record.updated_at,
        roles: record.roles,
        permissions: record.permissions,
        is_admin: record.is_admin,
    }
}

fn role_response(record: RoleAccessRecord) -> RoleResponse {
    RoleResponse {
        id: record.id.to_string(),
        name: record.name,
        display_name: record.display_name,
        description: record.description,
        system_role: record.system_role,
        rank: record.rank,
        permissions: record.permissions,
        active_users: record.active_users,
        created_at: record.created_at,
        updated_at: record.updated_at,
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

async fn record_role_admin_action(
    state: &AppState,
    actor_id: Uuid,
    action: &'static str,
    role_name: &str,
    success: bool,
    metadata: serde_json::Value,
) {
    let _ = state
        .user_action_log_repo()
        .record(UserActionLogParams {
            user_id: Some(actor_id),
            action,
            category: "roles",
            risk_level: "high",
            method: None,
            path: None,
            status_code: None,
            success,
            source: "api",
            target_kind: Some("role"),
            target_id: Some(role_name),
            request_id: None,
            ip_hash: None,
            user_agent: None,
            duration_ms: None,
            metadata,
        })
        .await;
}
