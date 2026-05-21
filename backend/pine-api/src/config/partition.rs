use super::*;

#[derive(Debug, Clone)]
pub struct PartitionConfig {
    pub maintenance_interval_secs: u64,
    pub ohlcv_retention_days: i32,
    pub ticks_retention_days: i32,
    pub ohlcv_lookahead_months: i32,
    pub ticks_lookahead_days: i32,
    pub archive_enabled: bool,
    pub archive_schema: String,
}

impl Default for PartitionConfig {
    fn default() -> Self {
        Self {
            maintenance_interval_secs: 3600,
            ohlcv_retention_days: 365,
            ticks_retention_days: 30,
            ohlcv_lookahead_months: 3,
            ticks_lookahead_days: 7,
            archive_enabled: true,
            archive_schema: "archive".to_string(),
        }
    }
}

impl PartitionConfig {
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Ok(value) = env::var("PINE_PARTITION_MAINTENANCE_INTERVAL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.maintenance_interval_secs = parsed.max(60);
            }
        }
        if let Ok(value) = env::var("PINE_OHLCV_RETENTION_DAYS") {
            if let Ok(parsed) = value.parse::<i32>() {
                config.ohlcv_retention_days = parsed.max(1);
            }
        }
        if let Ok(value) = env::var("PINE_TICKS_RETENTION_DAYS") {
            if let Ok(parsed) = value.parse::<i32>() {
                config.ticks_retention_days = parsed.max(1);
            }
        }
        if let Ok(value) = env::var("PINE_OHLCV_LOOKAHEAD_MONTHS") {
            if let Ok(parsed) = value.parse::<i32>() {
                config.ohlcv_lookahead_months = parsed.max(1);
            }
        }
        if let Ok(value) = env::var("PINE_TICKS_LOOKAHEAD_DAYS") {
            if let Ok(parsed) = value.parse::<i32>() {
                config.ticks_lookahead_days = parsed.max(1);
            }
        }
        if let Ok(value) = env::var("PINE_PARTITION_ARCHIVE_ENABLED") {
            let normalized = value.trim().to_ascii_lowercase();
            config.archive_enabled = matches!(normalized.as_str(), "1" | "true" | "yes" | "on");
        }
        if let Ok(value) = env::var("PINE_PARTITION_ARCHIVE_SCHEMA") {
            if !value.trim().is_empty() {
                config.archive_schema = value;
            }
        }
        config
    }
}

impl PaperTradeSettings {
    /// Load paper trade config from environment variables
    pub fn from_env() -> Self {
        let mut settings = Self::default();
        if let Ok(value) = env::var("PAPER_TRADE_MAKER_FEE_BPS") {
            if let Ok(parsed) = value.parse::<f64>() {
                settings.maker_fee_bps = parsed.max(0.0);
            }
        }
        if let Ok(value) = env::var("PAPER_TRADE_TAKER_FEE_BPS") {
            if let Ok(parsed) = value.parse::<f64>() {
                settings.taker_fee_bps = parsed.max(0.0);
            }
        }
        if let Ok(value) = env::var("PAPER_TRADE_SLIPPAGE_BPS") {
            if let Ok(parsed) = value.parse::<f64>() {
                settings.slippage_bps = parsed.max(0.0);
            }
        }
        if let Ok(value) = env::var("PAPER_TRADE_SPREAD_BPS") {
            if let Ok(parsed) = value.parse::<f64>() {
                settings.spread_bps = parsed.max(0.0);
            }
        }
        if let Ok(value) = env::var("PAPER_TRADE_MARKET_IMPACT_BPS") {
            if let Ok(parsed) = value.parse::<f64>() {
                settings.market_impact_bps = parsed.max(0.0);
            }
        }
        if let Ok(value) = env::var("PAPER_TRADE_VOLUME_PARTICIPATION_RATE") {
            if let Ok(parsed) = value.parse::<f64>() {
                settings.volume_participation_rate = parsed.clamp(0.0, 1.0);
            }
        }
        if let Ok(value) = env::var("PAPER_TRADE_LATENCY_MS") {
            if let Ok(parsed) = value.parse::<i64>() {
                settings.latency_ms = parsed.max(0);
            }
        }
        if let Ok(value) = env::var("PAPER_TRADE_COMMAND_LATENCY_MS") {
            if let Ok(parsed) = value.parse::<i64>() {
                settings.command_latency_ms = parsed.max(0);
            }
        }
        if let Ok(value) = env::var("PAPER_TRADE_PASSIVE_QUEUE_MODEL") {
            let normalized = value.trim().to_ascii_lowercase();
            settings.passive_queue_model =
                matches!(normalized.as_str(), "1" | "true" | "yes" | "on");
        }
        if let Ok(value) = env::var("PAPER_TRADE_ALLOW_SHORT") {
            let normalized = value.trim().to_ascii_lowercase();
            settings.allow_short = matches!(normalized.as_str(), "1" | "true" | "yes" | "on");
        }
        if let Ok(value) = env::var("PAPER_TRADE_FEE_TIERS") {
            if let Ok(parsed) = serde_json::from_str::<Vec<PaperFeeTier>>(&value) {
                settings.fee_tiers = parsed;
            }
        }
        if let Ok(value) = env::var("PAPER_TRADE_FEE_WINDOW_DAYS") {
            if let Ok(parsed) = value.parse::<u64>() {
                settings.fee_tier_window_days = parsed.max(1);
            }
        }
        settings
    }
}
