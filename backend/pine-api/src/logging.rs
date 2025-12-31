//! Structured logging configuration for Pine API

use tracing_subscriber::{
    fmt,
    layer::SubscriberExt,
    util::SubscriberInitExt,
    EnvFilter,
};

/// Log format options
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LogFormat {
    /// Human-readable format for development
    Pretty,
    /// JSON format for production/log aggregation
    Json,
    /// Compact format
    Compact,
}

impl Default for LogFormat {
    fn default() -> Self {
        LogFormat::Pretty
    }
}

impl std::str::FromStr for LogFormat {
    type Err = String;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.to_lowercase().as_str() {
            "pretty" => Ok(LogFormat::Pretty),
            "json" => Ok(LogFormat::Json),
            "compact" => Ok(LogFormat::Compact),
            _ => Err(format!("Unknown log format: {}", s)),
        }
    }
}

/// Logging configuration
#[derive(Debug, Clone)]
pub struct LogConfig {
    /// Log level filter (e.g., "info", "debug", "pine_api=debug,tower_http=info")
    pub filter: String,
    /// Output format
    pub format: LogFormat,
    /// Include file/line in logs
    pub include_location: bool,
    /// Include target (module path)
    pub include_target: bool,
    /// Include timestamps
    pub include_timestamps: bool,
}

impl Default for LogConfig {
    fn default() -> Self {
        Self {
            filter: "info,pine_api=debug,pine_runtime=debug,pine_compiler=info".to_string(),
            format: LogFormat::Pretty,
            include_location: false,
            include_target: true,
            include_timestamps: true,
        }
    }
}

impl LogConfig {
    /// Create production config (JSON, minimal)
    pub fn production() -> Self {
        Self {
            filter: "info,pine_api=info".to_string(),
            format: LogFormat::Json,
            include_location: false,
            include_target: true,
            include_timestamps: true,
        }
    }

    /// Create development config (Pretty, verbose)
    pub fn development() -> Self {
        Self {
            filter: "debug,pine_api=trace,pine_runtime=debug,pine_compiler=debug".to_string(),
            format: LogFormat::Pretty,
            include_location: true,
            include_target: true,
            include_timestamps: true,
        }
    }
}

/// Initialize logging with the given configuration
pub fn init_logging(config: &LogConfig) {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new(&config.filter));

    match config.format {
        LogFormat::Pretty => {
            tracing_subscriber::registry()
                .with(filter)
                .with(
                    fmt::layer()
                        .pretty()
                        .with_file(config.include_location)
                        .with_line_number(config.include_location)
                        .with_target(config.include_target)
                        .with_thread_ids(false)
                        .with_thread_names(false),
                )
                .init();
        }
        LogFormat::Json => {
            tracing_subscriber::registry()
                .with(filter)
                .with(
                    fmt::layer()
                        .json()
                        .with_file(config.include_location)
                        .with_line_number(config.include_location)
                        .with_target(config.include_target),
                )
                .init();
        }
        LogFormat::Compact => {
            tracing_subscriber::registry()
                .with(filter)
                .with(
                    fmt::layer()
                        .compact()
                        .with_file(config.include_location)
                        .with_line_number(config.include_location)
                        .with_target(config.include_target),
                )
                .init();
        }
    }

    tracing::info!(
        format = ?config.format,
        filter = %config.filter,
        "Logging initialized"
    );
}

/// Request logging middleware span
#[macro_export]
macro_rules! request_span {
    ($method:expr, $uri:expr, $request_id:expr) => {
        tracing::info_span!(
            "request",
            method = %$method,
            uri = %$uri,
            request_id = %$request_id,
        )
    };
}

/// Log compilation event
pub fn log_compile(source_len: usize, ir_id: &str, duration_ms: u64) {
    tracing::info!(
        source_len,
        ir_id,
        duration_ms,
        "Script compiled"
    );
}

/// Log backtest event
pub fn log_backtest(ir_id: &str, bars: usize, duration_ms: u64) {
    tracing::info!(
        ir_id,
        bars,
        duration_ms,
        "Backtest completed"
    );
}

/// Log error with context
pub fn log_error(error: &dyn std::error::Error, context: &str) {
    tracing::error!(
        error = %error,
        context,
        "Error occurred"
    );
}
