use std::collections::BTreeSet;

use chrono::{DateTime, Utc};
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

use crate::authorization::{AuthorizationSnapshot, DEFAULT_WORKSPACE_ROLE};

#[derive(Debug, Clone)]
pub struct UserAccessRecord {
    pub id: Uuid,
    pub email: String,
    pub status: String,
    pub display_name: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
    pub is_admin: bool,
}

pub struct AuthorizationRepository {
    pool: PgPool,
}

impl AuthorizationRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn snapshot_for_user(
        &self,
        user_id: Uuid,
    ) -> Result<AuthorizationSnapshot, sqlx::Error> {
        let roles = self.list_active_role_names(user_id).await?;
        let permissions = self.list_effective_permissions(user_id).await?;
        Ok(AuthorizationSnapshot::new(user_id, roles, permissions))
    }

    pub async fn grant_default_workspace_role(
        &self,
        user_id: Uuid,
        granted_by: Option<Uuid>,
    ) -> Result<(), sqlx::Error> {
        self.grant_role(user_id, DEFAULT_WORKSPACE_ROLE, granted_by)
            .await
    }

    pub async fn grant_role(
        &self,
        user_id: Uuid,
        role_name: &str,
        granted_by: Option<Uuid>,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO user_roles (user_id, role_id, scope_type, scope_id, granted_by, granted_at)
            SELECT $1, roles.id, 'workspace', '*', $2, now()
            FROM roles
            WHERE roles.name = $3
            ON CONFLICT (user_id, role_id, scope_type, scope_id)
            DO UPDATE
            SET revoked_at = NULL,
                expires_at = NULL,
                granted_by = EXCLUDED.granted_by,
                granted_at = now()
            "#,
        )
        .bind(user_id)
        .bind(granted_by)
        .bind(role_name)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn replace_user_roles(
        &self,
        user_id: Uuid,
        role_names: &[String],
        granted_by: Uuid,
    ) -> Result<(), sqlx::Error> {
        let mut tx = self.pool.begin().await?;
        sqlx::query(
            r#"
            UPDATE user_roles
            SET revoked_at = now()
            WHERE user_id = $1
              AND scope_type = 'workspace'
              AND scope_id = '*'
              AND revoked_at IS NULL
            "#,
        )
        .bind(user_id)
        .execute(&mut *tx)
        .await?;

        for role_name in role_names {
            sqlx::query(
                r#"
                INSERT INTO user_roles (user_id, role_id, scope_type, scope_id, granted_by, granted_at)
                SELECT $1, roles.id, 'workspace', '*', $2, now()
                FROM roles
                WHERE roles.name = $3
                ON CONFLICT (user_id, role_id, scope_type, scope_id)
                DO UPDATE
                SET revoked_at = NULL,
                    expires_at = NULL,
                    granted_by = EXCLUDED.granted_by,
                    granted_at = now()
                "#,
            )
            .bind(user_id)
            .bind(granted_by)
            .bind(role_name)
            .execute(&mut *tx)
            .await?;
        }

        tx.commit().await?;
        Ok(())
    }

    pub async fn update_user_status(
        &self,
        user_id: Uuid,
        status: &str,
    ) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            UPDATE users
            SET status = $2,
                updated_at = now()
            WHERE id = $1
              AND status <> 'system'
            "#,
        )
        .bind(user_id)
        .bind(status)
        .execute(&self.pool)
        .await?;
        Ok(result.rows_affected() > 0)
    }

    pub async fn list_active_role_names(&self, user_id: Uuid) -> Result<Vec<String>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT DISTINCT roles.name
            FROM user_roles
            JOIN roles ON roles.id = user_roles.role_id
            WHERE user_roles.user_id = $1
              AND user_roles.revoked_at IS NULL
              AND (user_roles.expires_at IS NULL OR user_roles.expires_at > now())
            ORDER BY roles.name
            "#,
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows.into_iter().map(|row| row.get("name")).collect())
    }

    pub async fn list_effective_permissions(
        &self,
        user_id: Uuid,
    ) -> Result<Vec<String>, sqlx::Error> {
        let allow_rows = sqlx::query(
            r#"
            SELECT DISTINCT permissions.id AS permission_id
            FROM user_roles
            JOIN roles ON roles.id = user_roles.role_id
            JOIN role_permissions ON role_permissions.role_id = roles.id
            JOIN permissions ON permissions.id = role_permissions.permission_id
            WHERE user_roles.user_id = $1
              AND user_roles.revoked_at IS NULL
              AND (user_roles.expires_at IS NULL OR user_roles.expires_at > now())

            UNION

            SELECT DISTINCT permission_id
            FROM user_permission_overrides
            WHERE user_id = $1
              AND effect = 'allow'
              AND revoked_at IS NULL
              AND (expires_at IS NULL OR expires_at > now())
            "#,
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await?;

        let deny_rows = sqlx::query(
            r#"
            SELECT DISTINCT permission_id
            FROM user_permission_overrides
            WHERE user_id = $1
              AND effect = 'deny'
              AND revoked_at IS NULL
              AND (expires_at IS NULL OR expires_at > now())
            "#,
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await?;

        let denied = deny_rows
            .into_iter()
            .map(|row| row.get::<String, _>("permission_id"))
            .collect::<BTreeSet<_>>();
        let permissions = allow_rows
            .into_iter()
            .map(|row| row.get::<String, _>("permission_id"))
            .filter(|permission| !denied.contains(permission))
            .collect::<BTreeSet<_>>();

        Ok(permissions.into_iter().collect())
    }

    pub async fn get_user_access(
        &self,
        user_id: Uuid,
    ) -> Result<Option<UserAccessRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT users.id,
                   users.email,
                   users.status,
                   users.created_at,
                   users.updated_at,
                   user_profiles.display_name
            FROM users
            LEFT JOIN user_profiles ON user_profiles.user_id = users.id
            WHERE users.id = $1
            "#,
        )
        .bind(user_id)
        .fetch_optional(&self.pool)
        .await?;

        let Some(row) = row else {
            return Ok(None);
        };

        self.row_to_access_record(row).await.map(Some)
    }

    pub async fn list_user_access(
        &self,
        limit: i64,
        offset: i64,
    ) -> Result<Vec<UserAccessRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT users.id,
                   users.email,
                   users.status,
                   users.created_at,
                   users.updated_at,
                   user_profiles.display_name
            FROM users
            LEFT JOIN user_profiles ON user_profiles.user_id = users.id
            ORDER BY users.created_at DESC
            LIMIT $1 OFFSET $2
            "#,
        )
        .bind(limit)
        .bind(offset)
        .fetch_all(&self.pool)
        .await?;

        let mut records = Vec::with_capacity(rows.len());
        for row in rows {
            records.push(self.row_to_access_record(row).await?);
        }
        Ok(records)
    }

    async fn row_to_access_record(
        &self,
        row: sqlx::postgres::PgRow,
    ) -> Result<UserAccessRecord, sqlx::Error> {
        let id: Uuid = row.get("id");
        let snapshot = self.snapshot_for_user(id).await?;
        Ok(UserAccessRecord {
            id,
            email: row.get("email"),
            status: row.get("status"),
            display_name: row.get("display_name"),
            created_at: row.get("created_at"),
            updated_at: row.get("updated_at"),
            roles: snapshot.roles,
            permissions: snapshot.permissions,
            is_admin: snapshot.is_admin,
        })
    }
}
