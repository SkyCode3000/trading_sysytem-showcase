//! Structured logging configuration for Pine API

use std::fmt::Debug;

use serde_json::{Map, Number, Value};
use tracing::{field::Field, field::Visit, Event, Subscriber};
use tracing_subscriber::{
    fmt,
    layer::{Context, SubscriberExt},
    util::SubscriberInitExt,
    EnvFilter, Layer,
};

use crate::observability::{self, operation_from_statement, SqlQueryEntry};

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
            filter: "info,pine_api=debug,pine_runtime=info,pine_compiler=info,sqlx=warn,pine_api::state::background=info,pine_api::handlers::realtime=info,pine_api::handlers::realtime::market_driver=info,pine_gpu::optimizer_session=info".to_string(),
            format: LogFormat::Pretty,
            include_location: true,
            include_target: true,
            include_timestamps: true,
        }
    }
}

/// Initialize logging with the given configuration
pub fn init_logging(config: &LogConfig) {
    match config.format {
        LogFormat::Pretty => {
            tracing_subscriber::registry()
                .with(
                    fmt::layer()
                        .pretty()
                        .with_file(config.include_location)
                        .with_line_number(config.include_location)
                        .with_target(config.include_target)
                        .with_thread_ids(false)
                        .with_thread_names(false)
                        .with_filter(log_filter(config)),
                )
                .with(ServerLogCaptureLayer.with_filter(log_filter(config)))
                .with(SqlQueryCaptureLayer)
                .init();
        }
        LogFormat::Json => {
            tracing_subscriber::registry()
                .with(
                    fmt::layer()
                        .json()
                        .with_file(config.include_location)
                        .with_line_number(config.include_location)
                        .with_target(config.include_target)
                        .with_filter(log_filter(config)),
                )
                .with(ServerLogCaptureLayer.with_filter(log_filter(config)))
                .with(SqlQueryCaptureLayer)
                .init();
        }
        LogFormat::Compact => {
            tracing_subscriber::registry()
                .with(
                    fmt::layer()
                        .compact()
                        .with_file(config.include_location)
                        .with_line_number(config.include_location)
                        .with_target(config.include_target)
                        .with_filter(log_filter(config)),
                )
                .with(ServerLogCaptureLayer.with_filter(log_filter(config)))
                .with(SqlQueryCaptureLayer)
                .init();
        }
    }

    tracing::info!(
        format = ?config.format,
        filter = %config.filter,
        "Logging initialized"
    );
}

fn log_filter(config: &LogConfig) -> EnvFilter {
    EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new(&config.filter))
}

struct ServerLogCaptureLayer;

impl<S> Layer<S> for ServerLogCaptureLayer
where
    S: Subscriber,
{
    fn on_event(&self, event: &Event<'_>, _ctx: Context<'_, S>) {
        let metadata = event.metadata();
        if metadata.target().starts_with("sqlx::query") {
            return;
        }

        let mut fields = JsonFieldVisitor::default();
        event.record(&mut fields);
        let message = fields
            .message
            .clone()
            .unwrap_or_else(|| metadata.name().to_string());

        if let Some(service) = observability::global() {
            service.record_server_log(
                metadata.level().as_str(),
                metadata.target(),
                message,
                Value::Object(fields.fields),
                metadata.file(),
                metadata.line(),
            );
        }
    }
}

struct SqlQueryCaptureLayer;

impl<S> Layer<S> for SqlQueryCaptureLayer
where
    S: Subscriber,
{
    fn on_event(&self, event: &Event<'_>, _ctx: Context<'_, S>) {
        let metadata = event.metadata();
        if !metadata.target().starts_with("sqlx::query") {
            return;
        }
        let mut fields = JsonFieldVisitor::default();
        event.record(&mut fields);

        let statement = take_string(&fields.fields, "db.statement")
            .or_else(|| take_string(&fields.fields, "statement"))
            .or_else(|| take_string(&fields.fields, "query"))
            .or_else(|| take_string(&fields.fields, "summary"))
            .unwrap_or_else(|| {
                fields
                    .message
                    .clone()
                    .unwrap_or_else(|| metadata.name().to_string())
            });
        let summary = take_string(&fields.fields, "summary");
        let error = take_string(&fields.fields, "error");
        let level = metadata.level().as_str().to_string();
        let success = error.is_none() && level != "ERROR";

        let entry = SqlQueryEntry {
            id: 0,
            timestamp: chrono::Utc::now(),
            level,
            target: metadata.target().to_string(),
            operation: operation_from_statement(&statement),
            statement,
            summary,
            duration_ms: duration_ms_from_value(fields.fields.get("elapsed")),
            rows_affected: u64_from_value(fields.fields.get("rows_affected")),
            rows_returned: u64_from_value(fields.fields.get("rows_returned")),
            success,
            error,
            fields: Value::Object(fields.fields),
        };

        if let Some(service) = observability::global() {
            service.record_sql_query(entry);
        }
    }
}

#[derive(Default)]
struct JsonFieldVisitor {
    message: Option<String>,
    fields: Map<String, Value>,
}

impl Visit for JsonFieldVisitor {
    fn record_bool(&mut self, field: &Field, value: bool) {
        self.record_value(field, Value::Bool(value));
    }

    fn record_i64(&mut self, field: &Field, value: i64) {
        self.record_value(field, Value::Number(value.into()));
    }

    fn record_u64(&mut self, field: &Field, value: u64) {
        self.record_value(field, Value::Number(value.into()));
    }

    fn record_f64(&mut self, field: &Field, value: f64) {
        let value = Number::from_f64(value)
            .map(Value::Number)
            .unwrap_or(Value::Null);
        self.record_value(field, value);
    }

    fn record_str(&mut self, field: &Field, value: &str) {
        self.record_text(field, value.to_string());
    }

    fn record_debug(&mut self, field: &Field, value: &dyn Debug) {
        self.record_text(field, format!("{value:?}"));
    }
}

impl JsonFieldVisitor {
    fn record_text(&mut self, field: &Field, value: String) {
        let value = trim_debug_quotes(value);
        if field.name() == "message" {
            self.message = Some(value);
            return;
        }
        self.record_value(field, Value::String(value));
    }

    fn record_value(&mut self, field: &Field, value: Value) {
        if field.name() == "message" {
            self.message = Some(value_to_text(&value));
            return;
        }
        self.fields.insert(field.name().to_string(), value);
    }
}

fn trim_debug_quotes(value: String) -> String {
    if value.len() >= 2 && value.starts_with('"') && value.ends_with('"') {
        value[1..value.len() - 1].replace("\\\"", "\"")
    } else {
        value
    }
}

fn value_to_text(value: &Value) -> String {
    match value {
        Value::String(value) => value.clone(),
        _ => value.to_string(),
    }
}

fn take_string(fields: &Map<String, Value>, key: &str) -> Option<String> {
    match fields.get(key)? {
        Value::String(value) => Some(value.trim().to_string()).filter(|value| !value.is_empty()),
        Value::Null => None,
        value => Some(value_to_text(value)).filter(|value| !value.trim().is_empty()),
    }
}

fn u64_from_value(value: Option<&Value>) -> Option<u64> {
    match value? {
        Value::Number(value) => value.as_u64().or_else(|| value.as_i64()?.try_into().ok()),
        Value::String(value) => value.trim().parse::<u64>().ok(),
        _ => None,
    }
}

fn duration_ms_from_value(value: Option<&Value>) -> Option<f64> {
    match value? {
        Value::Number(value) => value.as_f64(),
        Value::String(value) => parse_duration_ms(value),
        _ => None,
    }
}

fn parse_duration_ms(value: &str) -> Option<f64> {
    let value = value.trim().trim_matches('"').replace(' ', "");
    for (suffix, multiplier) in [
        ("ns", 0.000_001),
        ("µs", 0.001),
        ("us", 0.001),
        ("ms", 1.0),
        ("s", 1_000.0),
    ] {
        if let Some(raw) = value.strip_suffix(suffix) {
            return raw.parse::<f64>().ok().map(|number| number * multiplier);
        }
    }
    value.parse::<f64>().ok()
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
    tracing::info!(source_len, ir_id, duration_ms, "Script compiled");
}

/// Log backtest event
pub fn log_backtest(ir_id: &str, bars: usize, duration_ms: u64) {
    tracing::info!(ir_id, bars, duration_ms, "Backtest completed");
}

/// Log error with context
pub fn log_error(error: &dyn std::error::Error, context: &str) {
    tracing::error!(
        error = %error,
        context,
        "Error occurred"
    );
}
