//! API request handlers
//!
//! This module contains all HTTP handlers split by domain:
//! - `health` - Liveness and readiness probes
//! - `compile` - Pine Script compilation
//! - `backtest` - Strategy backtesting
//! - `realtime` - Realtime execution sessions
//! - `data` - OHLCV data access
//! - `gpu` - GPU-accelerated operations
//! - `strategy` - Strategy CRUD operations

mod common;
mod health;
mod compile;
mod backtest;
mod realtime;
mod data;
mod gpu;
mod strategy;
mod render;
mod paper_trade;
mod auth;
mod bots;
mod profile;
mod optimizer;
mod events;
mod ws;
mod ws_gateway;

// Re-export all handlers and types
pub use common::*;
pub use health::*;
pub use compile::*;
pub use backtest::*;
pub use realtime::*;
pub use data::*;
pub use gpu::*;
pub use strategy::*;
pub use render::*;
pub use paper_trade::*;
pub use auth::*;
pub use bots::*;
pub use profile::*;
pub use optimizer::*;
pub use events::*;
pub use ws_gateway::*;
