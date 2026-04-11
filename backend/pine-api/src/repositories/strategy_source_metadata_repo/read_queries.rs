use super::row_mapping::row_to_summary;
use super::*;
use chrono::{DateTime, Utc};
use uuid::Uuid;

impl StrategySourceMetadataRepository {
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
