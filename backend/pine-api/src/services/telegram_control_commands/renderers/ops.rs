use chrono::{DateTime, Utc};
use serde_json::Value;

use crate::services::ops::OpsExecuteResponse;

use super::super::formatting::TelegramFormatContext;
use super::super::helpers::{
    format_score, render_stats_summary, short_text, short_value, str_value, truncate_text,
};

const SECTION_DOT: &str = "\u{25CF}";
const DOT: &str = "\u{00B7}";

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
        lines.push(format!("• {symbol} / {timeframe} • {status}\n  id: {id}"));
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
    let script_id = short_value(bot.get("script_id"));

    let mut lines = vec![
        format!("Bot {id}"),
        String::new(),
        format!("Status: {status}"),
        format!("Market: {symbol} / {timeframe}"),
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
    let mut lines = vec![
        html_bold("Scan status"),
        String::new(),
        html_bold(script_name),
        format!("id: {}", html_code(&script_id)),
    ];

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
        lines.push(String::new());
        lines.push(format!(
            "Certification: {}",
            html_code(&format!("{status} - {stage} - {progress}"))
        ));
        if let Some(message) = str_value(job.get("message")) {
            lines.push(format!(
                "Message: {}",
                html_escape(&truncate_text(message, 140))
            ));
        }
    } else {
        lines.push(String::new());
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
        lines.push(String::new());
        lines.push(format!(
            "Optimizer: {}",
            html_code(&format!("{status} - {source} - {progress}"))
        ));
        if let Some(error) = str_value(run.get("error")) {
            lines.push(format!(
                "Error: {}",
                html_escape(&truncate_text(error, 140))
            ));
        }
    } else {
        lines.push(String::new());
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
        lines.push(format!(
            "Health: {}",
            html_code(&format!("{state} - score {score}"))
        ));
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
        lines.push(format!("Passport: {}", html_code(readiness)));
        lines.push(format!("Next: {}", html_escape(next)));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_workspace_stats_result(
    response: &OpsExecuteResponse,
) -> String {
    let value = &response.result;
    let fmt = TelegramFormatContext::from_value(value);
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
        html_bold("Statistics"),
        String::new(),
        format!("{} {}", SECTION_DOT, html_bold("Workspace")),
        format!(
            "{} {} {}",
            html_bold("Strategies"),
            DOT,
            fmt.integer(strategies)
        ),
        format!(
            "{} {} {} / {} running",
            html_bold("Bots"),
            DOT,
            fmt.integer(bots_running),
            fmt.integer(bots_total)
        ),
        format!(
            "{} {} {}",
            html_bold("Ops 24h"),
            DOT,
            fmt.integer(recent_ops)
        ),
    ];
    if let Some(recent_strategies) = value.get("recent_strategies").and_then(Value::as_array) {
        if !recent_strategies.is_empty() {
            lines.push(String::new());
            lines.extend(render_recent_strategies_lines(&fmt, recent_strategies));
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
        let telegram_control = value.get("telegram_control");
        lines.push(String::new());
        lines.extend(render_system_24h_lines(&fmt, ai_usage, telegram_control));
    } else if let Some(telegram_control) = value.get("telegram_control") {
        lines.push(String::new());
        lines.extend(render_system_24h_lines(
            &fmt,
            &Value::Null,
            Some(telegram_control),
        ));
    }
    lines.join("\n")
}

pub(in crate::services::telegram_control_commands) fn render_stats_root_result() -> String {
    [
        html_bold("Stats"),
        String::new(),
        format!(
            "{} - workspace totals, bot counts, recent activity and AI usage.",
            html_bold("Overview")
        ),
        String::new(),
        format!(
            "{} - portfolio exposure, open positions and bot PnL snapshot.",
            html_bold("Risk")
        ),
        String::new(),
        format!(
            "{} - recent Telegram AI answers and routed commands.",
            html_bold("AI history")
        ),
    ]
    .join("\n")
}

fn render_recent_strategies_lines(
    fmt: &TelegramFormatContext,
    strategies: &[Value],
) -> Vec<String> {
    let mut lines = vec![format!(
        "{} {}",
        SECTION_DOT,
        html_bold("Latest strategies")
    )];
    for (index, strategy) in strategies.iter().take(3).enumerate() {
        let name = str_value(strategy.get("name")).unwrap_or("Untitled strategy");
        let updated = strategy
            .get("updated_at")
            .and_then(Value::as_i64)
            .map(|value| fmt.timestamp_ms(value))
            .unwrap_or_else(|| "-".to_string());
        let source = str_value(strategy.get("kind"))
            .or_else(|| str_value(strategy.get("source")))
            .unwrap_or("exchange");
        lines.push(String::new());
        lines.push(format!(
            "{}. {}",
            index + 1,
            html_escape(&truncate_text(name, 42))
        ));
        lines.push(format!(
            "{} {} {}",
            html_escape(&updated),
            DOT,
            html_escape(source)
        ));
    }
    lines
}

fn render_recent_bots_lines(bots: &[Value]) -> Vec<String> {
    let mut lines = vec![format!("{} {}", SECTION_DOT, html_bold("Recent bots"))];
    for bot in bots.iter().take(3) {
        let status = str_value(bot.get("status")).unwrap_or("unknown");
        let symbol = str_value(bot.get("symbol")).unwrap_or("-");
        let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
        let strategy = str_value(bot.get("strategy_name"))
            .or_else(|| str_value(bot.pointer("/config/script_name")))
            .unwrap_or("Strategy");
        lines.push(String::new());
        lines.push(format!(
            "{} {} {} {} {} {}",
            status_dot(status),
            html_escape(symbol),
            DOT,
            html_escape(timeframe),
            DOT,
            html_escape(status)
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

fn render_system_24h_lines(
    fmt: &TelegramFormatContext,
    ai_usage: &Value,
    telegram_control: Option<&Value>,
) -> Vec<String> {
    let hours = ai_usage
        .get("lookback_hours")
        .or_else(|| telegram_control.and_then(|value| value.get("lookback_hours")))
        .and_then(Value::as_i64)
        .unwrap_or(24);
    let ai_total = ai_usage
        .get("total_runs")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let ai_ok = ai_usage
        .get("succeeded_runs")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let ai_failed = ai_usage
        .get("failed_runs")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let tg_events = telegram_control
        .and_then(|value| value.get("total_events"))
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let tg_failed = telegram_control
        .and_then(|value| value.get("failed_events"))
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let latency = ai_usage
        .get("avg_latency_ms")
        .and_then(Value::as_f64)
        .or_else(|| {
            telegram_control
                .and_then(|value| value.get("avg_voice_total_ms"))
                .and_then(Value::as_f64)
        })
        .map(|value| format!("{} ms avg", fmt.number(value)))
        .unwrap_or_else(|| "-".to_string());
    let latest = telegram_control
        .map(|value| latest_processed_label(value.get("latest_processed_at")))
        .unwrap_or_else(|| "-".to_string());

    vec![
        format!("{} {} {} {}h", SECTION_DOT, html_bold("System"), DOT, hours),
        format!(
            "{} {} {} req / {} ok / {} failed",
            html_bold("AI"),
            DOT,
            fmt.integer(ai_total),
            fmt.integer(ai_ok),
            fmt.integer(ai_failed)
        ),
        format!(
            "{} {} {} events / {} failed",
            html_bold("TG"),
            DOT,
            fmt.integer(tg_events),
            fmt.integer(tg_failed)
        ),
        format!("{} {} {}", html_bold("Latency"), DOT, html_escape(&latency)),
        format!("{} {} {}", html_bold("Last"), DOT, html_escape(&latest)),
    ]
}

fn render_ai_usage_lines(fmt: &TelegramFormatContext, value: &Value) -> Vec<String> {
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
        .map(|value| format!("{} ms", fmt.number(value)))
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
        format!("Tokens: {}", html_code(&fmt.integer(total_tokens))),
        format!(
            "Input / output: {}",
            html_code(&format!(
                "{} / {}",
                fmt.integer(input_tokens),
                fmt.integer(output_tokens)
            ))
        ),
        format!("Reasoning: {}", html_code(&fmt.integer(reasoning_tokens))),
    ];
    if let Some(estimated_cost) = estimated_cost {
        lines.push(format!(
            "Estimated cost: {}",
            html_code(&format!("${estimated_cost:.6}"))
        ));
    }
    lines.push(format!(
        "Latency: {}",
        html_code(&format!(
            "avg {avg_latency} • total {} ms",
            fmt.integer(total_latency)
        ))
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

    let mut lines = vec![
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
    ];
    if let Some(percentiles) = voice_latency_percentile_line(value) {
        let insert_at = lines.len().saturating_sub(1);
        lines.insert(insert_at, percentiles);
    }
    if let Some(slowest) = slowest_voice_latency_stage_line(value) {
        let insert_at = lines.len().saturating_sub(1);
        lines.insert(insert_at, slowest);
    }
    lines
}

fn ms_label(value: Option<&Value>) -> String {
    value
        .and_then(Value::as_f64)
        .map(|value| format!("{value:.0} ms"))
        .unwrap_or_else(|| "-".to_string())
}

fn voice_latency_percentile_line(value: &Value) -> Option<String> {
    let stages = value
        .get("voice_latency_stages")
        .and_then(Value::as_array)?;
    let parts = ["total", "transcription", "ai_route", "command_render"]
        .into_iter()
        .filter_map(|stage| voice_latency_stage_p50_p95_label(stages, stage))
        .collect::<Vec<_>>();
    if parts.is_empty() {
        return None;
    }
    Some(format!("Voice p50/p95: {}", html_code(&parts.join(" • "))))
}

fn voice_latency_stage_p50_p95_label(stages: &[Value], stage: &str) -> Option<String> {
    let value = stages.iter().find(|value| {
        value
            .get("stage")
            .and_then(Value::as_str)
            .is_some_and(|candidate| candidate == stage)
    })?;
    let p50 = value.get("p50_ms").and_then(Value::as_f64)?;
    let p95 = value.get("p95_ms").and_then(Value::as_f64)?;
    Some(format!(
        "{} {}/{}",
        voice_latency_stage_label(stage),
        compact_ms(p50),
        compact_ms(p95)
    ))
}

fn slowest_voice_latency_stage_line(value: &Value) -> Option<String> {
    let stages = value
        .get("voice_latency_stages")
        .and_then(Value::as_array)?;
    let (stage, p95) = stages
        .iter()
        .filter_map(|value| {
            let stage = value.get("stage").and_then(Value::as_str)?;
            if stage == "total" {
                return None;
            }
            let p95 = value.get("p95_ms").and_then(Value::as_f64)?;
            Some((stage, p95))
        })
        .max_by(|left, right| left.1.total_cmp(&right.1))?;
    Some(format!(
        "Slowest p95 stage: {}",
        html_code(&format!(
            "{} {}",
            voice_latency_stage_label(stage),
            compact_ms(p95)
        ))
    ))
}

fn voice_latency_stage_label(stage: &str) -> &'static str {
    match stage {
        "download" => "download",
        "model_notice" => "model",
        "queue_wait" => "queue",
        "transcription" => "transcribe",
        "ai_route" => "AI",
        "command_render" => "command",
        "total" => "total",
        _ => "stage",
    }
}

fn compact_ms(value: f64) -> String {
    if !value.is_finite() {
        return "-".to_string();
    }
    if value >= 10_000.0 {
        format!("{:.1}s", value / 1000.0)
    } else {
        format!("{value:.0}ms")
    }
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
    let expires = confirmation_expiry_label(response);
    let script_id = str_value(params.get("script_id")).unwrap_or("-");
    let bot_id = str_value(params.get("bot_id"));
    let target = bot_id
        .map(|bot_id| format!("script={script_id}, bot={bot_id}"))
        .unwrap_or_else(|| format!("script={script_id}"));
    let mut lines = vec![
        html_bold("Confirmation required"),
        String::new(),
        format!("Command: {}", html_code(command)),
        format!("Risk: {}", html_code(risk)),
        format!("Target: {}", html_code(&target)),
    ];
    if let Some(expires) = expires {
        lines.push(format!("Expires: {}", html_code(&expires)));
    }
    lines.extend([
        String::new(),
        "Nothing was changed yet.".to_string(),
        format!(
            "Tap Confirm or send {}",
            html_code(&format!("/confirm {token}"))
        ),
        format!("Cancel with {}", html_code(&format!("/cancel {token}"))),
    ]);
    lines.join("\n")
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
    [
        html_bold(command),
        String::new(),
        format!("Status: {}", html_code(&response.status)),
    ]
    .join("\n")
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
        html_bold("Action result"),
        String::new(),
        format!("Action: {}", html_code(command)),
        format!("Status: {}", html_code(status)),
        html_escape(message),
    ];
    if let Some(action) = response.result.get("action") {
        if let Some(outcome) = str_value(action.get("outcome")) {
            lines.push(format!("Outcome: {}", html_code(outcome)));
        }
        if let Some(run_id) = str_value(action.get("optimizer_run_id")) {
            lines.push(format!("Optimizer run: {}", html_code(run_id)));
        }
        if let Some(schedule_id) = str_value(action.get("schedule_id")) {
            lines.push(format!("Schedule: {}", html_code(schedule_id)));
        }
    }
    lines.push(String::new());
    lines.push(format!("Ops job: {}", html_code(&response.execution_id)));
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
