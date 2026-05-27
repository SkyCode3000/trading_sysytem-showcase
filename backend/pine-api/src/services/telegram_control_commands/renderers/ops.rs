use chrono::{DateTime, Utc};
use serde_json::Value;

use crate::services::ops::OpsExecuteResponse;

use super::super::helpers::{
    format_score, render_stats_summary, short_text, short_value, str_value, truncate_text,
};

pub(in crate::services::telegram_control_commands) fn render_bots_result(
    response: &OpsExecuteResponse,
) -> String {
    let bots = response
        .result
        .get("bots")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if bots.is_empty() {
        return "No bots found.".to_string();
    }

    let mut lines = vec![format!("Bots: {}\n", bots.len())];
    for bot in bots.iter().take(10) {
        let id = short_value(bot.get("id"));
        let status = str_value(bot.get("status")).unwrap_or("unknown");
        let symbol = str_value(bot.get("symbol")).unwrap_or("-");
        let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
        let mode = str_value(bot.get("mode")).unwrap_or("-");
        lines.push(format!(
            "• {symbol} / {timeframe} | {status} | {mode}\n  id: {id}"
        ));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_bot_status_result(
    response: &OpsExecuteResponse,
) -> String {
    let Some(bot) = response.result.get("bot") else {
        return "Bot status: not found.".to_string();
    };
    let id = short_value(bot.get("id"));
    let status = str_value(bot.get("status")).unwrap_or("unknown");
    let symbol = str_value(bot.get("symbol")).unwrap_or("-");
    let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
    let mode = str_value(bot.get("mode")).unwrap_or("-");
    let script_id = short_value(bot.get("script_id"));

    let mut lines = vec![
        format!("Bot {id}"),
        String::new(),
        format!("Status: {status}"),
        format!("Market: {symbol} / {timeframe}"),
        format!("Mode: {mode}"),
        format!("Strategy: {script_id}"),
    ];
    if let Some(run) = bot.get("latest_run") {
        let run_status = str_value(run.get("status")).unwrap_or("unknown");
        let reason = str_value(run.get("reason"));
        lines.push(format!("Latest run: {run_status}"));
        if let Some(reason) = reason {
            lines.push(format!("Reason: {}", truncate_text(reason, 120)));
        }
        if let Some(stats) = run.get("stats") {
            let stats_summary = render_stats_summary(stats);
            if !stats_summary.is_empty() {
                lines.push(format!("Stats: {stats_summary}"));
            }
        }
    } else {
        lines.push("Latest run: none".to_string());
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_scan_status_result(
    response: &OpsExecuteResponse,
) -> String {
    let script = response.result.get("script");
    let script_name = script
        .and_then(|value| str_value(value.get("name")))
        .unwrap_or("-");
    let script_id = script
        .and_then(|value| str_value(value.get("id")))
        .map(short_text)
        .unwrap_or_else(|| "-".to_string());
    let mut lines = vec![format!("Scan status\n\n{script_name}\nid: {script_id}")];

    if let Some(job) = response
        .result
        .get("certification_job")
        .filter(|value| !value.is_null())
    {
        let status = str_value(job.get("status")).unwrap_or("unknown");
        let stage = str_value(job.get("stage_label"))
            .or_else(|| str_value(job.get("stage")))
            .unwrap_or("-");
        let progress = job
            .get("progress")
            .and_then(Value::as_f64)
            .map(|value| format!("{:.0}%", value * 100.0))
            .unwrap_or_else(|| "-".to_string());
        lines.push(format!("Certification: {status} | {stage} | {progress}"));
        if let Some(message) = str_value(job.get("message")) {
            lines.push(format!("Message: {}", truncate_text(message, 140)));
        }
    } else {
        lines.push("Certification: none".to_string());
    }

    if let Some(run) = response
        .result
        .get("latest_optimizer_run")
        .filter(|value| !value.is_null())
    {
        let status = str_value(run.get("status")).unwrap_or("unknown");
        let source = str_value(run.get("trigger_source")).unwrap_or("-");
        let progress = run
            .get("progress")
            .and_then(Value::as_f64)
            .map(|value| format!("{:.0}%", value * 100.0))
            .unwrap_or_else(|| "-".to_string());
        lines.push(format!("Optimizer: {status} | {source} | {progress}"));
        if let Some(error) = str_value(run.get("error")) {
            lines.push(format!("Error: {}", truncate_text(error, 140)));
        }
    } else {
        lines.push("Optimizer: no runs yet".to_string());
    }

    if let Some(health) = response
        .result
        .get("latest_health")
        .filter(|value| !value.is_null())
    {
        let state = str_value(health.get("monitor_state")).unwrap_or("unknown");
        let score = health
            .get("health_score")
            .and_then(Value::as_f64)
            .map(format_score)
            .unwrap_or_else(|| "-".to_string());
        lines.push(format!("Health: {state} | score {score}"));
    }
    if let Some(passport) = response
        .result
        .get("passport")
        .filter(|value| !value.is_null())
    {
        let readiness = str_value(passport.get("readiness_label"))
            .or_else(|| str_value(passport.get("readiness_state")))
            .unwrap_or("unknown");
        let next = str_value(passport.get("next_action_label"))
            .or_else(|| str_value(passport.get("next_action")))
            .unwrap_or("-");
        lines.push(format!("Passport: {readiness}\nNext: {next}"));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_workspace_stats_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let strategies = value.get("strategies").and_then(Value::as_i64).unwrap_or(0);
    let bots_total = value.get("bots_total").and_then(Value::as_i64).unwrap_or(0);
    let bots_running = value
        .get("bots_running")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let recent_ops = value
        .get("recent_ops_24h")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    format!(
        "Workspace\n\nStrategies: {strategies}\nBots: {bots_running}/{bots_total} running\nOps 24h: {recent_ops}"
    )
}

pub(in crate::services::telegram_control_commands) fn render_jobs_result(
    response: &OpsExecuteResponse,
) -> String {
    let jobs = response
        .result
        .get("jobs")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if jobs.is_empty() {
        return "Ops jobs: none found.".to_string();
    }
    let mut lines = vec![format!("Ops jobs: {}\n", jobs.len())];
    for job in jobs.iter().take(10) {
        let id = short_value(job.get("id"));
        let capability = str_value(job.get("capability_id")).unwrap_or("-");
        let status = str_value(job.get("status")).unwrap_or("unknown");
        lines.push(format!("• {capability}\n  {status} | id: {id}"));
    }
    lines.push("\nOpen a job with /job <job_id>.".to_string());
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_job_status_result(
    response: &OpsExecuteResponse,
) -> String {
    let Some(job) = response.result.get("job") else {
        return "Ops job: not found.".to_string();
    };
    let id = short_value(job.get("id"));
    let capability = str_value(job.get("capability_id")).unwrap_or("-");
    let status = str_value(job.get("status")).unwrap_or("unknown");
    let surface = str_value(job.get("surface")).unwrap_or("-");
    let risk = str_value(job.get("risk_level")).unwrap_or("-");
    let mut lines = vec![
        format!("Ops job {id}"),
        String::new(),
        format!("Status: {status}"),
        format!("Capability: {capability}"),
        format!("Surface: {surface} | risk {risk}"),
    ];
    if let Some(error) = str_value(job.get("error_message")) {
        lines.push(format!("Error: {}", truncate_text(error, 160)));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_delivery_events_result(
    response: &OpsExecuteResponse,
) -> String {
    let events = response
        .result
        .get("events")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if events.is_empty() {
        return "Delivery events\n\nNo Telegram delivery events found.".to_string();
    }

    let mut lines = vec![format!("Telegram delivery events: {}\n", events.len())];
    for event in events.iter().take(10) {
        let id = short_value(event.get("id"));
        let status = str_value(event.get("status")).unwrap_or("unknown");
        let kind = str_value(event.get("event_kind")).unwrap_or("event");
        let attempts = event
            .get("attempt_count")
            .and_then(Value::as_i64)
            .unwrap_or_default();
        lines.push(format!(
            "• {kind}\n  {status} | attempts {attempts} | id: {id}"
        ));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_ai_usage_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let hours = value
        .get("lookback_hours")
        .and_then(Value::as_i64)
        .unwrap_or(24);
    let total_runs = value
        .get("total_runs")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let succeeded = value
        .get("succeeded_runs")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let failed = value
        .get("failed_runs")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let total_tokens = value
        .get("total_tokens")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let input_tokens = value
        .get("input_tokens")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let output_tokens = value
        .get("output_tokens")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let reasoning_tokens = value
        .get("reasoning_tokens")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let avg_latency = value
        .get("avg_latency_ms")
        .and_then(Value::as_f64)
        .map(|value| format!("{value:.0} ms"))
        .unwrap_or_else(|| "-".to_string());
    let total_latency = value
        .get("total_latency_ms")
        .and_then(Value::as_i64)
        .unwrap_or_default();

    format!(
        "AI usage | last {hours}h\n\nRuns: {total_runs} total | {succeeded} ok | {failed} failed\nTokens: {total_tokens} total\nInput/output: {input_tokens} / {output_tokens}\nReasoning: {reasoning_tokens}\nLatency: avg {avg_latency} | total {total_latency} ms"
    )
}

pub(in crate::services::telegram_control_commands) fn render_confirmation_required(
    response: &OpsExecuteResponse,
    command: &str,
    params: &Value,
) -> String {
    let token = str_value(response.result.get("confirmation_token")).unwrap_or("-");
    let risk = str_value(response.result.get("risk_level")).unwrap_or("unknown");
    let expires = confirmation_expiry_label(response)
        .map(|value| format!("\nExpires: {value}"))
        .unwrap_or_default();
    let script_id = str_value(params.get("script_id")).unwrap_or("-");
    let bot_id = str_value(params.get("bot_id"));
    let target = bot_id
        .map(|bot_id| format!("script={script_id}, bot={bot_id}"))
        .unwrap_or_else(|| format!("script={script_id}"));
    format!(
        "Confirmation required\n\nCommand: {command}\nRisk: {risk}\nTarget: {target}{expires}\n\nNothing was changed yet.\nTap Confirm or send /confirm {token}.\nCancel with /cancel {token}."
    )
}

fn confirmation_expiry_label(response: &OpsExecuteResponse) -> Option<String> {
    let expires_at = response.result.get("expires_at")?.as_i64()?;
    let date = DateTime::<Utc>::from_timestamp_millis(expires_at)?;
    Some(date.format("%Y-%m-%d %H:%M UTC").to_string())
}

pub(in crate::services::telegram_control_commands) fn render_generic_result(
    response: &OpsExecuteResponse,
    command: &str,
) -> String {
    format!("{command}\n\nStatus: {}", response.status)
}

pub(in crate::services::telegram_control_commands) fn render_write_result(
    response: &OpsExecuteResponse,
    command: &str,
) -> String {
    let status = response.status.as_str();
    let message = str_value(response.result.get("message"))
        .or_else(|| {
            response
                .result
                .get("execution")
                .and_then(|value| str_value(value.get("message")))
        })
        .or_else(|| {
            response
                .result
                .get("action")
                .and_then(|value| str_value(value.get("reason")))
        })
        .unwrap_or("Operation completed.");
    let mut lines = vec![
        format!("Action: {command}"),
        String::new(),
        format!("Status: {status}"),
        message.to_string(),
    ];
    if let Some(action) = response.result.get("action") {
        if let Some(outcome) = str_value(action.get("outcome")) {
            lines.push(format!("Outcome: {outcome}"));
        }
        if let Some(run_id) = str_value(action.get("optimizer_run_id")) {
            lines.push(format!("Optimizer run: {run_id}"));
        }
        if let Some(schedule_id) = str_value(action.get("schedule_id")) {
            lines.push(format!("Schedule: {schedule_id}"));
        }
    }
    lines.push(format!("\nOps job: {}", response.execution_id));
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn command_for_capability(
    capability_id: &str,
) -> &'static str {
    match capability_id {
        "strategy.status" => "status",
        "strategy.list" => "strategies",
        "scan.status" => "scan_status",
        "workspace.stats" => "stats",
        "market.price" => "price",
        "market.quote" => "quote",
        "market.ticker_24h" => "ticker",
        "market.symbol_search" => "symbol_search",
        "ops.jobs" => "jobs",
        "ops.job_status" => "job",
        "system.ai_usage" => "ai_usage",
        "bot.status" => "bot_status",
        "optimizer.run" => "scan_run",
        "optimizer.verify_exact" => "verify_exact",
        "bot.start" => "bot_start",
        "bot.stop" => "bot_stop",
        _ => "confirm",
    }
}
