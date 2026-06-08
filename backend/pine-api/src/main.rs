//! Strategy Lab API Server
#![allow(dead_code)]

use std::ffi::OsString;

mod admin_database;
mod admin_observability;
mod admin_resources;
mod admin_terminal;
mod api_models;
mod auth;
mod authorization;
mod backtest_cancellation;
mod bot_manager;
mod cache;
mod collector_service;
mod compile_jobs;
mod compiler_cache;
mod config;
mod data;
mod db;
mod delivery;
mod error;
mod events;
mod exchange_adapter;
mod handlers;
mod logging;
mod market_data_import;
mod metrics;
mod notification_service;
mod notification_types;
mod observability;
mod ops;
mod optimizer_health;
mod optimizer_health_policy;
mod optimizer_queue;
mod paper_trade;
mod passwords;
mod paths;
mod performance;
mod permission_gate;
mod realtime_support;
mod realtime_worker;
mod repositories;
mod router;
mod runtime_provider;
mod runtime_safety;
mod services;
mod state;
mod system_monitor;
mod telegram_settings;
mod tradingview_collector;
mod tradingview_runner;
mod user_action_logging;
mod windows_console;

use config::{AppConfig, Environment};
use logging::{init_logging, LogConfig};
use metrics::init_metrics;
use router::build_router;
use state::AppState;

const BIN_NAME: &str = env!("CARGO_PKG_NAME");
const BIN_VERSION: &str = env!("CARGO_PKG_VERSION");

enum CliAction {
    Run,
    MigrateOnly,
    CompileWorker,
    BacktestWorker,
    OptimizerWorker,
    RealtimeWorker,
    BotWorker { bot_id: String, owner_id: String },
    ExitSuccess,
    ExitFailure(i32),
}

fn run_compile_worker_on_large_stack() -> anyhow::Result<()> {
    const COMPILE_WORKER_STACK_SIZE: usize = 64 * 1024 * 1024;
    let handle = std::thread::Builder::new()
        .name("pine-compile-worker".to_string())
        .stack_size(COMPILE_WORKER_STACK_SIZE)
        .spawn(|| -> anyhow::Result<()> {
            compiler_cache::run_compile_worker_stdio_on_current_thread()
        })?;
    handle
        .join()
        .map_err(|_| anyhow::anyhow!("compile worker thread panicked"))?
}

fn run_backtest_worker_on_large_stack() -> anyhow::Result<()> {
    const BACKTEST_WORKER_STACK_SIZE: usize = 64 * 1024 * 1024;
    let handle = std::thread::Builder::new()
        .name("pine-backtest-worker".to_string())
        .stack_size(BACKTEST_WORKER_STACK_SIZE)
        .spawn(|| -> anyhow::Result<()> {
            let runtime = tokio::runtime::Builder::new_multi_thread()
                .worker_threads(1)
                .thread_stack_size(BACKTEST_WORKER_STACK_SIZE)
                .enable_all()
                .build()?;
            runtime.block_on(services::backtest::run_backtest_worker_stdio())
        })?;
    handle
        .join()
        .map_err(|_| anyhow::anyhow!("backtest worker thread panicked"))?
}

fn run_optimizer_worker_on_large_stack() -> anyhow::Result<()> {
    const OPTIMIZER_WORKER_STACK_SIZE: usize = 64 * 1024 * 1024;
    let handle = std::thread::Builder::new()
        .name("pine-optimizer-worker".to_string())
        .stack_size(OPTIMIZER_WORKER_STACK_SIZE)
        .spawn(|| -> anyhow::Result<()> {
            let runtime = tokio::runtime::Builder::new_multi_thread()
                .worker_threads(1)
                .thread_stack_size(OPTIMIZER_WORKER_STACK_SIZE)
                .enable_all()
                .build()?;
            runtime.block_on(optimizer_queue::run_optimizer_worker_stdio())
        })?;
    handle
        .join()
        .map_err(|_| anyhow::anyhow!("optimizer worker thread panicked"))?
}

fn run_realtime_worker_on_large_stack() -> anyhow::Result<()> {
    const REALTIME_WORKER_STACK_SIZE: usize = 64 * 1024 * 1024;
    let handle = std::thread::Builder::new()
        .name("pine-realtime-worker".to_string())
        .stack_size(REALTIME_WORKER_STACK_SIZE)
        .spawn(|| -> anyhow::Result<()> {
            let runtime = tokio::runtime::Builder::new_multi_thread()
                .worker_threads(1)
                .thread_stack_size(REALTIME_WORKER_STACK_SIZE)
                .enable_all()
                .build()?;
            runtime.block_on(realtime_worker::run_realtime_worker_stdio())
        })?;
    handle
        .join()
        .map_err(|_| anyhow::anyhow!("realtime worker thread panicked"))?
}

fn run_bot_worker_on_large_stack(bot_id: String, owner_id: String) -> anyhow::Result<()> {
    const BOT_WORKER_STACK_SIZE: usize = 64 * 1024 * 1024;
    let handle = std::thread::Builder::new()
        .name("pine-bot-worker".to_string())
        .stack_size(BOT_WORKER_STACK_SIZE)
        .spawn(move || -> anyhow::Result<()> {
            let runtime = tokio::runtime::Builder::new_multi_thread()
                .worker_threads(1)
                .thread_stack_size(BOT_WORKER_STACK_SIZE)
                .enable_all()
                .build()?;
            runtime.block_on(bot_manager::run_bot_worker(bot_id, owner_id))
        })?;
    handle
        .join()
        .map_err(|_| anyhow::anyhow!("bot worker thread panicked"))?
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
Strategy Lab HTTP API server

Usage:
  {BIN_NAME} [OPTIONS]

Options:
  -h, --help       Print help and exit
      -V, --version    Print version and exit
      --migrate-only
                  Run database migrations and exit"
    );
}

fn print_usage_error() {
    eprintln!(
        "\
{BIN_NAME} {BIN_VERSION}
Strategy Lab HTTP API server

Usage:
  {BIN_NAME} [OPTIONS]

Options:
  -h, --help       Print help and exit
      -V, --version    Print version and exit
      --migrate-only
                  Run database migrations and exit"
    );
}

fn handle_cli_args(args: impl IntoIterator<Item = OsString>) -> CliAction {
    let mut unexpected = Vec::new();
    let args = args
        .into_iter()
        .skip(1)
        .map(|arg| arg.to_string_lossy().to_string())
        .collect::<Vec<_>>();

    let mut index = 0usize;
    while index < args.len() {
        match args[index].as_str() {
            "-h" | "--help" => {
                print_usage();
                return CliAction::ExitSuccess;
            }
            "-V" | "--version" => {
                println!("{BIN_NAME} {BIN_VERSION}");
                return CliAction::ExitSuccess;
            }
            "--migrate-only" => return CliAction::MigrateOnly,
            "--compile-worker" => return CliAction::CompileWorker,
            "--backtest-worker" => return CliAction::BacktestWorker,
            "--optimizer-worker" => return CliAction::OptimizerWorker,
            "--realtime-worker" => return CliAction::RealtimeWorker,
            "--bot-worker" => {
                if index + 2 >= args.len() {
                    eprintln!("--bot-worker requires <bot_id> <owner_id>");
                    return CliAction::ExitFailure(2);
                }
                return CliAction::BotWorker {
                    bot_id: args[index + 1].clone(),
                    owner_id: args[index + 2].clone(),
                };
            }
            other => unexpected.push(other.to_owned()),
        }
        index += 1;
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

fn main() -> anyhow::Result<()> {
    let action = match handle_cli_args(std::env::args_os()) {
        CliAction::Run => CliAction::Run,
        CliAction::MigrateOnly => CliAction::MigrateOnly,
        CliAction::CompileWorker => CliAction::CompileWorker,
        CliAction::BacktestWorker => CliAction::BacktestWorker,
        CliAction::OptimizerWorker => CliAction::OptimizerWorker,
        CliAction::RealtimeWorker => CliAction::RealtimeWorker,
        CliAction::BotWorker { bot_id, owner_id } => CliAction::BotWorker { bot_id, owner_id },
        CliAction::ExitSuccess => return Ok(()),
        CliAction::ExitFailure(code) => std::process::exit(code),
    };

    windows_console::maybe_hide_console_window();

    if matches!(action, CliAction::CompileWorker) {
        return run_compile_worker_on_large_stack();
    }

    if matches!(action, CliAction::BacktestWorker) {
        return run_backtest_worker_on_large_stack();
    }

    if matches!(action, CliAction::OptimizerWorker) {
        return run_optimizer_worker_on_large_stack();
    }

    if matches!(action, CliAction::RealtimeWorker) {
        return run_realtime_worker_on_large_stack();
    }

    if let CliAction::BotWorker { bot_id, owner_id } = action {
        return run_bot_worker_on_large_stack(bot_id, owner_id);
    }

    const API_WORKER_STACK_SIZE: usize = 64 * 1024 * 1024;
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .thread_stack_size(API_WORKER_STACK_SIZE)
        .enable_all()
        .build()?;
    runtime.block_on(run_api(action))
}

async fn run_api(action: CliAction) -> anyhow::Result<()> {
    if std::env::var_os("PINE_COMPILE_ISOLATE").is_none() {
        std::env::set_var("PINE_COMPILE_ISOLATE", "1");
    }

    if std::env::var_os("PINE_BACKTEST_ISOLATE").is_none() {
        std::env::set_var("PINE_BACKTEST_ISOLATE", "1");
    }

    if std::env::var_os("PINE_OPTIMIZER_ISOLATE").is_none() {
        std::env::set_var("PINE_OPTIMIZER_ISOLATE", "1");
    }

    if std::env::var_os("PINE_REALTIME_ISOLATE").is_none() {
        std::env::set_var("PINE_REALTIME_ISOLATE", "1");
    }

    if std::env::var_os("PINE_BOT_ISOLATE").is_none() {
        std::env::set_var("PINE_BOT_ISOLATE", "1");
    }

    config::load_local_env_files();

    // Load configuration
    let config = AppConfig::from_env();
    let _observability = observability::global_or_init(&config.observability);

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

    if matches!(action, CliAction::MigrateOnly) {
        let _db = db::Database::connect(&config.database).await?;
        tracing::info!(
            "Database migrations completed; exiting because --migrate-only was requested"
        );
        return Ok(());
    }

    // Create app state
    let state = AppState::new(&config).await?;
    if !env_flag_enabled("PINE_SKIP_RESUME_COMPILES") {
        handlers::resume_interrupted_script_compiles(state.clone()).await;
    }
    if !env_flag_enabled("PINE_SKIP_RESUME_BOTS") {
        bot_manager::resume_persisted_bots(state.clone()).await;
    }
    if env_flag_enabled("PINE_ENABLE_EMBEDDED_TRADINGVIEW_COLLECTOR")
        && !env_flag_enabled("PINE_SKIP_RESUME_TRADINGVIEW_COLLECTOR")
    {
        handlers::resume_tradingview_collectors(state.clone()).await;
    }

    let app = build_router(state, config.api_limits.max_body_bytes as usize);
    // TODO: Rate limiting with tower_governor requires complex type handling with axum 0.7
    // Consider using axum-governor or middleware approach in future

    // Start server
    let addr = config.server.socket_addr();
    tracing::info!("Listening on {}", addr);

    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}
