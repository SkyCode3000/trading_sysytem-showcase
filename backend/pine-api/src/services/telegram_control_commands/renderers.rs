use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::services::ops::OpsExecuteResponse;
use crate::services::telegram_control::TelegramControlMessage;

use super::helpers::{
    format_score, render_stats_summary, short_text, short_value, str_value, truncate_text,
};

pub(super) fn telegram_help_text() -> String {
    telegram_help_commands().join("\n")
}

pub(super) fn telegram_help_commands() -> Vec<&'static str> {
    vec![
        "Telegram Control commands:",
        "/help - show commands",
        "/whoami - show linked chat and user",
        "/strategies [limit] [query] - list saved strategies",
        "/bots [limit] - list bots",
        "/bot_status <bot_id> - read one bot status",
        "/scan_status <script_id> - read latest scan status",
        "/scan_run <script_id> - request an optimizer scan run",
        "/stats - workspace operations summary",
        "/price <symbol> - current market price, bid/ask, 24h change",
        "/quote <symbol> - bid/ask, midpoint, and spread",
        "/ticker <symbol> - 24h high/low/change/volume",
        "/symbol_search <query> - find available market symbols",
        "/jobs [limit] - recent Telegram Ops jobs",
        "/job <job_id> - read one Ops job",
        "/ai_usage [hours] - AI token usage and latency report",
        "/events [limit] - latest Telegram delivery events",
        "/status <script_id> - read strategy control status",
        "/bot_start <script_id> [bot_id] - request bot start confirmation",
        "/bot_stop <script_id> [bot_id] - request bot stop confirmation",
        "/confirm <token> - execute a pending confirmed command",
        "/refresh - rerun the last contextual read command",
        "/details - show details for the selected bot, strategy, or job",
        "/latest - show the latest scan/job/entity from context",
        "/menu - show this command menu",
        "/clear or /new - clear conversation context",
    ]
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
    format!(
        "Telegram Control session\nStratix user: {user_id}\nTelegram user: {telegram_user}\nChat: {chat_id} ({chat_type})"
    )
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

    let mut lines = vec![format!("Bots: {}", bots.len())];
    for bot in bots.iter().take(10) {
        let id = short_value(bot.get("id"));
        let status = str_value(bot.get("status")).unwrap_or("unknown");
        let symbol = str_value(bot.get("symbol")).unwrap_or("-");
        let timeframe = str_value(bot.get("timeframe")).unwrap_or("-");
        let mode = str_value(bot.get("mode")).unwrap_or("-");
        lines.push(format!("{id}: {status} {symbol}/{timeframe} {mode}"));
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
        format!("Bot {id}: {status}"),
        format!("Market: {symbol}/{timeframe} {mode}"),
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
    let mut lines = vec![format!("Scan status for {script_name} ({script_id})")];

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
        lines.push(format!(
            "Certification: {status}/{stage}, progress={progress}"
        ));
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
        lines.push(format!(
            "Optimizer: {status}, source={source}, progress={progress}"
        ));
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
        lines.push(format!("Health: {state}, score={score}"));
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
        lines.push(format!("Passport: {readiness}, next={next}"));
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
        "Workspace stats\nStrategies: {strategies}\nBots: {bots_running}/{bots_total} running\nOps 24h: {recent_ops}"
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
    let mut lines = vec![format!("Ops jobs: {}", jobs.len())];
    for job in jobs.iter().take(10) {
        let id = short_value(job.get("id"));
        let capability = str_value(job.get("capability_id")).unwrap_or("-");
        let status = str_value(job.get("status")).unwrap_or("unknown");
        lines.push(format!("{id}: {status} {capability}"));
    }
    lines.push("Use /job <job_id> for details.".to_string());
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
        format!("Ops job {id}: {status}"),
        format!("Capability: {capability}"),
        format!("Surface: {surface}, risk={risk}"),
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
        return "No Telegram delivery events found.".to_string();
    }

    let mut lines = vec![format!("Telegram delivery events: {}", events.len())];
    for event in events.iter().take(10) {
        let id = short_value(event.get("id"));
        let status = str_value(event.get("status")).unwrap_or("unknown");
        let kind = str_value(event.get("event_kind")).unwrap_or("event");
        let attempts = event
            .get("attempt_count")
            .and_then(Value::as_i64)
            .unwrap_or_default();
        lines.push(format!("{id}: {status} {kind}, attempts={attempts}"));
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
        "AI usage, last {hours}h\nRuns: {total_runs} ok={succeeded} failed={failed}\nTokens: {total_tokens} total, in={input_tokens}, out={output_tokens}, reasoning={reasoning_tokens}\nLatency: avg {avg_latency}, total {total_latency} ms"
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
        "{symbol} price: {price} ({exchange} spot)\n24h: {change}, volume={volume}\nBid/ask: {bid} / {ask}, spread={spread}\nFetched: {fetched_at}"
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
        "{symbol} quote ({exchange} spot)\nBid/ask: {bid} / {ask}\nMid: {mid}, spread={spread} ({spread_percent})\nLast: {last_price}\nFetched: {fetched_at}"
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
        "{symbol} 24h ticker ({exchange} spot)\nLast: {last}, change={change}\nRange: low={low}, high={high}, open={open}\nVolume={volume}, volatility={volatility}\nFetched: {fetched_at}"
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
        return format!("No market symbols found for '{query}'.");
    }
    let symbols = candidates
        .iter()
        .filter_map(Value::as_str)
        .take(10)
        .collect::<Vec<_>>()
        .join(", ");
    format!("Market symbols for '{query}': {symbols}")
}

pub(super) fn render_strategy_list_result(response: &OpsExecuteResponse) -> String {
    let strategies = response
        .result
        .get("strategies")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if strategies.is_empty() {
        return "Strategies: none found.".to_string();
    }

    let mut lines = vec![format!("Strategies: {}", strategies.len())];
    for strategy in strategies.iter().take(10) {
        let id = short_value(strategy.get("id"));
        let name = str_value(strategy.get("name")).unwrap_or("-");
        let version = strategy
            .get("version")
            .and_then(Value::as_i64)
            .map(|value| format!("v{value}"))
            .unwrap_or_else(|| "v?".to_string());
        let visibility = if strategy
            .get("is_public")
            .and_then(Value::as_bool)
            .unwrap_or(false)
        {
            "public"
        } else {
            "private"
        };
        lines.push(format!("{id}: {name} {version} {visibility}"));
    }
    if strategies.len() > 10 {
        lines.push("More strategies exist; narrow with /strategies <limit> <query>.".to_string());
    }
    lines.push("Use /status <script_id> for compile and health.".to_string());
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
        format!("Strategy {name} ({script_id})"),
        format!("Compile: {compile_status}/{compile_stage}"),
        format!("Passport: {readiness}, risk={risk}"),
        format!("Decision: {decision_label}"),
        format!("Bots: {}", bots.len()),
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
        lines.push(format!("Health: {state}, score={score}"));
    }
    if let Some(reason) = decision.and_then(|value| str_value(value.get("reason"))) {
        lines.push(format!("Reason: {}", truncate_text(reason, 160)));
    }
    lines.join("\n")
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
        "Confirmation required for {command} ({risk}).\nTarget: {target}{expires}\nNothing was changed yet.\nTo execute, tap Confirm or send:\n/confirm {token}\nTo cancel, tap Cancel or send:\n/cancel {token}"
    )
}

fn confirmation_expiry_label(response: &OpsExecuteResponse) -> Option<String> {
    let expires_at = response.result.get("expires_at")?.as_i64()?;
    let date = DateTime::<Utc>::from_timestamp_millis(expires_at)?;
    Some(date.format("%Y-%m-%d %H:%M UTC").to_string())
}

pub(super) fn render_generic_result(response: &OpsExecuteResponse, command: &str) -> String {
    format!("{command}: {}", response.status)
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
    let mut lines = vec![format!("{command}: {status}"), message.to_string()];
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
    lines.push(format!("Ops job: {}", response.execution_id));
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

pub(super) fn strategy_list_params(limit: i64, query: Option<String>) -> Value {
    let mut params = json!({ "limit": limit });
    if let Some(query) = query {
        params["query"] = json!(query);
    }
    params
}
