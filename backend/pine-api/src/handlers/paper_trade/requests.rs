use super::*;

#[derive(Debug, Deserialize)]
pub struct PaperAccountRequest {
    pub account_id: String,
    pub currency: String,
    pub balance: f64,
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
