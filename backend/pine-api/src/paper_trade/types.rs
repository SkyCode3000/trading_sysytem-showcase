use super::*;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaperSide {
    Buy,
    Sell,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaperOrderType {
    Market,
    Limit,
    Stop,
    StopLimit,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaperOrderStatus {
    New,
    PartiallyFilled,
    Filled,
    Canceled,
    Rejected,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaperOrderLifecycle {
    Submitted,
    Accepted,
    Open,
    PartiallyFilled,
    Filled,
    Canceled,
    Rejected,
    Expired,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaperOrderEventKind {
    Submitted,
    Accepted,
    Opened,
    PartiallyFilled,
    Filled,
    Canceled,
    CancelRequested,
    CancelRejected,
    Rejected,
    ReplaceRequested,
    Replaced,
    ReplaceRejected,
    Expired,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaperTimeInForce {
    Gtc,
    Ioc,
    Fok,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaperLiquidityRole {
    Maker,
    Taker,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaperAccountMode {
    Spot,
    Margin,
    Futures,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaperMarginMode {
    Cross,
    Isolated,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperFeeTierSnapshot {
    pub min_volume: f64,
    pub maker_fee_bps: f64,
    pub taker_fee_bps: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperAccount {
    pub id: String,
    pub currency: String,
    #[serde(default = "default_account_mode")]
    pub mode: PaperAccountMode,
    #[serde(default = "default_margin_mode")]
    pub margin_mode: PaperMarginMode,
    #[serde(default = "default_leverage")]
    pub leverage: f64,
    #[serde(default = "default_maintenance_margin_rate")]
    pub maintenance_margin_rate: f64,
    pub balance: f64,
    pub equity: f64,
    #[serde(default)]
    pub used_margin: f64,
    #[serde(default)]
    pub maintenance_margin: f64,
    #[serde(default)]
    pub available_balance: f64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperOrder {
    pub id: String,
    pub account_id: String,
    pub symbol: String,
    pub side: PaperSide,
    pub order_type: PaperOrderType,
    pub status: PaperOrderStatus,
    #[serde(default = "default_order_lifecycle")]
    pub lifecycle: PaperOrderLifecycle,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rejection_reason: Option<String>,
    pub time_in_force: PaperTimeInForce,
    #[serde(default)]
    pub post_only: bool,
    #[serde(default)]
    pub reduce_only: bool,
    pub liquidity_role: PaperLiquidityRole,
    pub qty: f64,
    pub price: Option<f64>,
    pub stop_price: Option<f64>,
    pub maker_fee_bps: f64,
    pub taker_fee_bps: f64,
    pub slippage_bps: f64,
    #[serde(skip)]
    pub fee_locked: bool,
    pub stop_triggered: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub queue_price: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub queue_ahead_qty: Option<f64>,
    pub filled_qty: f64,
    pub avg_fill_price: Option<f64>,
    pub created_at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub activate_at: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cancel_requested_at: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cancel_effective_at: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replace_requested_at: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replace_effective_at: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replace_price: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replace_stop_price: Option<f64>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperPosition {
    pub account_id: String,
    pub symbol: String,
    #[serde(default = "default_account_mode")]
    pub mode: PaperAccountMode,
    #[serde(default = "default_margin_mode")]
    pub margin_mode: PaperMarginMode,
    #[serde(default = "default_leverage")]
    pub leverage: f64,
    pub qty: f64,
    pub avg_price: f64,
    pub realized_pnl: f64,
    pub unrealized_pnl: f64,
    #[serde(default)]
    pub initial_margin: f64,
    #[serde(default)]
    pub maintenance_margin: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub liquidation_price: Option<f64>,
    #[serde(default)]
    pub funding_paid: f64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperFill {
    pub order_id: String,
    pub account_id: String,
    pub symbol: String,
    pub qty: f64,
    pub price: f64,
    pub commission: f64,
    pub timestamp: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperAccountMetrics {
    pub account_id: String,
    pub volume_30d: f64,
    pub maker_volume_30d: f64,
    pub taker_volume_30d: f64,
    pub fees_paid_30d: f64,
    pub trades_30d: u64,
    pub total_volume: f64,
    pub total_fees: f64,
    pub total_trades: u64,
    pub realized_pnl: f64,
    pub unrealized_pnl: f64,
    pub net_pnl: f64,
    pub fee_tier: PaperFeeTierSnapshot,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperOrderEvent {
    pub id: String,
    pub order_id: String,
    pub account_id: String,
    pub symbol: String,
    pub kind: PaperOrderEventKind,
    pub status: PaperOrderStatus,
    pub lifecycle: PaperOrderLifecycle,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub previous_order_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replacement_order_id: Option<String>,
    pub timestamp: i64,
}

fn default_order_lifecycle() -> PaperOrderLifecycle {
    PaperOrderLifecycle::Open
}

fn default_account_mode() -> PaperAccountMode {
    PaperAccountMode::Margin
}

fn default_margin_mode() -> PaperMarginMode {
    PaperMarginMode::Cross
}

fn default_leverage() -> f64 {
    1.0
}

fn default_maintenance_margin_rate() -> f64 {
    0.005
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperMarketDepthLevel {
    pub price: f64,
    pub qty: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct PaperMarketBook {
    #[serde(default)]
    pub bids: Vec<PaperMarketDepthLevel>,
    #[serde(default)]
    pub asks: Vec<PaperMarketDepthLevel>,
}

impl PaperMarketBook {
    pub fn best_bid_price(&self) -> Option<f64> {
        self.bids
            .iter()
            .filter(|level| level.price.is_finite() && level.price > 0.0 && level.qty > 0.0)
            .map(|level| level.price)
            .max_by(|left, right| left.partial_cmp(right).unwrap_or(Ordering::Equal))
    }

    pub fn best_ask_price(&self) -> Option<f64> {
        self.asks
            .iter()
            .filter(|level| level.price.is_finite() && level.price > 0.0 && level.qty > 0.0)
            .map(|level| level.price)
            .min_by(|left, right| left.partial_cmp(right).unwrap_or(Ordering::Equal))
    }

    pub(super) fn execution_reference_price(&self, side: PaperSide) -> Option<f64> {
        match side {
            PaperSide::Buy => self.best_ask_price(),
            PaperSide::Sell => self.best_bid_price(),
        }
    }

    pub(super) fn resting_qty_at_price(&self, side: PaperSide, price: f64) -> f64 {
        if !price.is_finite() || price <= 0.0 {
            return 0.0;
        }
        let levels = match side {
            PaperSide::Buy => &self.bids,
            PaperSide::Sell => &self.asks,
        };
        levels
            .iter()
            .filter(|level| {
                level.price.is_finite()
                    && (level.price - price).abs() <= 1e-9
                    && level.qty.is_finite()
                    && level.qty > 0.0
            })
            .map(|level| level.qty)
            .sum()
    }

    pub fn normalized(&self) -> Self {
        let mut bids = normalize_depth_levels(&self.bids);
        let mut asks = normalize_depth_levels(&self.asks);
        bids.sort_by(|left, right| {
            right
                .price
                .partial_cmp(&left.price)
                .unwrap_or(Ordering::Equal)
        });
        asks.sort_by(|left, right| {
            left.price
                .partial_cmp(&right.price)
                .unwrap_or(Ordering::Equal)
        });
        Self { bids, asks }
    }

    pub fn apply_delta(&mut self, delta: &PaperMarketBook) {
        apply_depth_delta(&mut self.bids, &delta.bids);
        apply_depth_delta(&mut self.asks, &delta.asks);
        *self = self.normalized();
    }
}

fn normalize_depth_levels(levels: &[PaperMarketDepthLevel]) -> Vec<PaperMarketDepthLevel> {
    let mut normalized: Vec<PaperMarketDepthLevel> = Vec::new();
    for level in levels {
        if !level.price.is_finite()
            || level.price <= 0.0
            || !level.qty.is_finite()
            || level.qty <= 0.0
        {
            continue;
        }
        if let Some(existing) = normalized
            .iter_mut()
            .find(|candidate| (candidate.price - level.price).abs() <= 1e-9)
        {
            existing.qty += level.qty;
        } else {
            normalized.push(PaperMarketDepthLevel {
                price: level.price,
                qty: level.qty,
            });
        }
    }
    normalized
}

fn apply_depth_delta(levels: &mut Vec<PaperMarketDepthLevel>, deltas: &[PaperMarketDepthLevel]) {
    for delta in deltas {
        if !delta.price.is_finite() || delta.price <= 0.0 || !delta.qty.is_finite() {
            continue;
        }
        if delta.qty <= 0.0 {
            levels.retain(|level| (level.price - delta.price).abs() > 1e-9);
            continue;
        }
        if let Some(existing) = levels
            .iter_mut()
            .find(|level| (level.price - delta.price).abs() <= 1e-9)
        {
            existing.qty = delta.qty;
        } else {
            levels.push(PaperMarketDepthLevel {
                price: delta.price,
                qty: delta.qty,
            });
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaperMarketStreamKind {
    Snapshot,
    Delta,
    Trade,
    Bar,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperMarketStreamEvent {
    pub symbol: String,
    pub sequence: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub previous_sequence: Option<u64>,
    pub timestamp: i64,
    pub kind: PaperMarketStreamKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub price: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub volume: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub high: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub low: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub close: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub book: Option<PaperMarketBook>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PaperMarketReplayGap {
    pub symbol: String,
    pub expected_sequence: u64,
    pub actual_sequence: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub previous_sequence: Option<u64>,
    pub timestamp: i64,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperMarketReplayReport {
    pub updates: Vec<PaperMarketUpdate>,
    #[serde(default)]
    pub gaps: Vec<PaperMarketReplayGap>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_sequence: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperOrderRequest {
    #[serde(default)]
    pub account_id: String,
    pub symbol: String,
    pub side: PaperSide,
    pub order_type: PaperOrderType,
    pub time_in_force: PaperTimeInForce,
    pub qty: f64,
    pub price: Option<f64>,
    pub stop_price: Option<f64>,
    pub fee_bps: Option<f64>,
    pub maker_fee_bps: Option<f64>,
    pub taker_fee_bps: Option<f64>,
    pub slippage_bps: Option<f64>,
    #[serde(default)]
    pub post_only: bool,
    #[serde(default)]
    pub reduce_only: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperOrderReplaceRequest {
    pub price: Option<f64>,
    pub stop_price: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperOrderReplaceResult {
    pub canceled_order: PaperOrder,
    pub replacement_order: PaperOrder,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pending_order: Option<PaperOrder>,
    #[serde(default)]
    pub events: Vec<PaperOrderEvent>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SymbolRules {
    pub mintick: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min_price: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_price: Option<f64>,
    pub min_qty: Option<f64>,
    pub max_qty: Option<f64>,
    pub qty_step: Option<f64>,
    pub min_notional: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SymbolExecutionRules {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub price_precision: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub qty_precision: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub supported_order_types: Option<Vec<PaperOrderType>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub post_only: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reduce_only: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_leverage: Option<f64>,
}

impl Default for SymbolExecutionRules {
    fn default() -> Self {
        Self {
            price_precision: None,
            qty_precision: None,
            supported_order_types: None,
            post_only: None,
            reduce_only: None,
            max_leverage: None,
        }
    }
}

impl SymbolExecutionRules {
    pub(super) fn supports_order_type(&self, order_type: PaperOrderType) -> bool {
        self.supported_order_types
            .as_ref()
            .map_or(true, |items| items.contains(&order_type))
    }

    pub(super) fn supports_post_only(&self) -> bool {
        self.post_only.unwrap_or(true)
    }

    pub(super) fn supports_reduce_only(&self) -> bool {
        self.reduce_only.unwrap_or(true)
    }

    pub(super) fn max_leverage(&self) -> Option<f64> {
        self.max_leverage
            .filter(|value| value.is_finite() && *value > 0.0)
    }
}

impl SymbolRules {
    pub(super) fn validate_price(&self, value: f64) -> bool {
        if !value.is_finite() || value <= 0.0 {
            return false;
        }
        if let Some(min_price) = self.min_price {
            if value + 1e-12 < min_price {
                return false;
            }
        }
        if let Some(max_price) = self.max_price {
            if value - 1e-12 > max_price {
                return false;
            }
        }
        if let Some(step) = self.mintick {
            return is_multiple_of_step(value, step);
        }
        true
    }

    pub(super) fn validate_qty(&self, value: f64) -> bool {
        if !value.is_finite() || value <= 0.0 {
            return false;
        }
        if let Some(step) = self.qty_step {
            if !is_multiple_of_step(value, step) {
                return false;
            }
        }
        if let Some(min_qty) = self.min_qty {
            if value + 1e-12 < min_qty {
                return false;
            }
        }
        if let Some(max_qty) = self.max_qty {
            if value - 1e-12 > max_qty {
                return false;
            }
        }
        true
    }

    pub(super) fn quantize_fill_qty(&self, value: f64) -> f64 {
        if let Some(step) = self.qty_step {
            return round_to_step(value, step, StepRounding::Floor);
        }
        value
    }

    pub(super) fn meets_min_notional(&self, notional: f64) -> bool {
        if let Some(min_notional) = self.min_notional {
            return notional + 1e-12 >= min_notional;
        }
        true
    }
}

#[derive(Debug, Clone)]
pub(super) struct RollingMetricEntry {
    pub(super) timestamp: i64,
    pub(super) notional: f64,
    pub(super) fee: f64,
    pub(super) role: PaperLiquidityRole,
}

#[derive(Debug, Default, Clone)]
pub(super) struct RollingMetrics {
    pub(super) entries: VecDeque<RollingMetricEntry>,
    pub(super) volume_30d: f64,
    pub(super) maker_volume_30d: f64,
    pub(super) taker_volume_30d: f64,
    pub(super) fees_30d: f64,
    pub(super) trades_30d: u64,
    pub(super) total_volume: f64,
    pub(super) total_fees: f64,
    pub(super) total_trades: u64,
}

impl RollingMetrics {
    pub(super) fn record(&mut self, entry: RollingMetricEntry, window_ms: i64) {
        self.total_volume += entry.notional;
        self.total_fees += entry.fee;
        self.total_trades = self.total_trades.saturating_add(1);
        self.volume_30d += entry.notional;
        self.fees_30d += entry.fee;
        self.trades_30d = self.trades_30d.saturating_add(1);
        match entry.role {
            PaperLiquidityRole::Maker => self.maker_volume_30d += entry.notional,
            PaperLiquidityRole::Taker => self.taker_volume_30d += entry.notional,
        }
        self.entries.push_back(entry);
        if window_ms > 0 {
            let now = self.entries.back().map(|item| item.timestamp).unwrap_or(0);
            self.prune(now, window_ms);
        }
    }

    pub(super) fn prune(&mut self, now: i64, window_ms: i64) {
        if window_ms <= 0 {
            return;
        }
        while let Some(entry) = self.entries.front() {
            if now.saturating_sub(entry.timestamp) <= window_ms {
                break;
            }
            let entry = self.entries.pop_front().unwrap();
            self.volume_30d -= entry.notional;
            self.fees_30d -= entry.fee;
            self.trades_30d = self.trades_30d.saturating_sub(1);
            match entry.role {
                PaperLiquidityRole::Maker => self.maker_volume_30d -= entry.notional,
                PaperLiquidityRole::Taker => self.taker_volume_30d -= entry.notional,
            }
        }
    }
}

#[derive(Debug, Default)]
pub(super) struct PaperTradeState {
    pub(super) accounts: HashMap<String, PaperAccount>,
    pub(super) orders: HashMap<String, PaperOrder>,
    pub(super) positions: HashMap<String, PaperPosition>,
    pub(super) fills: Vec<PaperFill>,
    pub(super) last_prices: HashMap<String, f64>,
    pub(super) last_market_times: HashMap<String, i64>,
    pub(super) last_books: HashMap<String, PaperMarketBook>,
    pub(super) market_replay_books: HashMap<String, PaperMarketBook>,
    pub(super) market_stream: Vec<PaperMarketStreamEvent>,
    pub(super) market_sequence_by_symbol: HashMap<String, u64>,
    pub(super) market_gaps: Vec<PaperMarketReplayGap>,
    pub(super) symbol_rules: HashMap<String, SymbolRules>,
    pub(super) symbol_execution_rules: HashMap<String, SymbolExecutionRules>,
    pub(super) account_metrics: HashMap<String, RollingMetrics>,
    pub(super) next_order_id: u64,
    pub(super) next_event_id: u64,
    pub(super) order_events: Vec<PaperOrderEvent>,
}

#[derive(Debug, Clone)]
pub struct PaperTradeConfig {
    pub maker_fee_bps: f64,
    pub taker_fee_bps: f64,
    pub slippage_bps: f64,
    pub spread_bps: f64,
    pub market_impact_bps: f64,
    pub volume_participation_rate: f64,
    pub latency_ms: i64,
    pub command_latency_ms: i64,
    pub passive_queue_model: bool,
    pub allow_short: bool,
    pub fee_tiers: Vec<PaperFeeTier>,
    pub fee_tier_window_ms: i64,
}

impl Default for PaperTradeConfig {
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
            fee_tier_window_ms: 30 * 24 * 60 * 60 * 1000,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperTradeSnapshot {
    pub accounts: Vec<PaperAccount>,
    pub orders: Vec<PaperOrder>,
    pub positions: Vec<PaperPosition>,
    pub fills: Vec<PaperFill>,
    #[serde(default)]
    pub events: Vec<PaperOrderEvent>,
    #[serde(default)]
    pub market_events: Vec<PaperMarketStreamEvent>,
    #[serde(default)]
    pub market_gaps: Vec<PaperMarketReplayGap>,
    pub metrics: Option<PaperAccountMetrics>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperMarketBar {
    pub time: i64,
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub close: f64,
    pub volume: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperMarketTick {
    pub time: i64,
    pub price: f64,
    pub volume: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperMarketUpdate {
    pub fills: Vec<PaperFill>,
    pub orders: Vec<PaperOrder>,
    pub positions: Vec<PaperPosition>,
    pub accounts: Vec<PaperAccount>,
    #[serde(default)]
    pub events: Vec<PaperOrderEvent>,
    #[serde(default)]
    pub market_gaps: Vec<PaperMarketReplayGap>,
}
