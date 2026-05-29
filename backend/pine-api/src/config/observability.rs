use super::*;

pub const DEFAULT_SERVER_LOG_HISTORY_LIMIT: usize = 1_000;
pub const DEFAULT_SQL_QUERY_HISTORY_LIMIT: usize = 1_000;
pub const MIN_OBSERVABILITY_HISTORY_LIMIT: usize = 100;
pub const MAX_OBSERVABILITY_HISTORY_LIMIT: usize = 50_000;

#[derive(Debug, Clone)]
pub struct ObservabilityConfig {
    /// Number of recent server log entries retained in memory
    pub server_log_history_limit: usize,
    /// Number of recent SQL query trace entries retained in memory
    pub sql_query_history_limit: usize,
}

impl Default for ObservabilityConfig {
    fn default() -> Self {
        Self {
            server_log_history_limit: DEFAULT_SERVER_LOG_HISTORY_LIMIT,
            sql_query_history_limit: DEFAULT_SQL_QUERY_HISTORY_LIMIT,
        }
    }
}

impl ObservabilityConfig {
    pub fn from_env() -> Self {
        let mut config = Self::default();
        config.server_log_history_limit = env_usize(
            "PINE_SERVER_LOG_HISTORY_LIMIT",
            config.server_log_history_limit,
        );
        config.sql_query_history_limit = env_usize(
            "PINE_SQL_QUERY_HISTORY_LIMIT",
            config.sql_query_history_limit,
        );
        config
    }
}

pub fn clamp_observability_history_limit(value: usize) -> usize {
    value.clamp(
        MIN_OBSERVABILITY_HISTORY_LIMIT,
        MAX_OBSERVABILITY_HISTORY_LIMIT,
    )
}

fn env_usize(name: &str, default: usize) -> usize {
    env::var(name)
        .ok()
        .and_then(|value| value.trim().parse::<usize>().ok())
        .map(clamp_observability_history_limit)
        .unwrap_or(default)
}
