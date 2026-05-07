ALTER TABLE scripts
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_scripts_active_owner_updated
    ON scripts(owner_id, updated_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_scripts_active_public_updated
    ON scripts(is_public, updated_at DESC)
    WHERE deleted_at IS NULL AND is_public = true;
