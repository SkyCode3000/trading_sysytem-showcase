use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct AiGatewayRunRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub surface: String,
    pub task: String,
    pub provider: String,
    pub model: Option<String>,
    pub request_id: Option<String>,
    pub conversation_id: Option<Uuid>,
    pub context_hash: Option<String>,
    pub source: String,
    pub status: String,
    pub intent_mode: Option<String>,
    pub proposed_capability_id: Option<String>,
    pub requires_confirmation: bool,
    pub safety_flags: Value,
    pub usage: Option<Value>,
    pub latency_ms: Option<i64>,
    pub error: Option<String>,
    pub redacted_preview: Option<String>,
    pub created_at: DateTime<Utc>,
}

pub struct CreateAiGatewayRunParams<'a> {
    pub user_id: Uuid,
    pub surface: &'a str,
    pub task: &'a str,
    pub provider: &'a str,
    pub model: Option<&'a str>,
    pub request_id: Option<&'a str>,
    pub conversation_id: Option<Uuid>,
    pub context_hash: Option<&'a str>,
    pub source: &'a str,
    pub status: &'a str,
    pub intent_mode: Option<&'a str>,
    pub proposed_capability_id: Option<&'a str>,
    pub requires_confirmation: bool,
    pub safety_flags: &'a Value,
    pub usage: Option<&'a Value>,
    pub latency_ms: Option<i64>,
    pub error: Option<&'a str>,
    pub redacted_preview: Option<&'a str>,
}

pub struct AiGatewayRunRepository {
    pool: PgPool,
}

impl AiGatewayRunRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create(
        &self,
        params: CreateAiGatewayRunParams<'_>,
    ) -> Result<AiGatewayRunRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            INSERT INTO ai_gateway_runs (
                id, user_id, surface, task, provider, model, request_id,
                conversation_id, context_hash, source, status, intent_mode,
                proposed_capability_id, requires_confirmation, safety_flags,
                usage, latency_ms, error, redacted_preview
            )
            VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
                $11, $12, $13, $14, $15, $16, $17, $18, $19
            )
            RETURNING
                id, user_id, surface, task, provider, model, request_id,
                conversation_id, context_hash, source, status, intent_mode,
                proposed_capability_id, requires_confirmation, safety_flags,
                usage, latency_ms, error, redacted_preview, created_at
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(params.user_id)
        .bind(params.surface)
        .bind(params.task)
        .bind(params.provider)
        .bind(params.model)
        .bind(params.request_id)
        .bind(params.conversation_id)
        .bind(params.context_hash)
        .bind(params.source)
        .bind(params.status)
        .bind(params.intent_mode)
        .bind(params.proposed_capability_id)
        .bind(params.requires_confirmation)
        .bind(params.safety_flags)
        .bind(params.usage)
        .bind(params.latency_ms)
        .bind(params.error)
        .bind(params.redacted_preview)
        .fetch_one(&self.pool)
        .await?;

        row_to_ai_gateway_run(row)
    }

    pub async fn list_recent_for_user(
        &self,
        user_id: Uuid,
        limit: i64,
        status: Option<&str>,
        source: Option<&str>,
        provider: Option<&str>,
        surface: Option<&str>,
    ) -> Result<Vec<AiGatewayRunRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT
                id, user_id, surface, task, provider, model, request_id,
                conversation_id, context_hash, source, status, intent_mode,
                proposed_capability_id, requires_confirmation, safety_flags,
                usage, latency_ms, error, redacted_preview, created_at
            FROM ai_gateway_runs
            WHERE user_id = $1
              AND ($3::text IS NULL OR status = $3)
              AND ($4::text IS NULL OR source = $4)
              AND ($5::text IS NULL OR provider = $5)
              AND ($6::text IS NULL OR surface = $6)
            ORDER BY created_at DESC
            LIMIT $2
            "#,
        )
        .bind(user_id)
        .bind(limit.clamp(1, 100))
        .bind(status)
        .bind(source)
        .bind(provider)
        .bind(surface)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_ai_gateway_run).collect()
    }
}

fn row_to_ai_gateway_run(row: sqlx::postgres::PgRow) -> Result<AiGatewayRunRecord, sqlx::Error> {
    Ok(AiGatewayRunRecord {
        id: row.get("id"),
        user_id: row.get("user_id"),
        surface: row.get("surface"),
        task: row.get("task"),
        provider: row.get("provider"),
        model: row.get("model"),
        request_id: row.get("request_id"),
        conversation_id: row.get("conversation_id"),
        context_hash: row.get("context_hash"),
        source: row.get("source"),
        status: row.get("status"),
        intent_mode: row.get("intent_mode"),
        proposed_capability_id: row.get("proposed_capability_id"),
        requires_confirmation: row.get("requires_confirmation"),
        safety_flags: row.get("safety_flags"),
        usage: row.get("usage"),
        latency_ms: row.get("latency_ms"),
        error: row.get("error"),
        redacted_preview: row.get("redacted_preview"),
        created_at: row.get("created_at"),
    })
}
