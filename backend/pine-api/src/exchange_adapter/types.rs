use std::future::Future;
use std::pin::Pin;

use serde::{Deserialize, Serialize};

use crate::paper_trade::{
    PaperAccount, PaperFill, PaperMarketReplayGap, PaperMarketStreamEvent, PaperMarketTick,
    PaperMarketUpdate, PaperOrder, PaperOrderEvent, PaperOrderReplaceRequest, PaperOrderRequest,
    PaperPosition, PaperTradeSnapshot, SymbolRules,
};

pub type ExchangeAdapterFuture<'a, T> =
    Pin<Box<dyn Future<Output = Result<T, ExchangeAdapterError>> + Send + 'a>>;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ExchangeVenue {
    Paper,
    Testnet,
    Live,
}

impl ExchangeVenue {
    pub fn from_config(config: &serde_json::Value) -> Self {
        let value = config
            .get("exchange_venue")
            .or_else(|| config.get("execution_venue"))
            .or_else(|| config.get("venue"))
            .and_then(|value| value.as_str())
            .map(|value| value.trim().to_ascii_lowercase());
        match value.as_deref() {
            Some("testnet") | Some("paper_testnet") | Some("paper-testnet") => Self::Testnet,
            Some("live") | Some("real") => Self::Live,
            _ => Self::Paper,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Paper => "paper",
            Self::Testnet => "testnet",
            Self::Live => "live",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExchangeAdapterCapabilities {
    pub submit_order: bool,
    pub cancel_order: bool,
    pub amend_order: bool,
    pub balances: bool,
    pub positions: bool,
    pub orders: bool,
    pub fills: bool,
    pub market_data: bool,
    pub reconciliation: bool,
    pub external_venue: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExchangeAdapterError {
    pub venue: ExchangeVenue,
    pub code: String,
    pub message: String,
}

impl ExchangeAdapterError {
    pub fn new(venue: ExchangeVenue, code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            venue,
            code: code.into(),
            message: message.into(),
        }
    }
}

impl std::fmt::Display for ExchangeAdapterError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for ExchangeAdapterError {}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExchangeAdapterStatusEvent {
    pub venue: ExchangeVenue,
    pub connected: bool,
    pub timestamp: i64,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", content = "payload", rename_all = "snake_case")]
pub enum ExchangeAdapterEvent {
    Status(ExchangeAdapterStatusEvent),
    Order(PaperOrderEvent),
    Fill(PaperFill),
    Account(PaperAccount),
    Position(PaperPosition),
    Market(PaperMarketStreamEvent),
    MarketGap(PaperMarketReplayGap),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExchangeOrderResponse {
    pub venue: ExchangeVenue,
    pub order: PaperOrder,
    #[serde(default)]
    pub events: Vec<ExchangeAdapterEvent>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExchangeReplaceResponse {
    pub venue: ExchangeVenue,
    pub canceled_order: PaperOrder,
    pub replacement_order: PaperOrder,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pending_order: Option<PaperOrder>,
    #[serde(default)]
    pub events: Vec<ExchangeAdapterEvent>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExchangeMarketUpdate {
    pub venue: ExchangeVenue,
    pub update: PaperMarketUpdate,
    #[serde(default)]
    pub events: Vec<ExchangeAdapterEvent>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExchangeReconciliationSnapshot {
    pub venue: ExchangeVenue,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub account_id: Option<String>,
    pub connected: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default)]
    pub accounts: Vec<PaperAccount>,
    #[serde(default)]
    pub orders: Vec<PaperOrder>,
    #[serde(default)]
    pub positions: Vec<PaperPosition>,
    #[serde(default)]
    pub fills: Vec<PaperFill>,
    #[serde(default)]
    pub order_events: Vec<PaperOrderEvent>,
    #[serde(default)]
    pub market_events: Vec<PaperMarketStreamEvent>,
    #[serde(default)]
    pub market_gaps: Vec<PaperMarketReplayGap>,
}

impl ExchangeReconciliationSnapshot {
    pub fn into_paper_snapshot(self) -> PaperTradeSnapshot {
        PaperTradeSnapshot {
            accounts: self.accounts,
            orders: self.orders,
            positions: self.positions,
            fills: self.fills,
            events: self.order_events,
            market_events: self.market_events,
            market_gaps: self.market_gaps,
            metrics: None,
        }
    }
}

pub trait ExchangeAdapter {
    fn venue(&self) -> ExchangeVenue;
    fn capabilities(&self) -> ExchangeAdapterCapabilities;

    fn ensure_account<'a>(
        &'a self,
        account_id: &'a str,
        currency: &'a str,
    ) -> ExchangeAdapterFuture<'a, PaperAccount>;

    fn set_symbol_rules<'a>(
        &'a self,
        symbol: &'a str,
        rules: SymbolRules,
    ) -> ExchangeAdapterFuture<'a, SymbolRules>;

    fn set_last_price_at<'a>(
        &'a self,
        symbol: &'a str,
        price: f64,
        market_time: i64,
    ) -> ExchangeAdapterFuture<'a, ()>;

    fn clamp_market_order_qty<'a>(
        &'a self,
        account_id: &'a str,
        symbol: &'a str,
        side: crate::paper_trade::PaperSide,
        qty: f64,
    ) -> ExchangeAdapterFuture<'a, f64>;

    fn clamp_order_qty_at_price<'a>(
        &'a self,
        account_id: &'a str,
        symbol: &'a str,
        side: crate::paper_trade::PaperSide,
        qty: f64,
        price: f64,
    ) -> ExchangeAdapterFuture<'a, f64>;

    fn submit_order<'a>(
        &'a self,
        request: PaperOrderRequest,
    ) -> ExchangeAdapterFuture<'a, ExchangeOrderResponse>;

    fn cancel_order<'a>(
        &'a self,
        order_id: &'a str,
    ) -> ExchangeAdapterFuture<'a, ExchangeOrderResponse>;

    fn amend_order<'a>(
        &'a self,
        order_id: &'a str,
        request: PaperOrderReplaceRequest,
    ) -> ExchangeAdapterFuture<'a, ExchangeReplaceResponse>;

    fn process_tick_for_account<'a>(
        &'a self,
        account_id: &'a str,
        symbol: &'a str,
        tick: PaperMarketTick,
    ) -> ExchangeAdapterFuture<'a, ExchangeMarketUpdate>;

    fn process_market_stream_event_for_account<'a>(
        &'a self,
        account_id: &'a str,
        event: PaperMarketStreamEvent,
    ) -> ExchangeAdapterFuture<'a, ExchangeMarketUpdate>;

    fn get_account<'a>(
        &'a self,
        account_id: &'a str,
    ) -> ExchangeAdapterFuture<'a, Option<PaperAccount>>;

    fn list_orders<'a>(
        &'a self,
        account_id: Option<&'a str>,
    ) -> ExchangeAdapterFuture<'a, Vec<PaperOrder>>;

    fn list_positions<'a>(
        &'a self,
        account_id: Option<&'a str>,
    ) -> ExchangeAdapterFuture<'a, Vec<PaperPosition>>;

    fn list_fills<'a>(
        &'a self,
        account_id: Option<&'a str>,
    ) -> ExchangeAdapterFuture<'a, Vec<PaperFill>>;

    fn reconcile<'a>(
        &'a self,
        account_id: Option<&'a str>,
    ) -> ExchangeAdapterFuture<'a, ExchangeReconciliationSnapshot>;

    fn restore_reconciliation_snapshot<'a>(
        &'a self,
        snapshot: ExchangeReconciliationSnapshot,
    ) -> ExchangeAdapterFuture<'a, ExchangeReconciliationSnapshot>;
}

pub(super) fn adapter_events_from_update(update: &PaperMarketUpdate) -> Vec<ExchangeAdapterEvent> {
    let mut events = Vec::new();
    events.extend(
        update
            .events
            .iter()
            .cloned()
            .map(ExchangeAdapterEvent::Order),
    );
    events.extend(update.fills.iter().cloned().map(ExchangeAdapterEvent::Fill));
    events.extend(
        update
            .accounts
            .iter()
            .cloned()
            .map(ExchangeAdapterEvent::Account),
    );
    events.extend(
        update
            .positions
            .iter()
            .cloned()
            .map(ExchangeAdapterEvent::Position),
    );
    events.extend(
        update
            .market_gaps
            .iter()
            .cloned()
            .map(ExchangeAdapterEvent::MarketGap),
    );
    events
}
