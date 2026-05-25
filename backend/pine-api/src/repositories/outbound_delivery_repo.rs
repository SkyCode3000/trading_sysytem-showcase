use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct OutboundDeliveryEventRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub channel: String,
    pub destination_kind: String,
    pub destination_ref: String,
    pub event_kind: String,
    pub source_kind: Option<String>,
    pub source_id: Option<String>,
    pub correlation_id: Option<String>,
    pub idempotency_key: Option<String>,
    pub payload_hash: String,
    pub payload_preview: Value,
    pub status: String,
    pub attempt_count: i32,
    pub provider_status: Option<i32>,
    pub provider_response: Option<Value>,
    pub error_message: Option<String>,
    pub latency_ms: Option<i64>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub sent_at: Option<DateTime<Utc>>,
    pub failed_at: Option<DateTime<Utc>>,
}

pub struct OutboundDeliveryRepository {
    pool: PgPool,
}

pub struct CreateOutboundDeliveryEventParams<'a> {
    pub user_id: Uuid,
    pub channel: &'a str,
    pub destination_kind: &'a str,
    pub destination_ref: &'a str,
    pub event_kind: &'a str,
    pub source_kind: Option<&'a str>,
    pub source_id: Option<&'a str>,
    pub correlation_id: Option<&'a str>,
    pub idempotency_key: Option<&'a str>,
    pub payload_hash: &'a str,
    pub payload_preview: &'a Value,
}

pub struct CompleteOutboundDeliveryEventParams<'a> {
    pub id: Uuid,
    pub status: &'a str,
    pub attempt_count: i32,
    pub provider_status: Option<i32>,
    pub provider_response: Option<&'a Value>,
    pub error_message: Option<&'a str>,
    pub latency_ms: Option<i64>,
}

pub struct ListOutboundDeliveryEventsParams<'a> {
    pub user_id: Uuid,
    pub limit: i64,
    pub channel: Option<&'a str>,
    pub status: Option<&'a str>,
    pub source_kind: Option<&'a str>,
    pub source_id: Option<&'a str>,
}

impl OutboundDeliveryRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create_queued(
        &self,
        params: CreateOutboundDeliveryEventParams<'_>,
    ) -> Result<OutboundDeliveryEventRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            INSERT INTO outbound_delivery_events (
                id,
                user_id,
                channel,
                destination_kind,
                destination_ref,
                event_kind,
                source_kind,
                source_id,
                correlation_id,
                idempotency_key,
                payload_hash,
                payload_preview,
                status
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'queued')
            RETURNING
                id,
                user_id,
                channel,
                destination_kind,
                destination_ref,
                event_kind,
                source_kind,
                source_id,
                correlation_id,
                idempotency_key,
                payload_hash,
                payload_preview,
                status,
                attempt_count,
                provider_status,
                provider_response,
                error_message,
                latency_ms,
                created_at,
                updated_at,
                sent_at,
                failed_at
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(params.user_id)
        .bind(params.channel)
        .bind(params.destination_kind)
        .bind(params.destination_ref)
        .bind(params.event_kind)
        .bind(params.source_kind)
        .bind(params.source_id)
        .bind(params.correlation_id)
        .bind(params.idempotency_key)
        .bind(params.payload_hash)
        .bind(params.payload_preview)
        .fetch_one(&self.pool)
        .await?;

        row_to_outbound_delivery(row)
    }

    pub async fn find_latest_by_idempotency(
        &self,
        user_id: Uuid,
        channel: &str,
        destination_ref: &str,
        idempotency_key: &str,
    ) -> Result<Option<OutboundDeliveryEventRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                channel,
                destination_kind,
                destination_ref,
                event_kind,
                source_kind,
                source_id,
                correlation_id,
                idempotency_key,
                payload_hash,
                payload_preview,
                status,
                attempt_count,
                provider_status,
                provider_response,
                error_message,
                latency_ms,
                created_at,
                updated_at,
                sent_at,
                failed_at
            FROM outbound_delivery_events
            WHERE user_id = $1
              AND channel = $2
              AND destination_ref = $3
              AND idempotency_key = $4
              AND status IN ('queued', 'sent')
            ORDER BY created_at DESC
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(channel)
        .bind(destination_ref)
        .bind(idempotency_key)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_outbound_delivery).transpose()
    }

    pub async fn complete(
        &self,
        params: CompleteOutboundDeliveryEventParams<'_>,
    ) -> Result<OutboundDeliveryEventRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            UPDATE outbound_delivery_events
            SET
                status = $2,
                attempt_count = $3,
                provider_status = $4,
                provider_response = $5,
                error_message = $6,
                latency_ms = $7,
                updated_at = now(),
                sent_at = CASE WHEN $2 = 'sent' THEN now() ELSE sent_at END,
                failed_at = CASE WHEN $2 = 'failed' THEN now() ELSE failed_at END
            WHERE id = $1
            RETURNING
                id,
                user_id,
                channel,
                destination_kind,
                destination_ref,
                event_kind,
                source_kind,
                source_id,
                correlation_id,
                idempotency_key,
                payload_hash,
                payload_preview,
                status,
                attempt_count,
                provider_status,
                provider_response,
                error_message,
                latency_ms,
                created_at,
                updated_at,
                sent_at,
                failed_at
            "#,
        )
        .bind(params.id)
        .bind(params.status)
        .bind(params.attempt_count)
        .bind(params.provider_status)
        .bind(params.provider_response)
        .bind(params.error_message)
        .bind(params.latency_ms)
        .fetch_one(&self.pool)
        .await?;

        row_to_outbound_delivery(row)
    }

    pub async fn list_for_user(
        &self,
        params: ListOutboundDeliveryEventsParams<'_>,
    ) -> Result<Vec<OutboundDeliveryEventRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                channel,
                destination_kind,
                destination_ref,
                event_kind,
                source_kind,
                source_id,
                correlation_id,
                idempotency_key,
                payload_hash,
                payload_preview,
                status,
                attempt_count,
                provider_status,
                provider_response,
                error_message,
                latency_ms,
                created_at,
                updated_at,
                sent_at,
                failed_at
            FROM outbound_delivery_events
            WHERE user_id = $1
                AND ($2::TEXT IS NULL OR channel = $2)
                AND ($3::TEXT IS NULL OR status = $3)
                AND ($4::TEXT IS NULL OR source_kind = $4)
                AND ($5::TEXT IS NULL OR source_id = $5)
            ORDER BY created_at DESC
            LIMIT $6
            "#,
        )
        .bind(params.user_id)
        .bind(params.channel)
        .bind(params.status)
        .bind(params.source_kind)
        .bind(params.source_id)
        .bind(params.limit.clamp(1, 200))
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_outbound_delivery).collect()
    }

    pub async fn get_for_user(
        &self,
        user_id: Uuid,
        event_id: Uuid,
    ) -> Result<Option<OutboundDeliveryEventRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                channel,
                destination_kind,
                destination_ref,
                event_kind,
                source_kind,
                source_id,
                correlation_id,
                idempotency_key,
                payload_hash,
                payload_preview,
                status,
                attempt_count,
                provider_status,
                provider_response,
                error_message,
                latency_ms,
                created_at,
                updated_at,
                sent_at,
                failed_at
            FROM outbound_delivery_events
            WHERE user_id = $1
              AND id = $2
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(event_id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_outbound_delivery).transpose()
    }
}

fn row_to_outbound_delivery(
    row: sqlx::postgres::PgRow,
) -> Result<OutboundDeliveryEventRecord, sqlx::Error> {
    Ok(OutboundDeliveryEventRecord {
        id: row.get("id"),
        user_id: row.get("user_id"),
        channel: row.get("channel"),
        destination_kind: row.get("destination_kind"),
        destination_ref: row.get("destination_ref"),
        event_kind: row.get("event_kind"),
        source_kind: row.get("source_kind"),
        source_id: row.get("source_id"),
        correlation_id: row.get("correlation_id"),
        idempotency_key: row.get("idempotency_key"),
        payload_hash: row.get("payload_hash"),
        payload_preview: row.get("payload_preview"),
        status: row.get("status"),
        attempt_count: row.get("attempt_count"),
        provider_status: row.get("provider_status"),
        provider_response: row.get("provider_response"),
        error_message: row.get("error_message"),
        latency_ms: row.get("latency_ms"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
        sent_at: row.get("sent_at"),
        failed_at: row.get("failed_at"),
    })
}
