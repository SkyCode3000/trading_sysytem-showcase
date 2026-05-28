use serde_json::Value;
use std::{future::Future, pin::Pin};
use uuid::Uuid;

use crate::error::ApiError;
use crate::state::AppState;

use super::executors::{
    execute_bot_list, execute_bot_start, execute_bot_status, execute_bot_stop,
    execute_delivery_latest_events, execute_market_price, execute_market_quote,
    execute_market_symbol_search, execute_market_ticker_24h, execute_ops_job_status,
    execute_ops_jobs, execute_scan_status, execute_strategy_control_command, execute_strategy_list,
    execute_strategy_status, execute_system_ai_usage, execute_telegram_help,
    execute_telegram_session, execute_workspace_stats,
};
use super::market_ai::{
    execute_chart_render_symbol, execute_market_candles, execute_market_news_digest,
    execute_market_research_digest,
};
use super::portfolio_ai::execute_portfolio_risk_summary;
use super::strategy_ai::{execute_strategy_audit, execute_strategy_backtest_summary};

pub(super) type OpsExecutorFuture<'a> =
    Pin<Box<dyn Future<Output = Result<Value, ApiError>> + Send + 'a>>;
pub(super) type OpsExecutorFn = for<'a> fn(&'a AppState, Uuid, &'a Value) -> OpsExecutorFuture<'a>;

#[derive(Clone, Copy)]
pub(super) struct OpsExecutor {
    pub(super) capability_id: &'static str,
    pub(super) execute: OpsExecutorFn,
}

pub(super) const EXECUTORS: &[OpsExecutor] = &[
    OpsExecutor {
        capability_id: "strategy.compile",
        execute: strategy_compile_executor,
    },
    OpsExecutor {
        capability_id: "strategy.status",
        execute: strategy_status_executor,
    },
    OpsExecutor {
        capability_id: "strategy.audit",
        execute: strategy_audit_executor,
    },
    OpsExecutor {
        capability_id: "strategy.backtest_summary",
        execute: strategy_backtest_summary_executor,
    },
    OpsExecutor {
        capability_id: "strategy.list",
        execute: strategy_list_executor,
    },
    OpsExecutor {
        capability_id: "scan.status",
        execute: scan_status_executor,
    },
    OpsExecutor {
        capability_id: "workspace.stats",
        execute: workspace_stats_executor,
    },
    OpsExecutor {
        capability_id: "ops.jobs",
        execute: ops_jobs_executor,
    },
    OpsExecutor {
        capability_id: "ops.job_status",
        execute: ops_job_status_executor,
    },
    OpsExecutor {
        capability_id: "telegram.help",
        execute: telegram_help_executor,
    },
    OpsExecutor {
        capability_id: "telegram.session",
        execute: telegram_session_executor,
    },
    OpsExecutor {
        capability_id: "optimizer.run",
        execute: optimizer_run_executor,
    },
    OpsExecutor {
        capability_id: "optimizer.verify_exact",
        execute: optimizer_verify_exact_executor,
    },
    OpsExecutor {
        capability_id: "bot.list",
        execute: bot_list_executor,
    },
    OpsExecutor {
        capability_id: "bot.status",
        execute: bot_status_executor,
    },
    OpsExecutor {
        capability_id: "portfolio.risk_summary",
        execute: portfolio_risk_summary_executor,
    },
    OpsExecutor {
        capability_id: "bot.start",
        execute: bot_start_executor,
    },
    OpsExecutor {
        capability_id: "bot.stop",
        execute: bot_stop_executor,
    },
    OpsExecutor {
        capability_id: "delivery.latest_events",
        execute: delivery_latest_events_executor,
    },
    OpsExecutor {
        capability_id: "market.price",
        execute: market_price_executor,
    },
    OpsExecutor {
        capability_id: "market.quote",
        execute: market_quote_executor,
    },
    OpsExecutor {
        capability_id: "market.ticker_24h",
        execute: market_ticker_24h_executor,
    },
    OpsExecutor {
        capability_id: "market.symbol_search",
        execute: market_symbol_search_executor,
    },
    OpsExecutor {
        capability_id: "market.candles",
        execute: market_candles_executor,
    },
    OpsExecutor {
        capability_id: "chart.render_symbol",
        execute: chart_render_symbol_executor,
    },
    OpsExecutor {
        capability_id: "news.latest",
        execute: market_news_digest_executor,
    },
    OpsExecutor {
        capability_id: "research.market_digest",
        execute: market_research_digest_executor,
    },
    OpsExecutor {
        capability_id: "system.ai_usage",
        execute: system_ai_usage_executor,
    },
];

fn strategy_compile_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_control_command(
        state, user_id, params, "compile",
    ))
}

pub(super) fn executor_for(capability_id: &str) -> Option<OpsExecutor> {
    EXECUTORS
        .iter()
        .copied()
        .find(|executor| executor.capability_id == capability_id)
}

fn strategy_status_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_status(state, user_id, params))
}

fn strategy_audit_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_audit(state, user_id, params))
}

fn strategy_backtest_summary_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_backtest_summary(state, user_id, params))
}

fn strategy_list_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_list(state, user_id, params))
}

fn scan_status_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_scan_status(state, user_id, params))
}

fn workspace_stats_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_workspace_stats(state, user_id, params))
}

fn ops_jobs_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_ops_jobs(state, user_id, params))
}

fn ops_job_status_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_ops_job_status(state, user_id, params))
}

fn telegram_help_executor<'a>(
    _state: &'a AppState,
    _user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(async move { execute_telegram_help(params) })
}

fn telegram_session_executor<'a>(
    _state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(async move { execute_telegram_session(user_id, params) })
}

fn optimizer_run_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_control_command(
        state, user_id, params, "optimize",
    ))
}

fn optimizer_verify_exact_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_strategy_control_command(
        state,
        user_id,
        params,
        "verify_exact",
    ))
}

fn bot_list_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_bot_list(state, user_id, params))
}

fn bot_status_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_bot_status(state, user_id, params))
}

fn portfolio_risk_summary_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_portfolio_risk_summary(state, user_id, params))
}

fn bot_start_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_bot_start(state, user_id, params))
}

fn bot_stop_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_bot_stop(state, user_id, params))
}

fn delivery_latest_events_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_delivery_latest_events(state, user_id, params))
}

fn market_price_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_market_price(state, user_id, params))
}

fn market_quote_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_market_quote(state, user_id, params))
}

fn market_ticker_24h_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_market_ticker_24h(state, user_id, params))
}

fn market_symbol_search_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_market_symbol_search(state, user_id, params))
}

fn market_candles_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_market_candles(state, user_id, params))
}

fn chart_render_symbol_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_chart_render_symbol(state, user_id, params))
}

fn market_news_digest_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_market_news_digest(state, user_id, params))
}

fn market_research_digest_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_market_research_digest(state, user_id, params))
}

fn system_ai_usage_executor<'a>(
    state: &'a AppState,
    user_id: Uuid,
    params: &'a Value,
) -> OpsExecutorFuture<'a> {
    Box::pin(execute_system_ai_usage(state, user_id, params))
}
