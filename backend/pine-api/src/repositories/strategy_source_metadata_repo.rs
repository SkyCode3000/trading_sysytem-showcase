use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct StrategySourceMetadataUpsertRequest {
    pub strategy_id: Uuid,
    pub provider: String,
    pub remote_name: String,
    pub external_id: String,
    pub detail_url: String,
    pub chart_url: Option<String>,
    pub preview_image_url: Option<String>,
    pub script_id_part: Option<String>,
    pub version_maj: Option<i32>,
    pub script_type: Option<String>,
    pub author_username: Option<String>,
    pub description: Option<String>,
    pub likes_count: Option<i64>,
    pub comments_count: Option<i64>,
    pub views_count: Option<i64>,
    pub downloads_count: Option<i64>,
    pub source_access: Option<String>,
    pub source_created_at: Option<DateTime<Utc>>,
    pub source_updated_at: Option<DateTime<Utc>>,
    pub search_payload: Value,
    pub detail_payload: Value,
    pub source_payload: Value,
}

#[derive(Debug, Clone)]
pub struct StrategySourceMetadataSummary {
    pub strategy_id: Uuid,
    pub strategy_name: String,
    pub strategy_kind: String,
    pub strategy_version: i32,
    pub strategy_created_at: DateTime<Utc>,
    pub strategy_updated_at: DateTime<Utc>,
    pub provider: String,
    pub remote_name: String,
    pub external_id: String,
    pub detail_url: String,
    pub chart_url: Option<String>,
    pub preview_image_url: Option<String>,
    pub script_id_part: Option<String>,
    pub version_maj: Option<i32>,
    pub script_type: Option<String>,
    pub author_username: Option<String>,
    pub description: Option<String>,
    pub likes_count: Option<i64>,
    pub comments_count: Option<i64>,
    pub views_count: Option<i64>,
    pub downloads_count: Option<i64>,
    pub source_access: Option<String>,
    pub source_created_at: Option<DateTime<Utc>>,
    pub source_updated_at: Option<DateTime<Utc>>,
    pub stored_comments_count: i64,
    pub engine_last_status: Option<String>,
    pub engine_last_stage: Option<String>,
    pub engine_last_message: Option<String>,
    pub engine_last_error: Option<String>,
    pub engine_last_failure_at: Option<DateTime<Utc>>,
    pub engine_debug_required: bool,
    pub tv_parity_status: Option<String>,
    pub tv_parity_summary: Option<String>,
    pub tv_parity_message: Option<String>,
    pub tv_parity_target: Option<String>,
    pub tv_parity_checked_at: Option<DateTime<Utc>>,
    pub tv_parity_metrics: Option<Value>,
    pub cpu_gpu_parity_status: Option<String>,
    pub cpu_gpu_parity_summary: Option<String>,
    pub cpu_gpu_parity_message: Option<String>,
    pub cpu_gpu_parity_checked_at: Option<DateTime<Utc>>,
    pub cpu_gpu_parity_metrics: Option<Value>,
    pub cpu_gpu_exact_parity_status: Option<String>,
    pub cpu_gpu_exact_parity_summary: Option<String>,
    pub cpu_gpu_exact_parity_message: Option<String>,
    pub cpu_gpu_exact_parity_checked_at: Option<DateTime<Utc>>,
    pub cpu_gpu_exact_parity_metrics: Option<Value>,
    pub cpu_gpu_fast_parity_status: Option<String>,
    pub cpu_gpu_fast_parity_summary: Option<String>,
    pub cpu_gpu_fast_parity_message: Option<String>,
    pub cpu_gpu_fast_parity_checked_at: Option<DateTime<Utc>>,
    pub cpu_gpu_fast_parity_metrics: Option<Value>,
    pub performance_status: Option<String>,
    pub performance_summary: Option<String>,
    pub performance_message: Option<String>,
    pub performance_target: Option<String>,
    pub performance_checked_at: Option<DateTime<Utc>>,
    pub cpu_runtime_ms: Option<f64>,
    pub gpu_exact_runtime_ms: Option<f64>,
    pub gpu_fast_runtime_ms: Option<f64>,
    pub last_tv_run_session_id: Option<String>,
    pub last_tv_run_report_path: Option<String>,
    pub last_tv_run_local_report_path: Option<String>,
    pub last_tv_run_bars_path: Option<String>,
    pub last_tv_run_logs_path: Option<String>,
    pub last_tv_run_trades_path: Option<String>,
    pub last_tv_run_golden_screenshot_path: Option<String>,
    pub last_tv_run_local_screenshot_path: Option<String>,
    pub metadata_created_at: DateTime<Utc>,
    pub metadata_updated_at: DateTime<Utc>,
}

pub struct StrategySourceMetadataRepository {
    pool: PgPool,
}

impl StrategySourceMetadataRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn find_owned_strategy_id_by_provider_external_id(
        &self,
        owner_id: Uuid,
        provider: &str,
        external_id: &str,
    ) -> Result<Option<Uuid>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT s.id
            FROM strategy_source_metadata m
            JOIN strategies s ON s.id = m.strategy_id
            WHERE s.owner_id = $1
              AND m.provider = $2
              AND m.external_id = $3
            LIMIT 1
            "#,
        )
        .bind(owner_id)
        .bind(provider)
        .bind(external_id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(|row| row.get("id")))
    }

    pub async fn list_owned_external_ids_by_provider(
        &self,
        owner_id: Uuid,
        provider: &str,
    ) -> Result<Vec<String>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT m.external_id
            FROM strategy_source_metadata m
            JOIN strategies s ON s.id = m.strategy_id
            WHERE s.owner_id = $1
              AND m.provider = $2
            "#,
        )
        .bind(owner_id)
        .bind(provider)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows.into_iter().map(|row| row.get("external_id")).collect())
    }

    pub async fn upsert(
        &self,
        req: StrategySourceMetadataUpsertRequest,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO strategy_source_metadata (
                strategy_id,
                provider,
                remote_name,
                external_id,
                detail_url,
                chart_url,
                preview_image_url,
                script_id_part,
                version_maj,
                script_type,
                author_username,
                description,
                likes_count,
                comments_count,
                views_count,
                downloads_count,
                source_access,
                source_created_at,
                source_updated_at,
                search_payload,
                detail_payload,
                source_payload,
                created_at,
                updated_at
            )
            VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
                $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, now(), now()
            )
            ON CONFLICT (strategy_id) DO UPDATE SET
                provider = EXCLUDED.provider,
                remote_name = EXCLUDED.remote_name,
                external_id = EXCLUDED.external_id,
                detail_url = EXCLUDED.detail_url,
                chart_url = EXCLUDED.chart_url,
                preview_image_url = EXCLUDED.preview_image_url,
                script_id_part = EXCLUDED.script_id_part,
                version_maj = EXCLUDED.version_maj,
                script_type = EXCLUDED.script_type,
                author_username = EXCLUDED.author_username,
                description = EXCLUDED.description,
                likes_count = EXCLUDED.likes_count,
                comments_count = EXCLUDED.comments_count,
                views_count = EXCLUDED.views_count,
                downloads_count = EXCLUDED.downloads_count,
                source_access = EXCLUDED.source_access,
                source_created_at = EXCLUDED.source_created_at,
                source_updated_at = EXCLUDED.source_updated_at,
                search_payload = EXCLUDED.search_payload,
                detail_payload = EXCLUDED.detail_payload,
                source_payload = EXCLUDED.source_payload,
                updated_at = now()
            "#,
        )
        .bind(req.strategy_id)
        .bind(req.provider)
        .bind(req.remote_name)
        .bind(req.external_id)
        .bind(req.detail_url)
        .bind(req.chart_url)
        .bind(req.preview_image_url)
        .bind(req.script_id_part)
        .bind(req.version_maj)
        .bind(req.script_type)
        .bind(req.author_username)
        .bind(req.description)
        .bind(req.likes_count)
        .bind(req.comments_count)
        .bind(req.views_count)
        .bind(req.downloads_count)
        .bind(req.source_access)
        .bind(req.source_created_at)
        .bind(req.source_updated_at)
        .bind(req.search_payload)
        .bind(req.detail_payload)
        .bind(req.source_payload)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    pub async fn list_owned_by_provider(
        &self,
        owner_id: Uuid,
        provider: &str,
    ) -> Result<Vec<StrategySourceMetadataSummary>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            WITH comment_stats AS (
                SELECT
                    c.strategy_id,
                    c.provider,
                    COUNT(*)::bigint AS stored_comments_count,
                    MAX(c.updated_at) AS comments_updated_at
                FROM strategy_source_comments c
                GROUP BY c.strategy_id, c.provider
            )
            SELECT
                s.id AS strategy_id,
                s.name AS strategy_name,
                s.kind AS strategy_kind,
                s.current_version AS strategy_version,
                s.created_at AS strategy_created_at,
                s.updated_at AS strategy_updated_at,
                m.provider,
                m.remote_name,
                m.external_id,
                m.detail_url,
                m.chart_url,
                COALESCE(
                    m.preview_image_url,
                    m.detail_payload #>> '{preview_image_urls,crop}',
                    m.detail_payload #>> '{preview_image_urls,mid}',
                    m.detail_payload #>> '{preview_image_urls,thumb}',
                    m.detail_payload #>> '{preview_image_urls,original}',
                    m.search_payload #>> '{image,big}',
                    m.search_payload #>> '{image,middle}',
                    CASE
                        WHEN COALESCE(m.search_payload->>'image_url', '') = '' THEN NULL
                        WHEN m.search_payload->>'image_url' LIKE 'http%' THEN m.search_payload->>'image_url'
                        ELSE format(
                            'https://s3.tradingview.com/%s/%s_big.png',
                            lower(left(m.search_payload->>'image_url', 1)),
                            m.search_payload->>'image_url'
                        )
                    END
                ) AS preview_image_url,
                m.script_id_part,
                m.version_maj,
                m.script_type,
                m.author_username,
                m.description,
                m.likes_count,
                m.comments_count,
                m.views_count,
                m.downloads_count,
                m.source_access,
                m.source_created_at,
                m.source_updated_at,
                COALESCE(cs.stored_comments_count, 0) AS stored_comments_count,
                es.last_status AS engine_last_status,
                es.last_stage AS engine_last_stage,
                es.last_message AS engine_last_message,
                CASE
                    WHEN COALESCE(es.engine_debug_required, FALSE) THEN COALESCE(es.last_error, es.last_failure_error)
                    ELSE NULL
                END AS engine_last_error,
                es.last_failure_at AS engine_last_failure_at,
                COALESCE(es.engine_debug_required, FALSE) AS engine_debug_required,
                es.tv_parity_status,
                es.tv_parity_summary,
                es.tv_parity_message,
                es.tv_parity_target,
                es.tv_parity_checked_at,
                es.tv_parity_metrics,
                es.cpu_gpu_parity_status,
                es.cpu_gpu_parity_summary,
                es.cpu_gpu_parity_message,
                es.cpu_gpu_parity_checked_at,
                es.cpu_gpu_parity_metrics,
                es.cpu_gpu_exact_parity_status,
                es.cpu_gpu_exact_parity_summary,
                es.cpu_gpu_exact_parity_message,
                es.cpu_gpu_exact_parity_checked_at,
                es.cpu_gpu_exact_parity_metrics,
                es.cpu_gpu_fast_parity_status,
                es.cpu_gpu_fast_parity_summary,
                es.cpu_gpu_fast_parity_message,
                es.cpu_gpu_fast_parity_checked_at,
                es.cpu_gpu_fast_parity_metrics,
                es.performance_status,
                es.performance_summary,
                es.performance_message,
                es.performance_target,
                es.performance_checked_at,
                es.cpu_runtime_ms,
                es.gpu_exact_runtime_ms,
                es.gpu_fast_runtime_ms,
                es.last_tv_run_session_id,
                es.last_tv_run_report_path,
                es.last_tv_run_local_report_path,
                es.last_tv_run_bars_path,
                es.last_tv_run_logs_path,
                es.last_tv_run_trades_path,
                es.last_tv_run_golden_screenshot_path,
                es.last_tv_run_local_screenshot_path,
                m.created_at AS metadata_created_at,
                m.updated_at AS metadata_updated_at
            FROM strategy_source_metadata m
            JOIN strategies s ON s.id = m.strategy_id
            LEFT JOIN strategy_engine_status es ON es.strategy_id = s.id
            LEFT JOIN comment_stats cs
                ON cs.strategy_id = s.id
               AND cs.provider = m.provider
            WHERE s.owner_id = $1
              AND m.provider = $2
            ORDER BY m.updated_at DESC, s.updated_at DESC
            "#,
        )
        .bind(owner_id)
        .bind(provider)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows.into_iter().map(row_to_summary).collect())
    }

    pub async fn list_owned_by_provider_updated_since(
        &self,
        owner_id: Uuid,
        provider: &str,
        updated_after: DateTime<Utc>,
    ) -> Result<Vec<StrategySourceMetadataSummary>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            WITH comment_stats AS (
                SELECT
                    c.strategy_id,
                    c.provider,
                    COUNT(*)::bigint AS stored_comments_count,
                    MAX(c.updated_at) AS comments_updated_at
                FROM strategy_source_comments c
                GROUP BY c.strategy_id, c.provider
            )
            SELECT
                s.id AS strategy_id,
                s.name AS strategy_name,
                s.kind AS strategy_kind,
                s.current_version AS strategy_version,
                s.created_at AS strategy_created_at,
                s.updated_at AS strategy_updated_at,
                m.provider,
                m.remote_name,
                m.external_id,
                m.detail_url,
                m.chart_url,
                COALESCE(
                    m.preview_image_url,
                    m.detail_payload #>> '{preview_image_urls,crop}',
                    m.detail_payload #>> '{preview_image_urls,mid}',
                    m.detail_payload #>> '{preview_image_urls,thumb}',
                    m.detail_payload #>> '{preview_image_urls,original}',
                    m.search_payload #>> '{image,big}',
                    m.search_payload #>> '{image,middle}',
                    CASE
                        WHEN COALESCE(m.search_payload->>'image_url', '') = '' THEN NULL
                        WHEN m.search_payload->>'image_url' LIKE 'http%' THEN m.search_payload->>'image_url'
                        ELSE format(
                            'https://s3.tradingview.com/%s/%s_big.png',
                            lower(left(m.search_payload->>'image_url', 1)),
                            m.search_payload->>'image_url'
                        )
                    END
                ) AS preview_image_url,
                m.script_id_part,
                m.version_maj,
                m.script_type,
                m.author_username,
                m.description,
                m.likes_count,
                m.comments_count,
                m.views_count,
                m.downloads_count,
                m.source_access,
                m.source_created_at,
                m.source_updated_at,
                COALESCE(cs.stored_comments_count, 0) AS stored_comments_count,
                es.last_status AS engine_last_status,
                es.last_stage AS engine_last_stage,
                es.last_message AS engine_last_message,
                CASE
                    WHEN COALESCE(es.engine_debug_required, FALSE) THEN COALESCE(es.last_error, es.last_failure_error)
                    ELSE NULL
                END AS engine_last_error,
                es.last_failure_at AS engine_last_failure_at,
                COALESCE(es.engine_debug_required, FALSE) AS engine_debug_required,
                es.tv_parity_status,
                es.tv_parity_summary,
                es.tv_parity_message,
                es.tv_parity_target,
                es.tv_parity_checked_at,
                es.tv_parity_metrics,
                es.cpu_gpu_parity_status,
                es.cpu_gpu_parity_summary,
                es.cpu_gpu_parity_message,
                es.cpu_gpu_parity_checked_at,
                es.cpu_gpu_parity_metrics,
                es.cpu_gpu_exact_parity_status,
                es.cpu_gpu_exact_parity_summary,
                es.cpu_gpu_exact_parity_message,
                es.cpu_gpu_exact_parity_checked_at,
                es.cpu_gpu_exact_parity_metrics,
                es.cpu_gpu_fast_parity_status,
                es.cpu_gpu_fast_parity_summary,
                es.cpu_gpu_fast_parity_message,
                es.cpu_gpu_fast_parity_checked_at,
                es.cpu_gpu_fast_parity_metrics,
                es.performance_status,
                es.performance_summary,
                es.performance_message,
                es.performance_target,
                es.performance_checked_at,
                es.cpu_runtime_ms,
                es.gpu_exact_runtime_ms,
                es.gpu_fast_runtime_ms,
                es.last_tv_run_session_id,
                es.last_tv_run_report_path,
                es.last_tv_run_local_report_path,
                es.last_tv_run_bars_path,
                es.last_tv_run_logs_path,
                es.last_tv_run_trades_path,
                es.last_tv_run_golden_screenshot_path,
                es.last_tv_run_local_screenshot_path,
                m.created_at AS metadata_created_at,
                m.updated_at AS metadata_updated_at
            FROM strategy_source_metadata m
            JOIN strategies s ON s.id = m.strategy_id
            LEFT JOIN strategy_engine_status es ON es.strategy_id = s.id
            LEFT JOIN comment_stats cs
                ON cs.strategy_id = s.id
               AND cs.provider = m.provider
            WHERE s.owner_id = $1
              AND m.provider = $2
              AND GREATEST(
                    m.updated_at,
                    s.updated_at,
                    COALESCE(es.updated_at, to_timestamp(0)),
                    COALESCE(cs.comments_updated_at, to_timestamp(0))
                  ) > $3
            ORDER BY m.updated_at DESC, s.updated_at DESC
            "#,
        )
        .bind(owner_id)
        .bind(provider)
        .bind(updated_after)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows.into_iter().map(row_to_summary).collect())
    }

    pub async fn get_owned_by_strategy(
        &self,
        owner_id: Uuid,
        strategy_id: Uuid,
        provider: &str,
    ) -> Result<Option<StrategySourceMetadataSummary>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                s.id AS strategy_id,
                s.name AS strategy_name,
                s.kind AS strategy_kind,
                s.current_version AS strategy_version,
                s.created_at AS strategy_created_at,
                s.updated_at AS strategy_updated_at,
                m.provider,
                m.remote_name,
                m.external_id,
                m.detail_url,
                m.chart_url,
                COALESCE(
                    m.preview_image_url,
                    m.detail_payload #>> '{preview_image_urls,crop}',
                    m.detail_payload #>> '{preview_image_urls,mid}',
                    m.detail_payload #>> '{preview_image_urls,thumb}',
                    m.detail_payload #>> '{preview_image_urls,original}',
                    m.search_payload #>> '{image,big}',
                    m.search_payload #>> '{image,middle}',
                    CASE
                        WHEN COALESCE(m.search_payload->>'image_url', '') = '' THEN NULL
                        WHEN m.search_payload->>'image_url' LIKE 'http%' THEN m.search_payload->>'image_url'
                        ELSE format(
                            'https://s3.tradingview.com/%s/%s_big.png',
                            lower(left(m.search_payload->>'image_url', 1)),
                            m.search_payload->>'image_url'
                        )
                    END
                ) AS preview_image_url,
                m.script_id_part,
                m.version_maj,
                m.script_type,
                m.author_username,
                m.description,
                m.likes_count,
                m.comments_count,
                m.views_count,
                m.downloads_count,
                m.source_access,
                m.source_created_at,
                m.source_updated_at,
                (
                    SELECT COUNT(*)
                    FROM strategy_source_comments c
                    WHERE c.strategy_id = s.id
                      AND c.provider = m.provider
                ) AS stored_comments_count,
                es.last_status AS engine_last_status,
                es.last_stage AS engine_last_stage,
                es.last_message AS engine_last_message,
                CASE
                    WHEN COALESCE(es.engine_debug_required, FALSE) THEN COALESCE(es.last_error, es.last_failure_error)
                    ELSE NULL
                END AS engine_last_error,
                es.last_failure_at AS engine_last_failure_at,
                COALESCE(es.engine_debug_required, FALSE) AS engine_debug_required,
                es.tv_parity_status,
                es.tv_parity_summary,
                es.tv_parity_message,
                es.tv_parity_target,
                es.tv_parity_checked_at,
                es.tv_parity_metrics,
                es.cpu_gpu_parity_status,
                es.cpu_gpu_parity_summary,
                es.cpu_gpu_parity_message,
                es.cpu_gpu_parity_checked_at,
                es.cpu_gpu_parity_metrics,
                es.cpu_gpu_exact_parity_status,
                es.cpu_gpu_exact_parity_summary,
                es.cpu_gpu_exact_parity_message,
                es.cpu_gpu_exact_parity_checked_at,
                es.cpu_gpu_exact_parity_metrics,
                es.cpu_gpu_fast_parity_status,
                es.cpu_gpu_fast_parity_summary,
                es.cpu_gpu_fast_parity_message,
                es.cpu_gpu_fast_parity_checked_at,
                es.cpu_gpu_fast_parity_metrics,
                es.performance_status,
                es.performance_summary,
                es.performance_message,
                es.performance_target,
                es.performance_checked_at,
                es.cpu_runtime_ms,
                es.gpu_exact_runtime_ms,
                es.gpu_fast_runtime_ms,
                es.last_tv_run_session_id,
                es.last_tv_run_report_path,
                es.last_tv_run_local_report_path,
                es.last_tv_run_bars_path,
                es.last_tv_run_logs_path,
                es.last_tv_run_trades_path,
                es.last_tv_run_golden_screenshot_path,
                es.last_tv_run_local_screenshot_path,
                m.created_at AS metadata_created_at,
                m.updated_at AS metadata_updated_at
            FROM strategy_source_metadata m
            JOIN strategies s ON s.id = m.strategy_id
            LEFT JOIN strategy_engine_status es ON es.strategy_id = s.id
            WHERE s.owner_id = $1
              AND s.id = $2
              AND m.provider = $3
            LIMIT 1
            "#,
        )
        .bind(owner_id)
        .bind(strategy_id)
        .bind(provider)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_summary))
    }
}

fn row_to_summary(row: sqlx::postgres::PgRow) -> StrategySourceMetadataSummary {
    StrategySourceMetadataSummary {
        strategy_id: row.get("strategy_id"),
        strategy_name: row.get("strategy_name"),
        strategy_kind: row.get("strategy_kind"),
        strategy_version: row.get("strategy_version"),
        strategy_created_at: row.get("strategy_created_at"),
        strategy_updated_at: row.get("strategy_updated_at"),
        provider: row.get("provider"),
        remote_name: row.get("remote_name"),
        external_id: row.get("external_id"),
        detail_url: row.get("detail_url"),
        chart_url: row.get("chart_url"),
        preview_image_url: row.get("preview_image_url"),
        script_id_part: row.get("script_id_part"),
        version_maj: row.get("version_maj"),
        script_type: row.get("script_type"),
        author_username: row.get("author_username"),
        description: row.get("description"),
        likes_count: row.get("likes_count"),
        comments_count: row.get("comments_count"),
        views_count: row.get("views_count"),
        downloads_count: row.get("downloads_count"),
        source_access: row.get("source_access"),
        source_created_at: row.get("source_created_at"),
        source_updated_at: row.get("source_updated_at"),
        stored_comments_count: row.get("stored_comments_count"),
        engine_last_status: row.get("engine_last_status"),
        engine_last_stage: row.get("engine_last_stage"),
        engine_last_message: row.get("engine_last_message"),
        engine_last_error: row.get("engine_last_error"),
        engine_last_failure_at: row.get("engine_last_failure_at"),
        engine_debug_required: row.get("engine_debug_required"),
        tv_parity_status: row.get("tv_parity_status"),
        tv_parity_summary: row.get("tv_parity_summary"),
        tv_parity_message: row.get("tv_parity_message"),
        tv_parity_target: row.get("tv_parity_target"),
        tv_parity_checked_at: row.get("tv_parity_checked_at"),
        tv_parity_metrics: row.get("tv_parity_metrics"),
        cpu_gpu_parity_status: row.get("cpu_gpu_parity_status"),
        cpu_gpu_parity_summary: row.get("cpu_gpu_parity_summary"),
        cpu_gpu_parity_message: row.get("cpu_gpu_parity_message"),
        cpu_gpu_parity_checked_at: row.get("cpu_gpu_parity_checked_at"),
        cpu_gpu_parity_metrics: row.get("cpu_gpu_parity_metrics"),
        cpu_gpu_exact_parity_status: row.get("cpu_gpu_exact_parity_status"),
        cpu_gpu_exact_parity_summary: row.get("cpu_gpu_exact_parity_summary"),
        cpu_gpu_exact_parity_message: row.get("cpu_gpu_exact_parity_message"),
        cpu_gpu_exact_parity_checked_at: row.get("cpu_gpu_exact_parity_checked_at"),
        cpu_gpu_exact_parity_metrics: row.get("cpu_gpu_exact_parity_metrics"),
        cpu_gpu_fast_parity_status: row.get("cpu_gpu_fast_parity_status"),
        cpu_gpu_fast_parity_summary: row.get("cpu_gpu_fast_parity_summary"),
        cpu_gpu_fast_parity_message: row.get("cpu_gpu_fast_parity_message"),
        cpu_gpu_fast_parity_checked_at: row.get("cpu_gpu_fast_parity_checked_at"),
        cpu_gpu_fast_parity_metrics: row.get("cpu_gpu_fast_parity_metrics"),
        performance_status: row.get("performance_status"),
        performance_summary: row.get("performance_summary"),
        performance_message: row.get("performance_message"),
        performance_target: row.get("performance_target"),
        performance_checked_at: row.get("performance_checked_at"),
        cpu_runtime_ms: row.get("cpu_runtime_ms"),
        gpu_exact_runtime_ms: row.get("gpu_exact_runtime_ms"),
        gpu_fast_runtime_ms: row.get("gpu_fast_runtime_ms"),
        last_tv_run_session_id: row.get("last_tv_run_session_id"),
        last_tv_run_report_path: row.get("last_tv_run_report_path"),
        last_tv_run_local_report_path: row.get("last_tv_run_local_report_path"),
        last_tv_run_bars_path: row.get("last_tv_run_bars_path"),
        last_tv_run_logs_path: row.get("last_tv_run_logs_path"),
        last_tv_run_trades_path: row.get("last_tv_run_trades_path"),
        last_tv_run_golden_screenshot_path: row.get("last_tv_run_golden_screenshot_path"),
        last_tv_run_local_screenshot_path: row.get("last_tv_run_local_screenshot_path"),
        metadata_created_at: row.get("metadata_created_at"),
        metadata_updated_at: row.get("metadata_updated_at"),
    }
}
