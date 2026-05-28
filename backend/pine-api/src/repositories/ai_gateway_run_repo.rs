use chrono::{DateTime, Utc};
use serde::Serialize;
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
    pub error_code: Option<String>,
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
    pub error_code: Option<&'a str>,
    pub error: Option<&'a str>,
    pub redacted_preview: Option<&'a str>,
}

pub struct AiGatewayRunRepository {
    pool: PgPool,
}

#[derive(Debug, Clone, Serialize)]
pub struct AiGatewayUsageSummary {
    pub lookback_hours: i64,
    pub total_runs: i64,
    pub succeeded_runs: i64,
    pub failed_runs: i64,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub reasoning_tokens: i64,
    pub cache_read_tokens: i64,
    pub cache_write_tokens: i64,
    pub total_tokens: i64,
    pub estimated_cost_usd: f64,
    pub total_latency_ms: i64,
    pub avg_latency_ms: Option<f64>,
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
                usage, latency_ms, error_code, error, redacted_preview
            )
            VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
                $11, $12, $13, $14, $15, $16, $17, $18, $19, $20
            )
            RETURNING
                id, user_id, surface, task, provider, model, request_id,
                conversation_id, context_hash, source, status, intent_mode,
                proposed_capability_id, requires_confirmation, safety_flags,
                usage, latency_ms, error_code, error, redacted_preview, created_at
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
        .bind(params.error_code)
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
                usage, latency_ms, error_code, error, redacted_preview, created_at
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

    pub async fn usage_summary_for_user(
        &self,
        user_id: Uuid,
        lookback_hours: i64,
    ) -> Result<AiGatewayUsageSummary, sqlx::Error> {
        let lookback_hours = lookback_hours.clamp(1, 24 * 90);
        let row = sqlx::query(
            r#"
            WITH runs AS (
                SELECT
                    status,
                    latency_ms,
                    CASE
                        WHEN usage ? 'input_tokens' AND usage->>'input_tokens' ~ '^[0-9]+$'
                        THEN (usage->>'input_tokens')::bigint
                        WHEN usage ? 'prompt_tokens' AND usage->>'prompt_tokens' ~ '^[0-9]+$'
                        THEN (usage->>'prompt_tokens')::bigint
                        ELSE 0
                    END AS input_tokens,
                    CASE
                        WHEN usage ? 'output_tokens' AND usage->>'output_tokens' ~ '^[0-9]+$'
                        THEN (usage->>'output_tokens')::bigint
                        WHEN usage ? 'completion_tokens' AND usage->>'completion_tokens' ~ '^[0-9]+$'
                        THEN (usage->>'completion_tokens')::bigint
                        ELSE 0
                    END AS output_tokens,
                    CASE
                        WHEN usage ? 'reasoning_tokens' AND usage->>'reasoning_tokens' ~ '^[0-9]+$'
                        THEN (usage->>'reasoning_tokens')::bigint
                        ELSE 0
                    END AS reasoning_tokens,
                    CASE
                        WHEN usage ? 'cache_read_tokens' AND usage->>'cache_read_tokens' ~ '^[0-9]+$'
                        THEN (usage->>'cache_read_tokens')::bigint
                        ELSE 0
                    END AS cache_read_tokens,
                    CASE
                        WHEN usage ? 'cache_write_tokens' AND usage->>'cache_write_tokens' ~ '^[0-9]+$'
                        THEN (usage->>'cache_write_tokens')::bigint
                        ELSE 0
                    END AS cache_write_tokens,
                    CASE
                        WHEN usage ? 'total_tokens' AND usage->>'total_tokens' ~ '^[0-9]+$'
                        THEN (usage->>'total_tokens')::bigint
                        ELSE 0
                    END AS total_tokens,
                    CASE
                        WHEN usage ? 'estimated_cost_usd'
                         AND usage->>'estimated_cost_usd' ~ '^[0-9]+(\.[0-9]+)?$'
                        THEN (usage->>'estimated_cost_usd')::float8
                        ELSE 0
                    END AS estimated_cost_usd
                FROM ai_gateway_runs
                WHERE user_id = $1
                  AND created_at >= now() - make_interval(hours => $2::int)
            )
            SELECT
                COUNT(*)::bigint AS total_runs,
                COUNT(*) FILTER (WHERE status = 'succeeded')::bigint AS succeeded_runs,
                COUNT(*) FILTER (WHERE status = 'failed')::bigint AS failed_runs,
                COALESCE(SUM(input_tokens), 0)::bigint AS input_tokens,
                COALESCE(SUM(output_tokens), 0)::bigint AS output_tokens,
                COALESCE(SUM(reasoning_tokens), 0)::bigint AS reasoning_tokens,
                COALESCE(SUM(cache_read_tokens), 0)::bigint AS cache_read_tokens,
                COALESCE(SUM(cache_write_tokens), 0)::bigint AS cache_write_tokens,
                COALESCE(SUM(GREATEST(
                    total_tokens,
                    input_tokens + output_tokens + reasoning_tokens
                )), 0)::bigint AS total_tokens,
                COALESCE(SUM(estimated_cost_usd), 0)::float8 AS estimated_cost_usd,
                COALESCE(SUM(latency_ms), 0)::bigint AS total_latency_ms,
                AVG(latency_ms)::float8 AS avg_latency_ms
            FROM runs
            "#,
        )
        .bind(user_id)
        .bind(lookback_hours as i32)
        .fetch_one(&self.pool)
        .await?;

        Ok(AiGatewayUsageSummary {
            lookback_hours,
            total_runs: row.get("total_runs"),
            succeeded_runs: row.get("succeeded_runs"),
            failed_runs: row.get("failed_runs"),
            input_tokens: row.get("input_tokens"),
            output_tokens: row.get("output_tokens"),
            reasoning_tokens: row.get("reasoning_tokens"),
            cache_read_tokens: row.get("cache_read_tokens"),
            cache_write_tokens: row.get("cache_write_tokens"),
            total_tokens: row.get("total_tokens"),
            estimated_cost_usd: row.get("estimated_cost_usd"),
            total_latency_ms: row.get("total_latency_ms"),
            avg_latency_ms: row.get("avg_latency_ms"),
        })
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
        error_code: row.get("error_code"),
        error: row.get("error"),
        redacted_preview: row.get("redacted_preview"),
        created_at: row.get("created_at"),
    })
}
