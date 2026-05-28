use chrono::Utc;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::bot_repo::{BotRecord, BotRepository, BotRunRecord};
use crate::state::AppState;

use super::executors::load_bot_strategy_name;
use super::helpers::{bot_json, optional_param};

const DEFAULT_PORTFOLIO_LIMIT: i64 = 100;
const MAX_PORTFOLIO_LIMIT: i64 = 250;
const EPSILON_POSITION: f64 = 1e-12;

pub(super) async fn execute_portfolio_risk_summary(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let limit = params
        .get("limit")
        .and_then(Value::as_i64)
        .unwrap_or(DEFAULT_PORTFOLIO_LIMIT)
        .clamp(1, MAX_PORTFOLIO_LIMIT) as usize;
    let status_filter = optional_param(params, "status").map(|value| value.to_ascii_lowercase());
    let symbol_filter = optional_param(params, "symbol").map(|value| value.to_ascii_uppercase());
    let mode_filter = optional_param(params, "mode").map(|value| value.to_ascii_lowercase());

    let repo = BotRepository::new(state.db().pool().clone());
    let mut bots = repo
        .list_owned(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if let Some(status) = status_filter.as_deref() {
        bots.retain(|bot| bot.status.eq_ignore_ascii_case(status));
    }
    if let Some(symbol) = symbol_filter.as_deref() {
        bots.retain(|bot| bot.symbol.eq_ignore_ascii_case(symbol));
    }
    if let Some(mode) = mode_filter.as_deref() {
        bots.retain(|bot| bot.mode.eq_ignore_ascii_case(mode));
    }
    bots.truncate(limit);

    let mut snapshots = Vec::with_capacity(bots.len());
    for bot in bots {
        let strategy_name = load_bot_strategy_name(state, user_id, &bot).await?;
        let latest_run = repo
            .latest_run(bot.id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
        let first_run_started_at = repo
            .first_run_started_at(bot.id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
        let bot_value = bot_json(
            bot.clone(),
            latest_run.clone(),
            first_run_started_at,
            strategy_name.clone(),
        );
        snapshots.push(BotRiskSnapshot::from_bot(
            &bot,
            latest_run.as_ref(),
            strategy_name,
            bot_value,
        ));
    }

    let summary = PortfolioRiskSummary::from_snapshots(&snapshots);
    let positions = snapshots
        .iter()
        .filter(|snapshot| snapshot.has_open_position())
        .map(BotRiskSnapshot::position_json)
        .collect::<Vec<_>>();
    let bots = snapshots
        .iter()
        .map(BotRiskSnapshot::bot_summary_json)
        .collect::<Vec<_>>();
    let risk_checks = risk_checks(&summary, &snapshots);
    let cards = portfolio_cards(&summary, &positions);
    let tables = portfolio_tables(&positions, &bots);
    let web_cards = cards.clone();
    let web_tables = tables.clone();
    let summary_value = summary.to_json();

    Ok(json!({
        "summary": summary_value,
        "positions": positions,
        "bots": bots,
        "risk_checks": risk_checks,
        "cards": cards,
        "tables": tables,
        "web": {
            "cards": web_cards,
            "tables": web_tables
        },
        "telegram_summary": compact_portfolio_summary(&summary),
        "generated_at": Utc::now().to_rfc3339(),
        "source": "bot.latest_run.stats",
        "filters": {
            "limit": limit,
            "status": status_filter,
            "symbol": symbol_filter,
            "mode": mode_filter
        },
        "limitations": [
            "Risk is derived from stored bot runtime stats, not from live exchange account balances.",
            "Exposure uses last_price when present, otherwise position_avg_price."
        ]
    }))
}

#[derive(Debug, Clone)]
struct BotRiskSnapshot {
    bot: Value,
    id: String,
    strategy_name: Option<String>,
    status: String,
    symbol: String,
    timeframe: String,
    mode: String,
    run_status: Option<String>,
    position_qty: f64,
    position_avg_price: Option<f64>,
    last_price: Option<f64>,
    realized_pnl: f64,
    unrealized_pnl: f64,
    net_pnl: f64,
    fees_paid: f64,
    orders: i64,
    trades: i64,
    risk_level: &'static str,
    risk_flags: Vec<String>,
    updated_at: i64,
}

impl BotRiskSnapshot {
    fn from_bot(
        bot: &BotRecord,
        latest_run: Option<&BotRunRecord>,
        strategy_name: Option<String>,
        bot_value: Value,
    ) -> Self {
        let stats = latest_run.map(|run| &run.stats);
        let position_qty = number(stats, "position_qty").unwrap_or_default();
        let position_avg_price = positive_number(stats, "position_avg_price");
        let last_price = positive_number(stats, "last_price");
        let realized_pnl = number(stats, "realized_pnl").unwrap_or_default();
        let unrealized_pnl = number(stats, "unrealized_pnl").unwrap_or_default();
        let fees_paid = number(stats, "fees_paid").unwrap_or_default();
        let net_pnl = number(stats, "net_pnl").unwrap_or(realized_pnl + unrealized_pnl - fees_paid);
        let orders = integer(stats, "orders").unwrap_or_default();
        let trades = integer(stats, "trades").unwrap_or_default();
        let run_status = latest_run.map(|run| run.status.clone());
        let (risk_level, risk_flags) =
            bot_risk_level_and_flags(bot, latest_run, position_qty, unrealized_pnl, net_pnl);

        Self {
            bot: bot_value,
            id: bot.id.to_string(),
            strategy_name,
            status: bot.status.clone(),
            symbol: bot.symbol.clone(),
            timeframe: bot.timeframe.clone(),
            mode: bot.mode.clone(),
            run_status,
            position_qty,
            position_avg_price,
            last_price,
            realized_pnl,
            unrealized_pnl,
            net_pnl,
            fees_paid,
            orders,
            trades,
            risk_level,
            risk_flags,
            updated_at: bot.updated_at.timestamp_millis(),
        }
    }

    fn has_open_position(&self) -> bool {
        self.position_qty.abs() > EPSILON_POSITION
    }

    fn position_side(&self) -> &'static str {
        position_side(self.position_qty)
    }

    fn exposure_notional(&self) -> Option<f64> {
        let price = self.last_price.or(self.position_avg_price)?;
        (price > 0.0 && self.has_open_position()).then_some(self.position_qty.abs() * price)
    }

    fn position_json(&self) -> Value {
        json!({
            "bot_id": self.id,
            "strategy_name": self.strategy_name,
            "status": self.status,
            "symbol": self.symbol,
            "timeframe": self.timeframe,
            "mode": self.mode,
            "side": self.position_side(),
            "position_qty": self.position_qty,
            "position_avg_price": self.position_avg_price,
            "last_price": self.last_price,
            "exposure_notional": self.exposure_notional(),
            "realized_pnl": self.realized_pnl,
            "unrealized_pnl": self.unrealized_pnl,
            "net_pnl": self.net_pnl,
            "fees_paid": self.fees_paid,
            "orders": self.orders,
            "trades": self.trades,
            "risk_level": self.risk_level,
            "risk_flags": self.risk_flags,
            "updated_at": self.updated_at,
        })
    }

    fn bot_summary_json(&self) -> Value {
        json!({
            "bot": self.bot,
            "bot_id": self.id,
            "strategy_name": self.strategy_name,
            "status": self.status,
            "run_status": self.run_status,
            "symbol": self.symbol,
            "timeframe": self.timeframe,
            "mode": self.mode,
            "position_side": self.position_side(),
            "position_qty": self.position_qty,
            "exposure_notional": self.exposure_notional(),
            "net_pnl": self.net_pnl,
            "unrealized_pnl": self.unrealized_pnl,
            "risk_level": self.risk_level,
            "risk_flags": self.risk_flags,
            "updated_at": self.updated_at,
        })
    }
}

#[derive(Debug, Clone, Default)]
struct PortfolioRiskSummary {
    bots_total: usize,
    bots_running: usize,
    bots_error: usize,
    positions_open: usize,
    total_exposure_notional: f64,
    total_realized_pnl: f64,
    total_unrealized_pnl: f64,
    total_net_pnl: f64,
    total_fees_paid: f64,
    losing_positions: usize,
    high_risk_bots: usize,
    medium_risk_bots: usize,
    risk_score: f64,
    risk_level: &'static str,
}

impl PortfolioRiskSummary {
    fn from_snapshots(snapshots: &[BotRiskSnapshot]) -> Self {
        let mut summary = Self {
            bots_total: snapshots.len(),
            ..Self::default()
        };
        for snapshot in snapshots {
            if matches!(
                snapshot.status.to_ascii_lowercase().as_str(),
                "running" | "starting"
            ) {
                summary.bots_running += 1;
            }
            if matches!(
                snapshot.status.to_ascii_lowercase().as_str(),
                "error" | "failed"
            ) {
                summary.bots_error += 1;
            }
            if snapshot.has_open_position() {
                summary.positions_open += 1;
                summary.total_exposure_notional += snapshot.exposure_notional().unwrap_or_default();
                if snapshot.unrealized_pnl < 0.0 || snapshot.net_pnl < 0.0 {
                    summary.losing_positions += 1;
                }
            }
            summary.total_realized_pnl += snapshot.realized_pnl;
            summary.total_unrealized_pnl += snapshot.unrealized_pnl;
            summary.total_net_pnl += snapshot.net_pnl;
            summary.total_fees_paid += snapshot.fees_paid;
            match snapshot.risk_level {
                "high" => summary.high_risk_bots += 1,
                "medium" => summary.medium_risk_bots += 1,
                _ => {}
            }
        }
        summary.risk_score = portfolio_risk_score(&summary);
        summary.risk_level = risk_level_from_score(summary.risk_score);
        summary
    }

    fn to_json(&self) -> Value {
        json!({
            "risk_level": self.risk_level,
            "risk_score": self.risk_score,
            "bots_total": self.bots_total,
            "bots_running": self.bots_running,
            "bots_error": self.bots_error,
            "positions_open": self.positions_open,
            "total_exposure_notional": self.total_exposure_notional,
            "total_realized_pnl": self.total_realized_pnl,
            "total_unrealized_pnl": self.total_unrealized_pnl,
            "total_net_pnl": self.total_net_pnl,
            "total_fees_paid": self.total_fees_paid,
            "losing_positions": self.losing_positions,
            "high_risk_bots": self.high_risk_bots,
            "medium_risk_bots": self.medium_risk_bots,
        })
    }
}

fn bot_risk_level_and_flags(
    bot: &BotRecord,
    latest_run: Option<&BotRunRecord>,
    position_qty: f64,
    unrealized_pnl: f64,
    net_pnl: f64,
) -> (&'static str, Vec<String>) {
    let mut flags = Vec::new();
    let status = bot.status.to_ascii_lowercase();
    if matches!(status.as_str(), "error" | "failed") {
        flags.push("bot_error".to_string());
    }
    if latest_run.is_none() {
        flags.push("no_runtime_stats".to_string());
    }
    if position_qty.abs() > EPSILON_POSITION {
        flags.push("open_position".to_string());
    }
    if unrealized_pnl < 0.0 {
        flags.push("negative_unrealized_pnl".to_string());
    }
    if net_pnl < 0.0 {
        flags.push("negative_net_pnl".to_string());
    }
    let run_status = latest_run
        .map(|run| run.status.to_ascii_lowercase())
        .unwrap_or_default();
    if matches!(status.as_str(), "running" | "starting") && latest_run.is_none() {
        flags.push("running_without_run".to_string());
    }
    if matches!(status.as_str(), "running" | "starting")
        && matches!(run_status.as_str(), "failed" | "error" | "stopped")
    {
        flags.push("runtime_status_mismatch".to_string());
    }

    let level = if flags
        .iter()
        .any(|flag| matches!(flag.as_str(), "bot_error" | "runtime_status_mismatch"))
    {
        "high"
    } else if flags.iter().any(|flag| {
        matches!(
            flag.as_str(),
            "open_position"
                | "negative_unrealized_pnl"
                | "negative_net_pnl"
                | "running_without_run"
        )
    }) {
        "medium"
    } else {
        "low"
    };
    (level, flags)
}

fn portfolio_risk_score(summary: &PortfolioRiskSummary) -> f64 {
    if summary.bots_total == 0 {
        return 0.0;
    }
    let bot_count = summary.bots_total as f64;
    let position_pressure = (summary.positions_open as f64 / bot_count).min(1.0) * 0.25;
    let losing_pressure = if summary.positions_open > 0 {
        (summary.losing_positions as f64 / summary.positions_open as f64).min(1.0) * 0.25
    } else {
        0.0
    };
    let error_pressure = (summary.bots_error as f64 / bot_count).min(1.0) * 0.35;
    let high_risk_pressure = (summary.high_risk_bots as f64 / bot_count).min(1.0) * 0.25;
    let negative_pnl_pressure = if summary.total_net_pnl < 0.0 {
        0.10
    } else {
        0.0
    };
    (position_pressure
        + losing_pressure
        + error_pressure
        + high_risk_pressure
        + negative_pnl_pressure)
        .min(1.0)
}

fn risk_level_from_score(score: f64) -> &'static str {
    if score >= 0.66 {
        "high"
    } else if score >= 0.30 {
        "medium"
    } else {
        "low"
    }
}

fn risk_checks(summary: &PortfolioRiskSummary, snapshots: &[BotRiskSnapshot]) -> Vec<Value> {
    vec![
        json!({
            "id": "bot_runtime",
            "status": if summary.bots_error == 0 { "ok" } else { "warn" },
            "detail": format!("{} of {} bots are in error/failed state.", summary.bots_error, summary.bots_total)
        }),
        json!({
            "id": "open_positions",
            "status": if summary.positions_open == 0 { "ok" } else { "info" },
            "detail": format!("{} open positions across {} bots.", summary.positions_open, summary.bots_total)
        }),
        json!({
            "id": "pnl",
            "status": if summary.total_net_pnl >= 0.0 { "ok" } else { "warn" },
            "detail": format!(
                "Net PnL {}, unrealized {}.",
                format_signed_metric(summary.total_net_pnl),
                format_signed_metric(summary.total_unrealized_pnl)
            )
        }),
        json!({
            "id": "stats_coverage",
            "status": if snapshots.iter().all(|snapshot| !snapshot.risk_flags.iter().any(|flag| flag == "no_runtime_stats")) { "ok" } else { "info" },
            "detail": format!(
                "{} bots have no stored runtime stats yet.",
                snapshots.iter().filter(|snapshot| snapshot.risk_flags.iter().any(|flag| flag == "no_runtime_stats")).count()
            )
        }),
    ]
}

fn portfolio_cards(summary: &PortfolioRiskSummary, positions: &[Value]) -> Vec<Value> {
    vec![
        json!({
            "type": "portfolio_risk_summary",
            "title": "Portfolio risk",
            "risk_level": summary.risk_level,
            "risk_score": summary.risk_score,
            "metrics": [
                metric_card_value("Net PnL", summary.total_net_pnl, true),
                metric_card_value("Unrealized", summary.total_unrealized_pnl, true),
                metric_card_value("Exposure", summary.total_exposure_notional, false),
                json!({"label": "Open positions", "value": summary.positions_open, "display": summary.positions_open.to_string()}),
                json!({"label": "Running bots", "value": summary.bots_running, "display": format!("{}/{}", summary.bots_running, summary.bots_total)})
            ]
        }),
        json!({
            "type": "portfolio_positions_table",
            "title": "Open positions",
            "columns": position_columns(),
            "rows": positions.iter().take(25).map(position_table_row).collect::<Vec<_>>(),
            "total_rows": positions.len()
        }),
    ]
}

fn portfolio_tables(positions: &[Value], bots: &[Value]) -> Vec<Value> {
    vec![
        json!({
            "type": "table",
            "id": "portfolio_positions",
            "title": "Open positions",
            "columns": position_columns(),
            "rows": positions.iter().map(position_table_row).collect::<Vec<_>>()
        }),
        json!({
            "type": "table",
            "id": "bot_risk",
            "title": "Bot risk",
            "columns": [
                {"key": "market", "label": "Market"},
                {"key": "status", "label": "Status"},
                {"key": "net_pnl", "label": "Net PnL"},
                {"key": "position", "label": "Position"},
                {"key": "risk", "label": "Risk"}
            ],
            "rows": bots.iter().map(bot_table_row).collect::<Vec<_>>()
        }),
    ]
}

fn position_columns() -> Vec<Value> {
    vec![
        json!({"key": "market", "label": "Market"}),
        json!({"key": "side", "label": "Side"}),
        json!({"key": "qty", "label": "Qty"}),
        json!({"key": "notional", "label": "Notional"}),
        json!({"key": "net_pnl", "label": "Net PnL"}),
        json!({"key": "unrealized_pnl", "label": "Unrealized"}),
        json!({"key": "risk", "label": "Risk"}),
    ]
}

fn position_table_row(position: &Value) -> Value {
    let symbol = position
        .get("symbol")
        .and_then(Value::as_str)
        .unwrap_or("-");
    let timeframe = position
        .get("timeframe")
        .and_then(Value::as_str)
        .unwrap_or("-");
    json!({
        "market": format!("{symbol} / {timeframe}"),
        "side": position.get("side").and_then(Value::as_str).unwrap_or("-"),
        "qty": position.get("position_qty").and_then(Value::as_f64).map(format_metric).unwrap_or_else(|| "-".to_string()),
        "notional": position.get("exposure_notional").and_then(Value::as_f64).map(format_metric).unwrap_or_else(|| "-".to_string()),
        "net_pnl": position.get("net_pnl").and_then(Value::as_f64).map(format_signed_metric).unwrap_or_else(|| "-".to_string()),
        "unrealized_pnl": position.get("unrealized_pnl").and_then(Value::as_f64).map(format_signed_metric).unwrap_or_else(|| "-".to_string()),
        "risk": position.get("risk_level").and_then(Value::as_str).unwrap_or("unknown"),
    })
}

fn bot_table_row(bot: &Value) -> Value {
    let symbol = bot.get("symbol").and_then(Value::as_str).unwrap_or("-");
    let timeframe = bot.get("timeframe").and_then(Value::as_str).unwrap_or("-");
    let position_qty = bot
        .get("position_qty")
        .and_then(Value::as_f64)
        .unwrap_or_default();
    json!({
        "market": format!("{symbol} / {timeframe}"),
        "status": bot.get("status").and_then(Value::as_str).unwrap_or("unknown"),
        "net_pnl": bot.get("net_pnl").and_then(Value::as_f64).map(format_signed_metric).unwrap_or_else(|| "-".to_string()),
        "position": format!("{} {}", position_side(position_qty), format_metric(position_qty.abs())),
        "risk": bot.get("risk_level").and_then(Value::as_str).unwrap_or("unknown"),
    })
}

fn metric_card_value(label: &str, value: f64, signed: bool) -> Value {
    json!({
        "label": label,
        "value": value,
        "display": if signed { format_signed_metric(value) } else { format_metric(value) }
    })
}

fn compact_portfolio_summary(summary: &PortfolioRiskSummary) -> String {
    format!(
        "Portfolio risk: {} ({:.0}%). Bots running {}/{}. Open positions {}. Net PnL {}, unrealized {}, exposure {}.",
        summary.risk_level,
        summary.risk_score * 100.0,
        summary.bots_running,
        summary.bots_total,
        summary.positions_open,
        format_signed_metric(summary.total_net_pnl),
        format_signed_metric(summary.total_unrealized_pnl),
        format_metric(summary.total_exposure_notional)
    )
}

fn position_side(qty: f64) -> &'static str {
    if qty > EPSILON_POSITION {
        "long"
    } else if qty < -EPSILON_POSITION {
        "short"
    } else {
        "flat"
    }
}

fn number(stats: Option<&Value>, key: &str) -> Option<f64> {
    stats
        .and_then(|value| value.get(key))
        .and_then(Value::as_f64)
        .filter(|value| value.is_finite())
}

fn positive_number(stats: Option<&Value>, key: &str) -> Option<f64> {
    number(stats, key).filter(|value| *value > 0.0)
}

fn integer(stats: Option<&Value>, key: &str) -> Option<i64> {
    stats.and_then(|value| value.get(key)).and_then(|value| {
        value
            .as_i64()
            .or_else(|| value.as_u64().and_then(|value| i64::try_from(value).ok()))
    })
}

fn format_signed_metric(value: f64) -> String {
    if value > 0.0 {
        format!("+{}", format_metric(value))
    } else {
        format_metric(value)
    }
}

fn format_metric(value: f64) -> String {
    if !value.is_finite() {
        return "-".to_string();
    }
    let abs = value.abs();
    let precision = if abs >= 100.0 {
        2
    } else if abs >= 1.0 {
        4
    } else {
        6
    };
    let mut rendered = format!("{value:.precision$}");
    while rendered.contains('.') && rendered.ends_with('0') {
        rendered.pop();
    }
    if rendered.ends_with('.') {
        rendered.pop();
    }
    rendered
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot(
        status: &str,
        qty: f64,
        net_pnl: f64,
        unrealized_pnl: f64,
        risk_level: &'static str,
    ) -> BotRiskSnapshot {
        BotRiskSnapshot {
            bot: json!({}),
            id: "bot-1".to_string(),
            strategy_name: Some("Strategy".to_string()),
            status: status.to_string(),
            symbol: "SOLUSDT".to_string(),
            timeframe: "15m".to_string(),
            mode: "paper".to_string(),
            run_status: Some("running".to_string()),
            position_qty: qty,
            position_avg_price: Some(100.0),
            last_price: Some(110.0),
            realized_pnl: 0.0,
            unrealized_pnl,
            net_pnl,
            fees_paid: 0.0,
            orders: 1,
            trades: 1,
            risk_level,
            risk_flags: Vec::new(),
            updated_at: 0,
        }
    }

    #[test]
    fn position_side_tracks_direction() {
        assert_eq!(position_side(0.5), "long");
        assert_eq!(position_side(-0.5), "short");
        assert_eq!(position_side(0.0), "flat");
    }

    #[test]
    fn portfolio_summary_scores_open_losing_positions() {
        let snapshots = vec![
            snapshot("running", 1.0, -12.0, -10.0, "medium"),
            snapshot("stopped", 0.0, 5.0, 0.0, "low"),
        ];

        let summary = PortfolioRiskSummary::from_snapshots(&snapshots);

        assert_eq!(summary.bots_total, 2);
        assert_eq!(summary.bots_running, 1);
        assert_eq!(summary.positions_open, 1);
        assert_eq!(summary.losing_positions, 1);
        assert_eq!(summary.total_net_pnl, -7.0);
        assert_eq!(summary.risk_level, "medium");
    }
}
