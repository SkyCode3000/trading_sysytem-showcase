use super::*;

#[derive(Debug, Clone)]
pub struct PaperTradeSettings {
    /// Default maker fee (basis points)
    pub maker_fee_bps: f64,
    /// Default taker fee (basis points)
    pub taker_fee_bps: f64,
    /// Default slippage (basis points)
    pub slippage_bps: f64,
    /// Synthetic bid/ask spread around the last trade price (basis points)
    pub spread_bps: f64,
    /// Extra price impact for taker fills at full available liquidity (basis points)
    pub market_impact_bps: f64,
    /// Max share of a tick/bar volume available to the paper matcher
    pub volume_participation_rate: f64,
    /// Market-time delay before newly submitted orders can execute
    pub latency_ms: i64,
    /// Market-time delay before cancel/replace commands are acknowledged
    pub command_latency_ms: i64,
    /// Enable conservative queue-position tracking for passive maker limits
    pub passive_queue_model: bool,
    /// Allow short selling (spot should be false)
    pub allow_short: bool,
    /// Optional fee tiers based on rolling volume
    pub fee_tiers: Vec<PaperFeeTier>,
    /// Rolling fee tier window in days
    pub fee_tier_window_days: u64,
}

impl Default for PaperTradeSettings {
    fn default() -> Self {
        Self {
            maker_fee_bps: 10.0,
            taker_fee_bps: 10.0,
            slippage_bps: 0.0,
            spread_bps: 0.0,
            market_impact_bps: 0.0,
            volume_participation_rate: 1.0,
            latency_ms: 0,
            command_latency_ms: 0,
            passive_queue_model: false,
            allow_short: true,
            fee_tiers: Vec::new(),
            fee_tier_window_days: 30,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct PaperFeeTier {
    pub min_volume: f64,
    pub maker_fee_bps: f64,
    pub taker_fee_bps: f64,
}
