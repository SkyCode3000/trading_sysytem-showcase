use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::handlers::load_strategy_control_snapshot;
use crate::state::AppState;

use super::helpers::{compact_passport_json, required_string_param};

pub(super) async fn execute_strategy_audit(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let snapshot = load_strategy_snapshot_value(state, user_id, params).await?;
    let script = snapshot.get("script").cloned().unwrap_or(Value::Null);
    let compile = snapshot.get("compile").cloned().unwrap_or(Value::Null);
    let passport = snapshot
        .get("passport")
        .map(compact_passport_json)
        .unwrap_or(Value::Null);
    let health = snapshot
        .get("latest_health")
        .cloned()
        .unwrap_or(Value::Null);
    let optimizer = snapshot
        .get("latest_optimizer_run")
        .cloned()
        .unwrap_or(Value::Null);
    let decision = snapshot.get("decision").cloned().unwrap_or(Value::Null);
    let radar = snapshot
        .get("opportunity_radar")
        .cloned()
        .unwrap_or(Value::Null);
    let bots = snapshot
        .get("bots")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    let checks = vec![
        strategy_audit_check(
            "compile",
            compile_status(&compile),
            compile
                .get("message")
                .and_then(Value::as_str)
                .or_else(|| compile.get("error").and_then(Value::as_str))
                .unwrap_or("Compile state is recorded."),
            None,
        ),
        strategy_audit_check(
            "passport",
            passport_status(&passport),
            passport
                .get("reason")
                .and_then(Value::as_str)
                .unwrap_or("Passport readiness is available."),
            passport.get("trust_score").and_then(Value::as_f64),
        ),
        strategy_audit_check(
            "health",
            health_status(&health),
            health
                .get("reasons")
                .and_then(Value::as_array)
                .and_then(|items| items.first())
                .and_then(Value::as_str)
                .unwrap_or("Latest health snapshot is available."),
            health.get("health_score").and_then(Value::as_f64),
        ),
        strategy_audit_check(
            "optimizer",
            optimizer_status(&optimizer),
            optimizer
                .get("status")
                .and_then(Value::as_str)
                .unwrap_or("No optimizer run is stored yet."),
            optimizer.get("progress").and_then(Value::as_f64),
        ),
        strategy_audit_check(
            "bots",
            if bots.is_empty() { "info" } else { "ok" },
            if bots.is_empty() {
                "No linked bots are attached."
            } else {
                "Linked bots are attached."
            },
            Some(bots.len() as f64),
        ),
    ];

    Ok(json!({
        "script": script,
        "summary": strategy_audit_summary(&snapshot),
        "checks": checks,
        "decision": decision,
        "passport": passport,
        "latest_health": health,
        "latest_optimizer_run": optimizer,
        "opportunity_radar": radar,
        "bots": bots,
        "source": "strategy_control_snapshot",
        "available_actions": [
            "strategy.status",
            "strategy.backtest_summary",
            "scan.status",
            "optimizer.run",
            "optimizer.verify_exact"
        ],
        "updated_at": snapshot.get("updated_at").cloned().unwrap_or(Value::Null),
    }))
}

pub(super) async fn execute_strategy_backtest_summary(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let snapshot = load_strategy_snapshot_value(state, user_id, params).await?;
    let best = snapshot.pointer("/opportunity_radar/best_opportunity");
    let metrics = best
        .map(|best| {
            json!({
                "symbol": best.get("symbol").cloned().unwrap_or(Value::Null),
                "timeframe": best.get("timeframe").cloned().unwrap_or(Value::Null),
                "score": best.get("score").cloned().unwrap_or(Value::Null),
                "score_metric": best.get("score_metric").cloned().unwrap_or(Value::Null),
                "health_score": best.get("health_score").cloned().unwrap_or(Value::Null),
                "monitor_state": best.get("monitor_state").cloned().unwrap_or(Value::Null),
                "net_profit": best.get("net_profit").cloned().unwrap_or(Value::Null),
                "net_profit_percent": best.get("total_return_pct").cloned().unwrap_or(Value::Null),
                "total_trades": best.get("num_trades").cloned().unwrap_or(Value::Null),
                "win_rate": best.get("win_rate").cloned().unwrap_or(Value::Null),
                "profit_factor": best.get("profit_factor").cloned().unwrap_or(Value::Null),
                "max_drawdown_percent": best.get("max_drawdown_pct").cloned().unwrap_or(Value::Null),
                "sharpe_ratio": best.get("sharpe_ratio").cloned().unwrap_or(Value::Null),
            })
        })
        .unwrap_or(Value::Null);
    let status = if best.is_some() {
        "available"
    } else {
        "missing"
    };
    let message = if best.is_some() {
        "Latest stored optimizer opportunity metrics are available. This read does not start a new backtest."
    } else {
        "No stored best-opportunity metrics are available yet. Run optimizer through the confirmed job flow first."
    };

    Ok(json!({
        "script": snapshot.get("script").cloned().unwrap_or(Value::Null),
        "status": status,
        "message": message,
        "source": "opportunity_radar.best_opportunity",
        "metrics": metrics,
        "latest_optimizer_run": snapshot.get("latest_optimizer_run").cloned().unwrap_or(Value::Null),
        "passport": snapshot.get("passport").map(compact_passport_json).unwrap_or(Value::Null),
        "updated_at": snapshot.get("updated_at").cloned().unwrap_or(Value::Null),
    }))
}

async fn load_strategy_snapshot_value(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let script_id = required_string_param(params, "script_id")?;
    let snapshot = load_strategy_control_snapshot(state, user_id, &script_id)
        .await
        .map_err(|(_status, axum::Json(error))| ApiError::invalid_request(error.message))?;
    serde_json::to_value(snapshot).map_err(|error| {
        ApiError::internal(format!("Failed to serialize strategy snapshot: {error}"))
    })
}

fn strategy_audit_check(id: &str, status: &str, detail: &str, score: Option<f64>) -> Value {
    json!({
        "id": id,
        "status": status,
        "detail": detail,
        "score": score,
    })
}

fn strategy_audit_summary(snapshot: &Value) -> String {
    let name = snapshot
        .pointer("/script/name")
        .and_then(Value::as_str)
        .unwrap_or("Strategy");
    let decision = snapshot
        .pointer("/decision/label")
        .and_then(Value::as_str)
        .or_else(|| snapshot.pointer("/decision/state").and_then(Value::as_str))
        .unwrap_or("unknown");
    let readiness = snapshot
        .pointer("/passport/readiness_label")
        .and_then(Value::as_str)
        .or_else(|| {
            snapshot
                .pointer("/passport/readiness_state")
                .and_then(Value::as_str)
        })
        .unwrap_or("unknown");
    let optimizer = snapshot
        .pointer("/latest_optimizer_run/status")
        .and_then(Value::as_str)
        .unwrap_or("not run");
    format!("{name}: decision {decision}, passport {readiness}, optimizer {optimizer}.")
}

fn compile_status(value: &Value) -> &'static str {
    match value
        .get("status")
        .and_then(Value::as_str)
        .unwrap_or("unknown")
    {
        "ready" | "succeeded" | "compiled" | "ok" => "ok",
        "running" | "queued" | "pending" => "running",
        "failed" | "error" => "warn",
        _ => "info",
    }
}

fn passport_status(value: &Value) -> &'static str {
    if value.is_null() {
        return "missing";
    }
    let readiness = value
        .get("readiness_state")
        .and_then(Value::as_str)
        .unwrap_or("unknown");
    let blockers = value
        .get("blockers")
        .and_then(Value::as_array)
        .map(Vec::len)
        .unwrap_or_default();
    if blockers > 0 || matches!(readiness, "blocked" | "failed") {
        "warn"
    } else if matches!(readiness, "launch_ready" | "ready" | "certified") {
        "ok"
    } else {
        "info"
    }
}

fn health_status(value: &Value) -> &'static str {
    if value.is_null() {
        return "missing";
    }
    match value.get("health_score").and_then(Value::as_f64) {
        Some(score) if score >= 0.70 => "ok",
        Some(score) if score >= 0.45 => "info",
        Some(_) => "warn",
        None => "info",
    }
}

fn optimizer_status(value: &Value) -> &'static str {
    if value.is_null() {
        return "missing";
    }
    match value
        .get("status")
        .and_then(Value::as_str)
        .unwrap_or("unknown")
    {
        "completed" | "succeeded" | "done" => "ok",
        "queued" | "running" | "canceling" => "running",
        "failed" | "error" | "canceled" => "warn",
        _ => "info",
    }
}
