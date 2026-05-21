use super::*;

#[derive(Debug, Deserialize)]
pub struct PaperAccountRequest {
    pub account_id: String,
    pub currency: String,
    pub balance: f64,
    #[serde(default)]
    pub mode: Option<PaperAccountMode>,
    #[serde(default)]
    pub margin_mode: Option<PaperMarginMode>,
    #[serde(default)]
    pub leverage: Option<f64>,
    #[serde(default)]
    pub maintenance_margin_rate: Option<f64>,
}

#[derive(Debug, Deserialize)]
pub struct PaperAccountModeRequest {
    pub mode: PaperAccountMode,
    #[serde(default)]
    pub margin_mode: Option<PaperMarginMode>,
    #[serde(default)]
    pub leverage: Option<f64>,
    #[serde(default)]
    pub maintenance_margin_rate: Option<f64>,
}

#[derive(Debug, Deserialize)]
pub struct PaperSymbolExecutionRulesRequest {
    pub symbol: String,
    pub rules: SymbolExecutionRules,
}

#[derive(Debug, Deserialize)]
pub struct PaperSyncBinanceRulesRequest {
    pub symbol: String,
    #[serde(default)]
    pub market: BinanceRuleMarket,
    #[serde(default)]
    pub testnet: bool,
    #[serde(default)]
    pub endpoint: Option<String>,
    #[serde(default)]
    pub max_leverage: Option<f64>,
    #[serde(default)]
    pub exchange_info: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
pub struct PaperFundingRequest {
    pub symbol: String,
    pub rate_bps: f64,
    #[serde(default)]
    pub timestamp: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct PaperMarketBarRequest {
    pub symbol: String,
    pub bar: PaperMarketBar,
    #[serde(default)]
    pub book: Option<PaperMarketBook>,
}

#[derive(Debug, Deserialize)]
pub struct PaperMarketTickRequest {
    pub symbol: String,
    pub tick: PaperMarketTick,
    #[serde(default)]
    pub book: Option<PaperMarketBook>,
}

#[derive(Debug, Deserialize)]
pub struct PaperMarketStreamEventRequest {
    pub event: PaperMarketStreamEvent,
}

#[derive(Debug, Deserialize)]
pub struct PaperMarketReplayRequest {
    #[serde(default)]
    pub events: Vec<PaperMarketStreamEvent>,
}

#[derive(Debug, Deserialize)]
pub struct PaperMarketStreamQuery {
    pub symbol: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct PaperAccountQuery {
    pub account_id: Option<String>,
}
