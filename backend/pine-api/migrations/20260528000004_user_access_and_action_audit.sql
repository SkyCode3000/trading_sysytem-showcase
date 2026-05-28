CREATE TABLE IF NOT EXISTS permissions (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    risk_level TEXT NOT NULL CHECK (risk_level IN ('read_only', 'low', 'medium', 'high')),
    description TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS roles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    description TEXT NOT NULL,
    system_role BOOLEAN NOT NULL DEFAULT true,
    rank INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id TEXT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS user_roles (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    scope_type TEXT NOT NULL DEFAULT 'workspace',
    scope_id TEXT NOT NULL DEFAULT '*',
    granted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    PRIMARY KEY (user_id, role_id, scope_type, scope_id)
);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_active
    ON user_roles(user_id, scope_type, scope_id)
    WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS user_permission_overrides (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permission_id TEXT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    effect TEXT NOT NULL CHECK (effect IN ('allow', 'deny')),
    scope_type TEXT NOT NULL DEFAULT 'workspace',
    scope_id TEXT NOT NULL DEFAULT '*',
    reason TEXT,
    granted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_user_permission_overrides_user_active
    ON user_permission_overrides(user_id, permission_id, effect)
    WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS user_action_events (
    id UUID PRIMARY KEY,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    category TEXT NOT NULL,
    risk_level TEXT NOT NULL CHECK (risk_level IN ('read_only', 'low', 'medium', 'high')),
    method TEXT,
    path TEXT,
    status_code INTEGER,
    success BOOLEAN NOT NULL DEFAULT true,
    source TEXT NOT NULL DEFAULT 'api',
    target_kind TEXT,
    target_id TEXT,
    request_id TEXT,
    ip_hash TEXT,
    user_agent TEXT,
    duration_ms INTEGER,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_action_events_user_time
    ON user_action_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_action_events_action_time
    ON user_action_events(action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_action_events_category_time
    ON user_action_events(category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_action_events_risk_time
    ON user_action_events(risk_level, created_at DESC);

INSERT INTO permissions (id, category, risk_level, description)
VALUES
    ('workspace.read', 'workspace', 'read_only', 'Read workspace shell and navigation state.'),
    ('workspace.manage', 'workspace', 'medium', 'Manage workspace-level operational settings.'),
    ('profile.read', 'identity', 'read_only', 'Read the current user identity profile.'),
    ('profile.update', 'identity', 'low', 'Update the current user profile settings.'),
    ('users.read', 'users', 'read_only', 'Read users, roles, and access summaries.'),
    ('users.manage', 'users', 'high', 'Change user status and lifecycle state.'),
    ('users.manage_roles', 'users', 'high', 'Grant and revoke roles and direct permission overrides.'),
    ('users.audit', 'users', 'read_only', 'Read access and security audit events.'),
    ('strategy.read', 'strategies', 'read_only', 'Read saved strategies, metadata, and diagnostics.'),
    ('strategy.write', 'strategies', 'low', 'Create and update saved strategies.'),
    ('strategy.delete', 'strategies', 'medium', 'Delete or archive saved strategies.'),
    ('strategy.import', 'strategies', 'low', 'Import strategies from TradingView and other sources.'),
    ('strategy.compile', 'strategies', 'low', 'Compile saved strategies and read compile artifacts.'),
    ('strategy.certify', 'strategies', 'medium', 'Start certification and passport generation jobs.'),
    ('strategy.control', 'strategies', 'medium', 'Execute strategy control actions and promotion decisions.'),
    ('optimizer.read', 'optimizer', 'read_only', 'Read optimizer runs, schedules, presets, and health.'),
    ('optimizer.run', 'optimizer', 'medium', 'Start optimizer and exact verification jobs.'),
    ('optimizer.manage', 'optimizer', 'medium', 'Manage optimizer presets, schedules, and health policies.'),
    ('bot.read', 'bots', 'read_only', 'Read bot state, orders, fills, logs, and risk snapshots.'),
    ('bot.write', 'bots', 'medium', 'Create, update, and delete bot definitions.'),
    ('bot.control', 'bots', 'high', 'Start, stop, and operate bots or bot-managed orders.'),
    ('paper_trade.read', 'paper_trade', 'read_only', 'Read paper accounts, orders, fills, positions, and metrics.'),
    ('paper_trade.trade', 'paper_trade', 'high', 'Submit, replace, cancel, and replay paper-trade execution events.'),
    ('paper_trade.manage', 'paper_trade', 'high', 'Manage paper account configuration, funding, and execution rules.'),
    ('market_data.read', 'market_data', 'read_only', 'Read market symbols, OHLCV bars, ticks, and rendered charts.'),
    ('market_data.write', 'market_data', 'medium', 'Ingest or mutate local market-data fixtures and replay streams.'),
    ('delivery.read', 'delivery', 'read_only', 'Read delivery destinations, routes, retries, and outbound events.'),
    ('delivery.manage', 'delivery', 'medium', 'Manage delivery destinations, routes, templates, and retry policy.'),
    ('delivery.send', 'delivery', 'medium', 'Send Telegram messages, signal cards, and outbound test events.'),
    ('notifications.read', 'notifications', 'read_only', 'Read user notifications and notification counters.'),
    ('notifications.manage', 'notifications', 'low', 'Update notification settings and read-state.'),
    ('telegram.read', 'telegram', 'read_only', 'Read Telegram setup, control sessions, inbound events, and templates.'),
    ('telegram.manage', 'telegram', 'medium', 'Manage Telegram bot settings, routes, templates, and setup flows.'),
    ('telegram.control', 'telegram', 'high', 'Execute Telegram Control commands and inbound action routing.'),
    ('ai.use', 'ai', 'medium', 'Use AI chat, previews, and gateway-backed analysis.'),
    ('ai.manage', 'ai', 'medium', 'Manage AI settings, model preferences, and gateway policy.'),
    ('ops.read', 'ops', 'read_only', 'Read Ops capabilities, jobs, and status records.'),
    ('ops.execute', 'ops', 'high', 'Execute Ops capabilities through API, UI, Telegram, webhook, or scheduler surfaces.'),
    ('ops.confirm', 'ops', 'high', 'Approve confirmation-gated Ops executions.'),
    ('sandbox.use', 'sandbox', 'medium', 'Use sandboxed Python, web fetch, web search, and speech transcription helpers.'),
    ('system.read', 'system', 'read_only', 'Read system health, readiness, metrics, and monitor snapshots.'),
    ('system.maintain', 'system', 'high', 'Run system maintenance, collector control, and privileged service operations.')
ON CONFLICT (id) DO UPDATE
SET category = EXCLUDED.category,
    risk_level = EXCLUDED.risk_level,
    description = EXCLUDED.description;

INSERT INTO roles (name, display_name, description, system_role, rank)
VALUES
    ('workspace_owner', 'Workspace owner', 'Full owner access for a personal or organization workspace.', true, 1000),
    ('workspace_admin', 'Workspace admin', 'Administrative access without low-level system maintenance.', true, 900),
    ('researcher', 'Researcher', 'Build, import, compile, certify, and optimize strategies without bot operations.', true, 700),
    ('operator', 'Operator', 'Run approved bots, paper trading, Telegram Control, and monitored operations.', true, 600),
    ('viewer', 'Viewer', 'Read-only access to workspace research, bots, and operational state.', true, 300),
    ('auditor', 'Auditor', 'Read-only access with user and security audit visibility.', true, 350),
    ('integration_agent', 'Integration agent', 'Scoped automation access for Telegram, delivery, Ops, and external integrations.', true, 500)
ON CONFLICT (name) DO UPDATE
SET display_name = EXCLUDED.display_name,
    description = EXCLUDED.description,
    system_role = EXCLUDED.system_role,
    rank = EXCLUDED.rank,
    updated_at = now();

INSERT INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles
JOIN permissions ON true
WHERE roles.name = 'workspace_owner'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles
JOIN permissions ON permissions.id <> 'system.maintain'
WHERE roles.name = 'workspace_admin'
ON CONFLICT DO NOTHING;

WITH role_permission_seed(role_name, permission_id) AS (
    VALUES
        ('researcher', 'workspace.read'),
        ('researcher', 'profile.read'),
        ('researcher', 'profile.update'),
        ('researcher', 'strategy.read'),
        ('researcher', 'strategy.write'),
        ('researcher', 'strategy.import'),
        ('researcher', 'strategy.compile'),
        ('researcher', 'strategy.certify'),
        ('researcher', 'optimizer.read'),
        ('researcher', 'optimizer.run'),
        ('researcher', 'optimizer.manage'),
        ('researcher', 'bot.read'),
        ('researcher', 'paper_trade.read'),
        ('researcher', 'market_data.read'),
        ('researcher', 'delivery.read'),
        ('researcher', 'notifications.read'),
        ('researcher', 'notifications.manage'),
        ('researcher', 'telegram.read'),
        ('researcher', 'ai.use'),
        ('researcher', 'ops.read'),
        ('researcher', 'ops.execute'),
        ('researcher', 'ops.confirm'),
        ('researcher', 'sandbox.use'),
        ('researcher', 'system.read'),
        ('operator', 'workspace.read'),
        ('operator', 'profile.read'),
        ('operator', 'profile.update'),
        ('operator', 'strategy.read'),
        ('operator', 'strategy.compile'),
        ('operator', 'optimizer.read'),
        ('operator', 'bot.read'),
        ('operator', 'bot.control'),
        ('operator', 'paper_trade.read'),
        ('operator', 'paper_trade.trade'),
        ('operator', 'market_data.read'),
        ('operator', 'delivery.read'),
        ('operator', 'delivery.send'),
        ('operator', 'notifications.read'),
        ('operator', 'notifications.manage'),
        ('operator', 'telegram.read'),
        ('operator', 'telegram.control'),
        ('operator', 'ai.use'),
        ('operator', 'ops.read'),
        ('operator', 'ops.execute'),
        ('operator', 'ops.confirm'),
        ('operator', 'system.read'),
        ('viewer', 'workspace.read'),
        ('viewer', 'profile.read'),
        ('viewer', 'profile.update'),
        ('viewer', 'strategy.read'),
        ('viewer', 'optimizer.read'),
        ('viewer', 'bot.read'),
        ('viewer', 'paper_trade.read'),
        ('viewer', 'market_data.read'),
        ('viewer', 'delivery.read'),
        ('viewer', 'notifications.read'),
        ('viewer', 'telegram.read'),
        ('viewer', 'ops.read'),
        ('viewer', 'system.read'),
        ('auditor', 'workspace.read'),
        ('auditor', 'profile.read'),
        ('auditor', 'strategy.read'),
        ('auditor', 'optimizer.read'),
        ('auditor', 'bot.read'),
        ('auditor', 'paper_trade.read'),
        ('auditor', 'market_data.read'),
        ('auditor', 'delivery.read'),
        ('auditor', 'notifications.read'),
        ('auditor', 'telegram.read'),
        ('auditor', 'ops.read'),
        ('auditor', 'users.read'),
        ('auditor', 'users.audit'),
        ('auditor', 'system.read'),
        ('integration_agent', 'workspace.read'),
        ('integration_agent', 'strategy.read'),
        ('integration_agent', 'strategy.compile'),
        ('integration_agent', 'optimizer.read'),
        ('integration_agent', 'bot.read'),
        ('integration_agent', 'bot.control'),
        ('integration_agent', 'paper_trade.read'),
        ('integration_agent', 'market_data.read'),
        ('integration_agent', 'delivery.read'),
        ('integration_agent', 'delivery.send'),
        ('integration_agent', 'notifications.read'),
        ('integration_agent', 'telegram.read'),
        ('integration_agent', 'telegram.control'),
        ('integration_agent', 'ai.use'),
        ('integration_agent', 'ops.read'),
        ('integration_agent', 'ops.execute'),
        ('integration_agent', 'ops.confirm'),
        ('integration_agent', 'sandbox.use')
)
INSERT INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM role_permission_seed
JOIN roles ON roles.name = role_permission_seed.role_name
JOIN permissions ON permissions.id = role_permission_seed.permission_id
ON CONFLICT DO NOTHING;

-- Existing users are intentionally not backfilled. New local/OAuth users receive
-- their initial workspace role from application code after account creation.
