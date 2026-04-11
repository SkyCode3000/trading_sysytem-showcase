use super::*;

#[derive(Debug, Clone)]
pub struct PaperTradeSettings {
    /// Default maker fee (basis points)
    pub maker_fee_bps: f64,
    /// Default taker fee (basis points)
    pub taker_fee_bps: f64,
    /// Default slippage (basis points)
    pub slippage_bps: f64,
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
