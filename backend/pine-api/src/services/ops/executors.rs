use serde_json::{json, Value};
use tokio::time::{sleep, Duration};
use uuid::Uuid;

use crate::data::{normalize_binance_symbol, SymbolMarketStat};
use crate::error::ApiError;
use crate::handlers::{
    execute_strategy_control_action, load_strategy_control_snapshot, StrategyControlActionRequest,
};
use crate::repositories::bot_repo::BotRepository;
use crate::repositories::ops_execution_repo::OpsExecutionRepository;
use crate::repositories::strategy_certification_job_repo::StrategyCertificationJobRepository;
use crate::repositories::telegram_control_inbound_repo::TelegramControlInboundRepository;
use crate::services::delivery_audit::{self, DeliveryEventsQuery};
use crate::state::AppState;

use super::helpers::{
    bot_json, certification_job_json, compact_passport_json, handler_error_to_api_error,
    ops_execution_json, optional_param, required_string_param, required_uuid_param,
    strategy_summary_json,
};

pub(super) async fn execute_strategy_status(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let script_id = params
        .get("script_id")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| ApiError::invalid_request("script_id is required."))?;

    load_strategy_control_snapshot(state, user_id, script_id)
        .await
        .map_err(|(_status, axum::Json(error))| ApiError::invalid_request(error.message))
        .and_then(|snapshot| {
            serde_json::to_value(snapshot)
                .map_err(|error| ApiError::internal(format!("Failed to serialize status: {error}")))
        })
}

pub(super) async fn execute_strategy_list(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let limit = params
        .get("limit")
        .and_then(Value::as_i64)
        .unwrap_or(10)
        .clamp(1, 50);
    let offset = params
        .get("offset")
        .and_then(Value::as_i64)
        .unwrap_or(0)
        .max(0);
    let query = optional_param(params, "query");

    let strategies = state
        .script_repo()
        .list_owned_summaries_windowed(
            user_id,
            query.as_deref(),
            Some("strategy"),
            false,
            limit,
            offset,
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let items = strategies
        .into_iter()
        .map(strategy_summary_json)
        .collect::<Vec<_>>();

    Ok(json!({
        "strategies": items,
        "limit": limit,
        "offset": offset,
        "query": query,
        "scope": "owned",
    }))
}

pub(super) async fn execute_scan_status(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let script_id = required_uuid_param(params, "script_id")?;
    let snapshot = load_strategy_control_snapshot(state, user_id, &script_id.to_string())
        .await
        .map_err(|(_status, axum::Json(error))| ApiError::invalid_request(error.message))?;
    let snapshot = serde_json::to_value(snapshot)
        .map_err(|error| ApiError::internal(format!("Failed to serialize scan status: {error}")))?;

    let certification_job = StrategyCertificationJobRepository::new(state.db().pool().clone())
        .latest_for_script(user_id, script_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(certification_job_json);

    Ok(json!({
        "script": snapshot.get("script").cloned().unwrap_or(Value::Null),
        "latest_optimizer_run": snapshot.get("latest_optimizer_run").cloned().unwrap_or(Value::Null),
        "latest_health": snapshot.get("latest_health").cloned().unwrap_or(Value::Null),
        "passport": snapshot.get("passport").map(compact_passport_json).unwrap_or(Value::Null),
        "certification_job": certification_job,
        "updated_at": snapshot.get("updated_at").cloned().unwrap_or(Value::Null),
    }))
}

pub(super) async fn execute_workspace_stats(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let pool = state.db().pool();
    let ai_lookback_hours = params
        .get("ai_lookback_hours")
        .or_else(|| params.get("lookback_hours"))
        .and_then(Value::as_i64)
        .unwrap_or(24)
        .clamp(1, 24 * 90);
    let strategies: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM scripts WHERE owner_id = $1 AND deleted_at IS NULL AND kind = 'strategy'",
    )
    .bind(user_id)
    .fetch_one(pool)
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;
    let bots_total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM bots WHERE owner_id = $1")
        .bind(user_id)
        .fetch_one(pool)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let bots_running: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM bots WHERE owner_id = $1 AND status = 'running'")
            .bind(user_id)
            .fetch_one(pool)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
    let recent_ops: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM ops_executions WHERE user_id = $1 AND created_at > now() - interval '24 hours'",
    )
    .bind(user_id)
    .fetch_one(pool)
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;
    let ai_usage = state
        .ai_gateway_run_repo()
        .usage_summary_for_user(user_id, ai_lookback_hours)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let telegram_control = TelegramControlInboundRepository::new(pool.clone())
        .usage_summary_for_user(user_id, ai_lookback_hours)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let recent_strategies = state
        .script_repo()
        .list_owned_summaries_windowed(user_id, None, Some("strategy"), false, 3, 0)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .map(strategy_summary_json)
        .collect::<Vec<_>>();
    let bot_repo = BotRepository::new(pool.clone());
    let recent_bots = bot_repo
        .list_owned_limited(user_id, 3)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let mut recent_bot_items = Vec::with_capacity(recent_bots.len());
    for bot in recent_bots {
        let strategy_name = load_bot_strategy_name(state, user_id, &bot).await?;
        let latest_run = bot_repo
            .latest_run(bot.id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
        let first_run_started_at = bot_repo
            .first_run_started_at(bot.id)
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
        recent_bot_items.push(bot_json(
            bot,
            latest_run,
            first_run_started_at,
            strategy_name,
        ));
    }

    Ok(json!({
        "strategies": strategies,
        "bots_total": bots_total,
        "bots_running": bots_running,
        "recent_ops_24h": recent_ops,
        "recent_strategies": recent_strategies,
        "recent_bots": recent_bot_items,
        "ai_usage": ai_usage,
        "telegram_control": telegram_control,
    }))
}

pub(super) async fn execute_ops_jobs(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let limit = params
        .get("limit")
        .and_then(Value::as_i64)
        .unwrap_or(10)
        .clamp(1, 50);
    let surface = optional_param(params, "surface");
    let repo = OpsExecutionRepository::new(state.db().pool().clone());
    let jobs = repo
        .list_recent(user_id, limit, surface.as_deref())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .map(ops_execution_json)
        .collect::<Vec<_>>();

    Ok(json!({
        "jobs": jobs,
        "limit": limit,
        "surface": surface,
    }))
}

pub(super) async fn execute_ops_job_status(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let job_id = required_uuid_param(params, "job_id")?;
    let repo = OpsExecutionRepository::new(state.db().pool().clone());
    let Some(job) = repo
        .get_owned(user_id, job_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Err(ApiError::not_found("Ops job not found."));
    };

    Ok(json!({
        "job": ops_execution_json(job),
    }))
}

pub(super) fn execute_telegram_help(params: &Value) -> Result<Value, ApiError> {
    let commands = params
        .get("commands")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    Ok(json!({ "commands": commands }))
}

pub(super) fn execute_telegram_session(user_id: Uuid, params: &Value) -> Result<Value, ApiError> {
    Ok(json!({
        "stratix_user_id": user_id.to_string(),
        "chat_id": optional_param(params, "chat_id"),
        "chat_type": optional_param(params, "chat_type"),
        "telegram_user_id": params.get("telegram_user_id").and_then(Value::as_i64),
        "telegram_username": optional_param(params, "telegram_username"),
    }))
}

pub(super) async fn execute_strategy_control_command(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
    action: &str,
) -> Result<Value, ApiError> {
    let script_id = required_string_param(params, "script_id")?;
    let bot_id = optional_param(params, "bot_id");
    let response = execute_strategy_control_action(
        state,
        user_id,
        &script_id,
        StrategyControlActionRequest {
            action: Some(action.to_string()),
            bot_id,
        },
    )
    .await
    .map_err(handler_error_to_api_error)?;

    serde_json::to_value(response)
        .map_err(|error| ApiError::internal(format!("Failed to serialize action: {error}")))
}

pub(super) async fn execute_bot_list(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let limit = params
        .get("limit")
        .and_then(Value::as_i64)
        .unwrap_or(50)
        .clamp(1, 200) as usize;
    let status = optional_param(params, "status");
    let symbol = optional_param(params, "symbol").map(|value| value.to_uppercase());

    let repo = BotRepository::new(state.db().pool().clone());
    let mut bots = repo
        .list_owned(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if let Some(status) = status.as_deref() {
        bots.retain(|bot| bot.status == status);
    }
    if let Some(symbol) = symbol.as_deref() {
        bots.retain(|bot| bot.symbol.to_uppercase() == symbol);
    }
    bots.truncate(limit);

    let mut items = Vec::with_capacity(bots.len());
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
        items.push(bot_json(
            bot,
            latest_run,
            first_run_started_at,
            strategy_name,
        ));
    }

    Ok(json!({
        "bots": items,
        "page_size": limit,
    }))
}

pub(super) async fn execute_bot_status(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let bot_id = required_uuid_param(params, "bot_id")?;
    let repo = BotRepository::new(state.db().pool().clone());
    let Some(bot) = repo
        .get(bot_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Err(ApiError::not_found("Bot not found."));
    };
    if bot.owner_id != user_id {
        return Err(ApiError::not_found("Bot not found."));
    }

    let latest_run = repo
        .latest_run(bot.id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let first_run_started_at = repo
        .first_run_started_at(bot.id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let strategy_name = load_bot_strategy_name(state, user_id, &bot).await?;
    Ok(json!({
        "bot": bot_json(bot, latest_run, first_run_started_at, strategy_name),
    }))
}

pub(super) async fn execute_bot_start(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let bot_id = required_uuid_param(params, "bot_id")?;
    let repo = BotRepository::new(state.db().pool().clone());
    let bot = load_owned_bot(&repo, user_id, bot_id).await?;
    if matches!(bot.status.as_str(), "running" | "starting") {
        return bot_action_response(
            state,
            user_id,
            &repo,
            bot,
            "start_bot",
            "noop",
            "Bot is already running.",
        )
        .await;
    }

    repo.update_status(bot_id, user_id, "starting")
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    state
        .notification_service()
        .suppress_next_bot_status(user_id, bot_id, "running")
        .await;
    match state
        .bot_manager()
        .start_bot(state.clone(), bot_id, user_id)
        .await
    {
        Ok(()) => {
            let _ = repo
                .insert_log(
                    bot_id,
                    None,
                    "info",
                    "Telegram Control started paper bot",
                    json!({ "source": "telegram_control" }),
                )
                .await;
            let bot = wait_for_bot_status(&repo, user_id, bot_id, &["running", "error"]).await?;
            bot_action_response(
                state,
                user_id,
                &repo,
                bot,
                "start_bot",
                "accepted",
                "Paper bot start requested.",
            )
            .await
        }
        Err(error) => {
            let _ = repo.update_status(bot_id, user_id, "error").await;
            Err(ApiError::internal(format!(
                "Failed to start paper bot: {error}"
            )))
        }
    }
}

pub(super) async fn execute_bot_stop(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let bot_id = required_uuid_param(params, "bot_id")?;
    let repo = BotRepository::new(state.db().pool().clone());
    let bot = load_owned_bot(&repo, user_id, bot_id).await?;
    if matches!(bot.status.as_str(), "stopped") {
        return bot_action_response(
            state,
            user_id,
            &repo,
            bot,
            "stop_bot",
            "noop",
            "Bot is already stopped.",
        )
        .await;
    }

    repo.update_status(bot_id, user_id, "stopping")
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    state
        .notification_service()
        .suppress_next_bot_status(user_id, bot_id, "stopped")
        .await;
    state.bot_manager().stop_bot(bot_id).await;
    repo.update_status(bot_id, user_id, "stopped")
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let _ = repo
        .stop_active_runs(bot_id, "stopped", Some("stopped_by_telegram_control"))
        .await;
    let _ = repo
        .insert_log(
            bot_id,
            None,
            "info",
            "Telegram Control stopped paper bot",
            json!({ "source": "telegram_control" }),
        )
        .await;
    let bot = load_owned_bot(&repo, user_id, bot_id).await?;
    bot_action_response(
        state,
        user_id,
        &repo,
        bot,
        "stop_bot",
        "accepted",
        "Paper bot stopped.",
    )
    .await
}

async fn wait_for_bot_status(
    repo: &BotRepository,
    user_id: Uuid,
    bot_id: Uuid,
    expected: &[&str],
) -> Result<crate::repositories::bot_repo::BotRecord, ApiError> {
    let mut bot = load_owned_bot(repo, user_id, bot_id).await?;
    for _ in 0..20 {
        if expected.iter().any(|status| bot.status == *status) {
            return Ok(bot);
        }
        sleep(Duration::from_millis(150)).await;
        bot = load_owned_bot(repo, user_id, bot_id).await?;
    }
    Ok(bot)
}

async fn load_owned_bot(
    repo: &BotRepository,
    user_id: Uuid,
    bot_id: Uuid,
) -> Result<crate::repositories::bot_repo::BotRecord, ApiError> {
    let Some(bot) = repo
        .get(bot_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
    else {
        return Err(ApiError::not_found("Bot not found."));
    };
    if bot.owner_id != user_id {
        return Err(ApiError::not_found("Bot not found."));
    }
    Ok(bot)
}

async fn bot_action_response(
    state: &AppState,
    user_id: Uuid,
    repo: &BotRepository,
    bot: crate::repositories::bot_repo::BotRecord,
    action: &str,
    outcome: &str,
    message: &str,
) -> Result<Value, ApiError> {
    let latest_run = repo
        .latest_run(bot.id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let first_run_started_at = repo
        .first_run_started_at(bot.id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let strategy_name = load_bot_strategy_name(state, user_id, &bot).await?;
    let bot_id = bot.id;
    Ok(json!({
        "message": message,
        "bot": bot_json(bot, latest_run, first_run_started_at, strategy_name),
        "action": {
            "action": action,
            "outcome": outcome,
            "applied": outcome != "noop",
            "reason": message,
            "bot_id": bot_id.to_string()
        }
    }))
}

pub(super) async fn load_bot_strategy_name(
    state: &AppState,
    user_id: Uuid,
    bot: &crate::repositories::bot_repo::BotRecord,
) -> Result<Option<String>, ApiError> {
    let config_name = bot
        .config
        .pointer("/script_name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned);
    let Some(script_id) = bot.script_id else {
        return Ok(config_name);
    };
    let script = state
        .script_repo()
        .get(script_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(match script {
        Some(script) if script.script.owner_id == user_id => Some(script.script.name),
        _ => config_name,
    })
}

pub(super) async fn execute_delivery_latest_events(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let limit = params
        .get("limit")
        .and_then(Value::as_i64)
        .unwrap_or(25)
        .clamp(1, 100);
    let channel = optional_param(params, "channel");
    let status = optional_param(params, "status");
    let source_kind = optional_param(params, "source_kind");
    let source_id = optional_param(params, "source_id");

    let response = delivery_audit::list_events(
        state,
        user_id,
        DeliveryEventsQuery {
            limit: Some(limit),
            channel,
            status,
            source_kind,
            source_id,
        },
    )
    .await
    .map_err(|error| ApiError::internal(error.message))?;

    serde_json::to_value(response).map_err(|error| {
        ApiError::internal(format!("Failed to serialize delivery events: {error}"))
    })
}

pub(super) async fn execute_market_price(
    state: &AppState,
    _user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let stat = load_market_stat(state, params).await?;

    Ok(json!({
        "symbol": stat.symbol,
        "exchange": "binance",
        "market_type": "spot",
        "source": "binance_spot_ticker_24h_book_ticker",
        "fetched_at": chrono::Utc::now().to_rfc3339(),
        "price": stat.last_price,
        "bid": stat.bid_price,
        "ask": stat.ask_price,
        "spread_percent": stat.spread_percent,
        "change_percent_24h": stat.price_change_percent,
        "high_24h": stat.high_price,
        "low_24h": stat.low_price,
        "open_24h": stat.open_price,
        "quote_volume_24h": stat.quote_volume,
        "volatility_percent_24h": stat.volatility_percent,
        "tick_size": stat.tick_size,
        "min_notional": stat.min_notional,
    }))
}

pub(super) async fn execute_market_quote(
    state: &AppState,
    _user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let stat = load_market_stat(state, params).await?;
    let mid = match (stat.bid_price, stat.ask_price) {
        (Some(bid), Some(ask)) if bid > 0.0 && ask > 0.0 => Some((bid + ask) / 2.0),
        _ => None,
    };
    let spread = match (stat.bid_price, stat.ask_price) {
        (Some(bid), Some(ask)) if bid > 0.0 && ask > 0.0 => Some(ask - bid),
        _ => None,
    };

    Ok(json!({
        "symbol": stat.symbol,
        "exchange": "binance",
        "market_type": "spot",
        "source": "binance_spot_book_ticker",
        "fetched_at": chrono::Utc::now().to_rfc3339(),
        "bid": stat.bid_price,
        "ask": stat.ask_price,
        "mid": mid,
        "spread": spread,
        "spread_percent": stat.spread_percent,
        "last_price": stat.last_price,
        "tick_size": stat.tick_size,
        "min_notional": stat.min_notional,
    }))
}

pub(super) async fn execute_market_ticker_24h(
    state: &AppState,
    _user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let stat = load_market_stat(state, params).await?;

    Ok(json!({
        "symbol": stat.symbol,
        "exchange": "binance",
        "market_type": "spot",
        "source": "binance_spot_ticker_24h",
        "fetched_at": chrono::Utc::now().to_rfc3339(),
        "open_24h": stat.open_price,
        "high_24h": stat.high_price,
        "low_24h": stat.low_price,
        "last_price": stat.last_price,
        "change_percent_24h": stat.price_change_percent,
        "quote_volume_24h": stat.quote_volume,
        "volatility_percent_24h": stat.volatility_percent,
    }))
}

pub(super) async fn execute_market_symbol_search(
    state: &AppState,
    _user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let query = optional_param(params, "query")
        .or_else(|| optional_param(params, "symbol"))
        .ok_or_else(|| ApiError::invalid_request("query is required."))?;
    let limit = params
        .get("limit")
        .and_then(Value::as_i64)
        .unwrap_or(10)
        .clamp(1, 25) as usize;
    let normalized = normalize_binance_symbol(&query);
    if normalized.is_empty() {
        return Err(ApiError::invalid_request("query is empty."));
    }

    let stats = state
        .data_provider()
        .get_symbol_market_stats()
        .await
        .map_err(ApiError::from)?;
    let candidates = market_symbol_candidates(&stats, &normalized, limit);

    Ok(json!({
        "query": query,
        "normalized_query": normalized,
        "candidates": candidates,
    }))
}

pub(super) async fn execute_system_ai_usage(
    state: &AppState,
    user_id: Uuid,
    params: &Value,
) -> Result<Value, ApiError> {
    let lookback_hours = params
        .get("lookback_hours")
        .or_else(|| params.get("hours"))
        .and_then(Value::as_i64)
        .unwrap_or(24)
        .clamp(1, 24 * 90);
    let summary = state
        .ai_gateway_run_repo()
        .usage_summary_for_user(user_id, lookback_hours)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let telegram_control = TelegramControlInboundRepository::new(state.db().pool().clone())
        .usage_summary_for_user(user_id, lookback_hours)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    let mut value = serde_json::to_value(summary)
        .map_err(|error| ApiError::internal(format!("Failed to serialize AI usage: {error}")))?;
    if let Some(object) = value.as_object_mut() {
        object.insert(
            "telegram_control".to_string(),
            serde_json::to_value(telegram_control).map_err(|error| {
                ApiError::internal(format!(
                    "Failed to serialize Telegram control usage: {error}"
                ))
            })?,
        );
    }
    Ok(value)
}

pub(super) async fn load_market_stat(
    state: &AppState,
    params: &Value,
) -> Result<SymbolMarketStat, ApiError> {
    let symbol = required_market_symbol(params)?;
    let stats = state
        .data_provider()
        .get_symbol_market_stats()
        .await
        .map_err(ApiError::from)?;
    if let Some(stat) = stats.iter().find(|item| item.symbol == symbol).cloned() {
        return Ok(stat);
    }

    let candidates = market_symbol_candidates(&stats, &symbol, 5);
    Err(ApiError::invalid_request(format!(
        "Market symbol '{symbol}' was not found. Closest candidates: {}",
        if candidates.is_empty() {
            "-".to_string()
        } else {
            candidates.join(", ")
        }
    )))
}

pub(super) fn required_market_symbol(params: &Value) -> Result<String, ApiError> {
    let symbol = optional_param(params, "symbol")
        .or_else(|| optional_param(params, "ticker"))
        .ok_or_else(|| ApiError::invalid_request("symbol is required."))?;
    let symbol = normalize_binance_symbol(&symbol);
    if symbol.is_empty() {
        return Err(ApiError::invalid_request("symbol is empty."));
    }
    Ok(symbol)
}

fn market_symbol_candidates(
    stats: &[SymbolMarketStat],
    normalized_query: &str,
    limit: usize,
) -> Vec<String> {
    let mut exact = Vec::new();
    let mut prefix = Vec::new();
    let mut contains = Vec::new();
    let mut fuzzy = Vec::new();
    for stat in stats {
        if stat.symbol == normalized_query {
            exact.push(stat.symbol.clone());
        } else if stat.symbol.starts_with(normalized_query) {
            prefix.push(stat.symbol.clone());
        } else if stat.symbol.contains(normalized_query) {
            contains.push(stat.symbol.clone());
        } else if symbol_distance(&stat.symbol, normalized_query) <= 2 {
            fuzzy.push(stat.symbol.clone());
        }
    }
    exact
        .into_iter()
        .chain(prefix)
        .chain(contains)
        .chain(fuzzy)
        .take(limit)
        .collect()
}

fn symbol_distance(left: &str, right: &str) -> usize {
    let left = left.as_bytes();
    let right = right.as_bytes();
    let mut previous = (0..=right.len()).collect::<Vec<_>>();
    let mut current = vec![0; right.len() + 1];

    for (i, left_ch) in left.iter().enumerate() {
        current[0] = i + 1;
        for (j, right_ch) in right.iter().enumerate() {
            let substitution = previous[j] + usize::from(left_ch != right_ch);
            let insertion = current[j] + 1;
            let deletion = previous[j + 1] + 1;
            current[j + 1] = substitution.min(insertion).min(deletion);
        }
        std::mem::swap(&mut previous, &mut current);
    }

    previous[right.len()]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn market_symbol_candidates_include_close_voice_misses() {
        let stats = vec![SymbolMarketStat {
            symbol: "SOLUSDT".to_string(),
            open_price: None,
            high_price: None,
            low_price: None,
            last_price: None,
            price_change_percent: None,
            quote_volume: None,
            volatility_percent: None,
            bid_price: None,
            ask_price: None,
            spread_percent: None,
            tick_size: None,
            min_notional: None,
        }];

        assert_eq!(
            market_symbol_candidates(&stats, "SOLOUSDT", 5),
            vec!["SOLUSDT".to_string()]
        );
    }
}
