//! Configuration management for Pine API

use std::env;
use std::path::PathBuf;

use serde::Deserialize;

mod app;
mod auth;
mod cache;
mod compiler;
mod data;
mod database;
mod global_settings;
mod limits;
mod local_env;
mod oauth;
mod observability;
mod paper_trade;
mod partition;
mod realtime;
mod redis;
mod server;
mod speech;
mod telegram;

pub use app::AppConfig;
pub use auth::AuthConfig;
pub use cache::CacheConfig;
pub use compiler::CompilerConfig;
pub use data::DataConfig;
pub use database::DatabaseConfig;
pub use global_settings::{
    find_global_setting_spec, global_setting_specs, normalize_global_setting_value,
    GlobalSettingMutationRequest, GlobalSettingSpec,
};
pub use limits::ApiLimitsConfig;
pub use local_env::load_local_env_files;
pub use oauth::OAuthConfig;
pub use observability::{
    clamp_observability_history_limit, ObservabilityConfig, MAX_OBSERVABILITY_HISTORY_LIMIT,
    MIN_OBSERVABILITY_HISTORY_LIMIT,
};
pub use paper_trade::{PaperFeeTier, PaperTradeSettings};
pub use partition::PartitionConfig;
pub use realtime::RealtimeConfig;
pub use redis::RedisConfig;
pub use server::{Environment, ServerConfig};
pub use speech::{SpeechTranscriptionConfig, SpeechTranscriptionProvider};
pub use telegram::TelegramConfig;
