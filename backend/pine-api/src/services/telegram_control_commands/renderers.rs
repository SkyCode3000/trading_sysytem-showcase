use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::data::SymbolMarketStat;
use crate::services::ops::OpsExecuteResponse;
use crate::services::telegram_control::TelegramControlMessage;

use super::helpers::{
    format_score, merged_strategy_params, render_stats_summary, short_text, short_value, str_value,
    truncate_text,
};

pub(super) fn telegram_help_text() -> String {
    telegram_help_commands().join("\n")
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

fn html_pre(value: &str) -> String {
    format!("<pre>{}</pre>", html_escape(value))
}

fn html_line(label: &str, value: &str) -> String {
    format!("{}: {}", html_bold(label), html_escape(value))
}

pub(super) fn telegram_help_commands() -> Vec<&'static str> {
    vec![
        "Stratix Telegram Control",
        "",
        "Core",
        "/strategies [limit] [query] - saved strategies",
        "/status <script_id> - strategy health and decision",
        "/chart <script_id> [symbol] [tf] - rendered strategy market chart",
        "/params <script_id> - strategy parameters",
        "/optimizer <script_id> - latest optimizer scope/result",
        "/market <script_id> [symbol] [tf] - current market context",
        "/explain <script_id> - concise strategy explanation",
        "/bots [limit] - trading bots",
        "/stats - workspace summary",
        "",
        "Market",
        "/price <symbol> - price, bid/ask, 24h change",
        "/quote <symbol> - bid/ask and spread",
        "/ticker <symbol> - 24h range, volume, volatility",
        "/symbol_search <query> - find market symbols",
        "",
        "Ops",
        "/jobs [limit] - recent Ops jobs",
        "/job <job_id> - one Ops job",
        "/scan_status <script_id> - optimizer/certification status",
        "/scan_run <script_id> - request optimizer scan",
        "/ai_usage [hours] - AI tokens and latency",
        "/events [limit] - Telegram delivery events",
        "",
        "Safety",
        "/bot_start <script_id> [bot_id] - request bot start",
        "/bot_stop <script_id> [bot_id] - request bot stop",
        "/confirm <token> - execute confirmed action",
        "/clear or /new - clear chat context",
    ]
}

pub(super) fn render_telegram_menu_text() -> String {
    vec![
        html_bold("Stratix"),
        "AI workspace for strategy charts, market context, bots and operational control."
            .to_string(),
        String::new(),
        "Use the buttons below for the main flow. Command reference is available in /help."
            .to_string(),
    ]
    .join("\n")
}

pub(super) fn telegram_session_params(
    user_id: Uuid,
    chat_id: &str,
    message: &TelegramControlMessage,
) -> Value {
    json!({
        "chat_id": chat_id,
        "chat_type": message.chat.kind,
        "telegram_user_id": message.from.as_ref().map(|user| user.id),
        "telegram_username": message.from.as_ref().and_then(|user| user.username.clone()),
        "stratix_user_id": user_id,
    })
}

pub(super) fn render_telegram_help_result(response: &OpsExecuteResponse) -> String {
    let commands = response
        .result
        .get("commands")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if commands.is_empty() {
        return telegram_help_text();
    }
    commands
        .iter()
        .filter_map(Value::as_str)
        .collect::<Vec<_>>()
        .join("\n")
}

pub(super) fn render_telegram_session_result(response: &OpsExecuteResponse) -> String {
    let result = &response.result;
    let user_id = str_value(result.get("stratix_user_id")).unwrap_or("-");
    let chat_id = str_value(result.get("chat_id")).unwrap_or("-");
    let chat_type = str_value(result.get("chat_type")).unwrap_or("-");
    let telegram_user = result
        .get("telegram_user_id")
        .and_then(Value::as_i64)
        .map(|id| {
            str_value(result.get("telegram_username"))
                .map(|username| format!("{id} (@{username})"))
                .unwrap_or_else(|| id.to_string())
        })
        .unwrap_or_else(|| "-".to_string());
    format!("Session\n\nUser: {telegram_user}\nChat: {chat_id} ({chat_type})\nStratix: {user_id}")
}

pub(super) fn render_bots_result(response: &OpsExecuteResponse) -> String {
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

pub(super) fn render_bot_status_result(response: &OpsExecuteResponse) -> String {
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

pub(super) fn render_scan_status_result(response: &OpsExecuteResponse) -> String {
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

pub(super) fn render_workspace_stats_result(response: &OpsExecuteResponse) -> String {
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

pub(super) fn render_jobs_result(response: &OpsExecuteResponse) -> String {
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

pub(super) fn render_job_status_result(response: &OpsExecuteResponse) -> String {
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

pub(super) fn render_delivery_events_result(response: &OpsExecuteResponse) -> String {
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

pub(super) fn render_ai_usage_result(response: &OpsExecuteResponse) -> String {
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

pub(super) fn render_market_price_result(response: &OpsExecuteResponse) -> String {
    let value = &response.result;
    let symbol = str_value(value.get("symbol")).unwrap_or("-");
    let exchange = str_value(value.get("exchange")).unwrap_or("binance");
    let fetched_at = str_value(value.get("fetched_at")).unwrap_or("-");
    let price = value
        .get("price")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let bid = value
        .get("bid")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let ask = value
        .get("ask")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let change = value
        .get("change_percent_24h")
        .and_then(Value::as_f64)
        .map(format_percent)
        .unwrap_or_else(|| "-".to_string());
    let spread = value
        .get("spread_percent")
        .and_then(Value::as_f64)
        .map(format_percent)
        .unwrap_or_else(|| "-".to_string());
    let volume = value
        .get("quote_volume_24h")
        .and_then(Value::as_f64)
        .map(format_volume)
        .unwrap_or_else(|| "-".to_string());

    format!(
        "Market price\n\n{symbol} | {exchange} spot\nPrice: {price}\n24h: {change} | volume {volume}\nBid/ask: {bid} / {ask}\nSpread: {spread}\nFetched: {fetched_at}"
    )
}

pub(super) fn render_market_quote_result(response: &OpsExecuteResponse) -> String {
    let value = &response.result;
    let symbol = str_value(value.get("symbol")).unwrap_or("-");
    let exchange = str_value(value.get("exchange")).unwrap_or("binance");
    let fetched_at = str_value(value.get("fetched_at")).unwrap_or("-");
    let bid = value
        .get("bid")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let ask = value
        .get("ask")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let mid = value
        .get("mid")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let spread = value
        .get("spread")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let spread_percent = value
        .get("spread_percent")
        .and_then(Value::as_f64)
        .map(format_percent)
        .unwrap_or_else(|| "-".to_string());
    let last_price = value
        .get("last_price")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());

    format!(
        "Market quote\n\n{symbol} | {exchange} spot\nBid/ask: {bid} / {ask}\nMid: {mid}\nSpread: {spread} ({spread_percent})\nLast: {last_price}\nFetched: {fetched_at}"
    )
}

pub(super) fn render_market_ticker_24h_result(response: &OpsExecuteResponse) -> String {
    let value = &response.result;
    let symbol = str_value(value.get("symbol")).unwrap_or("-");
    let exchange = str_value(value.get("exchange")).unwrap_or("binance");
    let fetched_at = str_value(value.get("fetched_at")).unwrap_or("-");
    let last = value
        .get("last_price")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let open = value
        .get("open_24h")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let high = value
        .get("high_24h")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let low = value
        .get("low_24h")
        .and_then(Value::as_f64)
        .map(format_price)
        .unwrap_or_else(|| "-".to_string());
    let change = value
        .get("change_percent_24h")
        .and_then(Value::as_f64)
        .map(format_percent)
        .unwrap_or_else(|| "-".to_string());
    let volume = value
        .get("quote_volume_24h")
        .and_then(Value::as_f64)
        .map(format_volume)
        .unwrap_or_else(|| "-".to_string());
    let volatility = value
        .get("volatility_percent_24h")
        .and_then(Value::as_f64)
        .map(format_percent)
        .unwrap_or_else(|| "-".to_string());

    format!(
        "24h ticker\n\n{symbol} | {exchange} spot\nLast: {last} | change {change}\nRange: {low} - {high}\nOpen: {open}\nVolume: {volume} | volatility {volatility}\nFetched: {fetched_at}"
    )
}

pub(super) fn render_market_symbol_search_result(response: &OpsExecuteResponse) -> String {
    let query = str_value(response.result.get("query")).unwrap_or("-");
    let candidates = response
        .result
        .get("candidates")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if candidates.is_empty() {
        return format!("Symbol search\n\nNo market symbols found for '{query}'.");
    }
    let symbols = candidates
        .iter()
        .filter_map(Value::as_str)
        .take(10)
        .collect::<Vec<_>>()
        .join(", ");
    format!("Symbol search\n\nQuery: {query}\nMatches: {symbols}")
}

pub(super) fn render_strategy_list_result(response: &OpsExecuteResponse) -> String {
    let strategies = response
        .result
        .get("strategies")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if strategies.is_empty() {
        return format!("{}\nNo strategies found.", html_bold("Recent strategies"));
    }

    let page_size = response
        .result
        .get("page_size")
        .and_then(Value::as_i64)
        .unwrap_or(10)
        .clamp(1, 25);
    let offset = response
        .result
        .get("offset")
        .and_then(Value::as_i64)
        .unwrap_or(0)
        .max(0);
    let visible = strategies.len().min(page_size as usize);
    let start = offset + 1;
    let end = offset + visible as i64;
    let query = str_value(response.result.get("query"));
    let mut lines = vec![html_bold("Recent strategies")];
    lines.push(format!("Showing {start}-{end}"));
    if let Some(query) = query.filter(|value| !value.is_empty()) {
        lines.push(html_line("Filter", query));
    }
    lines.push("\nOpen a strategy from the buttons below.".to_string());
    lines.join("\n")
}

pub(super) fn render_strategy_status_result(response: &OpsExecuteResponse) -> String {
    let result = &response.result;
    let script = result.get("script");
    let passport = result.get("passport");
    let compile = result.get("compile");
    let health = result.get("latest_health");
    let decision = result.get("decision");
    let bots = result
        .get("bots")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    let name = script
        .and_then(|value| str_value(value.get("name")))
        .unwrap_or("-");
    let script_id = script
        .and_then(|value| str_value(value.get("id")))
        .map(short_text)
        .unwrap_or_else(|| "-".to_string());
    let compile_status = compile
        .and_then(|value| str_value(value.get("status")))
        .unwrap_or("unknown");
    let compile_stage = compile
        .and_then(|value| str_value(value.get("stage")))
        .unwrap_or("-");
    let readiness = passport
        .and_then(|value| str_value(value.get("readiness_label")))
        .or_else(|| passport.and_then(|value| str_value(value.get("readiness_state"))))
        .unwrap_or("unknown");
    let risk = passport
        .and_then(|value| str_value(value.get("risk_level")))
        .unwrap_or("unknown");
    let decision_label = decision
        .and_then(|value| str_value(value.get("label")))
        .or_else(|| decision.and_then(|value| str_value(value.get("state"))))
        .unwrap_or("unknown");

    let mut lines = vec![
        html_bold("Strategy"),
        html_bold(name),
        format!("id: {}", html_code(&script_id)),
        String::new(),
        html_line("Compile", &format!("{compile_status} | {compile_stage}")),
        html_line("Passport", &format!("{readiness} | risk {risk}")),
        html_line("Decision", decision_label),
        html_line("Bots", &bots.len().to_string()),
    ];
    if let Some(health) = health.and_then(Value::as_object) {
        let state = health
            .get("monitor_state")
            .and_then(Value::as_str)
            .unwrap_or("unknown");
        let score = health
            .get("health_score")
            .and_then(Value::as_f64)
            .map(format_score)
            .unwrap_or_else(|| "-".to_string());
        lines.push(html_line("Health", &format!("{state} | score {score}")));
    }
    if let Some(reason) = decision.and_then(|value| str_value(value.get("reason"))) {
        lines.push(format!(
            "\n{}: {}",
            html_bold("Reason"),
            html_escape(&truncate_text(reason, 180))
        ));
    }
    lines.join("\n")
}

pub(super) fn render_strategy_chart_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    range_label: Option<&str>,
    backtest_summary: Option<&Value>,
    render_error: Option<&str>,
) -> String {
    let script = response.result.get("script");
    let name = script
        .and_then(|value| str_value(value.get("name")))
        .unwrap_or("Strategy");
    let symbol = symbol.unwrap_or("-");
    let timeframe = timeframe.unwrap_or("-");
    let mut lines = vec![
        format!("{} {}", "\u{1f4c8}", html_bold(name)),
        html_code(&format!("{symbol} / {timeframe}")),
    ];
    if let Some(range_label) = range_label {
        lines.push(String::new());
        push_chart_range_lines(&mut lines, range_label);
    }
    if let Some(backtest_lines) = render_chart_backtest_summary(backtest_summary) {
        lines.push(String::new());
        lines.extend(backtest_lines);
    }
    if let Some(error) = render_error {
        lines.push(format!(
            "\n{}: {}",
            html_bold("Chart image is unavailable"),
            html_escape(&truncate_text(error, 160))
        ));
    }
    lines.join("\n")
}

fn push_chart_range_lines(lines: &mut Vec<String>, range_label: &str) {
    let range = range_label.strip_suffix(" UTC").unwrap_or(range_label);
    lines.push(format!(
        "{} {}",
        "\u{23f1}\u{fe0f}",
        html_bold("Period (UTC)")
    ));
    if let Some((from, to)) = range.split_once(" - ") {
        lines.push(html_pre(&chart_plain_rows(&[
            ("From", from.to_string()),
            ("To", to.to_string()),
        ])));
    } else if let Some((date, times)) = range.split_once(' ') {
        if let Some((from_time, to_time)) = times.split_once('-') {
            lines.push(html_pre(&chart_plain_rows(&[
                ("From", format!("{date} {from_time}")),
                ("To", format!("{date} {to_time}")),
            ])));
        } else {
            lines.push(html_pre(&chart_plain_rows(&[(
                "Range",
                range_label.to_string(),
            )])));
        }
    } else {
        lines.push(html_pre(&chart_plain_rows(&[(
            "Range",
            range_label.to_string(),
        )])));
    }
}

fn chart_plain_rows(rows: &[(&str, String)]) -> String {
    rows.iter()
        .map(|(label, value)| format!("{label:<6}{value}"))
        .collect::<Vec<_>>()
        .join("\n")
}

fn chart_metric_rows(rows: &[(&str, &str, String)]) -> String {
    rows.iter()
        .map(|(circle, label, value)| format!("{circle} {label:<6}{value}"))
        .collect::<Vec<_>>()
        .join("\n")
}

fn render_chart_backtest_summary(backtest_summary: Option<&Value>) -> Option<Vec<String>> {
    let summary = backtest_summary?;
    let total_trades = summary
        .get("total_trades")
        .and_then(Value::as_u64)
        .unwrap_or_default();
    let net_profit = summary
        .get("net_profit")
        .and_then(Value::as_f64)
        .map(format_signed_number)
        .unwrap_or_else(|| "-".to_string());
    let net_profit_percent = summary
        .get("net_profit_percent")
        .and_then(Value::as_f64)
        .map(format_metric_percent)
        .unwrap_or_else(|| "-".to_string());
    let win_rate = summary
        .get("win_rate")
        .and_then(Value::as_f64)
        .map(format_metric_percent)
        .unwrap_or_else(|| "-".to_string());
    let profit_factor = summary
        .get("profit_factor")
        .and_then(Value::as_f64)
        .map(format_metric_number)
        .unwrap_or_else(|| "-".to_string());
    let max_drawdown_percent = summary
        .get("max_drawdown_percent")
        .and_then(Value::as_f64)
        .map(format_metric_percent)
        .unwrap_or_else(|| "-".to_string());
    let sharpe = summary
        .get("sharpe_ratio")
        .and_then(Value::as_f64)
        .map(format_metric_number)
        .unwrap_or_else(|| "-".to_string());
    let net_circle = metric_circle(
        summary.get("net_profit_percent").and_then(Value::as_f64),
        1.0,
        0.0,
        -3.0,
    );
    let win_circle = metric_circle(
        summary.get("win_rate").and_then(Value::as_f64),
        50.0,
        40.0,
        30.0,
    );
    let pf_circle = metric_circle(
        summary.get("profit_factor").and_then(Value::as_f64),
        1.5,
        1.0,
        0.7,
    );
    let sharpe_circle = metric_circle(
        summary.get("sharpe_ratio").and_then(Value::as_f64),
        1.0,
        0.3,
        0.0,
    );

    Some(vec![
        format!(
            "{} {}",
            "\u{1f4ca}",
            html_bold(&format!("Backtest: {}", backtest_quality_label(summary)))
        ),
        html_pre(&chart_metric_rows(&[
            (
                net_circle,
                "Net",
                format!("{net_profit} ({net_profit_percent})"),
            ),
            (
                win_circle,
                "Trades",
                format!("{total_trades} | Win {win_rate}"),
            ),
            (
                pf_circle,
                "PF/DD",
                format!("{profit_factor} / {max_drawdown_percent}"),
            ),
            (sharpe_circle, "Sharpe", sharpe),
        ])),
    ])
}

fn render_compact_backtest_summary(summary: Option<&Value>) -> Option<String> {
    let summary = summary?;
    let net_profit_percent = summary
        .get("net_profit_percent")
        .and_then(Value::as_f64)
        .map(format_metric_percent)?;
    let profit_factor = summary
        .get("profit_factor")
        .and_then(Value::as_f64)
        .map(format_metric_number)
        .unwrap_or_else(|| "-".to_string());
    let win_rate = summary
        .get("win_rate")
        .and_then(Value::as_f64)
        .map(format_metric_percent)
        .unwrap_or_else(|| "-".to_string());
    let total_trades = summary
        .get("total_trades")
        .and_then(Value::as_u64)
        .unwrap_or_default();
    Some(format!(
        "{} Net {net_profit_percent} | PF {profit_factor} | Win {win_rate} | Trades {total_trades}",
        backtest_quality_circle(summary)
    ))
}

fn backtest_quality_circle(summary: &Value) -> &'static str {
    match backtest_quality_score(summary) {
        3.. => "\u{1f7e2}",
        1..=2 => "\u{1f7e1}",
        -1..=0 => "\u{1f7e0}",
        _ => "\u{1f534}",
    }
}

fn backtest_quality_label(summary: &Value) -> &'static str {
    match backtest_quality_score(summary) {
        3.. => "Strong",
        1..=2 => "Good",
        -1..=0 => "Mixed",
        _ => "Weak",
    }
}

fn backtest_quality_score(summary: &Value) -> i32 {
    let net = summary
        .get("net_profit_percent")
        .and_then(Value::as_f64)
        .unwrap_or_default();
    let pf = summary
        .get("profit_factor")
        .and_then(Value::as_f64)
        .unwrap_or_default();
    let sharpe = summary
        .get("sharpe_ratio")
        .and_then(Value::as_f64)
        .unwrap_or_default();
    let trades = summary
        .get("total_trades")
        .and_then(Value::as_u64)
        .unwrap_or_default();
    let mut score = 0;
    score += metric_score(net, 1.0, 0.0, -3.0);
    score += metric_score(pf, 1.5, 1.0, 0.7);
    score += metric_score(sharpe, 1.0, 0.3, 0.0);
    if trades == 0 {
        score -= 1;
    }
    score
}

fn metric_circle(value: Option<f64>, green: f64, yellow: f64, orange: f64) -> &'static str {
    match value.map(|value| metric_score(value, green, yellow, orange)) {
        Some(1) => "\u{1f7e2}",
        Some(0) => "\u{1f7e1}",
        Some(-1) => "\u{1f7e0}",
        _ => "\u{1f534}",
    }
}

fn metric_score(value: f64, green: f64, yellow: f64, orange: f64) -> i32 {
    if value >= green {
        1
    } else if value >= yellow {
        0
    } else if value >= orange {
        -1
    } else {
        -2
    }
}

pub(super) fn render_strategy_params_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    input_overrides: Option<&Value>,
    input_schema: Option<&Value>,
    backtest_summary: Option<&Value>,
) -> String {
    let name = strategy_name(&response.result);
    let has_params = !merged_strategy_params(&response.result, input_schema).is_empty();
    let _ = input_overrides;
    let mut lines = vec![html_bold(&format!("{name} params"))];
    if let (Some(symbol), Some(timeframe)) = (symbol, timeframe) {
        let summary = render_compact_backtest_summary(backtest_summary)
            .map(|summary| format!(" {}", html_escape(&summary)))
            .unwrap_or_default();
        lines.push(format!(
            "{}{summary}",
            html_code(&format!("{symbol} / {timeframe}"))
        ));
    }
    if !has_params {
        lines.push("\nNo editable parameter grid is stored for this strategy yet.".to_string());
    }
    lines.join("\n")
}

pub(super) fn render_strategy_param_edit_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    input_overrides: Option<&Value>,
    input_schema: Option<&Value>,
    param_index: usize,
) -> String {
    let Some(param) = strategy_param(&response.result, input_schema, param_index) else {
        return "Input is unavailable.".to_string();
    };
    let id = str_value(param.get("id")).unwrap_or("-");
    let label = strategy_param_label(&param, input_schema).unwrap_or(id);
    let current = current_strategy_inputs(&response.result, input_overrides, input_schema)
        .get(id)
        .map(telegram_value_label)
        .unwrap_or_else(|| "-".to_string());
    let mut lines = vec![html_bold(label), html_code(&current)];
    if let (Some(symbol), Some(timeframe)) = (symbol, timeframe) {
        lines.push(html_code(&format!("{symbol} / {timeframe}")));
    }
    lines.push("\nSend an exact value as the next message.".to_string());
    lines.join("\n")
}

pub(super) fn render_strategy_param_options_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    input_overrides: Option<&Value>,
    input_schema: Option<&Value>,
    param_index: usize,
) -> String {
    let Some(param) = strategy_param(&response.result, input_schema, param_index) else {
        return "Input is unavailable.".to_string();
    };
    let id = str_value(param.get("id")).unwrap_or("-");
    let label = strategy_param_label(&param, input_schema).unwrap_or(id);
    let current = current_strategy_inputs(&response.result, input_overrides, input_schema)
        .get(id)
        .map(telegram_value_label)
        .unwrap_or_else(|| "-".to_string());
    let mut lines = vec![html_bold(label), html_line("Selected", &current)];
    if let (Some(symbol), Some(timeframe)) = (symbol, timeframe) {
        lines.push(html_code(&format!("{symbol} / {timeframe}")));
    }
    lines.push("\nChoose a value below.".to_string());
    lines.join("\n")
}

fn strategy_param(
    result: &Value,
    input_schema: Option<&Value>,
    param_index: usize,
) -> Option<Value> {
    merged_strategy_params(result, input_schema)
        .into_iter()
        .nth(param_index)
}
fn current_strategy_inputs(
    result: &Value,
    input_overrides: Option<&Value>,
    input_schema: Option<&Value>,
) -> serde_json::Map<String, Value> {
    let mut inputs = serde_json::Map::new();
    if let Some(best_inputs) = result
        .pointer("/opportunity_radar/best_opportunity/inputs")
        .and_then(Value::as_array)
    {
        for input in best_inputs {
            let Some(id) = str_value(input.get("id")) else {
                continue;
            };
            if let Some(value) = input.get("value").filter(|value| !value.is_null()) {
                inputs.insert(id.to_string(), value.clone());
            }
        }
    }
    if let Some(schema) = input_schema.and_then(Value::as_array) {
        for input in schema {
            let Some(id) = str_value(input.get("id")) else {
                continue;
            };
            if inputs.contains_key(id) {
                continue;
            }
            if let Some(default) = input.get("default").filter(|value| !value.is_null()) {
                inputs.insert(id.to_string(), default.clone());
            }
        }
    }
    if let Some(object) = input_overrides.and_then(Value::as_object) {
        for (id, value) in object {
            if !value.is_null() {
                inputs.insert(id.clone(), value.clone());
            }
        }
    }
    inputs
}

fn strategy_param_label<'a>(param: &'a Value, input_schema: Option<&'a Value>) -> Option<&'a str> {
    let id = str_value(param.get("id")).unwrap_or("");
    schema_param(input_schema, id)
        .and_then(|input| str_value(input.get("title")))
        .map(str::trim)
        .filter(|value| !value.is_empty() && !is_generic_input_label(value))
        .or_else(|| {
            str_value(param.get("label"))
                .map(str::trim)
                .filter(|value| !value.is_empty())
        })
}

fn schema_param<'a>(input_schema: Option<&'a Value>, id: &str) -> Option<&'a Value> {
    input_schema
        .and_then(Value::as_array)?
        .iter()
        .find(|input| str_value(input.get("id")) == Some(id))
}

fn is_generic_input_label(value: &str) -> bool {
    let Some(number) = value.trim().strip_prefix("Input ") else {
        return false;
    };
    !number.is_empty() && number.chars().all(|ch| ch.is_ascii_digit())
}

fn telegram_value_label(value: &Value) -> String {
    match value {
        Value::String(value) => value.clone(),
        Value::Number(value) => value.to_string(),
        Value::Bool(value) => {
            if *value {
                "On".to_string()
            } else {
                "Off".to_string()
            }
        }
        Value::Null => "-".to_string(),
        other => truncate_text(&other.to_string(), 48),
    }
}

pub(super) fn render_strategy_optimizer_result(response: &OpsExecuteResponse) -> String {
    let name = strategy_name(&response.result);
    let Some(run) = response
        .result
        .get("latest_optimizer_run")
        .filter(|value| !value.is_null())
    else {
        return format!("Optimizer\n\n{name}\nNo optimizer run is stored yet.");
    };
    let status = str_value(run.get("status")).unwrap_or("unknown");
    let source = str_value(run.get("trigger_source")).unwrap_or("-");
    let progress = run
        .get("progress")
        .and_then(Value::as_f64)
        .map(|value| format!("{:.0}%", value * 100.0))
        .unwrap_or_else(|| "-".to_string());
    let processed = run.get("processed_configs").and_then(Value::as_i64);
    let total = run.get("total_configs").and_then(Value::as_i64);
    let configs = match (processed, total) {
        (Some(processed), Some(total)) => format!("{processed}/{total} configs"),
        _ => "-".to_string(),
    };
    let mut lines = vec![
        format!("Optimizer\n\n{name}"),
        format!("Status: {status} | {progress}"),
        format!("Source: {source}"),
        format!("Progress: {configs}"),
    ];
    if let Some(request) = run.get("request") {
        let symbols = string_array_label(request.get("symbols"), 5);
        let timeframes = string_array_label(request.get("timeframes"), 5);
        let sort_by = str_value(request.get("sort_by")).unwrap_or("-");
        let top_k = request
            .get("top_k")
            .and_then(Value::as_i64)
            .map(|value| value.to_string())
            .unwrap_or_else(|| "-".to_string());
        lines.push(format!("\nScope: {symbols} / {timeframes}"));
        lines.push(format!("Sort: {sort_by} | top {top_k}"));
    }
    if let Some(error) = str_value(run.get("error")) {
        lines.push(format!("\nError: {}", truncate_text(error, 160)));
    }
    lines.join("\n")
}

pub(super) fn render_strategy_market_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    market_stat: Option<&SymbolMarketStat>,
) -> String {
    let name = strategy_name(&response.result);
    let symbol = symbol.unwrap_or("-");
    let timeframe = timeframe.unwrap_or("-");
    let mut lines = vec![
        format!("Strategy market\n\n{name}"),
        format!("Selected: {symbol} / {timeframe}"),
    ];
    if let Some(stat) = market_stat {
        let price = stat
            .last_price
            .map(format_price)
            .unwrap_or_else(|| "-".to_string());
        let change = stat
            .price_change_percent
            .map(format_percent)
            .unwrap_or_else(|| "-".to_string());
        let volume = stat
            .quote_volume
            .map(format_volume)
            .unwrap_or_else(|| "-".to_string());
        let spread = stat
            .spread_percent
            .map(format_percent)
            .unwrap_or_else(|| "-".to_string());
        lines.push(format!("Price: {price} | 24h {change}"));
        lines.push(format!("Volume: {volume} | spread {spread}"));
    } else {
        lines.push("Market stats are unavailable for the selected symbol.".to_string());
    }
    lines.join("\n")
}

pub(super) fn render_strategy_chart_market_result(
    response: &OpsExecuteResponse,
    symbol: Option<&str>,
    timeframe: Option<&str>,
) -> String {
    let name = strategy_name(&response.result);
    let symbol = symbol.unwrap_or("-");
    let timeframe = timeframe.unwrap_or("-");
    [
        html_bold("Market settings"),
        html_bold(name),
        html_code(&format!("{symbol} / {timeframe}")),
        String::new(),
        "Choose a symbol or timeframe below.".to_string(),
    ]
    .join("\n")
}

pub(super) fn render_strategy_chart_market_settings_result(
    response: &OpsExecuteResponse,
    params: &Value,
) -> String {
    let name = strategy_name(&response.result);
    let symbol = str_value(params.get("symbol")).unwrap_or("-");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("-");
    [
        html_bold("Market button settings"),
        html_bold(name),
        html_code(&format!("{symbol} / {timeframe}")),
        String::new(),
        "Choose what to configure.".to_string(),
    ]
    .join("\n")
}

pub(super) fn render_strategy_chart_market_pairs_settings_result(
    response: &OpsExecuteResponse,
    params: &Value,
) -> String {
    let name = strategy_name(&response.result);
    let symbol = str_value(params.get("symbol")).unwrap_or("-");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("-");
    let symbols = market_setting_label(params, "market_symbols");
    [
        html_bold("Trading pairs"),
        html_bold(name),
        html_code(&format!("{symbol} / {timeframe}")),
        String::new(),
        html_code(&symbols),
        String::new(),
        "These pairs appear as quick buttons under the chart.".to_string(),
    ]
    .join("\n")
}

pub(super) fn render_strategy_chart_market_timeframes_settings_result(
    response: &OpsExecuteResponse,
    params: &Value,
) -> String {
    let name = strategy_name(&response.result);
    let symbol = str_value(params.get("symbol")).unwrap_or("-");
    let timeframe = str_value(params.get("timeframe")).unwrap_or("-");
    let timeframes = market_setting_label(params, "market_timeframes");
    [
        html_bold("Timeframes"),
        html_bold(name),
        html_code(&format!("{symbol} / {timeframe}")),
        String::new(),
        html_code(&timeframes),
        String::new(),
        "Toggle the timeframes that appear as quick buttons under the chart.".to_string(),
    ]
    .join("\n")
}

fn market_setting_label(params: &Value, key: &str) -> String {
    let value = string_array_label(params.get(key), 12);
    if value == "-" {
        "Default list".to_string()
    } else {
        value
    }
}

pub(super) fn render_strategy_explain_result(response: &OpsExecuteResponse) -> String {
    let result = &response.result;
    let name = strategy_name(result);
    let evidence = result.pointer("/passport/evidence");
    let symbols = string_array_label(evidence.and_then(|value| value.get("symbols")), 6);
    let timeframes = string_array_label(evidence.and_then(|value| value.get("timeframes")), 6);
    let market_slots = evidence
        .and_then(|value| value.get("market_slots"))
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let optimizer = result
        .get("latest_optimizer_run")
        .filter(|value| !value.is_null());
    let optimizer_status = optimizer
        .and_then(|value| str_value(value.get("status")))
        .unwrap_or("not run");
    let best = result.pointer("/opportunity_radar/best_opportunity");
    let best_label = best
        .and_then(|value| {
            Some(format!(
                "{} / {}",
                str_value(value.get("symbol"))?,
                str_value(value.get("timeframe"))?
            ))
        })
        .unwrap_or_else(|| "not selected yet".to_string());
    let bots = result
        .get("bots")
        .and_then(Value::as_array)
        .map(Vec::len)
        .unwrap_or_default();

    format!(
        "Strategy explain\n\n{name}\nMarkets: {symbols}\nTimeframes: {timeframes}\nMarket slots: {market_slots}\nOptimizer: {optimizer_status}\nBest candidate: {best_label}\nLinked bots: {bots}\n\nNext useful actions: open Chart, inspect Params, then run Optimizer when the market scope changes."
    )
}

pub(super) fn render_capability_result(
    response: &OpsExecuteResponse,
    command: &str,
    params: &Value,
) -> String {
    if response.status == "confirmation_required" {
        return render_confirmation_required(response, command, params);
    }
    match response.capability_id.as_str() {
        "strategy.status" => render_strategy_status_result(response),
        "strategy.list" => render_strategy_list_result(response),
        "scan.status" => render_scan_status_result(response),
        "workspace.stats" => render_workspace_stats_result(response),
        "market.price" => render_market_price_result(response),
        "market.quote" => render_market_quote_result(response),
        "market.ticker_24h" => render_market_ticker_24h_result(response),
        "market.symbol_search" => render_market_symbol_search_result(response),
        "ops.jobs" => render_jobs_result(response),
        "ops.job_status" => render_job_status_result(response),
        "telegram.help" => render_telegram_help_result(response),
        "telegram.session" => render_telegram_session_result(response),
        "bot.status" => render_bot_status_result(response),
        "bot.list" => render_bots_result(response),
        "delivery.latest_events" => render_delivery_events_result(response),
        "system.ai_usage" => render_ai_usage_result(response),
        "optimizer.run" | "optimizer.verify_exact" | "bot.start" | "bot.stop" => {
            render_write_result(response, command)
        }
        _ => render_generic_result(response, command),
    }
}

pub(super) fn render_confirmation_required(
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

fn strategy_name(result: &Value) -> &str {
    result
        .get("script")
        .and_then(|value| str_value(value.get("name")))
        .unwrap_or("Strategy")
}

fn string_array_label(value: Option<&Value>, limit: usize) -> String {
    let items = value
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .filter_map(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .take(limit)
        .collect::<Vec<_>>();
    if items.is_empty() {
        "-".to_string()
    } else {
        items.join(", ")
    }
}

fn param_range_label(param: &Value) -> String {
    let min = param.get("min").and_then(Value::as_f64).map(format_price);
    let max = param.get("max").and_then(Value::as_f64).map(format_price);
    let step = param.get("step").and_then(Value::as_f64).map(format_price);
    match (min, max, step) {
        (Some(min), Some(max), Some(step)) => format!(" | {min}-{max}, step {step}"),
        (Some(min), Some(max), None) => format!(" | {min}-{max}"),
        _ => String::new(),
    }
}

pub(super) fn render_generic_result(response: &OpsExecuteResponse, command: &str) -> String {
    format!("{command}\n\nStatus: {}", response.status)
}

pub(super) fn render_write_result(response: &OpsExecuteResponse, command: &str) -> String {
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

pub(super) fn command_for_capability(capability_id: &str) -> &'static str {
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

fn format_price(value: f64) -> String {
    let formatted = if value.abs() >= 1000.0 {
        format!("{value:.2}")
    } else if value.abs() >= 1.0 {
        format!("{value:.4}")
    } else if value.abs() >= 0.01 {
        format!("{value:.6}")
    } else {
        format!("{value:.8}")
    };
    trim_number(&formatted)
}

fn format_metric_number(value: f64) -> String {
    if !value.is_finite() {
        return "-".to_string();
    }
    trim_number(&format!("{value:.2}"))
}

fn format_signed_number(value: f64) -> String {
    if !value.is_finite() {
        return "-".to_string();
    }
    let formatted = trim_number(&format!("{value:.2}"));
    if value > 0.0 {
        format!("+{formatted}")
    } else {
        formatted
    }
}

fn format_metric_percent(value: f64) -> String {
    if !value.is_finite() {
        return "-".to_string();
    }
    format!("{}%", trim_number(&format!("{value:.2}")))
}

fn format_percent(value: f64) -> String {
    format!("{}%", trim_number(&format!("{value:.2}")))
}

fn format_volume(value: f64) -> String {
    if value.abs() >= 1_000_000_000.0 {
        format!(
            "{}B",
            trim_number(&format!("{:.2}", value / 1_000_000_000.0))
        )
    } else if value.abs() >= 1_000_000.0 {
        format!("{}M", trim_number(&format!("{:.2}", value / 1_000_000.0)))
    } else if value.abs() >= 1_000.0 {
        format!("{}K", trim_number(&format!("{:.2}", value / 1_000.0)))
    } else {
        trim_number(&format!("{value:.2}"))
    }
}

fn trim_number(value: &str) -> String {
    let trimmed = value
        .trim_end_matches('0')
        .trim_end_matches('.')
        .to_string();
    if trimmed.is_empty() || trimmed == "-" {
        "0".to_string()
    } else {
        trimmed
    }
}

pub(super) fn strategy_list_params(limit: i64, offset: i64, query: Option<String>) -> Value {
    let page_size = limit.clamp(1, 25);
    let mut params = json!({
        "limit": page_size + 1,
        "page_size": page_size,
        "offset": offset.max(0)
    });
    if let Some(query) = query {
        params["query"] = json!(query);
    }
    params
}
