use std::cmp::Ordering;
use std::collections::{HashMap, VecDeque};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;

use crate::config::PaperFeeTier;

mod accounts;
mod execution;
mod lifecycle;
mod market;
mod orders;
mod reconcile;
mod replay;
mod types;

use execution::*;
use lifecycle::*;
pub use types::{
    PaperAccount, PaperAccountMetrics, PaperAccountMode, PaperFeeTierSnapshot, PaperFill,
    PaperLiquidityRole, PaperMarginMode, PaperMarketBar, PaperMarketBook, PaperMarketDepthLevel,
    PaperMarketReplayGap, PaperMarketReplayReport, PaperMarketStreamEvent, PaperMarketStreamKind,
    PaperMarketTick, PaperMarketUpdate, PaperOrder, PaperOrderEvent, PaperOrderEventKind,
    PaperOrderLifecycle, PaperOrderReplaceRequest, PaperOrderReplaceResult, PaperOrderRequest,
    PaperOrderStatus, PaperOrderType, PaperPosition, PaperSide, PaperTimeInForce, PaperTradeConfig,
    PaperTradeSnapshot, SymbolExecutionRules, SymbolRules,
};
use types::{PaperTradeState, RollingMetricEntry};

#[derive(Clone)]
pub struct PaperTradeService {
    inner: Arc<RwLock<PaperTradeState>>,
    config: PaperTradeConfig,
}

impl PaperTradeService {
    pub fn new() -> Self {
        Self::with_config(PaperTradeConfig::default())
    }

    pub fn with_config(config: PaperTradeConfig) -> Self {
        let config = normalize_fee_config(config);
        Self {
            inner: Arc::new(RwLock::new(PaperTradeState::default())),
            config,
        }
    }
}

#[cfg(test)]
mod tests;
