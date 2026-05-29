use serde::Serialize;
use uuid::Uuid;

pub const DEFAULT_WORKSPACE_ROLE: &str = roles::WORKSPACE_OWNER;

pub mod permissions {
    pub const WORKSPACE_READ: &str = "workspace.read";
    pub const WORKSPACE_MANAGE: &str = "workspace.manage";
    pub const PROFILE_READ: &str = "profile.read";
    pub const PROFILE_UPDATE: &str = "profile.update";
    pub const USERS_READ: &str = "users.read";
    pub const USERS_MANAGE: &str = "users.manage";
    pub const USERS_MANAGE_ROLES: &str = "users.manage_roles";
    pub const USERS_AUDIT: &str = "users.audit";
    pub const STRATEGY_READ: &str = "strategy.read";
    pub const STRATEGY_WRITE: &str = "strategy.write";
    pub const STRATEGY_DELETE: &str = "strategy.delete";
    pub const STRATEGY_IMPORT: &str = "strategy.import";
    pub const STRATEGY_COMPILE: &str = "strategy.compile";
    pub const STRATEGY_CERTIFY: &str = "strategy.certify";
    pub const STRATEGY_CONTROL: &str = "strategy.control";
    pub const OPTIMIZER_READ: &str = "optimizer.read";
    pub const OPTIMIZER_RUN: &str = "optimizer.run";
    pub const OPTIMIZER_MANAGE: &str = "optimizer.manage";
    pub const BOT_READ: &str = "bot.read";
    pub const BOT_WRITE: &str = "bot.write";
    pub const BOT_CONTROL: &str = "bot.control";
    pub const PAPER_TRADE_READ: &str = "paper_trade.read";
    pub const PAPER_TRADE_TRADE: &str = "paper_trade.trade";
    pub const PAPER_TRADE_MANAGE: &str = "paper_trade.manage";
    pub const MARKET_DATA_READ: &str = "market_data.read";
    pub const MARKET_DATA_WRITE: &str = "market_data.write";
    pub const DELIVERY_READ: &str = "delivery.read";
    pub const DELIVERY_MANAGE: &str = "delivery.manage";
    pub const DELIVERY_SEND: &str = "delivery.send";
    pub const NOTIFICATIONS_READ: &str = "notifications.read";
    pub const NOTIFICATIONS_MANAGE: &str = "notifications.manage";
    pub const TELEGRAM_READ: &str = "telegram.read";
    pub const TELEGRAM_MANAGE: &str = "telegram.manage";
    pub const TELEGRAM_CONTROL: &str = "telegram.control";
    pub const AI_USE: &str = "ai.use";
    pub const AI_MANAGE: &str = "ai.manage";
    pub const AI_USE_PROJECT_GATEWAY: &str = "ai.use_project_gateway";
    pub const OPS_READ: &str = "ops.read";
    pub const OPS_EXECUTE: &str = "ops.execute";
    pub const OPS_CONFIRM: &str = "ops.confirm";
    pub const SANDBOX_USE: &str = "sandbox.use";
    pub const SYSTEM_READ: &str = "system.read";
    pub const SYSTEM_MAINTAIN: &str = "system.maintain";
}

pub mod roles {
    pub const WORKSPACE_OWNER: &str = "workspace_owner";
    pub const WORKSPACE_ADMIN: &str = "workspace_admin";
    pub const RESEARCHER: &str = "researcher";
    pub const OPERATOR: &str = "operator";
    pub const VIEWER: &str = "viewer";
    pub const AUDITOR: &str = "auditor";
    pub const INTEGRATION_AGENT: &str = "integration_agent";
}

#[derive(Debug, Clone, Copy, Serialize)]
pub struct PermissionDefinition {
    pub id: &'static str,
    pub category: &'static str,
    pub risk_level: &'static str,
    pub description: &'static str,
}

#[derive(Debug, Clone, Copy, Serialize)]
pub struct RoleDefinition {
    pub name: &'static str,
    pub display_name: &'static str,
    pub description: &'static str,
    pub rank: i32,
    pub permissions: &'static [&'static str],
}

#[derive(Debug, Clone, Serialize)]
pub struct AuthorizationSnapshot {
    pub user_id: Uuid,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
    pub is_admin: bool,
}

impl AuthorizationSnapshot {
    pub fn new(user_id: Uuid, roles: Vec<String>, permissions: Vec<String>) -> Self {
        let is_admin = is_admin_access(&roles, &permissions);
        Self {
            user_id,
            roles,
            permissions,
            is_admin,
        }
    }

    pub fn has_permission(&self, permission: &str) -> bool {
        self.permissions.iter().any(|item| item == permission)
    }
}

pub const PERMISSION_CATALOG: &[PermissionDefinition] = &[
    permission(
        permissions::WORKSPACE_READ,
        "workspace",
        "read_only",
        "Read workspace shell and navigation state.",
    ),
    permission(
        permissions::WORKSPACE_MANAGE,
        "workspace",
        "medium",
        "Manage workspace-level operational settings.",
    ),
    permission(
        permissions::PROFILE_READ,
        "identity",
        "read_only",
        "Read the current user's identity profile.",
    ),
    permission(
        permissions::PROFILE_UPDATE,
        "identity",
        "low",
        "Update the current user's profile settings.",
    ),
    permission(
        permissions::USERS_READ,
        "users",
        "read_only",
        "Read users, roles, and access summaries.",
    ),
    permission(
        permissions::USERS_MANAGE,
        "users",
        "high",
        "Change user status and lifecycle state.",
    ),
    permission(
        permissions::USERS_MANAGE_ROLES,
        "users",
        "high",
        "Grant and revoke roles and direct permission overrides.",
    ),
    permission(
        permissions::USERS_AUDIT,
        "users",
        "read_only",
        "Read access and security audit events.",
    ),
    permission(
        permissions::STRATEGY_READ,
        "strategies",
        "read_only",
        "Read saved strategies, metadata, and diagnostics.",
    ),
    permission(
        permissions::STRATEGY_WRITE,
        "strategies",
        "low",
        "Create and update saved strategies.",
    ),
    permission(
        permissions::STRATEGY_DELETE,
        "strategies",
        "medium",
        "Delete or archive saved strategies.",
    ),
    permission(
        permissions::STRATEGY_IMPORT,
        "strategies",
        "low",
        "Import strategies from TradingView and other sources.",
    ),
    permission(
        permissions::STRATEGY_COMPILE,
        "strategies",
        "low",
        "Compile saved strategies and read compile artifacts.",
    ),
    permission(
        permissions::STRATEGY_CERTIFY,
        "strategies",
        "medium",
        "Start certification and passport generation jobs.",
    ),
    permission(
        permissions::STRATEGY_CONTROL,
        "strategies",
        "medium",
        "Execute strategy control actions and promotion decisions.",
    ),
    permission(
        permissions::OPTIMIZER_READ,
        "optimizer",
        "read_only",
        "Read optimizer runs, schedules, presets, and health.",
    ),
    permission(
        permissions::OPTIMIZER_RUN,
        "optimizer",
        "medium",
        "Start optimizer and exact verification jobs.",
    ),
    permission(
        permissions::OPTIMIZER_MANAGE,
        "optimizer",
        "medium",
        "Manage optimizer presets, schedules, and health policies.",
    ),
    permission(
        permissions::BOT_READ,
        "bots",
        "read_only",
        "Read bot state, orders, fills, logs, and risk snapshots.",
    ),
    permission(
        permissions::BOT_WRITE,
        "bots",
        "medium",
        "Create, update, and delete bot definitions.",
    ),
    permission(
        permissions::BOT_CONTROL,
        "bots",
        "high",
        "Start, stop, and operate bots or bot-managed orders.",
    ),
    permission(
        permissions::PAPER_TRADE_READ,
        "paper_trade",
        "read_only",
        "Read paper accounts, orders, fills, positions, and metrics.",
    ),
    permission(
        permissions::PAPER_TRADE_TRADE,
        "paper_trade",
        "high",
        "Submit, replace, cancel, and replay paper-trade execution events.",
    ),
    permission(
        permissions::PAPER_TRADE_MANAGE,
        "paper_trade",
        "high",
        "Manage paper account configuration, funding, and execution rules.",
    ),
    permission(
        permissions::MARKET_DATA_READ,
        "market_data",
        "read_only",
        "Read market symbols, OHLCV bars, ticks, and rendered charts.",
    ),
    permission(
        permissions::MARKET_DATA_WRITE,
        "market_data",
        "medium",
        "Ingest or mutate local market-data fixtures and replay streams.",
    ),
    permission(
        permissions::DELIVERY_READ,
        "delivery",
        "read_only",
        "Read delivery destinations, routes, retries, and outbound events.",
    ),
    permission(
        permissions::DELIVERY_MANAGE,
        "delivery",
        "medium",
        "Manage delivery destinations, routes, templates, and retry policy.",
    ),
    permission(
        permissions::DELIVERY_SEND,
        "delivery",
        "medium",
        "Send Telegram messages, signal cards, and outbound test events.",
    ),
    permission(
        permissions::NOTIFICATIONS_READ,
        "notifications",
        "read_only",
        "Read user notifications and notification counters.",
    ),
    permission(
        permissions::NOTIFICATIONS_MANAGE,
        "notifications",
        "low",
        "Update notification settings and read-state.",
    ),
    permission(
        permissions::TELEGRAM_READ,
        "telegram",
        "read_only",
        "Read Telegram setup, control sessions, inbound events, and templates.",
    ),
    permission(
        permissions::TELEGRAM_MANAGE,
        "telegram",
        "medium",
        "Manage Telegram bot settings, routes, templates, and setup flows.",
    ),
    permission(
        permissions::TELEGRAM_CONTROL,
        "telegram",
        "high",
        "Execute Telegram Control commands and inbound action routing.",
    ),
    permission(
        permissions::AI_USE,
        "ai",
        "medium",
        "Use AI chat, previews, and gateway-backed analysis.",
    ),
    permission(
        permissions::AI_MANAGE,
        "ai",
        "medium",
        "Manage AI settings, model preferences, and gateway policy.",
    ),
    permission(
        permissions::AI_USE_PROJECT_GATEWAY,
        "ai",
        "medium",
        "Use the workspace-funded OpenRouter gateway instead of a personal token.",
    ),
    permission(
        permissions::OPS_READ,
        "ops",
        "read_only",
        "Read Ops capabilities, jobs, and status records.",
    ),
    permission(
        permissions::OPS_EXECUTE,
        "ops",
        "high",
        "Execute Ops capabilities through API, UI, Telegram, webhook, or scheduler surfaces.",
    ),
    permission(
        permissions::OPS_CONFIRM,
        "ops",
        "high",
        "Approve confirmation-gated Ops executions.",
    ),
    permission(
        permissions::SANDBOX_USE,
        "sandbox",
        "medium",
        "Use sandboxed Python, web fetch, web search, and speech transcription helpers.",
    ),
    permission(
        permissions::SYSTEM_READ,
        "system",
        "read_only",
        "Read system health, readiness, metrics, and monitor snapshots.",
    ),
    permission(
        permissions::SYSTEM_MAINTAIN,
        "system",
        "high",
        "Run system maintenance, collector control, and privileged service operations.",
    ),
];

const OWNER_PERMISSIONS: &[&str] = &[
    permissions::WORKSPACE_READ,
    permissions::WORKSPACE_MANAGE,
    permissions::PROFILE_READ,
    permissions::PROFILE_UPDATE,
    permissions::USERS_READ,
    permissions::USERS_MANAGE,
    permissions::USERS_MANAGE_ROLES,
    permissions::USERS_AUDIT,
    permissions::STRATEGY_READ,
    permissions::STRATEGY_WRITE,
    permissions::STRATEGY_DELETE,
    permissions::STRATEGY_IMPORT,
    permissions::STRATEGY_COMPILE,
    permissions::STRATEGY_CERTIFY,
    permissions::STRATEGY_CONTROL,
    permissions::OPTIMIZER_READ,
    permissions::OPTIMIZER_RUN,
    permissions::OPTIMIZER_MANAGE,
    permissions::BOT_READ,
    permissions::BOT_WRITE,
    permissions::BOT_CONTROL,
    permissions::PAPER_TRADE_READ,
    permissions::PAPER_TRADE_TRADE,
    permissions::PAPER_TRADE_MANAGE,
    permissions::MARKET_DATA_READ,
    permissions::MARKET_DATA_WRITE,
    permissions::DELIVERY_READ,
    permissions::DELIVERY_MANAGE,
    permissions::DELIVERY_SEND,
    permissions::NOTIFICATIONS_READ,
    permissions::NOTIFICATIONS_MANAGE,
    permissions::TELEGRAM_READ,
    permissions::TELEGRAM_MANAGE,
    permissions::TELEGRAM_CONTROL,
    permissions::AI_USE,
    permissions::AI_MANAGE,
    permissions::AI_USE_PROJECT_GATEWAY,
    permissions::OPS_READ,
    permissions::OPS_EXECUTE,
    permissions::OPS_CONFIRM,
    permissions::SANDBOX_USE,
    permissions::SYSTEM_READ,
    permissions::SYSTEM_MAINTAIN,
];

const ADMIN_PERMISSIONS: &[&str] = &[
    permissions::WORKSPACE_READ,
    permissions::WORKSPACE_MANAGE,
    permissions::PROFILE_READ,
    permissions::PROFILE_UPDATE,
    permissions::USERS_READ,
    permissions::USERS_MANAGE,
    permissions::USERS_MANAGE_ROLES,
    permissions::USERS_AUDIT,
    permissions::STRATEGY_READ,
    permissions::STRATEGY_WRITE,
    permissions::STRATEGY_DELETE,
    permissions::STRATEGY_IMPORT,
    permissions::STRATEGY_COMPILE,
    permissions::STRATEGY_CERTIFY,
    permissions::STRATEGY_CONTROL,
    permissions::OPTIMIZER_READ,
    permissions::OPTIMIZER_RUN,
    permissions::OPTIMIZER_MANAGE,
    permissions::BOT_READ,
    permissions::BOT_WRITE,
    permissions::BOT_CONTROL,
    permissions::PAPER_TRADE_READ,
    permissions::PAPER_TRADE_TRADE,
    permissions::PAPER_TRADE_MANAGE,
    permissions::MARKET_DATA_READ,
    permissions::MARKET_DATA_WRITE,
    permissions::DELIVERY_READ,
    permissions::DELIVERY_MANAGE,
    permissions::DELIVERY_SEND,
    permissions::NOTIFICATIONS_READ,
    permissions::NOTIFICATIONS_MANAGE,
    permissions::TELEGRAM_READ,
    permissions::TELEGRAM_MANAGE,
    permissions::TELEGRAM_CONTROL,
    permissions::AI_USE,
    permissions::AI_MANAGE,
    permissions::AI_USE_PROJECT_GATEWAY,
    permissions::OPS_READ,
    permissions::OPS_EXECUTE,
    permissions::OPS_CONFIRM,
    permissions::SANDBOX_USE,
    permissions::SYSTEM_READ,
];

const RESEARCHER_PERMISSIONS: &[&str] = &[
    permissions::WORKSPACE_READ,
    permissions::PROFILE_READ,
    permissions::PROFILE_UPDATE,
    permissions::STRATEGY_READ,
    permissions::STRATEGY_WRITE,
    permissions::STRATEGY_IMPORT,
    permissions::STRATEGY_COMPILE,
    permissions::STRATEGY_CERTIFY,
    permissions::OPTIMIZER_READ,
    permissions::OPTIMIZER_RUN,
    permissions::OPTIMIZER_MANAGE,
    permissions::BOT_READ,
    permissions::PAPER_TRADE_READ,
    permissions::MARKET_DATA_READ,
    permissions::DELIVERY_READ,
    permissions::NOTIFICATIONS_READ,
    permissions::NOTIFICATIONS_MANAGE,
    permissions::TELEGRAM_READ,
    permissions::AI_USE,
    permissions::OPS_READ,
    permissions::OPS_EXECUTE,
    permissions::OPS_CONFIRM,
    permissions::SANDBOX_USE,
    permissions::SYSTEM_READ,
];

const OPERATOR_PERMISSIONS: &[&str] = &[
    permissions::WORKSPACE_READ,
    permissions::PROFILE_READ,
    permissions::PROFILE_UPDATE,
    permissions::STRATEGY_READ,
    permissions::STRATEGY_COMPILE,
    permissions::OPTIMIZER_READ,
    permissions::BOT_READ,
    permissions::BOT_CONTROL,
    permissions::PAPER_TRADE_READ,
    permissions::PAPER_TRADE_TRADE,
    permissions::MARKET_DATA_READ,
    permissions::DELIVERY_READ,
    permissions::DELIVERY_SEND,
    permissions::NOTIFICATIONS_READ,
    permissions::NOTIFICATIONS_MANAGE,
    permissions::TELEGRAM_READ,
    permissions::TELEGRAM_CONTROL,
    permissions::AI_USE,
    permissions::OPS_READ,
    permissions::OPS_EXECUTE,
    permissions::OPS_CONFIRM,
    permissions::SYSTEM_READ,
];

const VIEWER_PERMISSIONS: &[&str] = &[
    permissions::WORKSPACE_READ,
    permissions::PROFILE_READ,
    permissions::PROFILE_UPDATE,
    permissions::STRATEGY_READ,
    permissions::OPTIMIZER_READ,
    permissions::BOT_READ,
    permissions::PAPER_TRADE_READ,
    permissions::MARKET_DATA_READ,
    permissions::DELIVERY_READ,
    permissions::NOTIFICATIONS_READ,
    permissions::TELEGRAM_READ,
    permissions::OPS_READ,
    permissions::SYSTEM_READ,
];

const AUDITOR_PERMISSIONS: &[&str] = &[
    permissions::WORKSPACE_READ,
    permissions::PROFILE_READ,
    permissions::STRATEGY_READ,
    permissions::OPTIMIZER_READ,
    permissions::BOT_READ,
    permissions::PAPER_TRADE_READ,
    permissions::MARKET_DATA_READ,
    permissions::DELIVERY_READ,
    permissions::NOTIFICATIONS_READ,
    permissions::TELEGRAM_READ,
    permissions::OPS_READ,
    permissions::USERS_READ,
    permissions::USERS_AUDIT,
    permissions::SYSTEM_READ,
];

const INTEGRATION_AGENT_PERMISSIONS: &[&str] = &[
    permissions::WORKSPACE_READ,
    permissions::STRATEGY_READ,
    permissions::STRATEGY_COMPILE,
    permissions::OPTIMIZER_READ,
    permissions::BOT_READ,
    permissions::BOT_CONTROL,
    permissions::PAPER_TRADE_READ,
    permissions::MARKET_DATA_READ,
    permissions::DELIVERY_READ,
    permissions::DELIVERY_SEND,
    permissions::NOTIFICATIONS_READ,
    permissions::TELEGRAM_READ,
    permissions::TELEGRAM_CONTROL,
    permissions::AI_USE,
    permissions::OPS_READ,
    permissions::OPS_EXECUTE,
    permissions::OPS_CONFIRM,
    permissions::SANDBOX_USE,
];

pub const ROLE_CATALOG: &[RoleDefinition] = &[
    role(
        roles::WORKSPACE_OWNER,
        "Workspace owner",
        "Full owner access for a personal or organization workspace.",
        1000,
        OWNER_PERMISSIONS,
    ),
    role(
        roles::WORKSPACE_ADMIN,
        "Workspace admin",
        "Administrative access without low-level system maintenance.",
        900,
        ADMIN_PERMISSIONS,
    ),
    role(
        roles::RESEARCHER,
        "Researcher",
        "Build, import, compile, certify, and optimize strategies without bot operations.",
        700,
        RESEARCHER_PERMISSIONS,
    ),
    role(
        roles::OPERATOR,
        "Operator",
        "Run approved bots, paper trading, Telegram Control, and monitored operations.",
        600,
        OPERATOR_PERMISSIONS,
    ),
    role(
        roles::VIEWER,
        "Viewer",
        "Read-only access to workspace research, bots, and operational state.",
        300,
        VIEWER_PERMISSIONS,
    ),
    role(
        roles::AUDITOR,
        "Auditor",
        "Read-only access with user and security audit visibility.",
        350,
        AUDITOR_PERMISSIONS,
    ),
    role(
        roles::INTEGRATION_AGENT,
        "Integration agent",
        "Scoped automation access for Telegram, delivery, Ops, and external integrations.",
        500,
        INTEGRATION_AGENT_PERMISSIONS,
    ),
];

pub fn permission_exists(permission: &str) -> bool {
    PERMISSION_CATALOG
        .iter()
        .any(|definition| definition.id == permission)
}

pub fn role_exists(role_name: &str) -> bool {
    ROLE_CATALOG
        .iter()
        .any(|definition| definition.name == role_name)
}

pub fn role_permissions(role_name: &str) -> Option<&'static [&'static str]> {
    ROLE_CATALOG
        .iter()
        .find(|definition| definition.name == role_name)
        .map(|definition| definition.permissions)
}

pub fn is_admin_access(roles: &[String], permissions: &[String]) -> bool {
    roles
        .iter()
        .any(|role| role == roles::WORKSPACE_OWNER || role == roles::WORKSPACE_ADMIN)
        || permissions
            .iter()
            .any(|permission| permission == permissions::USERS_MANAGE_ROLES)
}

const fn permission(
    id: &'static str,
    category: &'static str,
    risk_level: &'static str,
    description: &'static str,
) -> PermissionDefinition {
    PermissionDefinition {
        id,
        category,
        risk_level,
        description,
    }
}

const fn role(
    name: &'static str,
    display_name: &'static str,
    description: &'static str,
    rank: i32,
    permissions: &'static [&'static str],
) -> RoleDefinition {
    RoleDefinition {
        name,
        display_name,
        description,
        rank,
        permissions,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn role_permissions_are_known() {
        for role in ROLE_CATALOG {
            let mut seen = HashSet::new();
            for permission in role.permissions {
                assert!(
                    permission_exists(permission),
                    "role '{}' references unknown permission '{}'",
                    role.name,
                    permission
                );
                assert!(
                    seen.insert(*permission),
                    "role '{}' repeats permission '{}'",
                    role.name,
                    permission
                );
            }
        }
    }

    #[test]
    fn owner_role_contains_entire_permission_catalog() {
        let owner_permissions = role_permissions(roles::WORKSPACE_OWNER).expect("owner role");
        let owner_permissions = owner_permissions.iter().copied().collect::<HashSet<_>>();
        for permission in PERMISSION_CATALOG {
            assert!(
                owner_permissions.contains(permission.id),
                "owner role is missing '{}'",
                permission.id
            );
        }
    }
}
