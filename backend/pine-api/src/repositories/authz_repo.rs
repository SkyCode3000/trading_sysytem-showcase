use std::collections::BTreeSet;

use chrono::{DateTime, Utc};
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

use crate::authorization::{AuthorizationSnapshot, DEFAULT_WORKSPACE_ROLE};

#[derive(Debug, Clone)]
pub struct UserAccessRecord {
    pub id: Uuid,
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

#[derive(Debug, Clone)]
pub struct RoleAccessRecord {
    pub id: Uuid,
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

    pub async fn role_names_exist(
        &self,
        role_names: &[String],
    ) -> Result<BTreeSet<String>, sqlx::Error> {
        if role_names.is_empty() {
            return Ok(BTreeSet::new());
        }

        let rows = sqlx::query(
            r#"
            SELECT name
            FROM roles
            WHERE name = ANY($1)
            "#,
        )
        .bind(role_names)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows.into_iter().map(|row| row.get("name")).collect())
    }

    pub async fn list_roles(&self) -> Result<Vec<RoleAccessRecord>, sqlx::Error> {
        let query = role_access_query("", "ORDER BY roles.rank DESC, roles.display_name ASC");
        let rows = sqlx::query(&query).fetch_all(&self.pool).await?;

        rows.into_iter().map(row_to_role_access_record).collect()
    }

    pub async fn get_role(&self, role_name: &str) -> Result<Option<RoleAccessRecord>, sqlx::Error> {
        let query = role_access_query(
            "WHERE roles.name = $1",
            "ORDER BY roles.rank DESC, roles.display_name ASC",
        );
        let row = sqlx::query(&query)
            .bind(role_name)
            .fetch_optional(&self.pool)
            .await?;

        row.map(row_to_role_access_record).transpose()
    }

    pub async fn create_role(
        &self,
        name: &str,
        display_name: &str,
        description: &str,
        rank: i32,
        permissions: &[String],
    ) -> Result<RoleAccessRecord, sqlx::Error> {
        let mut tx = self.pool.begin().await?;
        let role_id: Uuid = sqlx::query(
            r#"
            INSERT INTO roles (name, display_name, description, system_role, rank)
            VALUES ($1, $2, $3, false, $4)
            RETURNING id
            "#,
        )
        .bind(name)
        .bind(display_name)
        .bind(description)
        .bind(rank)
        .fetch_one(&mut *tx)
        .await?
        .get("id");

        replace_role_permissions_tx(&mut tx, role_id, permissions).await?;
        tx.commit().await?;

        self.get_role(name)
            .await?
            .ok_or_else(|| sqlx::Error::RowNotFound)
    }

    pub async fn update_role(
        &self,
        name: &str,
        display_name: Option<&str>,
        description: Option<&str>,
        rank: Option<i32>,
        permissions: Option<&[String]>,
    ) -> Result<Option<RoleAccessRecord>, sqlx::Error> {
        let mut tx = self.pool.begin().await?;
        let row = sqlx::query(
            r#"
            SELECT id
            FROM roles
            WHERE name = $1
            FOR UPDATE
            "#,
        )
        .bind(name)
        .fetch_optional(&mut *tx)
        .await?;

        let Some(row) = row else {
            tx.rollback().await?;
            return Ok(None);
        };
        let role_id: Uuid = row.get("id");

        sqlx::query(
            r#"
            UPDATE roles
            SET display_name = COALESCE($2, display_name),
                description = COALESCE($3, description),
                rank = COALESCE($4, rank),
                updated_at = now()
            WHERE id = $1
            "#,
        )
        .bind(role_id)
        .bind(display_name)
        .bind(description)
        .bind(rank)
        .execute(&mut *tx)
        .await?;

        if let Some(permissions) = permissions {
            replace_role_permissions_tx(&mut tx, role_id, permissions).await?;
        }

        tx.commit().await?;
        self.get_role(name).await
    }

    pub async fn active_role_assignment_count(&self, role_name: &str) -> Result<i64, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT COUNT(DISTINCT user_roles.user_id)::bigint AS active_users
            FROM roles
            JOIN user_roles ON user_roles.role_id = roles.id
            WHERE roles.name = $1
              AND user_roles.revoked_at IS NULL
              AND (user_roles.expires_at IS NULL OR user_roles.expires_at > now())
            "#,
        )
        .bind(role_name)
        .fetch_one(&self.pool)
        .await?;

        Ok(row.get("active_users"))
    }

    pub async fn delete_role(&self, role_name: &str) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            DELETE FROM roles
            WHERE name = $1
              AND system_role = false
            "#,
        )
        .bind(role_name)
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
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
                   users.login_name,
                   users.status,
                   users.email_verified_at,
                   users.last_login_at,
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
                   users.login_name,
                   users.status,
                   users.email_verified_at,
                   users.last_login_at,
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
            login_name: row.get("login_name"),
            status: row.get("status"),
            display_name: row.get("display_name"),
            email_verified_at: row.get("email_verified_at"),
            last_login_at: row.get("last_login_at"),
            created_at: row.get("created_at"),
            updated_at: row.get("updated_at"),
            roles: snapshot.roles,
            permissions: snapshot.permissions,
            is_admin: snapshot.is_admin,
        })
    }
}

fn role_access_query(where_clause: &str, order_clause: &str) -> String {
    format!(
        r#"
        SELECT roles.id,
               roles.name,
               roles.display_name,
               roles.description,
               roles.system_role,
               roles.rank,
               roles.created_at,
               roles.updated_at,
               COUNT(DISTINCT user_roles.user_id) FILTER (
                   WHERE user_roles.revoked_at IS NULL
                     AND (user_roles.expires_at IS NULL OR user_roles.expires_at > now())
               )::bigint AS active_users,
               COALESCE(
                   array_agg(DISTINCT role_permissions.permission_id ORDER BY role_permissions.permission_id)
                       FILTER (WHERE role_permissions.permission_id IS NOT NULL),
                   ARRAY[]::text[]
               ) AS permissions
        FROM roles
        LEFT JOIN user_roles ON user_roles.role_id = roles.id
        LEFT JOIN role_permissions ON role_permissions.role_id = roles.id
        {where_clause}
        GROUP BY roles.id,
                 roles.name,
                 roles.display_name,
                 roles.description,
                 roles.system_role,
                 roles.rank,
                 roles.created_at,
                 roles.updated_at
        {order_clause}
        "#
    )
}

async fn replace_role_permissions_tx(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    role_id: Uuid,
    permissions: &[String],
) -> Result<(), sqlx::Error> {
    sqlx::query(
        r#"
        DELETE FROM role_permissions
        WHERE role_id = $1
        "#,
    )
    .bind(role_id)
    .execute(&mut **tx)
    .await?;

    for permission in permissions {
        sqlx::query(
            r#"
            INSERT INTO role_permissions (role_id, permission_id)
            VALUES ($1, $2)
            ON CONFLICT DO NOTHING
            "#,
        )
        .bind(role_id)
        .bind(permission)
        .execute(&mut **tx)
        .await?;
    }

    Ok(())
}

fn row_to_role_access_record(row: sqlx::postgres::PgRow) -> Result<RoleAccessRecord, sqlx::Error> {
    Ok(RoleAccessRecord {
        id: row.get("id"),
        name: row.get("name"),
        display_name: row.get("display_name"),
        description: row.get("description"),
        system_role: row.get("system_role"),
        rank: row.get("rank"),
        permissions: row.get("permissions"),
        active_users: row.get("active_users"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    })
}
