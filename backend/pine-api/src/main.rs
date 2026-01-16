//! Pine Terminal API Server

use axum::{
    routing::{get, post},
    Router,
};
use tower_http::cors::{Any, CorsLayer};

mod config;
mod data;
mod error;
mod handlers;
mod logging;
mod runtime_provider;
mod realtime_support;
mod state;
mod storage;

use config::{AppConfig, Environment};
use logging::{init_logging, LogConfig};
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

    tracing::info!(
        environment = ?config.server.environment,
        host = %config.server.host,
        port = config.server.port,
        "Pine API starting"
    );

    // Create app state
    let state = AppState::new(&config);

    // CORS configuration
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    // Build router
    let app = Router::new()
        .route("/health", get(handlers::health))
        .route("/ready", get(handlers::ready))
        .route("/v1/compile", post(handlers::compile_handler))
        .route("/v1/backtest", post(handlers::backtest))
        .route("/v1/realtime/start", post(handlers::realtime_start))
        .route("/v1/realtime/update", post(handlers::realtime_update))
        .route("/v1/realtime/tick", post(handlers::realtime_tick))
        .route("/v1/realtime/stream/:session_id", get(handlers::realtime_stream))
        .route("/v1/realtime/history", post(handlers::realtime_history))
        .route("/v1/realtime/stop", post(handlers::realtime_stop))
        .route("/v1/engine/compat", post(handlers::engine_compat))
        .route("/v1/symbols", get(handlers::get_symbols))
        .route("/v1/timeframes", get(handlers::get_timeframes))
        .route("/v1/data/:symbol/:timeframe", get(handlers::get_data))
        .route("/v1/render/chart", post(handlers::render_chart))
        // Strategy CRUD
        .route("/v1/strategies", get(handlers::list_strategies))
        .route("/v1/strategies", post(handlers::save_strategy))
        .route("/v1/strategies/:id", get(handlers::get_strategy))
        .route("/v1/strategies/:id", axum::routing::delete(handlers::delete_strategy))
        // GPU endpoints
        .route("/v1/gpu/status", get(handlers::gpu_status))
        .route("/v1/gpu/backtest", post(handlers::gpu_backtest))
        .route("/v1/gpu/optimize", post(handlers::gpu_grid_optimize))
        .route("/v1/extract-inputs", post(handlers::extract_inputs))
        .layer(cors)
        .with_state(state);

    // Start server
    let addr = config.server.socket_addr();
    tracing::info!("Listening on {}", addr);

    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}
