//! API request handlers
//!
//! This module contains all HTTP handlers split by domain:
//! - `health` - Liveness and readiness probes
//! - `compile` - Pine Script compilation
//! - `backtest` - Script backtesting
//! - `realtime` - Realtime execution sessions
//! - `data` - OHLCV data access
//! - `gpu` - GPU-accelerated operations
//! - `script` - Saved script CRUD operations and compile pipeline endpoints

mod account_security;
mod ai;
mod ai_contract;
mod audit;
mod auth;
mod backtest;
mod bots;
mod common;
mod compile;
mod control;
mod data;
mod delivery;
mod events;
mod global_settings;
mod gpu;
mod health;
mod notifications;
mod ops;
mod optimizer;
mod optimizer_presets;
mod optimizer_schedules;
mod paper_trade;
mod profile;
mod realtime;
mod render;
mod sandbox;
mod script;
mod speech;
mod telegram;
mod tradingview;
mod tradingview_run;
mod users;
mod ws;
mod ws_gateway;

// Re-export all handlers and types
pub use account_security::*;
pub use ai::*;
#[allow(unused_imports)]
pub use ai_contract::*;
pub use audit::*;
pub use auth::*;
#[allow(ambiguous_glob_reexports)]
pub use backtest::*;
pub use bots::*;
#[allow(unused_imports)]
pub use common::*;
pub use compile::*;
pub use control::*;
pub use data::*;
pub use delivery::*;
pub use events::*;
pub use global_settings::*;
pub use gpu::*;
pub use health::*;
pub use notifications::*;
pub use ops::*;
pub use optimizer::*;
pub use optimizer_presets::*;
pub use optimizer_schedules::*;
pub use paper_trade::*;
pub use profile::*;
pub use realtime::*;
pub use render::*;
pub use sandbox::*;
pub use script::*;
pub use speech::*;
pub use telegram::*;
pub use tradingview::*;
pub use tradingview_run::*;
pub use users::*;
pub use ws_gateway::*;
