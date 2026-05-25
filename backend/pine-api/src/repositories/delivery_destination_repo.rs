use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct DeliveryDestinationRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub channel: String,
    pub destination_type: String,
    pub destination_ref: String,
    pub label: String,
    pub is_enabled: bool,
    pub is_default: bool,
    pub severity_min: String,
    pub quiet_hours: Value,
    pub mode: String,
    pub settings: Value,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

pub struct DeliveryDestinationRepository {
    pool: PgPool,
}

pub struct CreateDeliveryDestinationParams<'a> {
    pub user_id: Uuid,
    pub channel: &'a str,
    pub destination_type: &'a str,
    pub destination_ref: &'a str,
    pub label: &'a str,
    pub is_enabled: bool,
    pub is_default: bool,
    pub severity_min: &'a str,
    pub quiet_hours: &'a Value,
    pub mode: &'a str,
    pub settings: &'a Value,
}

#[derive(Debug, Default)]
pub struct UpdateDeliveryDestinationParams {
    pub destination_type: Option<String>,
    pub destination_ref: Option<String>,
    pub label: Option<String>,
    pub is_enabled: Option<bool>,
    pub is_default: Option<bool>,
    pub severity_min: Option<String>,
    pub quiet_hours: Option<Value>,
    pub mode: Option<String>,
    pub settings: Option<Value>,
}

impl DeliveryDestinationRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn list_for_user(
        &self,
        user_id: Uuid,
        channel: Option<&str>,
    ) -> Result<Vec<DeliveryDestinationRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                channel,
                destination_type,
                destination_ref,
                label,
                is_enabled,
                is_default,
                severity_min,
                quiet_hours,
                mode,
                settings,
                created_at,
                updated_at
            FROM delivery_destinations
            WHERE user_id = $1
              AND ($2::TEXT IS NULL OR channel = $2)
            ORDER BY is_default DESC, created_at DESC
            "#,
        )
        .bind(user_id)
        .bind(channel)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_delivery_destination).collect()
    }

    pub async fn list_enabled_for_user(
        &self,
        user_id: Uuid,
        channel: &str,
    ) -> Result<Vec<DeliveryDestinationRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                channel,
                destination_type,
                destination_ref,
                label,
                is_enabled,
                is_default,
                severity_min,
                quiet_hours,
                mode,
                settings,
                created_at,
                updated_at
            FROM delivery_destinations
            WHERE user_id = $1
              AND channel = $2
              AND is_enabled = true
            ORDER BY is_default DESC, created_at DESC
            "#,
        )
        .bind(user_id)
        .bind(channel)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_delivery_destination).collect()
    }

    pub async fn get_for_user(
        &self,
        user_id: Uuid,
        id: Uuid,
    ) -> Result<Option<DeliveryDestinationRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                channel,
                destination_type,
                destination_ref,
                label,
                is_enabled,
                is_default,
                severity_min,
                quiet_hours,
                mode,
                settings,
                created_at,
                updated_at
            FROM delivery_destinations
            WHERE user_id = $1
              AND id = $2
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_delivery_destination).transpose()
    }

    pub async fn create(
        &self,
        params: CreateDeliveryDestinationParams<'_>,
    ) -> Result<DeliveryDestinationRecord, sqlx::Error> {
        if params.is_default {
            self.clear_default(params.user_id, params.channel).await?;
        }

        let row = sqlx::query(
            r#"
            INSERT INTO delivery_destinations (
                id,
                user_id,
                channel,
                destination_type,
                destination_ref,
                label,
                is_enabled,
                is_default,
                severity_min,
                quiet_hours,
                mode,
                settings
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
            RETURNING
                id,
                user_id,
                channel,
                destination_type,
                destination_ref,
                label,
                is_enabled,
                is_default,
                severity_min,
                quiet_hours,
                mode,
                settings,
                created_at,
                updated_at
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(params.user_id)
        .bind(params.channel)
        .bind(params.destination_type)
        .bind(params.destination_ref)
        .bind(params.label)
        .bind(params.is_enabled)
        .bind(params.is_default)
        .bind(params.severity_min)
        .bind(params.quiet_hours)
        .bind(params.mode)
        .bind(params.settings)
        .fetch_one(&self.pool)
        .await?;

        row_to_delivery_destination(row)
    }

    pub async fn update(
        &self,
        user_id: Uuid,
        id: Uuid,
        params: UpdateDeliveryDestinationParams,
    ) -> Result<Option<DeliveryDestinationRecord>, sqlx::Error> {
        if params.is_default == Some(true) {
            if let Some(existing) = self.get_for_user(user_id, id).await? {
                self.clear_default(user_id, &existing.channel).await?;
            }
        }

        let row = sqlx::query(
            r#"
            UPDATE delivery_destinations
            SET
                destination_type = COALESCE($3, destination_type),
                destination_ref = COALESCE($4, destination_ref),
                label = COALESCE($5, label),
                is_enabled = COALESCE($6, is_enabled),
                is_default = COALESCE($7, is_default),
                severity_min = COALESCE($8, severity_min),
                quiet_hours = COALESCE($9, quiet_hours),
                mode = COALESCE($10, mode),
                settings = COALESCE($11, settings),
                updated_at = now()
            WHERE user_id = $1
              AND id = $2
            RETURNING
                id,
                user_id,
                channel,
                destination_type,
                destination_ref,
                label,
                is_enabled,
                is_default,
                severity_min,
                quiet_hours,
                mode,
                settings,
                created_at,
                updated_at
            "#,
        )
        .bind(user_id)
        .bind(id)
        .bind(params.destination_type)
        .bind(params.destination_ref)
        .bind(params.label)
        .bind(params.is_enabled)
        .bind(params.is_default)
        .bind(params.severity_min)
        .bind(params.quiet_hours)
        .bind(params.mode)
        .bind(params.settings)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_delivery_destination).transpose()
    }

    pub async fn delete_for_user(&self, user_id: Uuid, id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            DELETE FROM delivery_destinations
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

    async fn clear_default(&self, user_id: Uuid, channel: &str) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            UPDATE delivery_destinations
            SET is_default = false,
                updated_at = now()
            WHERE user_id = $1
              AND channel = $2
              AND is_default = true
            "#,
        )
        .bind(user_id)
        .bind(channel)
        .execute(&self.pool)
        .await?;

        Ok(())
    }
}

fn row_to_delivery_destination(
    row: sqlx::postgres::PgRow,
) -> Result<DeliveryDestinationRecord, sqlx::Error> {
    Ok(DeliveryDestinationRecord {
        id: row.get("id"),
        user_id: row.get("user_id"),
        channel: row.get("channel"),
        destination_type: row.get("destination_type"),
        destination_ref: row.get("destination_ref"),
        label: row.get("label"),
        is_enabled: row.get("is_enabled"),
        is_default: row.get("is_default"),
        severity_min: row.get("severity_min"),
        quiet_hours: row.get("quiet_hours"),
        mode: row.get("mode"),
        settings: row.get("settings"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    })
}
