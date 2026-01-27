//! Pine Terminal API Server

use axum::{
    routing::{get, post},
    Router,
};
use tower_http::cors::{Any, CorsLayer};
use tower_http::limit::RequestBodyLimitLayer;

mod config;
mod cache;
mod auth;
mod bot_manager;
mod compiler_cache;
mod data;
mod db;
mod error;
mod handlers;
mod logging;
mod metrics;
mod paper_trade;
mod passwords;
mod runtime_provider;
mod realtime_support;
mod repositories;
mod state;
mod events;
mod optimizer_queue;
mod performance;

use config::{AppConfig, Environment};
use logging::{init_logging, LogConfig};
use metrics::{init_metrics, metrics_handler, metrics_middleware};
use state::AppState;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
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

    // CORS configuration
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    // Build router
    let mut app = Router::new()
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
        // Strategy CRUD
        .route("/v1/strategies", get(handlers::list_strategies))
        .route("/v1/strategies", post(handlers::save_strategy))
        .route("/v1/strategies/:id", get(handlers::get_strategy))
        .route("/v1/strategies/:id", axum::routing::delete(handlers::delete_strategy))
        // GPU endpoints
        .route("/v1/gpu/status", get(handlers::gpu_status))
        .route("/v1/gpu/backtest", post(handlers::gpu_backtest))
        .route("/v1/gpu/optimize", post(handlers::gpu_grid_optimize))
        .route("/v1/optimizer/run", post(handlers::optimizer_run))
        .route("/v1/optimizer/runs", get(handlers::optimizer_list))
        .route("/v1/optimizer/runs/:id", get(handlers::optimizer_get))
        .route("/v1/optimizer/runs/:id/repeat", post(handlers::optimizer_repeat))
        .route("/v1/optimizer/runs/:id/cancel", post(handlers::optimizer_cancel))
        .route("/v1/events/stream", get(handlers::events_stream))
        .route("/v1/extract-inputs", post(handlers::extract_inputs))
        .layer(RequestBodyLimitLayer::new(config.api_limits.max_body_bytes as usize))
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
