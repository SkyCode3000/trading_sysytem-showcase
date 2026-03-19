-- Add name column for tool messages (stores the function name for OpenRouter context)
ALTER TABLE ai_messages ADD COLUMN IF NOT EXISTS name TEXT;
