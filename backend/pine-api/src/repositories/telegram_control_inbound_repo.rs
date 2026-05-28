use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct TelegramControlInboundEventRecord {
    pub id: Uuid,
    pub user_id: Option<Uuid>,
    pub chat_id: Option<String>,
    pub update_id: i64,
    pub message_id: Option<i64>,
    pub event_kind: String,
    pub status: String,
    pub text_preview: Option<String>,
    pub payload_preview: Value,
    pub command_preview: Option<Value>,
    pub ai_preview: Option<Value>,
    pub voice_preview: Option<Value>,
    pub error_message: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub finished_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TelegramControlUsageSummary {
    pub lookback_hours: i64,
    pub total_events: i64,
    pub processed_events: i64,
    pub failed_events: i64,
    pub voice_events: i64,
    pub voice_processed_events: i64,
    pub voice_failed_events: i64,
    pub avg_voice_transcription_ms: Option<f64>,
    pub avg_voice_total_ms: Option<f64>,
    pub avg_voice_ai_ms: Option<f64>,
    pub avg_voice_command_ms: Option<f64>,
    pub voice_latency_stages: Vec<TelegramControlVoiceLatencyStageSummary>,
    pub latest_processed_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TelegramControlVoiceLatencyStageSummary {
    pub stage: String,
    pub sample_count: i64,
    pub avg_ms: Option<f64>,
    pub p50_ms: Option<f64>,
    pub p95_ms: Option<f64>,
    pub max_ms: Option<f64>,
}

pub struct CreateTelegramControlInboundEventParams<'a> {
    pub user_id: Option<Uuid>,
    pub chat_id: Option<&'a str>,
    pub update_id: i64,
    pub message_id: Option<i64>,
    pub event_kind: &'a str,
    pub status: &'a str,
    pub text_preview: Option<&'a str>,
    pub payload_preview: &'a Value,
}

pub struct CompleteTelegramControlInboundEventParams<'a> {
    pub id: Uuid,
    pub user_id: Option<Uuid>,
    pub status: &'a str,
    pub command_preview: Option<&'a Value>,
    pub ai_preview: Option<&'a Value>,
    pub voice_preview: Option<&'a Value>,
    pub error_message: Option<&'a str>,
}

pub struct TelegramControlInboundRepository {
    pool: PgPool,
}

impl TelegramControlInboundRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn find_by_chat_update(
        &self,
        chat_id: &str,
        update_id: i64,
    ) -> Result<Option<TelegramControlInboundEventRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                id, user_id, chat_id, update_id, message_id, event_kind, status,
                text_preview, payload_preview, command_preview, ai_preview, voice_preview,
                error_message, created_at, updated_at, finished_at
            FROM telegram_control_inbound_events
            WHERE chat_id = $1 AND update_id = $2
            LIMIT 1
            "#,
        )
        .bind(chat_id)
        .bind(update_id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_inbound_event).transpose()
    }

    pub async fn create_or_get(
        &self,
        params: CreateTelegramControlInboundEventParams<'_>,
    ) -> Result<TelegramControlInboundEventRecord, sqlx::Error> {
        if let Some(chat_id) = params.chat_id {
            if let Some(existing) = self.find_by_chat_update(chat_id, params.update_id).await? {
                return Ok(existing);
            }
        }

        let row = sqlx::query(
            r#"
            INSERT INTO telegram_control_inbound_events (
                id, user_id, chat_id, update_id, message_id, event_kind, status,
                text_preview, payload_preview
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            ON CONFLICT (chat_id, update_id) WHERE chat_id IS NOT NULL DO UPDATE SET
                updated_at = telegram_control_inbound_events.updated_at
            RETURNING
                id, user_id, chat_id, update_id, message_id, event_kind, status,
                text_preview, payload_preview, command_preview, ai_preview, voice_preview,
                error_message, created_at, updated_at, finished_at
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(params.user_id)
        .bind(params.chat_id)
        .bind(params.update_id)
        .bind(params.message_id)
        .bind(params.event_kind)
        .bind(params.status)
        .bind(params.text_preview)
        .bind(params.payload_preview)
        .fetch_one(&self.pool)
        .await?;

        row_to_inbound_event(row)
    }

    pub async fn complete(
        &self,
        params: CompleteTelegramControlInboundEventParams<'_>,
    ) -> Result<TelegramControlInboundEventRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            UPDATE telegram_control_inbound_events
            SET
                user_id = COALESCE($2, user_id),
                status = $3,
                command_preview = $4,
                ai_preview = $5,
                voice_preview = $6,
                error_message = $7,
                updated_at = now(),
                finished_at = now()
            WHERE id = $1
            RETURNING
                id, user_id, chat_id, update_id, message_id, event_kind, status,
                text_preview, payload_preview, command_preview, ai_preview, voice_preview,
                error_message, created_at, updated_at, finished_at
            "#,
        )
        .bind(params.id)
        .bind(params.user_id)
        .bind(params.status)
        .bind(params.command_preview)
        .bind(params.ai_preview)
        .bind(params.voice_preview)
        .bind(params.error_message)
        .fetch_one(&self.pool)
        .await?;

        row_to_inbound_event(row)
    }

    pub async fn mark_processing_if_received(
        &self,
        id: Uuid,
    ) -> Result<Option<TelegramControlInboundEventRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            UPDATE telegram_control_inbound_events
            SET status = 'processing', updated_at = now()
            WHERE id = $1
              AND status IN ('received', 'queued')
            RETURNING
                id, user_id, chat_id, update_id, message_id, event_kind, status,
                text_preview, payload_preview, command_preview, ai_preview, voice_preview,
                error_message, created_at, updated_at, finished_at
            "#,
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_inbound_event).transpose()
    }

    pub async fn list_recent_for_user(
        &self,
        user_id: Uuid,
        limit: i64,
        status: Option<&str>,
        event_kind: Option<&str>,
        chat_id: Option<&str>,
    ) -> Result<Vec<TelegramControlInboundEventRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT
                id, user_id, chat_id, update_id, message_id, event_kind, status,
                text_preview, payload_preview, command_preview, ai_preview, voice_preview,
                error_message, created_at, updated_at, finished_at
            FROM telegram_control_inbound_events
            WHERE user_id = $1
              AND ($3::text IS NULL OR status = $3)
              AND ($4::text IS NULL OR event_kind = $4)
              AND ($5::text IS NULL OR chat_id = $5)
            ORDER BY created_at DESC
            LIMIT $2
            "#,
        )
        .bind(user_id)
        .bind(limit.clamp(1, 100))
        .bind(status)
        .bind(event_kind)
        .bind(chat_id)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_inbound_event).collect()
    }

    pub async fn get_for_user(
        &self,
        user_id: Uuid,
        event_id: Uuid,
    ) -> Result<Option<TelegramControlInboundEventRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                id, user_id, chat_id, update_id, message_id, event_kind, status,
                text_preview, payload_preview, command_preview, ai_preview, voice_preview,
                error_message, created_at, updated_at, finished_at
            FROM telegram_control_inbound_events
            WHERE id = $1 AND user_id = $2
            LIMIT 1
            "#,
        )
        .bind(event_id)
        .bind(user_id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_inbound_event).transpose()
    }

    pub async fn usage_summary_for_user(
        &self,
        user_id: Uuid,
        lookback_hours: i64,
    ) -> Result<TelegramControlUsageSummary, sqlx::Error> {
        let lookback_hours = lookback_hours.clamp(1, 24 * 90);
        let row = sqlx::query(
            r#"
            WITH events AS (
                SELECT
                    event_kind,
                    status,
                    error_message,
                    voice_preview,
                    created_at,
                    CASE
                        WHEN voice_preview #>> '{timings_ms,transcription_ms}' ~ '^[0-9]+$'
                        THEN (voice_preview #>> '{timings_ms,transcription_ms}')::float8
                    END AS voice_transcription_ms,
                    CASE
                        WHEN voice_preview #>> '{timings_ms,total_ms}' ~ '^[0-9]+$'
                        THEN (voice_preview #>> '{timings_ms,total_ms}')::float8
                    END AS voice_total_ms,
                    CASE
                        WHEN voice_preview #>> '{timings_ms,ai_ms}' ~ '^[0-9]+$'
                        THEN (voice_preview #>> '{timings_ms,ai_ms}')::float8
                    END AS voice_ai_ms,
                    CASE
                        WHEN voice_preview #>> '{timings_ms,command_ms}' ~ '^[0-9]+$'
                        THEN (voice_preview #>> '{timings_ms,command_ms}')::float8
                    END AS voice_command_ms
                FROM telegram_control_inbound_events
                WHERE user_id = $1
                  AND created_at >= now() - make_interval(hours => $2::int)
            )
            SELECT
                COUNT(*)::bigint AS total_events,
                COUNT(*) FILTER (WHERE status = 'processed')::bigint AS processed_events,
                COUNT(*) FILTER (
                    WHERE status IN ('failed', 'queue_full')
                       OR error_message IS NOT NULL
                       OR voice_preview->>'error' IS NOT NULL
                )::bigint AS failed_events,
                COUNT(*) FILTER (WHERE event_kind = 'voice')::bigint AS voice_events,
                COUNT(*) FILTER (
                    WHERE event_kind = 'voice'
                      AND status = 'processed'
                      AND error_message IS NULL
                      AND voice_preview->>'error' IS NULL
                )::bigint AS voice_processed_events,
                COUNT(*) FILTER (
                    WHERE event_kind = 'voice'
                      AND (
                          status IN ('failed', 'queue_full')
                          OR error_message IS NOT NULL
                          OR voice_preview->>'error' IS NOT NULL
                      )
                )::bigint AS voice_failed_events,
                AVG(voice_transcription_ms) FILTER (WHERE event_kind = 'voice')::float8
                    AS avg_voice_transcription_ms,
                AVG(voice_total_ms) FILTER (WHERE event_kind = 'voice')::float8
                    AS avg_voice_total_ms,
                AVG(voice_ai_ms) FILTER (WHERE event_kind = 'voice')::float8
                    AS avg_voice_ai_ms,
                AVG(voice_command_ms) FILTER (WHERE event_kind = 'voice')::float8
                    AS avg_voice_command_ms,
                MAX(created_at) FILTER (WHERE status = 'processed') AS latest_processed_at
            FROM events
            "#,
        )
        .bind(user_id)
        .bind(lookback_hours as i32)
        .fetch_one(&self.pool)
        .await?;

        let voice_latency_stages = self
            .voice_latency_stage_summary_for_user(user_id, lookback_hours)
            .await?;

        Ok(TelegramControlUsageSummary {
            lookback_hours,
            total_events: row.get("total_events"),
            processed_events: row.get("processed_events"),
            failed_events: row.get("failed_events"),
            voice_events: row.get("voice_events"),
            voice_processed_events: row.get("voice_processed_events"),
            voice_failed_events: row.get("voice_failed_events"),
            avg_voice_transcription_ms: row.get("avg_voice_transcription_ms"),
            avg_voice_total_ms: row.get("avg_voice_total_ms"),
            avg_voice_ai_ms: row.get("avg_voice_ai_ms"),
            avg_voice_command_ms: row.get("avg_voice_command_ms"),
            voice_latency_stages,
            latest_processed_at: row.get("latest_processed_at"),
        })
    }

    async fn voice_latency_stage_summary_for_user(
        &self,
        user_id: Uuid,
        lookback_hours: i64,
    ) -> Result<Vec<TelegramControlVoiceLatencyStageSummary>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            WITH stage_samples AS (
                SELECT
                    samples.stage,
                    samples.sort_order,
                    samples.value_ms
                FROM telegram_control_inbound_events
                CROSS JOIN LATERAL (
                    VALUES
                        ('download', 1, CASE
                            WHEN voice_preview #>> '{timings_ms,download_ms}' ~ '^[0-9]+$'
                            THEN (voice_preview #>> '{timings_ms,download_ms}')::float8
                        END),
                        ('model_notice', 2, CASE
                            WHEN voice_preview #>> '{timings_ms,model_notice_ms}' ~ '^[0-9]+$'
                            THEN (voice_preview #>> '{timings_ms,model_notice_ms}')::float8
                        END),
                        ('queue_wait', 3, CASE
                            WHEN voice_preview #>> '{timings_ms,queue_wait_ms}' ~ '^[0-9]+$'
                            THEN (voice_preview #>> '{timings_ms,queue_wait_ms}')::float8
                        END),
                        ('transcription', 4, CASE
                            WHEN voice_preview #>> '{timings_ms,transcription_ms}' ~ '^[0-9]+$'
                            THEN (voice_preview #>> '{timings_ms,transcription_ms}')::float8
                        END),
                        ('ai_route', 5, CASE
                            WHEN voice_preview #>> '{timings_ms,ai_ms}' ~ '^[0-9]+$'
                            THEN (voice_preview #>> '{timings_ms,ai_ms}')::float8
                        END),
                        ('command_render', 6, CASE
                            WHEN voice_preview #>> '{timings_ms,command_ms}' ~ '^[0-9]+$'
                            THEN (voice_preview #>> '{timings_ms,command_ms}')::float8
                        END),
                        ('total', 7, CASE
                            WHEN voice_preview #>> '{timings_ms,total_ms}' ~ '^[0-9]+$'
                            THEN (voice_preview #>> '{timings_ms,total_ms}')::float8
                        END)
                ) AS samples(stage, sort_order, value_ms)
                WHERE user_id = $1
                  AND event_kind = 'voice'
                  AND created_at >= now() - make_interval(hours => $2::int)
                  AND samples.value_ms IS NOT NULL
            )
            SELECT
                stage,
                COUNT(*)::bigint AS sample_count,
                AVG(value_ms)::float8 AS avg_ms,
                (percentile_cont(0.50) WITHIN GROUP (ORDER BY value_ms))::float8 AS p50_ms,
                (percentile_cont(0.95) WITHIN GROUP (ORDER BY value_ms))::float8 AS p95_ms,
                MAX(value_ms)::float8 AS max_ms
            FROM stage_samples
            GROUP BY stage, sort_order
            ORDER BY sort_order
            "#,
        )
        .bind(user_id)
        .bind(lookback_hours as i32)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| TelegramControlVoiceLatencyStageSummary {
                stage: row.get("stage"),
                sample_count: row.get("sample_count"),
                avg_ms: row.get("avg_ms"),
                p50_ms: row.get("p50_ms"),
                p95_ms: row.get("p95_ms"),
                max_ms: row.get("max_ms"),
            })
            .collect())
    }
}

pub struct TelegramControlRateLimitRepository {
    pool: PgPool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TelegramControlRateLimitDecision {
    pub allowed: bool,
    pub limit: i32,
    pub count: i32,
}

impl TelegramControlRateLimitRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn check_and_increment(
        &self,
        user_id: Uuid,
        chat_id: &str,
        bucket: &str,
        limit: i32,
    ) -> Result<TelegramControlRateLimitDecision, sqlx::Error> {
        let row = sqlx::query(
            r#"
            INSERT INTO telegram_control_rate_limits (
                user_id, chat_id, bucket, window_started_at, count
            )
            VALUES ($1, $2, $3, date_trunc('minute', now()), 1)
            ON CONFLICT (user_id, chat_id, bucket)
            DO UPDATE SET
                count = CASE
                    WHEN telegram_control_rate_limits.window_started_at < date_trunc('minute', now()) THEN 1
                    ELSE telegram_control_rate_limits.count + 1
                END,
                window_started_at = CASE
                    WHEN telegram_control_rate_limits.window_started_at < date_trunc('minute', now())
                        THEN date_trunc('minute', now())
                    ELSE telegram_control_rate_limits.window_started_at
                END,
                updated_at = now()
            RETURNING count
            "#,
        )
        .bind(user_id)
        .bind(chat_id)
        .bind(bucket)
        .fetch_one(&self.pool)
        .await?;

        let count: i32 = row.get("count");
        Ok(TelegramControlRateLimitDecision {
            allowed: count <= limit,
            limit,
            count,
        })
    }
}

fn row_to_inbound_event(
    row: sqlx::postgres::PgRow,
) -> Result<TelegramControlInboundEventRecord, sqlx::Error> {
    Ok(TelegramControlInboundEventRecord {
        id: row.get("id"),
        user_id: row.get("user_id"),
        chat_id: row.get("chat_id"),
        update_id: row.get("update_id"),
        message_id: row.get("message_id"),
        event_kind: row.get("event_kind"),
        status: row.get("status"),
        text_preview: row.get("text_preview"),
        payload_preview: row.get("payload_preview"),
        command_preview: row.get("command_preview"),
        ai_preview: row.get("ai_preview"),
        voice_preview: row.get("voice_preview"),
        error_message: row.get("error_message"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
        finished_at: row.get("finished_at"),
    })
}
