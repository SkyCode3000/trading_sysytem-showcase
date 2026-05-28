use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum OpsCapabilityKind {
    Command,
    Query,
    Delivery,
    Workflow,
}

impl OpsCapabilityKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Command => "command",
            Self::Query => "query",
            Self::Delivery => "delivery",
            Self::Workflow => "workflow",
        }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum OpsSurface {
    Api,
    Ui,
    Telegram,
    Webhook,
    Scheduler,
}

impl OpsSurface {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Api => "api",
            Self::Ui => "ui",
            Self::Telegram => "telegram",
            Self::Webhook => "webhook",
            Self::Scheduler => "scheduler",
        }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum OpsRiskLevel {
    ReadOnly,
    Low,
    Medium,
    High,
}

impl OpsRiskLevel {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::ReadOnly => "read_only",
            Self::Low => "low",
            Self::Medium => "medium",
            Self::High => "high",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct OpsCapability {
    pub id: &'static str,
    pub title: &'static str,
    pub description: &'static str,
    pub kind: OpsCapabilityKind,
    pub surfaces: Vec<OpsSurface>,
    pub risk: OpsRiskLevel,
    pub owner_only: bool,
    pub requires_confirmation: bool,
    pub audit_required: bool,
    pub async_execution: bool,
    pub implemented: bool,
}

pub fn capability_catalog() -> Vec<OpsCapability> {
    vec![
        query(
            "strategy.status",
            "Strategy status",
            "Read compile, certification, health, optimizer, and linked bot state for one strategy.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "strategy.audit",
            "Strategy audit",
            "Read a compact AI-safe strategy review across compile, passport, health, optimizer, and bots.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "strategy.backtest_summary",
            "Strategy backtest summary",
            "Read the latest stored market-fit/backtest-like metrics for a strategy without starting a new run.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "strategy.list",
            "Strategy list",
            "Read the user's saved strategies with compact identifiers for follow-up status commands.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "scan.status",
            "Scan status",
            "Read the latest optimizer/certification scan state for one strategy without starting work.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "workspace.stats",
            "Workspace stats",
            "Read compact operational counts for the current workspace user.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "ops.jobs",
            "Ops jobs",
            "Read recent Ops executions as the current MVP job/status history.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "ops.job_status",
            "Ops job status",
            "Read one Ops execution by id with sanitized payload and result preview.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "telegram.help",
            "Telegram help",
            "Read Telegram Control command help through Ops audit.",
            vec![OpsSurface::Telegram],
            true,
        ),
        query(
            "telegram.session",
            "Telegram session",
            "Read sanitized Telegram chat/session diagnostics through Ops audit.",
            vec![OpsSurface::Telegram],
            true,
        ),
        query(
            "bot.list",
            "Bot list",
            "Read the user's bots, runtime modes, latest stats, and operational state.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "bot.status",
            "Bot status",
            "Read one bot's operational state, linked strategy, latest run, and stats.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "portfolio.risk_summary",
            "Portfolio risk summary",
            "Read bot positions, PnL, exposure, and risk flags across the user's trading cockpit.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "delivery.latest_events",
            "Delivery latest events",
            "Read recent outbound delivery attempts across Telegram and future providers.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "market.price",
            "Market price",
            "Read current spot market price, bid/ask, 24h change, volume, and spread for one symbol.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "market.quote",
            "Market quote",
            "Read bid, ask, midpoint, and spread for one spot market symbol.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "market.ticker_24h",
            "Market 24h ticker",
            "Read 24h open, high, low, last, change, quote volume, and volatility for one symbol.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "market.symbol_search",
            "Market symbol search",
            "Search available market symbols and normalize user input before price/chart requests.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "market.candles",
            "Market candles",
            "Read compact OHLCV bars for one spot market symbol/timeframe from the market data provider.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "chart.render_symbol",
            "Render symbol chart",
            "Prepare a deterministic chart payload for one symbol/timeframe using real OHLCV data.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "news.latest",
            "Latest market news digest",
            "Return a source-backed market digest with explicit freshness metadata for one symbol.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "research.market_digest",
            "Market research digest",
            "Summarize current market drivers from fresh market data with compact sources and staleness policy.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        query(
            "system.ai_usage",
            "AI usage",
            "Read AI token usage, latency, and success/failure counts for cost and performance analysis.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            true,
        ),
        command(
            "strategy.compile",
            "Compile strategy",
            "Queue a saved strategy compile job and report progress through events.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            OpsRiskLevel::Low,
            true,
            true,
            true,
        ),
        command(
            "optimizer.run",
            "Run optimizer",
            "Queue an optimizer run from an approved preset, schedule, or strategy control context.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            OpsRiskLevel::Medium,
            true,
            true,
            true,
        ),
        command(
            "optimizer.verify_exact",
            "Verify exact",
            "Queue a narrow exact verification run before promotion or bot control.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            OpsRiskLevel::Medium,
            true,
            true,
            true,
        ),
        command(
            "bot.start",
            "Start bot",
            "Start an existing paper bot with owner audit.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            OpsRiskLevel::Low,
            true,
            false,
            true,
        ),
        command(
            "bot.stop",
            "Stop bot",
            "Stop a running paper bot with owner audit.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            OpsRiskLevel::Low,
            true,
            false,
            true,
        ),
        delivery(
            "telegram.send_message",
            "Telegram send message",
            "Deliver a prepared operational message through a configured Telegram bot.",
            vec![OpsSurface::Telegram],
            false,
        ),
        delivery(
            "webhook.deliver",
            "Webhook deliver",
            "Deliver a prepared event payload to a configured webhook destination.",
            vec![OpsSurface::Webhook],
            false,
        ),
        workflow(
            "telegram.setup_wizard",
            "Telegram setup wizard",
            "Validate token, destination, permissions, and a test delivery for a Telegram route.",
            vec![OpsSurface::Api, OpsSurface::Ui, OpsSurface::Telegram],
            false,
        ),
        workflow(
            "signal.shadow_room",
            "Shadow signal room",
            "Publish paper/forward-only signal history to a dedicated Telegram room.",
            vec![OpsSurface::Ui, OpsSurface::Telegram, OpsSurface::Scheduler],
            false,
        ),
    ]
}

fn query(
    id: &'static str,
    title: &'static str,
    description: &'static str,
    surfaces: Vec<OpsSurface>,
    implemented: bool,
) -> OpsCapability {
    OpsCapability {
        id,
        title,
        description,
        kind: OpsCapabilityKind::Query,
        surfaces,
        risk: OpsRiskLevel::ReadOnly,
        owner_only: true,
        requires_confirmation: false,
        audit_required: true,
        async_execution: false,
        implemented,
    }
}

fn command(
    id: &'static str,
    title: &'static str,
    description: &'static str,
    surfaces: Vec<OpsSurface>,
    risk: OpsRiskLevel,
    owner_only: bool,
    requires_confirmation: bool,
    implemented: bool,
) -> OpsCapability {
    OpsCapability {
        id,
        title,
        description,
        kind: OpsCapabilityKind::Command,
        surfaces,
        risk,
        owner_only,
        requires_confirmation,
        audit_required: true,
        async_execution: true,
        implemented,
    }
}

fn delivery(
    id: &'static str,
    title: &'static str,
    description: &'static str,
    surfaces: Vec<OpsSurface>,
    implemented: bool,
) -> OpsCapability {
    OpsCapability {
        id,
        title,
        description,
        kind: OpsCapabilityKind::Delivery,
        surfaces,
        risk: OpsRiskLevel::Low,
        owner_only: true,
        requires_confirmation: false,
        audit_required: true,
        async_execution: true,
        implemented,
    }
}

fn workflow(
    id: &'static str,
    title: &'static str,
    description: &'static str,
    surfaces: Vec<OpsSurface>,
    implemented: bool,
) -> OpsCapability {
    OpsCapability {
        id,
        title,
        description,
        kind: OpsCapabilityKind::Workflow,
        surfaces,
        risk: OpsRiskLevel::Medium,
        owner_only: true,
        requires_confirmation: true,
        audit_required: true,
        async_execution: true,
        implemented,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn capability_ids_are_unique() {
        let mut ids = HashSet::new();
        for capability in capability_catalog() {
            assert!(
                ids.insert(capability.id),
                "duplicate ops capability id: {}",
                capability.id
            );
        }
    }
}
