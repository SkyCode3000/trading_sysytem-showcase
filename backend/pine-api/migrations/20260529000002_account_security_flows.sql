ALTER TABLE users
    ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

ALTER TABLE sessions
    ADD COLUMN IF NOT EXISTS user_agent TEXT,
    ADD COLUMN IF NOT EXISTS ip_hash TEXT,
    ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS revoked_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS revoke_reason TEXT;

UPDATE sessions
SET last_used_at = COALESCE(last_used_at, created_at)
WHERE last_used_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_sessions_user_active
    ON sessions(user_id, created_at DESC)
    WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_sessions_expires_active
    ON sessions(expires_at)
    WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS auth_login_attempts (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    success BOOLEAN NOT NULL,
    reason TEXT,
    ip_hash TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auth_login_attempts_email_time
    ON auth_login_attempts(email, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_auth_login_attempts_user_time
    ON auth_login_attempts(user_id, created_at DESC)
    WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS account_invites (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL,
    display_name TEXT,
    token_hash TEXT NOT NULL,
    roles TEXT[] NOT NULL DEFAULT ARRAY['viewer']::text[],
    invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_account_invites_token_active
    ON account_invites(token_hash)
    WHERE accepted_at IS NULL AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_account_invites_email_time
    ON account_invites(email, created_at DESC);

CREATE TABLE IF NOT EXISTS account_security_tokens (
    id UUID PRIMARY KEY,
    token_type TEXT NOT NULL CHECK (token_type IN ('password_reset', 'email_verification')),
    token_hash TEXT NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_account_security_tokens_hash_active
    ON account_security_tokens(token_hash)
    WHERE used_at IS NULL AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_account_security_tokens_user_type_time
    ON account_security_tokens(user_id, token_type, created_at DESC);
