use super::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum GlobalSettingValueType {
    Boolean,
    Integer,
    Number,
    String,
    StringList,
    Json,
    SecretString,
}

impl GlobalSettingValueType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Boolean => "boolean",
            Self::Integer => "integer",
            Self::Number => "number",
            Self::String => "string",
            Self::StringList => "string_list",
            Self::Json => "json",
            Self::SecretString => "secret_string",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct GlobalSettingSpec {
    pub key: String,
    pub category: String,
    pub label: String,
    pub description: String,
    pub value_type: GlobalSettingValueType,
    pub env_vars: Vec<String>,
    pub source_file: String,
    pub default_value: Value,
    pub env_value: Value,
    pub editable: bool,
    pub restart_required: bool,
    pub secret: bool,
    pub min: Option<f64>,
    pub max: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct GlobalSettingMutationRequest {
    pub value: Value,
    #[serde(default)]
    pub note: Option<String>,
}

pub fn global_setting_specs(config: &AppConfig) -> Vec<GlobalSettingSpec> {
    let defaults = AppConfig::default();
    let mut items = Vec::new();

    push(
        &mut items,
        spec(
            "server.host",
            "server",
            "Server host",
            "HTTP bind host used by the API process.",
            GlobalSettingValueType::String,
            json!(defaults.server.host),
            json!(config.server.host),
            &["PINE_HOST"],
            "backend/pine-api/src/config/server.rs",
        )
        .restart(),
    );
    push(
        &mut items,
        spec(
            "server.port",
            "server",
            "Server port",
            "HTTP bind port used by the API process.",
            GlobalSettingValueType::Integer,
            json!(defaults.server.port),
            json!(config.server.port),
            &["PINE_PORT"],
            "backend/pine-api/src/config/server.rs",
        )
        .range(1.0, 65535.0)
        .restart(),
    );
    push(
        &mut items,
        spec(
            "server.environment",
            "server",
            "Environment",
            "Runtime environment profile.",
            GlobalSettingValueType::String,
            json!(environment_label(defaults.server.environment)),
            json!(environment_label(config.server.environment)),
            &["PINE_ENV"],
            "backend/pine-api/src/config/server.rs",
        )
        .restart(),
    );

    push_secret(
        &mut items,
        "database.url",
        "database",
        "Database URL",
        "Postgres connection string.",
        json!(defaults.database.url),
        json!(config.database.url),
        &["DATABASE_URL"],
        "backend/pine-api/src/config/database.rs",
        false,
    );
    push_int(
        &mut items,
        "database.max_connections",
        "database",
        "Max DB connections",
        "Maximum Postgres pool connections.",
        defaults.database.max_connections,
        config.database.max_connections,
        &["DATABASE_MAX_CONNECTIONS"],
        "backend/pine-api/src/config/database.rs",
        1.0,
        500.0,
    );
    push_int(
        &mut items,
        "database.min_connections",
        "database",
        "Min DB connections",
        "Minimum Postgres pool connections.",
        defaults.database.min_connections,
        config.database.min_connections,
        &["DATABASE_MIN_CONNECTIONS"],
        "backend/pine-api/src/config/database.rs",
        0.0,
        500.0,
    );
    push_int(
        &mut items,
        "database.connect_timeout_secs",
        "database",
        "DB connect timeout",
        "Postgres connection timeout in seconds.",
        defaults.database.connect_timeout_secs,
        config.database.connect_timeout_secs,
        &["DATABASE_CONNECT_TIMEOUT_SECS"],
        "backend/pine-api/src/config/database.rs",
        1.0,
        300.0,
    );

    push_secret(
        &mut items,
        "auth.jwt_secret",
        "auth",
        "JWT secret",
        "HMAC signing secret for access and refresh tokens.",
        json!(defaults.auth.jwt_secret),
        json!(config.auth.jwt_secret),
        &["AUTH_JWT_SECRET"],
        "backend/pine-api/src/config/auth.rs",
        true,
    );
    push_int(
        &mut items,
        "auth.access_ttl_minutes",
        "auth",
        "Access token TTL",
        "Access token lifetime in minutes.",
        defaults.auth.access_ttl_minutes,
        config.auth.access_ttl_minutes,
        &["AUTH_ACCESS_TTL_MINUTES"],
        "backend/pine-api/src/config/auth.rs",
        1.0,
        1440.0,
    );
    push_int(
        &mut items,
        "auth.refresh_ttl_days",
        "auth",
        "Refresh token TTL",
        "Refresh token lifetime in days.",
        defaults.auth.refresh_ttl_days,
        config.auth.refresh_ttl_days,
        &["AUTH_REFRESH_TTL_DAYS"],
        "backend/pine-api/src/config/auth.rs",
        1.0,
        365.0,
    );

    push_string(
        &mut items,
        "data.binance_api_url",
        "market_data",
        "Binance API URL",
        "Primary Binance-compatible public API base URL.",
        defaults.data.binance_api_url.clone(),
        config.data.binance_api_url.clone(),
        &["BINANCE_API_URL"],
        "backend/pine-api/src/config/data.rs",
    );
    push_list(
        &mut items,
        "data.binance_api_fallback_urls",
        "market_data",
        "Binance fallback URLs",
        "Failover Binance-compatible public API base URLs.",
        defaults.data.binance_api_fallback_urls.clone(),
        config.data.binance_api_fallback_urls.clone(),
        &["BINANCE_API_FALLBACK_URLS"],
        "backend/pine-api/src/config/data.rs",
    );
    push_int(
        &mut items,
        "data.timeout_secs",
        "market_data",
        "Data timeout",
        "Market-data request timeout in seconds.",
        defaults.data.timeout_secs,
        config.data.timeout_secs,
        &["DATA_TIMEOUT_SECS"],
        "backend/pine-api/src/config/data.rs",
        1.0,
        300.0,
    );
    push_int(
        &mut items,
        "data.connect_timeout_secs",
        "market_data",
        "Data connect timeout",
        "Market-data connection timeout in seconds.",
        defaults.data.connect_timeout_secs,
        config.data.connect_timeout_secs,
        &["DATA_CONNECT_TIMEOUT_SECS"],
        "backend/pine-api/src/config/data.rs",
        1.0,
        120.0,
    );
    push_int(
        &mut items,
        "data.max_retries",
        "market_data",
        "Data retries",
        "Maximum retry attempts for market-data requests.",
        defaults.data.max_retries,
        config.data.max_retries,
        &["DATA_MAX_RETRIES"],
        "backend/pine-api/src/config/data.rs",
        0.0,
        20.0,
    );
    push_int(
        &mut items,
        "data.circuit_breaker_failures",
        "market_data",
        "Circuit failures",
        "Failure threshold before market-data circuit breaker cooldown.",
        defaults.data.circuit_breaker_failures,
        config.data.circuit_breaker_failures,
        &["DATA_CIRCUIT_BREAKER_FAILURES"],
        "backend/pine-api/src/config/data.rs",
        1.0,
        100.0,
    );
    push_int(
        &mut items,
        "data.circuit_breaker_cooldown_secs",
        "market_data",
        "Circuit cooldown",
        "Market-data circuit breaker cooldown in seconds.",
        defaults.data.circuit_breaker_cooldown_secs,
        config.data.circuit_breaker_cooldown_secs,
        &["DATA_CIRCUIT_BREAKER_COOLDOWN_SECS"],
        "backend/pine-api/src/config/data.rs",
        1.0,
        3600.0,
    );
    catalog::append_global_setting_specs(&mut items, &defaults, config);

    items.sort_by(|left, right| {
        left.category
            .cmp(&right.category)
            .then_with(|| left.key.cmp(&right.key))
    });
    items
}

pub fn find_global_setting_spec(key: &str, config: &AppConfig) -> Option<GlobalSettingSpec> {
    global_setting_specs(config)
        .into_iter()
        .find(|item| item.key == key)
}

pub fn normalize_global_setting_value(
    spec: &GlobalSettingSpec,
    value: Value,
) -> Result<Value, String> {
    let normalized = match spec.value_type {
        GlobalSettingValueType::Boolean => value
            .as_bool()
            .map(Value::Bool)
            .ok_or_else(|| "Expected boolean value".to_string())?,
        GlobalSettingValueType::Integer => {
            let number = read_i64(&value).ok_or_else(|| "Expected integer value".to_string())?;
            validate_range(spec, number as f64)?;
            json!(number)
        }
        GlobalSettingValueType::Number => {
            let number = value
                .as_f64()
                .filter(|item| item.is_finite())
                .ok_or_else(|| "Expected finite number value".to_string())?;
            validate_range(spec, number)?;
            json!(number)
        }
        GlobalSettingValueType::String | GlobalSettingValueType::SecretString => {
            let text = value
                .as_str()
                .map(str::trim)
                .filter(|item| !item.is_empty())
                .ok_or_else(|| "Expected non-empty string value".to_string())?;
            json!(text)
        }
        GlobalSettingValueType::StringList => {
            if let Some(items) = value.as_array() {
                let parsed = items
                    .iter()
                    .map(|item| {
                        item.as_str()
                            .map(str::trim)
                            .filter(|value| !value.is_empty())
                            .map(str::to_string)
                            .ok_or_else(|| "Expected every list item to be a string".to_string())
                    })
                    .collect::<Result<Vec<_>, _>>()?;
                json!(parsed)
            } else if let Some(text) = value.as_str() {
                json!(parse_string_list(text))
            } else {
                return Err("Expected string list value".to_string());
            }
        }
        GlobalSettingValueType::Json => value,
    };
    Ok(normalized)
}

fn validate_range(spec: &GlobalSettingSpec, number: f64) -> Result<(), String> {
    if let Some(min) = spec.min {
        if number < min {
            return Err(format!("Value must be at least {min}"));
        }
    }
    if let Some(max) = spec.max {
        if number > max {
            return Err(format!("Value must be at most {max}"));
        }
    }
    Ok(())
}

#[path = "global_settings/catalog.rs"]
mod catalog;

fn push(items: &mut Vec<GlobalSettingSpec>, item: GlobalSettingSpec) {
    items.push(item);
}

#[allow(clippy::too_many_arguments)]
fn push_int<T>(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: T,
    current: T,
    env_vars: &[&str],
    source_file: &str,
    min: f64,
    max: f64,
) where
    T: Into<i128> + Copy,
{
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::Integer,
            json!(default.into()),
            json!(current.into()),
            env_vars,
            source_file,
        )
        .range(min, max)
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn push_optional_int<T>(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: Option<T>,
    current: Option<T>,
    env_vars: &[&str],
    source_file: &str,
    min: f64,
    max: f64,
) where
    T: Into<u64> + Copy,
{
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::Integer,
            default
                .map(|value| json!(value.into()))
                .unwrap_or(Value::Null),
            current
                .map(|value| json!(value.into()))
                .unwrap_or(Value::Null),
            env_vars,
            source_file,
        )
        .range(min, max)
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn push_number(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: f64,
    current: f64,
    env_vars: &[&str],
    source_file: &str,
    min: f64,
    max: f64,
) {
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::Number,
            json!(default),
            json!(current),
            env_vars,
            source_file,
        )
        .range(min, max)
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn push_bool(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: bool,
    current: bool,
    env_vars: &[&str],
    source_file: &str,
) {
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::Boolean,
            json!(default),
            json!(current),
            env_vars,
            source_file,
        )
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn push_string(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: String,
    current: String,
    env_vars: &[&str],
    source_file: &str,
) {
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::String,
            json!(default),
            json!(current),
            env_vars,
            source_file,
        )
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn push_list(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: Vec<String>,
    current: Vec<String>,
    env_vars: &[&str],
    source_file: &str,
) {
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::StringList,
            json!(default),
            json!(current),
            env_vars,
            source_file,
        )
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn push_secret(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: Value,
    current: Value,
    env_vars: &[&str],
    source_file: &str,
    editable: bool,
) {
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::SecretString,
            default,
            current,
            env_vars,
            source_file,
        )
        .with_secret(true)
        .with_editable(editable)
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn push_env_int(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: i64,
    env_vars: &[&str],
    source_file: &str,
    min: f64,
    max: f64,
) {
    push_int(
        items,
        key,
        category,
        label,
        description,
        default,
        env_i64_value(env_vars, default),
        env_vars,
        source_file,
        min,
        max,
    );
}

#[allow(clippy::too_many_arguments)]
fn push_env_number(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: f64,
    env_vars: &[&str],
    source_file: &str,
    min: f64,
    max: f64,
) {
    push_number(
        items,
        key,
        category,
        label,
        description,
        default,
        env_f64_value(env_vars, default),
        env_vars,
        source_file,
        min,
        max,
    );
}

#[allow(clippy::too_many_arguments)]
fn push_env_bool(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: bool,
    env_vars: &[&str],
    source_file: &str,
) {
    push_bool(
        items,
        key,
        category,
        label,
        description,
        default,
        env_bool_value(env_vars, default),
        env_vars,
        source_file,
    );
}

#[allow(clippy::too_many_arguments)]
fn push_env_string(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: &str,
    env_vars: &[&str],
    source_file: &str,
) {
    push_string(
        items,
        key,
        category,
        label,
        description,
        default.to_string(),
        env_string_value(env_vars, default),
        env_vars,
        source_file,
    );
}

#[allow(clippy::too_many_arguments)]
fn push_env_string_with_current(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: String,
    current: String,
    env_vars: &[&str],
    source_file: &str,
) {
    push_string(
        items,
        key,
        category,
        label,
        description,
        default,
        current,
        env_vars,
        source_file,
    );
}

#[allow(clippy::too_many_arguments)]
fn push_env_list(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: &[&str],
    env_vars: &[&str],
    source_file: &str,
) {
    let default = default
        .iter()
        .map(|item| (*item).to_string())
        .collect::<Vec<_>>();
    let current = first_env_value(env_vars)
        .map(|value| parse_string_list(&value))
        .filter(|items| !items.is_empty())
        .unwrap_or_else(|| default.clone());
    push_list(
        items,
        key,
        category,
        label,
        description,
        default,
        current,
        env_vars,
        source_file,
    );
}

fn push_env_secret(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: &str,
    env_vars: &[&str],
    source_file: &str,
) {
    push_secret(
        items,
        key,
        category,
        label,
        description,
        json!(default),
        json!(env_string_value(env_vars, default)),
        env_vars,
        source_file,
        true,
    );
}

fn env_string_value(env_vars: &[&str], default: &str) -> String {
    first_env_value(env_vars).unwrap_or_else(|| default.to_string())
}

fn env_i64_value(env_vars: &[&str], default: i64) -> i64 {
    first_env_value(env_vars)
        .and_then(|value| value.parse::<i64>().ok())
        .unwrap_or(default)
}

fn env_f64_value(env_vars: &[&str], default: f64) -> f64 {
    first_env_value(env_vars)
        .and_then(|value| value.parse::<f64>().ok())
        .filter(|value| value.is_finite())
        .unwrap_or(default)
}

fn env_bool_value(env_vars: &[&str], default: bool) -> bool {
    first_env_value(env_vars)
        .and_then(|value| parse_bool_env_value(&value))
        .unwrap_or(default)
}

fn first_env_value(env_vars: &[&str]) -> Option<String> {
    env_vars.iter().find_map(|name| {
        std::env::var(name)
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
    })
}

fn parse_bool_env_value(value: &str) -> Option<bool> {
    match value.trim().to_ascii_lowercase().as_str() {
        "1" | "true" | "yes" | "on" | "enabled" => Some(true),
        "0" | "false" | "no" | "off" | "disabled" => Some(false),
        _ => None,
    }
}

#[allow(clippy::too_many_arguments)]
fn spec(
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    value_type: GlobalSettingValueType,
    default_value: Value,
    env_value: Value,
    env_vars: &[&str],
    source_file: &str,
) -> GlobalSettingSpec {
    GlobalSettingSpec {
        key: key.to_string(),
        category: category.to_string(),
        label: label.to_string(),
        description: description.to_string(),
        value_type,
        env_vars: env_vars.iter().map(|item| (*item).to_string()).collect(),
        source_file: source_file.to_string(),
        default_value,
        env_value,
        editable: true,
        restart_required: false,
        secret: false,
        min: None,
        max: None,
    }
}

impl GlobalSettingSpec {
    fn range(mut self, min: f64, max: f64) -> Self {
        self.min = Some(min);
        self.max = Some(max);
        self
    }

    fn restart(mut self) -> Self {
        self.restart_required = true;
        self
    }

    fn with_secret(mut self, secret: bool) -> Self {
        self.secret = secret;
        self
    }

    fn with_editable(mut self, editable: bool) -> Self {
        self.editable = editable;
        self
    }
}

fn environment_label(environment: Environment) -> &'static str {
    match environment {
        Environment::Development => "development",
        Environment::Production => "production",
        Environment::Test => "test",
    }
}

fn json_opt(value: Option<&str>) -> Value {
    value.map(|item| json!(item)).unwrap_or(Value::Null)
}

fn read_i64(value: &Value) -> Option<i64> {
    value.as_i64().or_else(|| value.as_u64()?.try_into().ok())
}

fn parse_string_list(value: &str) -> Vec<String> {
    value
        .split([',', '\n'])
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(str::to_string)
        .collect()
}

fn paper_fee_tiers(config: &AppConfig) -> Vec<Value> {
    config
        .paper_trade
        .fee_tiers
        .iter()
        .map(|tier| {
            json!({
                "min_volume": tier.min_volume,
                "maker_fee_bps": tier.maker_fee_bps,
                "taker_fee_bps": tier.taker_fee_bps,
            })
        })
        .collect()
}

#[cfg(test)]
#[path = "global_settings/tests.rs"]
mod tests;
