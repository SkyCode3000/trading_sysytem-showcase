use chrono::{DateTime, NaiveDate, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct UserActionLogParams<'a> {
    pub user_id: Option<Uuid>,
    pub action: &'a str,
    pub category: &'a str,
    pub risk_level: &'a str,
    pub method: Option<&'a str>,
    pub path: Option<&'a str>,
    pub status_code: Option<i32>,
    pub success: bool,
    pub source: &'a str,
    pub target_kind: Option<&'a str>,
    pub target_id: Option<&'a str>,
    pub request_id: Option<&'a str>,
    pub ip_hash: Option<&'a str>,
    pub user_agent: Option<&'a str>,
    pub duration_ms: Option<i32>,
    pub metadata: Value,
}

#[derive(Debug, Clone)]
pub struct UserActionEventRecord {
    pub id: Uuid,
    pub user_id: Option<Uuid>,
    pub action: String,
    pub category: String,
    pub risk_level: String,
    pub method: Option<String>,
    pub path: Option<String>,
    pub status_code: Option<i32>,
    pub success: bool,
    pub source: String,
    pub target_kind: Option<String>,
    pub target_id: Option<String>,
    pub request_id: Option<String>,
    pub ip_hash: Option<String>,
    pub user_agent: Option<String>,
    pub duration_ms: Option<i32>,
    pub metadata: Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct UserActionSummaryRecord {
    pub action: String,
    pub category: String,
    pub risk_level: String,
    pub total: i64,
    pub succeeded: i64,
    pub failed: i64,
    pub latest_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct UserActionTotalsRecord {
    pub total: i64,
    pub succeeded: i64,
    pub failed: i64,
    pub active_users: i64,
    pub avg_duration_ms: Option<f64>,
}

#[derive(Debug, Clone)]
pub struct UserActionDailyRecord {
    pub day: NaiveDate,
    pub total: i64,
    pub succeeded: i64,
    pub failed: i64,
}

#[derive(Debug, Clone)]
pub struct UserActionBreakdownRecord {
    pub key: String,
    pub total: i64,
    pub failed: i64,
}

#[derive(Debug, Clone)]
pub struct UserActionUserRecord {
    pub user_id: Option<Uuid>,
    pub email: Option<String>,
    pub display_name: Option<String>,
    pub total: i64,
    pub failed: i64,
    pub latest_at: DateTime<Utc>,
}

pub struct UserActionLogRepository {
    pool: PgPool,
}

impl UserActionLogRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn record(&self, params: UserActionLogParams<'_>) -> Result<Uuid, sqlx::Error> {
        let id = Uuid::new_v4();
        sqlx::query(
            r#"
            INSERT INTO user_action_events (
                id,
                user_id,
                action,
                category,
                risk_level,
                method,
                path,
                status_code,
                success,
                source,
                target_kind,
                target_id,
                request_id,
                ip_hash,
                user_agent,
                duration_ms,
                metadata,
                created_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, now())
            "#,
        )
        .bind(id)
        .bind(params.user_id)
        .bind(params.action)
        .bind(params.category)
        .bind(params.risk_level)
        .bind(params.method)
        .bind(params.path)
        .bind(params.status_code)
        .bind(params.success)
        .bind(params.source)
        .bind(params.target_kind)
        .bind(params.target_id)
        .bind(params.request_id)
        .bind(params.ip_hash)
        .bind(params.user_agent)
        .bind(params.duration_ms)
        .bind(params.metadata)
        .execute(&self.pool)
        .await?;
        Ok(id)
    }

    pub async fn list(
        &self,
        limit: i64,
        offset: i64,
        user_id: Option<Uuid>,
        category: Option<&str>,
        action: Option<&str>,
        risk_level: Option<&str>,
        success: Option<bool>,
        since: Option<DateTime<Utc>>,
    ) -> Result<Vec<UserActionEventRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id,
                   user_id,
                   action,
                   category,
                   risk_level,
                   method,
                   path,
                   status_code,
                   success,
                   source,
                   target_kind,
                   target_id,
                   request_id,
                   ip_hash,
                   user_agent,
                   duration_ms,
                   metadata,
                   created_at
            FROM user_action_events
            WHERE ($1::uuid IS NULL OR user_id = $1)
              AND ($2::text IS NULL OR category = $2)
              AND ($3::text IS NULL OR action = $3)
              AND ($4::text IS NULL OR risk_level = $4)
              AND ($5::boolean IS NULL OR success = $5)
              AND ($6::timestamptz IS NULL OR created_at >= $6)
            ORDER BY created_at DESC
            LIMIT $7 OFFSET $8
            "#,
        )
        .bind(user_id)
        .bind(category)
        .bind(action)
        .bind(risk_level)
        .bind(success)
        .bind(since)
        .bind(limit)
        .bind(offset)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_event).collect()
    }

    pub async fn summary(
        &self,
        since: DateTime<Utc>,
        user_id: Option<Uuid>,
    ) -> Result<Vec<UserActionSummaryRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT action,
                   category,
                   risk_level,
                   COUNT(*)::bigint AS total,
                   COUNT(*) FILTER (WHERE success)::bigint AS succeeded,
                   COUNT(*) FILTER (WHERE NOT success)::bigint AS failed,
                   MAX(created_at) AS latest_at
            FROM user_action_events
            WHERE created_at >= $1
              AND ($2::uuid IS NULL OR user_id = $2)
            GROUP BY action, category, risk_level
            ORDER BY total DESC, latest_at DESC
            LIMIT 200
            "#,
        )
        .bind(since)
        .bind(user_id)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_summary).collect()
    }

    pub async fn totals(
        &self,
        since: DateTime<Utc>,
        user_id: Option<Uuid>,
    ) -> Result<UserActionTotalsRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT COUNT(*)::bigint AS total,
                   COUNT(*) FILTER (WHERE success)::bigint AS succeeded,
                   COUNT(*) FILTER (WHERE NOT success)::bigint AS failed,
                   COUNT(DISTINCT user_id)::bigint AS active_users,
                   AVG(duration_ms)::float8 AS avg_duration_ms
            FROM user_action_events
            WHERE created_at >= $1
              AND ($2::uuid IS NULL OR user_id = $2)
            "#,
        )
        .bind(since)
        .bind(user_id)
        .fetch_one(&self.pool)
        .await?;

        Ok(UserActionTotalsRecord {
            total: row.get("total"),
            succeeded: row.get("succeeded"),
            failed: row.get("failed"),
            active_users: row.get("active_users"),
            avg_duration_ms: row.get("avg_duration_ms"),
        })
    }

    pub async fn daily_activity(
        &self,
        since: DateTime<Utc>,
        user_id: Option<Uuid>,
    ) -> Result<Vec<UserActionDailyRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT created_at::date AS day,
                   COUNT(*)::bigint AS total,
                   COUNT(*) FILTER (WHERE success)::bigint AS succeeded,
                   COUNT(*) FILTER (WHERE NOT success)::bigint AS failed
            FROM user_action_events
            WHERE created_at >= $1
              AND ($2::uuid IS NULL OR user_id = $2)
            GROUP BY created_at::date
            ORDER BY day ASC
            "#,
        )
        .bind(since)
        .bind(user_id)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter()
            .map(|row| {
                Ok(UserActionDailyRecord {
                    day: row.get("day"),
                    total: row.get("total"),
                    succeeded: row.get("succeeded"),
                    failed: row.get("failed"),
                })
            })
            .collect()
    }

    pub async fn category_breakdown(
        &self,
        since: DateTime<Utc>,
        user_id: Option<Uuid>,
    ) -> Result<Vec<UserActionBreakdownRecord>, sqlx::Error> {
        self.breakdown_by_column("category", since, user_id).await
    }

    pub async fn risk_breakdown(
        &self,
        since: DateTime<Utc>,
        user_id: Option<Uuid>,
    ) -> Result<Vec<UserActionBreakdownRecord>, sqlx::Error> {
        self.breakdown_by_column("risk_level", since, user_id).await
    }

    pub async fn source_breakdown(
        &self,
        since: DateTime<Utc>,
        user_id: Option<Uuid>,
    ) -> Result<Vec<UserActionBreakdownRecord>, sqlx::Error> {
        self.breakdown_by_column("source", since, user_id).await
    }

    pub async fn top_users(
        &self,
        since: DateTime<Utc>,
        user_id: Option<Uuid>,
    ) -> Result<Vec<UserActionUserRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT user_action_events.user_id,
                   users.email,
                   user_profiles.display_name,
                   COUNT(*)::bigint AS total,
                   COUNT(*) FILTER (WHERE NOT user_action_events.success)::bigint AS failed,
                   MAX(user_action_events.created_at) AS latest_at
            FROM user_action_events
            LEFT JOIN users ON users.id = user_action_events.user_id
            LEFT JOIN user_profiles ON user_profiles.user_id = user_action_events.user_id
            WHERE user_action_events.created_at >= $1
              AND ($2::uuid IS NULL OR user_action_events.user_id = $2)
            GROUP BY user_action_events.user_id, users.email, user_profiles.display_name
            ORDER BY total DESC, latest_at DESC
            LIMIT 20
            "#,
        )
        .bind(since)
        .bind(user_id)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter()
            .map(|row| {
                Ok(UserActionUserRecord {
                    user_id: row.get("user_id"),
                    email: row.get("email"),
                    display_name: row.get("display_name"),
                    total: row.get("total"),
                    failed: row.get("failed"),
                    latest_at: row.get("latest_at"),
                })
            })
            .collect()
    }

    async fn breakdown_by_column(
        &self,
        column: &'static str,
        since: DateTime<Utc>,
        user_id: Option<Uuid>,
    ) -> Result<Vec<UserActionBreakdownRecord>, sqlx::Error> {
        let sql = format!(
            r#"
            SELECT {column} AS key,
                   COUNT(*)::bigint AS total,
                   COUNT(*) FILTER (WHERE NOT success)::bigint AS failed
            FROM user_action_events
            WHERE created_at >= $1
              AND ($2::uuid IS NULL OR user_id = $2)
            GROUP BY {column}
            ORDER BY total DESC, key ASC
            LIMIT 50
            "#
        );
        let rows = sqlx::query(&sql)
            .bind(since)
            .bind(user_id)
            .fetch_all(&self.pool)
            .await?;

        rows.into_iter()
            .map(|row| {
                Ok(UserActionBreakdownRecord {
                    key: row.get("key"),
                    total: row.get("total"),
                    failed: row.get("failed"),
                })
            })
            .collect()
    }
}

fn row_to_event(row: sqlx::postgres::PgRow) -> Result<UserActionEventRecord, sqlx::Error> {
    Ok(UserActionEventRecord {
        id: row.get("id"),
        user_id: row.get("user_id"),
        action: row.get("action"),
        category: row.get("category"),
        risk_level: row.get("risk_level"),
        method: row.get("method"),
        path: row.get("path"),
        status_code: row.get("status_code"),
        success: row.get("success"),
        source: row.get("source"),
        target_kind: row.get("target_kind"),
        target_id: row.get("target_id"),
        request_id: row.get("request_id"),
        ip_hash: row.get("ip_hash"),
        user_agent: row.get("user_agent"),
        duration_ms: row.get("duration_ms"),
        metadata: row.get("metadata"),
        created_at: row.get("created_at"),
    })
}

fn row_to_summary(row: sqlx::postgres::PgRow) -> Result<UserActionSummaryRecord, sqlx::Error> {
    Ok(UserActionSummaryRecord {
        action: row.get("action"),
        category: row.get("category"),
        risk_level: row.get("risk_level"),
        total: row.get("total"),
        succeeded: row.get("succeeded"),
        failed: row.get("failed"),
        latest_at: row.get("latest_at"),
    })
}
