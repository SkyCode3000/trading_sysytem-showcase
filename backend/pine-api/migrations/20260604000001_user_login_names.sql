ALTER TABLE users
    ADD COLUMN IF NOT EXISTS login_name CITEXT;

UPDATE users
SET login_name = lower(email::text)
WHERE login_name IS NULL
  AND email IS NOT NULL;

ALTER TABLE users
    ALTER COLUMN email DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_login_name_unique
    ON users (login_name)
    WHERE login_name IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_login_name
    ON users (login_name);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'users_email_or_login_name_check'
    ) THEN
        ALTER TABLE users
            ADD CONSTRAINT users_email_or_login_name_check
            CHECK (email IS NOT NULL OR login_name IS NOT NULL);
    END IF;
END $$;
