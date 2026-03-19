-- Add unique constraint on (conversation_id, tool_call_id) to support upsert for tool messages
-- tool_call_id is only set for tool messages, so we use a partial unique index
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_messages_tool_call_unique
    ON ai_messages (conversation_id, tool_call_id)
    WHERE tool_call_id IS NOT NULL;
