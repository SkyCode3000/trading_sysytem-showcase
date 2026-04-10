//! Pine Terminal API Server
#![allow(dead_code)]

use axum::{
    routing::{get, post},
    Router,
};
use std::ffi::OsString;
use tower_http::compression::CompressionLayer;
use tower_http::cors::{Any, CorsLayer};
use tower_http::limit::RequestBodyLimitLayer;

mod auth;
mod bot_manager;
mod cache;
mod collector_service;
mod compile_jobs;
mod compiler_cache;
mod config;
mod data;
mod db;
mod error;
mod events;
mod handlers;
mod logging;
mod metrics;
mod notification_service;
mod notification_types;
mod optimizer_queue;
mod paper_trade;
mod passwords;
mod paths;
mod performance;
mod realtime_support;
mod repositories;
mod runtime_provider;
mod state;
mod system_monitor;
mod telegram_settings;
mod tradingview_collector;
mod tradingview_runner;
mod windows_console;

use config::{AppConfig, Environment};
use logging::{init_logging, LogConfig};
use metrics::{init_metrics, metrics_handler, metrics_middleware};
use state::AppState;

const BIN_NAME: &str = env!("CARGO_PKG_NAME");
const BIN_VERSION: &str = env!("CARGO_PKG_VERSION");

enum CliAction {
    Run,
    ExitSuccess,
    ExitFailure(i32),
}

fn env_flag_enabled(name: &str) -> bool {
    matches!(
        std::env::var(name)
            .ok()
            .as_deref()
            .map(|value| value.trim().to_ascii_lowercase()),
        Some(value) if matches!(value.as_str(), "1" | "true" | "yes" | "on")
    )
}

fn print_usage() {
    println!(
        "\
{BIN_NAME} {BIN_VERSION}
Pine Terminal HTTP API server

Usage:
  {BIN_NAME} [OPTIONS]

Options:
  -h, --help       Print help and exit
  -V, --version    Print version and exit"
    );
}

fn print_usage_error() {
    eprintln!(
        "\
{BIN_NAME} {BIN_VERSION}
Pine Terminal HTTP API server

Usage:
  {BIN_NAME} [OPTIONS]

Options:
  -h, --help       Print help and exit
  -V, --version    Print version and exit"
    );
}

fn handle_cli_args(args: impl IntoIterator<Item = OsString>) -> CliAction {
    let mut unexpected = Vec::new();

    for arg in args.into_iter().skip(1) {
        match arg.to_string_lossy().as_ref() {
            "-h" | "--help" => {
                print_usage();
                return CliAction::ExitSuccess;
            }
            "-V" | "--version" => {
                println!("{BIN_NAME} {BIN_VERSION}");
                return CliAction::ExitSuccess;
            }
            other => unexpected.push(other.to_owned()),
        }
    }

    if unexpected.is_empty() {
        CliAction::Run
    } else {
        eprintln!("Unexpected argument(s): {}", unexpected.join(", "));
        eprintln!();
        print_usage_error();
        CliAction::ExitFailure(2)
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    match handle_cli_args(std::env::args_os()) {
        CliAction::Run => {}
        CliAction::ExitSuccess => return Ok(()),
        CliAction::ExitFailure(code) => std::process::exit(code),
    }

    windows_console::maybe_hide_console_window();

    // Load configuration
    let config = AppConfig::from_env();

    // Initialize logging based on environment
    let log_config = match config.server.environment {
        Environment::Production => LogConfig::production(),
        _ => LogConfig::development(),
    };
    init_logging(&log_config);
    init_metrics();

    tracing::info!(
        environment = ?config.server.environment,
        host = %config.server.host,
        port = config.server.port,
        "Pine API starting"
    );

    // Create app state
    let state = AppState::new(&config).await?;
    if !env_flag_enabled("PINE_SKIP_RESUME_COMPILES") {
        handlers::resume_interrupted_strategy_compiles(state.clone()).await;
    }
    if env_flag_enabled("PINE_ENABLE_EMBEDDED_TRADINGVIEW_COLLECTOR")
        && !env_flag_enabled("PINE_SKIP_RESUME_TRADINGVIEW_COLLECTOR")
    {
        handlers::resume_tradingview_collectors(state.clone()).await;
    }

    // CORS configuration
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    // Build router
    let app = Router::new()
        .route("/health", get(handlers::health))
        .route("/ready", get(handlers::ready))
        .route("/metrics", get(metrics_handler))
        .route("/v1/compile", post(handlers::compile_handler))
        .route("/v1/auth/register", post(handlers::register))
        .route("/v1/auth/login", post(handlers::login))
        .route("/v1/auth/refresh", post(handlers::refresh))
        .route("/v1/auth/me", get(handlers::me))
        .route("/v1/auth/oauth/google", get(handlers::oauth_google_start))
        .route("/v1/auth/oauth/google/callback", get(handlers::oauth_google_callback))
        .route("/v1/profile", get(handlers::get_profile).patch(handlers::update_profile))
        .route("/v1/notifications", get(handlers::list_notifications))
        .route(
            "/v1/notifications/settings",
            get(handlers::get_notification_settings).put(handlers::update_notification_settings),
        )
        .route("/v1/notifications/read-all", post(handlers::mark_all_notifications_read))
        .route(
            "/v1/notifications/:id/read",
            post(handlers::mark_notification_read),
        )
        .route(
            "/v1/notifications/test-telegram",
            post(handlers::send_test_telegram_notification),
        )
        .route(
            "/v1/telegram/settings",
            get(handlers::get_telegram_settings).put(handlers::update_telegram_settings),
        )
        .route("/v1/backtest", post(handlers::backtest))
        .route("/v1/realtime/start", post(handlers::realtime_start))
        .route("/v1/realtime/update", post(handlers::realtime_update))
        .route("/v1/realtime/tick", post(handlers::realtime_tick))
        .route("/v1/realtime/stream/:session_id", get(handlers::realtime_stream))
        .route("/v1/realtime/history", post(handlers::realtime_history))
        .route("/v1/realtime/stop", post(handlers::realtime_stop))
        .route("/v1/ws", get(handlers::ws_gateway))
        .route("/v1/engine/compat", post(handlers::engine_compat))
        .route("/v1/symbols", get(handlers::get_symbols))
        .route("/v1/symbols/market-stats", get(handlers::get_symbol_market_stats))
        .route("/v1/timeframes", get(handlers::get_timeframes))
        .route("/v1/data/:symbol/:timeframe", get(handlers::get_data))
        .route("/v1/market/ticks/:symbol", get(handlers::get_market_ticks))
        .route("/v1/render/chart", post(handlers::render_chart))
        .route("/v1/paper/accounts", post(handlers::paper_upsert_account))
        .route("/v1/paper/accounts/:account_id", get(handlers::paper_get_account))
        .route("/v1/paper/snapshot/:account_id", get(handlers::paper_snapshot))
        .route(
            "/v1/paper/orders",
            post(handlers::paper_submit_order).get(handlers::paper_list_orders),
        )
        .route("/v1/paper/orders/:order_id/cancel", post(handlers::paper_cancel_order))
        .route("/v1/paper/positions", get(handlers::paper_list_positions))
        .route("/v1/paper/fills", get(handlers::paper_list_fills))
        .route("/v1/paper/metrics", get(handlers::paper_metrics))
        .route("/v1/paper/market/bar", post(handlers::paper_process_bar))
        .route("/v1/paper/market/tick", post(handlers::paper_process_tick))
        .route("/v1/bots", post(handlers::create_bot).get(handlers::list_bots))
        .route("/v1/bots/:id", axum::routing::delete(handlers::delete_bot))
        .route("/v1/bots/:id/start", post(handlers::start_bot))
        .route("/v1/bots/:id/stop", post(handlers::stop_bot))
        .route("/v1/bots/:id/orders", get(handlers::list_bot_orders))
        .route("/v1/bots/:id/logs", get(handlers::list_bot_logs))
        .route(
            "/v1/bots/:id/orders/:order_id/cancel",
            post(handlers::cancel_bot_order),
        )
        .route("/v1/bots/:id/fills", get(handlers::list_bot_fills))
        .route("/v1/bots/:id/positions/close", post(handlers::close_bot_position))
        // Saved script CRUD
        .route("/v1/strategies", get(handlers::list_strategies))
        .route("/v1/strategies", post(handlers::save_strategy))
        .route("/v1/strategies/:id", get(handlers::get_strategy))
        .route("/v1/strategies/:id", axum::routing::delete(handlers::delete_strategy))
        .route("/v1/scripts", get(handlers::list_scripts))
        .route("/v1/scripts", post(handlers::save_script))
        .route("/v1/scripts/:id", get(handlers::get_script))
        .route("/v1/scripts/:id", axum::routing::delete(handlers::delete_script))
        .route(
            "/v1/strategies/:id/compile",
            get(handlers::get_strategy_compile_status).post(handlers::queue_strategy_compile),
        )
        .route(
            "/v1/scripts/:id/compile",
            get(handlers::get_script_compile_status).post(handlers::queue_script_compile),
        )
        .route(
            "/v1/strategies/:id/artifacts/:artifact_id",
            get(handlers::download_strategy_artifact),
        )
        .route(
            "/v1/scripts/:id/artifacts/:artifact_id",
            get(handlers::download_script_artifact),
        )
        .route("/v1/tradingview/search", post(handlers::tradingview_search))
        .route("/v1/tradingview/import", post(handlers::tradingview_import))
        .route(
            "/v1/tradingview/collector-service/status",
            get(handlers::tradingview_collector_service_status),
        )
        .route(
            "/v1/tradingview/collector-service/start",
            post(handlers::tradingview_collector_service_start),
        )
        .route(
            "/v1/tradingview/collector-service/stop",
            post(handlers::tradingview_collector_service_stop),
        )
        .route(
            "/v1/tradingview/collector/status",
            get(handlers::tradingview_collector_status),
        )
        .route(
            "/v1/tradingview/collector/start",
            post(handlers::tradingview_collector_start),
        )
        .route(
            "/v1/tradingview/collector/stop",
            post(handlers::tradingview_collector_stop),
        )
        .route("/v1/tradingview/run/status", get(handlers::tradingview_run_status))
        .route("/v1/tradingview/run/start", post(handlers::tradingview_run_start))
        .route("/v1/tradingview/run/stop", post(handlers::tradingview_run_stop))
        .route(
            "/v1/tradingview/run/artifacts/:kind",
            get(handlers::download_tradingview_run_artifact),
        )
        .route("/v1/tradingview/imports", get(handlers::list_tradingview_imports))
        .route(
            "/v1/tradingview/imports/updates",
            get(handlers::list_tradingview_import_updates),
        )
        .route("/v1/tradingview/ignored", get(handlers::list_tradingview_ignored_attempts))
        .route(
            "/v1/tradingview/imports/recheck",
            post(handlers::recheck_tradingview_imports),
        )
        .route(
            "/v1/tradingview/imports/:strategy_id/comments",
            get(handlers::list_tradingview_import_comments),
        )
        .route(
            "/v1/tradingview/imports/:strategy_id/artifacts/:kind",
            get(handlers::download_tradingview_import_artifact),
        )
        .route("/v1/tradingview/preview", get(handlers::tradingview_preview))
        .route("/v1/optimizer/run", post(handlers::optimizer_run))
        .route(
            "/v1/optimizer/presets",
            get(handlers::optimizer_list_presets).post(handlers::optimizer_create_preset),
        )
        .route(
            "/v1/optimizer/presets/:id",
            axum::routing::patch(handlers::optimizer_update_preset)
                .delete(handlers::optimizer_delete_preset),
        )
        .route(
            "/v1/optimizer/schedules",
            get(handlers::optimizer_list_schedules).post(handlers::optimizer_create_schedule),
        )
        .route(
            "/v1/optimizer/schedules/:id",
            axum::routing::patch(handlers::optimizer_update_schedule)
                .delete(handlers::optimizer_delete_schedule),
        )
        .route(
            "/v1/optimizer/schedules/:id/run",
            post(handlers::optimizer_run_schedule_now),
        )
        .route("/v1/optimizer/runs", get(handlers::optimizer_list))
        .route(
            "/v1/optimizer/runs/:id",
            get(handlers::optimizer_get).delete(handlers::optimizer_delete),
        )
        .route("/v1/optimizer/runs/:id/repeat", post(handlers::optimizer_repeat))
        .route("/v1/optimizer/runs/:id/cancel", post(handlers::optimizer_cancel))
        .route("/v1/events/stream", get(handlers::events_stream))
        .route("/v1/extract-inputs", post(handlers::extract_inputs))
        // AI chat
        .route("/v1/ai/settings", get(handlers::get_ai_settings).put(handlers::update_ai_settings))
        .route("/v1/ai/models", get(handlers::list_ai_models))
        .route("/v1/ai/conversations", get(handlers::list_conversations).post(handlers::create_conversation))
        .route("/v1/ai/conversations/:id", axum::routing::patch(handlers::update_conversation).delete(handlers::delete_conversation))
        .route("/v1/ai/conversations/:id/messages", get(handlers::list_messages).post(handlers::add_message))
        .route("/v1/ai/chat", post(handlers::ai_chat))
        // Sandbox
        .route("/v1/sandbox/run-python", post(handlers::run_python))
        .route("/v1/sandbox/web-fetch", post(handlers::web_fetch))
        .route("/v1/sandbox/web-search", post(handlers::web_search))
        .layer(RequestBodyLimitLayer::new(config.api_limits.max_body_bytes as usize))
        .layer(CompressionLayer::new())
        .layer(axum::middleware::from_fn(metrics_middleware))
        .layer(cors)
        .with_state(state);
    // TODO: Rate limiting with tower_governor requires complex type handling with axum 0.7
    // Consider using axum-governor or middleware approach in future

    // Start server
    let addr = config.server.socket_addr();
    tracing::info!("Listening on {}", addr);

    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}
