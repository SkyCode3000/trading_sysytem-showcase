use axum::http::StatusCode;
use serde_json::json;
use sqlx::Row;
use uuid::Uuid;

use pine_ir::{ErrorCode, ErrorMetadata};

use super::{issue_session, AuthRequestContext};
use crate::authorization::roles;
use crate::error::ApiError;
use crate::repositories::session_repo::SessionRepository;
use crate::repositories::user_action_log_repo::UserActionLogParams;
use crate::services::auth::types::{BootstrapStatusResponse, BootstrapSuperAdminRequest};
use crate::state::AppState;

const BOOTSTRAP_ADMIN_LOCK_KEY: i64 = 0x5059_4E45_424F_4F54;

pub async fn bootstrap_status(state: &AppState) -> Result<BootstrapStatusResponse, ApiError> {
    let super_admin_exists = active_workspace_owner_exists(state).await?;
    let token_configured = state.auth().bootstrap_admin_token_configured();
    Ok(BootstrapStatusResponse {
        super_admin_exists,
        bootstrap_available: !super_admin_exists && token_configured,
        token_configured,
        owner_email_restricted: state.auth().bootstrap_admin_email().is_some(),
    })
}

pub async fn bootstrap_super_admin(
    state: &AppState,
    request: BootstrapSuperAdminRequest,
    context: AuthRequestContext,
) -> Result<super::AuthResponse, ApiError> {
    if !state.auth().bootstrap_admin_token_configured() {
        record_bootstrap_action(
            state,
            None,
            false,
            "token_not_configured",
            &context,
            json!({}),
        )
        .await;
        return Err(service_unavailable(
            "Super Admin bootstrap token is not configured on the server",
        ));
    }

    if !state
        .auth()
        .verify_bootstrap_admin_token(&request.bootstrap_token)
    {
        record_bootstrap_action(
            state,
            None,
            false,
            "invalid_token",
            &context,
            json!({ "email": normalize_email_lossy(&request.email) }),
        )
        .await;
        return Err(ApiError::forbidden("Invalid bootstrap token"));
    }

    let email = normalize_email(&request.email)?;
    if let Some(allowed_email) = state.auth().bootstrap_admin_email() {
        if email != allowed_email {
            record_bootstrap_action(
                state,
                None,
                false,
                "email_not_allowed",
                &context,
                json!({ "email": email }),
            )
            .await;
            return Err(ApiError::forbidden(
                "This server is restricted to a different bootstrap owner email",
            ));
        }
    }

    if request.password.len() < 12 {
        return Err(ApiError::invalid_request(
            "Super Admin password must be at least 12 characters",
        ));
    }

    let password_hash = state
        .passwords()
        .hash_password(&request.password)
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let display_name = request.display_name.as_deref().map(str::trim);
    let display_name = display_name.filter(|value| !value.is_empty());
    let outcome =
        create_or_promote_workspace_owner(state, &email, &password_hash, display_name).await?;

    record_bootstrap_action(
        state,
        Some(outcome.user_id),
        true,
        if outcome.created {
            "created"
        } else {
            "promoted"
        },
        &context,
        json!({
            "email": email,
            "created": outcome.created,
            "role": roles::WORKSPACE_OWNER,
        }),
    )
    .await;

    let session_repo = SessionRepository::new(state.db().pool().clone());
    let response = issue_session(state, &session_repo, outcome.user_id, Some(&context)).await?;
    state
        .user_repo()
        .update_last_login(outcome.user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(response)
}

struct BootstrapOwnerOutcome {
    user_id: Uuid,
    created: bool,
}

async fn active_workspace_owner_exists(state: &AppState) -> Result<bool, ApiError> {
    let row = sqlx::query(
        r#"
        SELECT COUNT(DISTINCT users.id)::bigint AS owner_count
        FROM users
        JOIN user_roles ON user_roles.user_id = users.id
        JOIN roles ON roles.id = user_roles.role_id
        WHERE roles.name = $1
          AND users.status = 'active'
          AND user_roles.revoked_at IS NULL
          AND (user_roles.expires_at IS NULL OR user_roles.expires_at > now())
        "#,
    )
    .bind(roles::WORKSPACE_OWNER)
    .fetch_one(state.db().pool())
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;

    let owner_count: i64 = row.get("owner_count");
    Ok(owner_count > 0)
}

async fn create_or_promote_workspace_owner(
    state: &AppState,
    email: &str,
    password_hash: &str,
    display_name: Option<&str>,
) -> Result<BootstrapOwnerOutcome, ApiError> {
    let mut tx = state
        .db()
        .pool()
        .begin()
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    sqlx::query("SELECT pg_advisory_xact_lock($1)")
        .bind(BOOTSTRAP_ADMIN_LOCK_KEY)
        .execute(&mut *tx)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let owner_row = sqlx::query(
        r#"
        SELECT COUNT(DISTINCT users.id)::bigint AS owner_count
        FROM users
        JOIN user_roles ON user_roles.user_id = users.id
        JOIN roles ON roles.id = user_roles.role_id
        WHERE roles.name = $1
          AND users.status = 'active'
          AND user_roles.revoked_at IS NULL
          AND (user_roles.expires_at IS NULL OR user_roles.expires_at > now())
        "#,
    )
    .bind(roles::WORKSPACE_OWNER)
    .fetch_one(&mut *tx)
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;

    let owner_count: i64 = owner_row.get("owner_count");
    if owner_count > 0 {
        tx.rollback()
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
        return Err(ApiError::conflict("Super Admin already exists"));
    }

    let existing = sqlx::query("SELECT id, status FROM users WHERE email = $1 FOR UPDATE")
        .bind(email)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let (user_id, created) = if let Some(row) = existing {
        let status: String = row.get("status");
        if status == "system" {
            tx.rollback()
                .await
                .map_err(|error| ApiError::internal(error.to_string()))?;
            return Err(ApiError::conflict(
                "Bootstrap email belongs to a system account",
            ));
        }
        let user_id: Uuid = row.get("id");
        sqlx::query(
            r#"
            UPDATE users
            SET password_hash = $2,
                login_name = COALESCE(login_name, $3),
                status = 'active',
                email_verified_at = COALESCE(email_verified_at, now()),
                updated_at = now()
            WHERE id = $1
            "#,
        )
        .bind(user_id)
        .bind(password_hash)
        .bind(email)
        .execute(&mut *tx)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
        (user_id, false)
    } else {
        let user_id = Uuid::new_v4();
        sqlx::query(
            r#"
            INSERT INTO users (
                id, login_name, email, password_hash, status, email_verified_at, created_at, updated_at
            )
            VALUES ($1, $2, $3, $4, 'active', now(), now(), now())
            "#,
        )
        .bind(user_id)
        .bind(email)
        .bind(email)
        .bind(password_hash)
        .execute(&mut *tx)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
        (user_id, true)
    };

    sqlx::query(
        r#"
        INSERT INTO user_profiles (user_id, display_name, updated_at)
        VALUES ($1, $2, now())
        ON CONFLICT (user_id)
        DO UPDATE
        SET display_name = COALESCE(EXCLUDED.display_name, user_profiles.display_name),
            updated_at = now()
        "#,
    )
    .bind(user_id)
    .bind(display_name)
    .execute(&mut *tx)
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;

    let role_result = sqlx::query(
        r#"
        INSERT INTO user_roles (user_id, role_id, scope_type, scope_id, granted_by, granted_at)
        SELECT $1, roles.id, 'workspace', '*', $1, now()
        FROM roles
        WHERE roles.name = $2
        ON CONFLICT (user_id, role_id, scope_type, scope_id)
        DO UPDATE
        SET revoked_at = NULL,
            expires_at = NULL,
            granted_by = EXCLUDED.granted_by,
            granted_at = now()
        "#,
    )
    .bind(user_id)
    .bind(roles::WORKSPACE_OWNER)
    .execute(&mut *tx)
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;

    if role_result.rows_affected() == 0 {
        tx.rollback()
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
        return Err(ApiError::internal(
            "Workspace owner role is missing from the database",
        ));
    }

    tx.commit()
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(BootstrapOwnerOutcome { user_id, created })
}

fn normalize_email(email: &str) -> Result<String, ApiError> {
    let email = normalize_email_lossy(email);
    if email.is_empty() || !email.contains('@') {
        return Err(ApiError::invalid_request("Invalid email"));
    }
    Ok(email)
}

fn normalize_email_lossy(email: &str) -> String {
    email.trim().to_lowercase()
}

fn service_unavailable(message: impl Into<String>) -> ApiError {
    ApiError::new(
        StatusCode::SERVICE_UNAVAILABLE,
        ErrorCode::ApiInvalidRequest,
        message,
        ErrorMetadata::default(),
    )
}

async fn record_bootstrap_action(
    state: &AppState,
    user_id: Option<Uuid>,
    success: bool,
    reason: &'static str,
    context: &AuthRequestContext,
    metadata: serde_json::Value,
) {
    let mut metadata = metadata;
    if let Some(object) = metadata.as_object_mut() {
        object.insert("reason".to_string(), json!(reason));
    }
    let target_id = user_id.map(|id| id.to_string());
    let _ = state
        .user_action_log_repo()
        .record(UserActionLogParams {
            user_id,
            action: "auth.bootstrap_super_admin",
            category: "auth",
            risk_level: "high",
            method: Some("POST"),
            path: Some("/v1/auth/bootstrap/super-admin"),
            status_code: None,
            success,
            source: "api",
            target_kind: Some("user"),
            target_id: target_id.as_deref(),
            request_id: None,
            ip_hash: context.ip_hash.as_deref(),
            user_agent: context.user_agent.as_deref(),
            duration_ms: None,
            metadata,
        })
        .await;
}
