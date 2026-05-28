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
            "• {symbol} / {timeframe} • {status} • {mode}\n  id: {id}"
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
        lines.push(format!("Certification: {status} • {stage} • {progress}"));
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
        lines.push(format!("Optimizer: {status} • {source} • {progress}"));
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
        lines.push(format!("Health: {state} • score {score}"));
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
    let mut lines = vec![
        html_bold("Stats"),
        String::new(),
        html_bold("Workspace"),
        format!("Your strategies: {}", html_code(&strategies.to_string())),
        format!(
            "Trading bots: {}",
            html_code(&format!("{bots_running}/{bots_total} running"))
        ),
        format!("Ops 24h: {}", html_code(&recent_ops.to_string())),
    ];
    if let Some(recent_strategies) = value.get("recent_strategies").and_then(Value::as_array) {
        if !recent_strategies.is_empty() {
            lines.push(String::new());
            lines.extend(render_recent_strategies_lines(recent_strategies));
        }
    }
    if let Some(recent_bots) = value.get("recent_bots").and_then(Value::as_array) {
        if !recent_bots.is_empty() {
            lines.push(String::new());
            lines.extend(render_recent_bots_lines(recent_bots));
        }
    }
    if let Some(ai_usage) = value.get("ai_usage").or_else(|| {
        value
            .get("lookback_hours")
            .and_then(Value::as_i64)
            .map(|_| value)
    }) {
        lines.push(String::new());
        lines.extend(render_ai_usage_lines(ai_usage));
    }
    if let Some(telegram_control) = value.get("telegram_control") {
        lines.push(String::new());
        lines.extend(render_telegram_control_lines(telegram_control));
    }
    lines.join("\n")
}

fn render_recent_strategies_lines(strategies: &[Value]) -> Vec<String> {
    let mut lines = vec![html_bold("Recent strategies")];
    for (index, strategy) in strategies.iter().take(3).enumerate() {
        let name = str_value(strategy.get("name")).unwrap_or("Untitled strategy");
        let updated = strategy
            .get("updated_at")
            .and_then(Value::as_i64)
            .map(ms_timestamp_label)
            .unwrap_or_else(|| "-".to_string());
        lines.push(format!(
            "{}. {} {}",
            index + 1,
            html_escape(&truncate_text(name, 42)),
            html_code(&updated)
        ));
    }
    lines
}

fn render_recent_bots_lines(bots: &[Value]) -> Vec<String> {
    let mut lines = vec![html_bold("Recent bots")];
    for (index, bot) in bots.iter().take(3).enumerate() {
        let status = str_value(bot.get("status")).unwrap_or("unknown");
        let symbol = str_value(bot.get("symbol")).unwrap_or("-");
        let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
        let strategy = str_value(bot.get("strategy_name"))
            .or_else(|| str_value(bot.pointer("/config/script_name")))
            .unwrap_or("Strategy");
        lines.push(format!(
            "{}. {} {} / {} {}",
            index + 1,
            status_dot(status),
            html_escape(symbol),
            html_escape(timeframe),
            html_code(status)
        ));
        lines.push(html_escape(&truncate_text(strategy, 46)));
    }
    lines
}

fn status_dot(status: &str) -> &'static str {
    match status.to_ascii_lowercase().as_str() {
        "running" => "\u{1F7E2}",
        "starting" | "stopping" => "\u{1F7E1}",
        "error" | "failed" => "\u{1F534}",
        _ => "\u{26AA}",
    }
}

fn ms_timestamp_label(timestamp_ms: i64) -> String {
    DateTime::<Utc>::from_timestamp_millis(timestamp_ms)
        .map(|date| date.format("%m-%d %H:%M UTC").to_string())
        .unwrap_or_else(|| "-".to_string())
}

fn render_ai_usage_lines(value: &Value) -> Vec<String> {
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
    let estimated_cost = value
        .get("estimated_cost_usd")
        .and_then(Value::as_f64)
        .filter(|value| value.is_finite() && *value > 0.0);

    let mut lines = vec![
        html_bold(&format!("AI usage ({hours}h)")),
        format!(
            "Requests: {}",
            html_code(&format!(
                "{total_runs} total • {succeeded} ok • {failed} failed"
            ))
        ),
        format!("Tokens: {}", html_code(&total_tokens.to_string())),
        format!(
            "Input / output: {}",
            html_code(&format!("{input_tokens} / {output_tokens}"))
        ),
        format!("Reasoning: {}", html_code(&reasoning_tokens.to_string())),
    ];
    if let Some(estimated_cost) = estimated_cost {
        lines.push(format!(
            "Estimated cost: {}",
            html_code(&format!("${estimated_cost:.6}"))
        ));
    }
    lines.push(format!(
        "Latency: {}",
        html_code(&format!("avg {avg_latency} • total {total_latency} ms"))
    ));
    lines
}

fn render_telegram_control_lines(value: &Value) -> Vec<String> {
    let hours = value
        .get("lookback_hours")
        .and_then(Value::as_i64)
        .unwrap_or(24);
    let total_events = value
        .get("total_events")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let processed_events = value
        .get("processed_events")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let failed_events = value
        .get("failed_events")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let voice_events = value
        .get("voice_events")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let voice_processed_events = value
        .get("voice_processed_events")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let voice_failed_events = value
        .get("voice_failed_events")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let latest = latest_processed_label(value.get("latest_processed_at"));

    vec![
        html_bold(&format!("Telegram control ({hours}h)")),
        format!(
            "Events: {}",
            html_code(&format!(
                "{total_events} total • {processed_events} ok • {failed_events} failed"
            ))
        ),
        format!(
            "Voice: {}",
            html_code(&format!(
                "{voice_events} total • {voice_processed_events} ok • {voice_failed_events} failed"
            ))
        ),
        format!(
            "Voice timing: {}",
            html_code(&format!(
                "transcribe {} • total {}",
                ms_label(value.get("avg_voice_transcription_ms")),
                ms_label(value.get("avg_voice_total_ms"))
            ))
        ),
        format!(
            "Voice routing: {}",
            html_code(&format!(
                "AI {} • command {}",
                ms_label(value.get("avg_voice_ai_ms")),
                ms_label(value.get("avg_voice_command_ms"))
            ))
        ),
        format!("Last control: {}", html_code(&latest)),
    ]
}

fn ms_label(value: Option<&Value>) -> String {
    value
        .and_then(Value::as_f64)
        .map(|value| format!("{value:.0} ms"))
        .unwrap_or_else(|| "-".to_string())
}

fn latest_processed_label(value: Option<&Value>) -> String {
    let Some(value) = value.and_then(Value::as_str) else {
        return "-".to_string();
    };
    DateTime::parse_from_rfc3339(value)
        .map(|date| {
            date.with_timezone(&Utc)
                .format("%m-%d %H:%M UTC")
                .to_string()
        })
        .unwrap_or_else(|_| truncate_text(value, 32))
}

fn html_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn html_bold(value: &str) -> String {
    format!("<b>{}</b>", html_escape(value))
}

fn html_code(value: &str) -> String {
    format!("<code>{}</code>", html_escape(value))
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
        "strategy.audit" => "strategy_audit",
        "strategy.backtest_summary" => "strategy_metrics",
        "strategy.list" => "strategies",
        "scan.status" => "scan_status",
        "workspace.stats" => "stats",
        "market.price" => "price",
        "market.quote" => "quote",
        "market.ticker_24h" => "ticker",
        "market.symbol_search" => "symbol_search",
        "market.candles" => "candles",
        "chart.render_symbol" => "chart",
        "news.latest" => "news",
        "research.market_digest" => "research",
        "system.ai_usage" => "stats",
        "bot.status" => "bot_status",
        "portfolio.risk_summary" => "risk",
        "optimizer.run" => "scan_run",
        "optimizer.verify_exact" => "verify_exact",
        "bot.start" => "bot_start",
        "bot.stop" => "bot_stop",
        _ => "confirm",
    }
}
