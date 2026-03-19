//! AI conversations and messages repository

use chrono::{DateTime, Utc};
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct ConversationRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub title: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct MessageRecord {
    pub id: Uuid,
    pub conversation_id: Uuid,
    pub user_id: Uuid,
    pub role: String,
    pub content: String,
    pub tool_calls: Option<serde_json::Value>,
    pub tool_call_id: Option<String>,
    pub name: Option<String>,
    pub created_at: DateTime<Utc>,
}

pub struct AiRepository {
    pool: PgPool,
}

impl AiRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create_conversation(
        &self,
        user_id: Uuid,
        title: &str,
    ) -> Result<ConversationRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            INSERT INTO ai_conversations (user_id, title)
            VALUES ($1, $2)
            RETURNING id, user_id, title, created_at, updated_at
            "#,
        )
        .bind(user_id)
        .bind(title)
        .fetch_one(&self.pool)
        .await?;
        row_to_conversation(row)
    }

    pub async fn list_conversations(
        &self,
        user_id: Uuid,
    ) -> Result<Vec<ConversationRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, user_id, title, created_at, updated_at
            FROM ai_conversations
            WHERE user_id = $1
            ORDER BY updated_at DESC
            LIMIT 100
            "#,
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter().map(row_to_conversation).collect()
    }

    pub async fn get_conversation(
        &self,
        user_id: Uuid,
        id: Uuid,
    ) -> Result<Option<ConversationRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, user_id, title, created_at, updated_at
            FROM ai_conversations
            WHERE id = $1 AND user_id = $2
            "#,
        )
        .bind(id)
        .bind(user_id)
        .fetch_optional(&self.pool)
        .await?;
        row.map(row_to_conversation).transpose()
    }

    pub async fn update_conversation_title(
        &self,
        user_id: Uuid,
        id: Uuid,
        title: &str,
    ) -> Result<Option<ConversationRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            UPDATE ai_conversations
            SET title = $3, updated_at = now()
            WHERE id = $1 AND user_id = $2
            RETURNING id, user_id, title, created_at, updated_at
            "#,
        )
        .bind(id)
        .bind(user_id)
        .bind(title)
        .fetch_optional(&self.pool)
        .await?;
        row.map(row_to_conversation).transpose()
    }

    pub async fn touch_conversation(
        &self,
        id: Uuid,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            "UPDATE ai_conversations SET updated_at = now() WHERE id = $1",
        )
        .bind(id)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn delete_conversation(
        &self,
        user_id: Uuid,
        id: Uuid,
    ) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            "DELETE FROM ai_conversations WHERE id = $1 AND user_id = $2",
        )
        .bind(id)
        .bind(user_id)
        .execute(&self.pool)
        .await?;
        Ok(result.rows_affected() > 0)
    }

    pub async fn list_messages(
        &self,
        user_id: Uuid,
        conversation_id: Uuid,
    ) -> Result<Vec<MessageRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, conversation_id, user_id, role, content, tool_calls, tool_call_id, name, created_at
            FROM ai_messages
            WHERE conversation_id = $1 AND user_id = $2
            ORDER BY created_at ASC
            "#,
        )
        .bind(conversation_id)
        .bind(user_id)
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter().map(row_to_message).collect()
    }

    pub async fn add_message(
        &self,
        conversation_id: Uuid,
        user_id: Uuid,
        role: &str,
        content: &str,
        tool_calls: Option<&serde_json::Value>,
        tool_call_id: Option<&str>,
        name: Option<&str>,
    ) -> Result<MessageRecord, sqlx::Error> {
        let row = if let Some(tcid) = tool_call_id {
            // Tool messages: upsert on (conversation_id, tool_call_id) unique index
            sqlx::query(
                r#"
                INSERT INTO ai_messages (conversation_id, user_id, role, content, tool_calls, tool_call_id, name)
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                ON CONFLICT (conversation_id, tool_call_id) WHERE tool_call_id IS NOT NULL
                DO UPDATE SET
                    content = EXCLUDED.content,
                    tool_calls = COALESCE(EXCLUDED.tool_calls, ai_messages.tool_calls),
                    name = COALESCE(EXCLUDED.name, ai_messages.name)
                RETURNING id, conversation_id, user_id, role, content, tool_calls, tool_call_id, name, created_at
                "#,
            )
            .bind(conversation_id)
            .bind(user_id)
            .bind(role)
            .bind(content)
            .bind(tool_calls)
            .bind(tcid)
            .bind(name)
            .fetch_one(&self.pool)
            .await?
        } else {
            // User/assistant messages: plain insert
            sqlx::query(
                r#"
                INSERT INTO ai_messages (conversation_id, user_id, role, content, tool_calls, tool_call_id, name)
                VALUES ($1, $2, $3, $4, $5, NULL, NULL)
                RETURNING id, conversation_id, user_id, role, content, tool_calls, tool_call_id, name, created_at
                "#,
            )
            .bind(conversation_id)
            .bind(user_id)
            .bind(role)
            .bind(content)
            .bind(tool_calls)
            .fetch_one(&self.pool)
            .await?
        };
        row_to_message(row)
    }

    pub async fn clear_messages(
        &self,
        user_id: Uuid,
        conversation_id: Uuid,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            "DELETE FROM ai_messages WHERE conversation_id = $1 AND user_id = $2",
        )
        .bind(conversation_id)
        .bind(user_id)
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}

fn row_to_conversation(row: sqlx::postgres::PgRow) -> Result<ConversationRecord, sqlx::Error> {
    Ok(ConversationRecord {
        id: row.get("id"),
        user_id: row.get("user_id"),
        title: row.get("title"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    })
}

fn row_to_message(row: sqlx::postgres::PgRow) -> Result<MessageRecord, sqlx::Error> {
    Ok(MessageRecord {
        id: row.try_get("id")?,
        conversation_id: row.try_get("conversation_id")?,
        user_id: row.get("user_id"),
        role: row.get("role"),
        content: row.get("content"),
        tool_calls: row.get("tool_calls"),
        tool_call_id: row.get("tool_call_id"),
        name: row.get("name"),
        created_at: row.get("created_at"),
    })
}
