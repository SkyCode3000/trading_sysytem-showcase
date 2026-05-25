use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct DeliveryRouteRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub channel: String,
    pub event_kind: String,
    pub destination_id: Option<Uuid>,
    pub label: String,
    pub is_enabled: bool,
    pub severity_min: String,
    pub dedupe_window_seconds: i32,
    pub group_key: String,
    pub settings: Value,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

pub struct DeliveryRouteRepository {
    pool: PgPool,
}

pub struct CreateDeliveryRouteParams<'a> {
    pub user_id: Uuid,
    pub channel: &'a str,
    pub event_kind: &'a str,
    pub destination_id: Option<Uuid>,
    pub label: &'a str,
    pub is_enabled: bool,
    pub severity_min: &'a str,
    pub dedupe_window_seconds: i32,
    pub group_key: &'a str,
    pub settings: &'a Value,
}

#[derive(Debug, Default)]
pub struct UpdateDeliveryRouteParams {
    pub destination_id: Option<Option<Uuid>>,
    pub label: Option<String>,
    pub is_enabled: Option<bool>,
    pub severity_min: Option<String>,
    pub dedupe_window_seconds: Option<i32>,
    pub group_key: Option<String>,
    pub settings: Option<Value>,
}

impl DeliveryRouteRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn list_for_user(
        &self,
        user_id: Uuid,
        channel: Option<&str>,
        event_kind: Option<&str>,
    ) -> Result<Vec<DeliveryRouteRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                channel,
                event_kind,
                destination_id,
                label,
                is_enabled,
                severity_min,
                dedupe_window_seconds,
                group_key,
                settings,
                created_at,
                updated_at
            FROM delivery_routes
            WHERE user_id = $1
              AND ($2::TEXT IS NULL OR channel = $2)
              AND ($3::TEXT IS NULL OR event_kind = $3)
            ORDER BY event_kind ASC, created_at DESC
            "#,
        )
        .bind(user_id)
        .bind(channel)
        .bind(event_kind)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_delivery_route).collect()
    }

    pub async fn list_for_event(
        &self,
        user_id: Uuid,
        channel: &str,
        event_kind: &str,
    ) -> Result<Vec<DeliveryRouteRecord>, sqlx::Error> {
        self.list_for_user(user_id, Some(channel), Some(event_kind))
            .await
    }

    pub async fn get_for_user(
        &self,
        user_id: Uuid,
        id: Uuid,
    ) -> Result<Option<DeliveryRouteRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                channel,
                event_kind,
                destination_id,
                label,
                is_enabled,
                severity_min,
                dedupe_window_seconds,
                group_key,
                settings,
                created_at,
                updated_at
            FROM delivery_routes
            WHERE user_id = $1
              AND id = $2
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_delivery_route).transpose()
    }

    pub async fn create(
        &self,
        params: CreateDeliveryRouteParams<'_>,
    ) -> Result<DeliveryRouteRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            INSERT INTO delivery_routes (
                id,
                user_id,
                channel,
                event_kind,
                destination_id,
                label,
                is_enabled,
                severity_min,
                dedupe_window_seconds,
                group_key,
                settings
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
            RETURNING
                id,
                user_id,
                channel,
                event_kind,
                destination_id,
                label,
                is_enabled,
                severity_min,
                dedupe_window_seconds,
                group_key,
                settings,
                created_at,
                updated_at
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(params.user_id)
        .bind(params.channel)
        .bind(params.event_kind)
        .bind(params.destination_id)
        .bind(params.label)
        .bind(params.is_enabled)
        .bind(params.severity_min)
        .bind(params.dedupe_window_seconds)
        .bind(params.group_key)
        .bind(params.settings)
        .fetch_one(&self.pool)
        .await?;

        row_to_delivery_route(row)
    }

    pub async fn update(
        &self,
        user_id: Uuid,
        id: Uuid,
        params: UpdateDeliveryRouteParams,
    ) -> Result<Option<DeliveryRouteRecord>, sqlx::Error> {
        let destination_id = params.destination_id.flatten();
        let set_destination = params.destination_id.is_some();
        let row = sqlx::query(
            r#"
            UPDATE delivery_routes
            SET
                destination_id = CASE WHEN $3 THEN $4 ELSE destination_id END,
                label = COALESCE($5, label),
                is_enabled = COALESCE($6, is_enabled),
                severity_min = COALESCE($7, severity_min),
                dedupe_window_seconds = COALESCE($8, dedupe_window_seconds),
                group_key = COALESCE($9, group_key),
                settings = COALESCE($10, settings),
                updated_at = now()
            WHERE user_id = $1
              AND id = $2
            RETURNING
                id,
                user_id,
                channel,
                event_kind,
                destination_id,
                label,
                is_enabled,
                severity_min,
                dedupe_window_seconds,
                group_key,
                settings,
                created_at,
                updated_at
            "#,
        )
        .bind(user_id)
        .bind(id)
        .bind(set_destination)
        .bind(destination_id)
        .bind(params.label)
        .bind(params.is_enabled)
        .bind(params.severity_min)
        .bind(params.dedupe_window_seconds)
        .bind(params.group_key)
        .bind(params.settings)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_delivery_route).transpose()
    }

    pub async fn delete_for_user(&self, user_id: Uuid, id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            DELETE FROM delivery_routes
            WHERE user_id = $1
              AND id = $2
            "#,
        )
        .bind(user_id)
        .bind(id)
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
    }
}

fn row_to_delivery_route(row: sqlx::postgres::PgRow) -> Result<DeliveryRouteRecord, sqlx::Error> {
    Ok(DeliveryRouteRecord {
        id: row.get("id"),
        user_id: row.get("user_id"),
        channel: row.get("channel"),
        event_kind: row.get("event_kind"),
        destination_id: row.get("destination_id"),
        label: row.get("label"),
        is_enabled: row.get("is_enabled"),
        severity_min: row.get("severity_min"),
        dedupe_window_seconds: row.get("dedupe_window_seconds"),
        group_key: row.get("group_key"),
        settings: row.get("settings"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    })
}
