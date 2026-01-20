use std::collections::HashMap;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;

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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperAccount {
    pub id: String,
    pub currency: String,
    pub balance: f64,
    pub equity: f64,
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
    pub time_in_force: PaperTimeInForce,
    pub liquidity_role: PaperLiquidityRole,
    pub qty: f64,
    pub price: Option<f64>,
    pub stop_price: Option<f64>,
    pub maker_fee_bps: f64,
    pub taker_fee_bps: f64,
    pub slippage_bps: f64,
    pub stop_triggered: bool,
    pub filled_qty: f64,
    pub avg_fill_price: Option<f64>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperPosition {
    pub account_id: String,
    pub symbol: String,
    pub qty: f64,
    pub avg_price: f64,
    pub realized_pnl: f64,
    pub unrealized_pnl: f64,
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
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SymbolRules {
    pub mintick: Option<f64>,
    pub min_qty: Option<f64>,
    pub max_qty: Option<f64>,
    pub qty_step: Option<f64>,
    pub min_notional: Option<f64>,
}

impl SymbolRules {
    fn round_price(&self, value: f64) -> f64 {
        if let Some(step) = self.mintick {
            return round_to_step(value, step, StepRounding::Nearest);
        }
        value
    }

    fn round_qty(&self, value: f64) -> f64 {
        if let Some(step) = self.qty_step {
            return round_to_step(value, step, StepRounding::Floor);
        }
        value
    }

    fn meets_min_notional(&self, notional: f64) -> bool {
        if let Some(min_notional) = self.min_notional {
            return notional + 1e-12 >= min_notional;
        }
        true
    }
}

#[derive(Debug, Default)]
struct PaperTradeState {
    accounts: HashMap<String, PaperAccount>,
    orders: HashMap<String, PaperOrder>,
    positions: HashMap<String, PaperPosition>,
    fills: Vec<PaperFill>,
    last_prices: HashMap<String, f64>,
    symbol_rules: HashMap<String, SymbolRules>,
    next_order_id: u64,
}

#[derive(Debug, Clone)]
pub struct PaperTradeConfig {
    pub maker_fee_bps: f64,
    pub taker_fee_bps: f64,
    pub slippage_bps: f64,
    pub allow_short: bool,
}

impl Default for PaperTradeConfig {
    fn default() -> Self {
        Self {
            maker_fee_bps: 10.0,
            taker_fee_bps: 10.0,
            slippage_bps: 0.0,
            allow_short: false,
        }
    }
}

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
        Self {
            inner: Arc::new(RwLock::new(PaperTradeState::default())),
            config,
        }
    }

    pub async fn ensure_account(&self, account_id: &str, currency: &str) -> PaperAccount {
        let mut state = self.inner.write().await;
        if let Some(account) = state.accounts.get(account_id) {
            return account.clone();
        }
        let now = unix_now_ms();
        let account = PaperAccount {
            id: account_id.to_string(),
            currency: currency.to_string(),
            balance: 0.0,
            equity: 0.0,
            updated_at: now,
        };
        state.accounts.insert(account_id.to_string(), account.clone());
        account
    }

    pub async fn upsert_account(
        &self,
        account_id: &str,
        currency: &str,
        balance: f64,
    ) -> PaperAccount {
        let mut state = self.inner.write().await;
        let now = unix_now_ms();
        let account = PaperAccount {
            id: account_id.to_string(),
            currency: currency.to_string(),
            balance,
            equity: balance,
            updated_at: now,
        };
        state.accounts.insert(account_id.to_string(), account.clone());
        account
    }

    pub async fn get_account(&self, account_id: &str) -> Option<PaperAccount> {
        let state = self.inner.read().await;
        state.accounts.get(account_id).cloned()
    }

    pub async fn list_orders(&self, account_id: Option<&str>) -> Vec<PaperOrder> {
        let state = self.inner.read().await;
        state
            .orders
            .values()
            .filter(|order| account_id.map_or(true, |id| order.account_id == id))
            .cloned()
            .collect()
    }

    pub async fn list_positions(&self, account_id: Option<&str>) -> Vec<PaperPosition> {
        let state = self.inner.read().await;
        state
            .positions
            .values()
            .filter(|position| account_id.map_or(true, |id| position.account_id == id))
            .cloned()
            .collect()
    }

    pub async fn list_fills(&self, account_id: Option<&str>) -> Vec<PaperFill> {
        let state = self.inner.read().await;
        state
            .fills
            .iter()
            .filter(|fill| account_id.map_or(true, |id| fill.account_id == id))
            .cloned()
            .collect()
    }

    pub async fn set_symbol_rules(&self, symbol: &str, rules: SymbolRules) -> SymbolRules {
        let mut state = self.inner.write().await;
        state.symbol_rules.insert(symbol.to_string(), rules.clone());
        rules
    }

    pub async fn get_symbol_rules(&self, symbol: &str) -> Option<SymbolRules> {
        let state = self.inner.read().await;
        state.symbol_rules.get(symbol).cloned()
    }

    pub async fn submit_order(&self, request: PaperOrderRequest) -> PaperOrder {
        let mut state = self.inner.write().await;
        let now = unix_now_ms();
        state.next_order_id = state.next_order_id.saturating_add(1);
        let order_id = format!("pt-{}", state.next_order_id);
        let mut status = PaperOrderStatus::New;
        if request.qty <= 0.0 || request.symbol.trim().is_empty() {
            status = PaperOrderStatus::Rejected;
        }
        if !state.accounts.contains_key(&request.account_id) {
            status = PaperOrderStatus::Rejected;
        }
        if matches!(request.order_type, PaperOrderType::Limit) && request.price.is_none() {
            status = PaperOrderStatus::Rejected;
        }
        if matches!(request.order_type, PaperOrderType::Stop) && request.stop_price.is_none() {
            status = PaperOrderStatus::Rejected;
        }
        if matches!(request.order_type, PaperOrderType::StopLimit)
            && (request.stop_price.is_none() || request.price.is_none())
        {
            status = PaperOrderStatus::Rejected;
        }
        let maker_fee_bps = request
            .maker_fee_bps
            .or(request.fee_bps)
            .unwrap_or(self.config.maker_fee_bps)
            .max(0.0);
        let taker_fee_bps = request
            .taker_fee_bps
            .or(request.fee_bps)
            .unwrap_or(self.config.taker_fee_bps)
            .max(0.0);
        let slippage_bps = request
            .slippage_bps
            .unwrap_or(self.config.slippage_bps)
            .max(0.0);
        let rules = state.symbol_rules.get(&request.symbol).cloned();
        let mut qty = request.qty;
        let mut price = request.price;
        let mut stop_price = request.stop_price;
        if let Some(rules) = &rules {
            qty = rules.round_qty(qty);
            price = price.map(|value| rules.round_price(value));
            stop_price = stop_price.map(|value| rules.round_price(value));
            if qty <= 0.0 {
                status = PaperOrderStatus::Rejected;
            }
            if let Some(min_qty) = rules.min_qty {
                if qty < min_qty {
                    status = PaperOrderStatus::Rejected;
                }
            }
            if let Some(max_qty) = rules.max_qty {
                if qty > max_qty {
                    status = PaperOrderStatus::Rejected;
                }
            }
        }
        let liquidity_role = resolve_liquidity_role(
            request.order_type,
            request.side,
            price,
            stop_price,
            state.last_prices.get(&request.symbol).copied(),
            false,
        );
        if status == PaperOrderStatus::New {
            if let Some(account) = state.accounts.get(&request.account_id) {
                if !self.config.allow_short && request.side == PaperSide::Sell {
                    let pos_key = position_key(&request.account_id, &request.symbol);
                    let position_qty = state.positions.get(&pos_key).map(|pos| pos.qty).unwrap_or(0.0);
                    let reserved = reserved_sell_qty(&state, &request.account_id, &request.symbol);
                    if position_qty - reserved + 1e-12 < qty {
                        status = PaperOrderStatus::Rejected;
                    }
                }
                let mut price_check = price.or(stop_price);
                if price_check.is_none() {
                    price_check = state.last_prices.get(&request.symbol).copied();
                }
                if let Some(price_check) = price_check {
                    if let Some(rules) = &rules {
                        if !rules.meets_min_notional(price_check * qty) {
                            status = PaperOrderStatus::Rejected;
                        }
                    }
                    if request.side == PaperSide::Buy {
                        let fee_rate = match liquidity_role {
                            PaperLiquidityRole::Maker => maker_fee_bps,
                            PaperLiquidityRole::Taker => taker_fee_bps,
                        };
                        let est_commission = compute_commission(price_check, qty, fee_rate);
                        let reserved = reserved_buy_notional(&state, &request.account_id);
                        let est_total = price_check * qty + est_commission;
                        if account.balance - reserved + 1e-12 < est_total {
                            status = PaperOrderStatus::Rejected;
                        }
                    }
                } else {
                    status = PaperOrderStatus::Rejected;
                }
            }
        }
        let order = PaperOrder {
            id: order_id.clone(),
            account_id: request.account_id,
            symbol: request.symbol,
            side: request.side,
            order_type: request.order_type,
            status,
            time_in_force: request.time_in_force,
            liquidity_role,
            qty,
            price,
            stop_price,
            maker_fee_bps,
            taker_fee_bps,
            slippage_bps,
            stop_triggered: false,
            filled_qty: 0.0,
            avg_fill_price: None,
            created_at: now,
            updated_at: now,
        };
        state.orders.insert(order_id, order.clone());
        order
    }

    pub async fn cancel_order(&self, order_id: &str) -> Option<PaperOrder> {
        let mut state = self.inner.write().await;
        let order = state.orders.get_mut(order_id)?;
        order.status = PaperOrderStatus::Canceled;
        order.updated_at = unix_now_ms();
        Some(order.clone())
    }

    pub async fn process_bar(
        &self,
        symbol: &str,
        bar: PaperMarketBar,
    ) -> PaperMarketUpdate {
        self.process_market(symbol, bar.high, bar.low, bar.close, bar.time, Some(bar.volume))
            .await
    }

    pub async fn process_tick(
        &self,
        symbol: &str,
        tick: PaperMarketTick,
    ) -> PaperMarketUpdate {
        self.process_market(
            symbol,
            tick.price,
            tick.price,
            tick.price,
            tick.time,
            Some(tick.volume),
        )
            .await
    }

    pub async fn snapshot(&self) -> PaperTradeSnapshot {
        let state = self.inner.read().await;
        PaperTradeSnapshot {
            accounts: state.accounts.values().cloned().collect(),
            orders: state.orders.values().cloned().collect(),
            positions: state.positions.values().cloned().collect(),
            fills: state.fills.clone(),
        }
    }

    async fn process_market(
        &self,
        symbol: &str,
        high: f64,
        low: f64,
        last_price: f64,
        timestamp: i64,
        volume: Option<f64>,
    ) -> PaperMarketUpdate {
        let mut state = self.inner.write().await;
        let now = unix_now_ms();
        state
            .last_prices
            .insert(symbol.to_string(), last_price);
        let rules = state.symbol_rules.get(symbol).cloned();
        let mut remaining_liquidity = volume.unwrap_or(f64::INFINITY);

        let mut updated_orders: HashMap<String, PaperOrder> = HashMap::new();
        let mut updated_positions: HashMap<String, PaperPosition> = HashMap::new();
        let mut updated_accounts: HashMap<String, PaperAccount> = HashMap::new();
        let mut fills: Vec<PaperFill> = Vec::new();

        let order_ids: Vec<String> = state.orders.keys().cloned().collect();
        for order_id in order_ids {
            let order_snapshot = match state.orders.get(&order_id).cloned() {
                Some(order) => order,
                None => continue,
            };
            if order_snapshot.status != PaperOrderStatus::New
                && order_snapshot.status != PaperOrderStatus::PartiallyFilled
            {
                continue;
            }
            if order_snapshot.symbol != symbol {
                continue;
            }
            let remaining_qty = order_snapshot.qty - order_snapshot.filled_qty;
            if remaining_qty <= 0.0 {
                continue;
            }

            let (fill_price, should_trigger_stop) =
                check_fill_price(&order_snapshot, high, low, last_price);

            if should_trigger_stop && fill_price.is_none() {
                if let Some(order) = state.orders.get_mut(&order_id) {
                    order.stop_triggered = true;
                    if order.order_type == PaperOrderType::StopLimit {
                        order.liquidity_role = resolve_liquidity_role(
                            order.order_type,
                            order.side,
                            order.price,
                            order.stop_price,
                            Some(last_price),
                            true,
                        );
                    }
                    order.updated_at = now;
                    updated_orders.insert(order.id.clone(), order.clone());
                }
            }

            if fill_price.is_none()
                && matches!(order_snapshot.time_in_force, PaperTimeInForce::Ioc | PaperTimeInForce::Fok)
            {
                let cancel = match order_snapshot.order_type {
                    PaperOrderType::Market | PaperOrderType::Limit => true,
                    PaperOrderType::Stop | PaperOrderType::StopLimit => order_snapshot.stop_triggered,
                };
                if cancel {
                    if let Some(order) = state.orders.get_mut(&order_id) {
                        order.status = PaperOrderStatus::Canceled;
                        order.updated_at = now;
                        updated_orders.insert(order.id.clone(), order.clone());
                    }
                }
            }

            if let Some(price) = fill_price {
                if remaining_liquidity <= 0.0 {
                    if matches!(
                        order_snapshot.time_in_force,
                        PaperTimeInForce::Ioc | PaperTimeInForce::Fok
                    ) {
                        if let Some(order) = state.orders.get_mut(&order_id) {
                            order.status = PaperOrderStatus::Canceled;
                            order.updated_at = now;
                            updated_orders.insert(order.id.clone(), order.clone());
                        }
                    }
                    continue;
                }
                let mut fill_qty = remaining_qty.min(remaining_liquidity);
                if fill_qty <= 0.0 {
                    continue;
                }
                if order_snapshot.time_in_force == PaperTimeInForce::Fok
                    && fill_qty + 1e-12 < remaining_qty
                {
                    if let Some(order) = state.orders.get_mut(&order_id) {
                        order.status = PaperOrderStatus::Canceled;
                        order.updated_at = now;
                        updated_orders.insert(order.id.clone(), order.clone());
                    }
                    continue;
                }

                let liquidity_role = order_snapshot.liquidity_role;
                let fee_rate = match liquidity_role {
                    PaperLiquidityRole::Maker => order_snapshot.maker_fee_bps,
                    PaperLiquidityRole::Taker => order_snapshot.taker_fee_bps,
                };
                let slippage = if liquidity_role == PaperLiquidityRole::Taker {
                    order_snapshot.slippage_bps
                } else {
                    0.0
                };

                let adjusted_price = apply_slippage_with_tick(
                    price,
                    order_snapshot.side,
                    slippage,
                    rules.as_ref().and_then(|rule| rule.mintick),
                );
                let notional = adjusted_price * fill_qty;
                if let Some(rules) = &rules {
                    if !rules.meets_min_notional(notional) {
                        if let Some(order) = state.orders.get_mut(&order_id) {
                            order.status = PaperOrderStatus::Canceled;
                            order.updated_at = now;
                            updated_orders.insert(order.id.clone(), order.clone());
                        }
                        continue;
                    }
                }

                let account_id = order_snapshot.account_id.clone();
                let order_symbol = order_snapshot.symbol.clone();
                let side = order_snapshot.side;
                let should_trigger_stop = should_trigger_stop;
                let commission = compute_commission(adjusted_price, fill_qty, fee_rate);

                if !self.config.allow_short && side == PaperSide::Sell {
                    let pos_key = position_key(&account_id, &order_symbol);
                    let position_qty = state.positions.get(&pos_key).map(|pos| pos.qty).unwrap_or(0.0);
                    if position_qty + 1e-12 <= 0.0 {
                        if let Some(order) = state.orders.get_mut(&order_id) {
                            order.status = PaperOrderStatus::Canceled;
                            order.updated_at = now;
                            updated_orders.insert(order.id.clone(), order.clone());
                        }
                        continue;
                    }
                    if fill_qty > position_qty {
                        fill_qty = position_qty;
                    }
                }

                if let Some(account) = state.accounts.get(&account_id) {
                    if side == PaperSide::Buy {
                        let max_affordable = max_affordable_qty(
                            account.balance,
                            adjusted_price,
                            fee_rate,
                        );
                        if max_affordable + 1e-12 <= 0.0 {
                            if let Some(order) = state.orders.get_mut(&order_id) {
                                order.status = PaperOrderStatus::Canceled;
                                order.updated_at = now;
                                updated_orders.insert(order.id.clone(), order.clone());
                            }
                            continue;
                        }
                        if fill_qty > max_affordable {
                            fill_qty = max_affordable;
                        }
                    }
                }

                if fill_qty <= 0.0 {
                    continue;
                }

                if let Some(order) = state.orders.get_mut(&order_id) {
                    if should_trigger_stop {
                        order.stop_triggered = true;
                    }
                    let prev_filled = order.filled_qty;
                    let prev_avg = order.avg_fill_price.unwrap_or(0.0);
                    let new_filled = prev_filled + fill_qty;
                    let new_avg = if prev_filled > 0.0 {
                        (prev_avg * prev_filled + adjusted_price * fill_qty) / new_filled
                    } else {
                        adjusted_price
                    };
                    order.filled_qty = new_filled;
                    order.avg_fill_price = Some(new_avg);
                    if new_filled + 1e-12 >= order.qty {
                        order.status = PaperOrderStatus::Filled;
                    } else if order.time_in_force == PaperTimeInForce::Ioc {
                        order.status = PaperOrderStatus::Canceled;
                    } else {
                        order.status = PaperOrderStatus::PartiallyFilled;
                    }
                    order.updated_at = now;

                    let fill = PaperFill {
                        order_id: order.id.clone(),
                        account_id: order.account_id.clone(),
                        symbol: order.symbol.clone(),
                        qty: fill_qty,
                        price: adjusted_price,
                        commission,
                        timestamp,
                    };
                    fills.push(fill);
                    updated_orders.insert(order.id.clone(), order.clone());
                }

                if let Some(account) = state.accounts.get_mut(&account_id) {
                    match side {
                        PaperSide::Buy => {
                            account.balance -= adjusted_price * fill_qty + commission;
                        }
                        PaperSide::Sell => {
                            account.balance += adjusted_price * fill_qty - commission;
                        }
                    }
                    account.updated_at = now;
                    updated_accounts.insert(account.id.clone(), account.clone());
                }

                let pos_key = position_key(&account_id, &order_symbol);
                let position = state.positions.entry(pos_key.clone()).or_insert(PaperPosition {
                    account_id: account_id.clone(),
                    symbol: order_symbol.clone(),
                    qty: 0.0,
                    avg_price: 0.0,
                    realized_pnl: 0.0,
                    unrealized_pnl: 0.0,
                    updated_at: now,
                });
                apply_fill_to_position(position, side, fill_qty, adjusted_price);
                update_unrealized(position, last_price);
                position.updated_at = now;
                updated_positions.insert(pos_key, position.clone());

                remaining_liquidity -= fill_qty;
            }
        }

        for (key, position) in state.positions.iter_mut() {
            if position.symbol != symbol {
                continue;
            }
            update_unrealized(position, last_price);
            position.updated_at = now;
            updated_positions.insert(key.clone(), position.clone());
        }

        if !fills.is_empty() {
            state.fills.extend(fills.iter().cloned());
        }

        recompute_equity(&mut state, now, &mut updated_accounts);

        PaperMarketUpdate {
            fills,
            orders: updated_orders.into_values().collect(),
            positions: updated_positions.into_values().collect(),
            accounts: updated_accounts.into_values().collect(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaperTradeSnapshot {
    pub accounts: Vec<PaperAccount>,
    pub orders: Vec<PaperOrder>,
    pub positions: Vec<PaperPosition>,
    pub fills: Vec<PaperFill>,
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
}

fn unix_now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

fn position_key(account_id: &str, symbol: &str) -> String {
    format!("{account_id}:{symbol}")
}

fn resolve_liquidity_role(
    order_type: PaperOrderType,
    side: PaperSide,
    price: Option<f64>,
    _stop_price: Option<f64>,
    last_price: Option<f64>,
    stop_triggered: bool,
) -> PaperLiquidityRole {
    match order_type {
        PaperOrderType::Market | PaperOrderType::Stop => PaperLiquidityRole::Taker,
        PaperOrderType::Limit => resolve_limit_liquidity(side, price, last_price),
        PaperOrderType::StopLimit => {
            if !stop_triggered {
                return PaperLiquidityRole::Taker;
            }
            resolve_limit_liquidity(side, price, last_price)
        }
    }
}

fn resolve_limit_liquidity(
    side: PaperSide,
    price: Option<f64>,
    last_price: Option<f64>,
) -> PaperLiquidityRole {
    let (Some(price), Some(last_price)) = (price, last_price) else {
        return PaperLiquidityRole::Taker;
    };
    match side {
        PaperSide::Buy => {
            if price + 1e-12 >= last_price {
                PaperLiquidityRole::Taker
            } else {
                PaperLiquidityRole::Maker
            }
        }
        PaperSide::Sell => {
            if price - 1e-12 <= last_price {
                PaperLiquidityRole::Taker
            } else {
                PaperLiquidityRole::Maker
            }
        }
    }
}

fn reserved_sell_qty(state: &PaperTradeState, account_id: &str, symbol: &str) -> f64 {
    state
        .orders
        .values()
        .filter(|order| {
            order.account_id == account_id
                && order.symbol == symbol
                && order.side == PaperSide::Sell
                && matches!(
                    order.status,
                    PaperOrderStatus::New | PaperOrderStatus::PartiallyFilled
                )
        })
        .map(|order| (order.qty - order.filled_qty).max(0.0))
        .sum()
}

fn reserved_buy_notional(state: &PaperTradeState, account_id: &str) -> f64 {
    state
        .orders
        .values()
        .filter(|order| {
            order.account_id == account_id
                && order.side == PaperSide::Buy
                && matches!(
                    order.status,
                    PaperOrderStatus::New | PaperOrderStatus::PartiallyFilled
                )
        })
        .map(|order| {
            let remaining = (order.qty - order.filled_qty).max(0.0);
            if remaining <= 0.0 {
                return 0.0;
            }
            let price = order
                .price
                .or(order.stop_price)
                .or_else(|| state.last_prices.get(&order.symbol).copied());
            let Some(price) = price else {
                return 0.0;
            };
            let fee_rate = match order.liquidity_role {
                PaperLiquidityRole::Maker => order.maker_fee_bps,
                PaperLiquidityRole::Taker => order.taker_fee_bps,
            };
            let commission = compute_commission(price, remaining, fee_rate);
            price * remaining + commission
        })
        .sum()
}

fn max_affordable_qty(balance: f64, price: f64, fee_bps: f64) -> f64 {
    if balance <= 0.0 || price <= 0.0 {
        return 0.0;
    }
    let fee_multiplier = 1.0 + fee_bps / 10000.0;
    balance / (price * fee_multiplier)
}

fn apply_slippage_with_tick(
    price: f64,
    side: PaperSide,
    slippage_bps: f64,
    mintick: Option<f64>,
) -> f64 {
    if slippage_bps <= 0.0 {
        return round_to_mintick(price, mintick);
    }
    let factor = slippage_bps / 10000.0;
    let slipped = match side {
        PaperSide::Buy => price * (1.0 + factor),
        PaperSide::Sell => price * (1.0 - factor),
    };
    round_to_mintick(slipped, mintick)
}

fn round_to_mintick(price: f64, mintick: Option<f64>) -> f64 {
    if let Some(step) = mintick {
        return round_to_step(price, step, StepRounding::Nearest);
    }
    price
}

enum StepRounding {
    Nearest,
    Floor,
}

fn round_to_step(value: f64, step: f64, mode: StepRounding) -> f64 {
    if !step.is_finite() || step <= 0.0 || !value.is_finite() {
        return value;
    }
    let scaled = value / step;
    let rounded = match mode {
        StepRounding::Nearest => scaled.round(),
        StepRounding::Floor => scaled.floor(),
    };
    let result = rounded * step;
    if result.abs() < 1e-12 { 0.0 } else { result }
}

fn compute_commission(price: f64, qty: f64, fee_bps: f64) -> f64 {
    if fee_bps <= 0.0 {
        return 0.0;
    }
    price * qty * (fee_bps / 10000.0)
}

/// Check fill price without mutating the order. Returns (fill_price, should_trigger_stop).
fn check_fill_price(
    order: &PaperOrder,
    high: f64,
    low: f64,
    last_price: f64,
) -> (Option<f64>, bool) {
    match order.order_type {
        PaperOrderType::Market => (Some(last_price), false),
        PaperOrderType::Limit => {
            let limit = match order.price {
                Some(p) => p,
                None => return (None, false),
            };
            let fill = match order.side {
                PaperSide::Buy => (low <= limit).then_some(limit),
                PaperSide::Sell => (high >= limit).then_some(limit),
            };
            (fill, false)
        }
        PaperOrderType::Stop => {
            let stop = match order.stop_price {
                Some(p) => p,
                None => return (None, false),
            };
            let triggered = match order.side {
                PaperSide::Buy => high >= stop,
                PaperSide::Sell => low <= stop,
            };
            if triggered {
                (Some(stop), true)
            } else {
                (None, false)
            }
        }
        PaperOrderType::StopLimit => {
            let stop = match order.stop_price {
                Some(p) => p,
                None => return (None, false),
            };
            let limit = match order.price {
                Some(p) => p,
                None => return (None, false),
            };
            let was_triggered = order.stop_triggered;
            let newly_triggered = if !was_triggered {
                match order.side {
                    PaperSide::Buy => high >= stop,
                    PaperSide::Sell => low <= stop,
                }
            } else {
                false
            };
            let is_triggered = was_triggered || newly_triggered;
            if !is_triggered {
                return (None, false);
            }
            let fill = match order.side {
                PaperSide::Buy => (low <= limit).then_some(limit),
                PaperSide::Sell => (high >= limit).then_some(limit),
            };
            (fill, newly_triggered)
        }
    }
}

fn apply_fill_to_position(position: &mut PaperPosition, side: PaperSide, qty: f64, price: f64) {
    let signed_qty = match side {
        PaperSide::Buy => qty,
        PaperSide::Sell => -qty,
    };

    if position.qty.abs() < 1e-12 {
        position.qty = signed_qty;
        position.avg_price = price;
        return;
    }

    if position.qty.signum() == signed_qty.signum() {
        let total_qty = position.qty + signed_qty;
        let prev_cost = position.avg_price * position.qty.abs();
        let add_cost = price * qty;
        position.avg_price = (prev_cost + add_cost) / total_qty.abs();
        position.qty = total_qty;
        return;
    }

    let closing_qty = qty.min(position.qty.abs());
    let pnl = if position.qty > 0.0 {
        (price - position.avg_price) * closing_qty
    } else {
        (position.avg_price - price) * closing_qty
    };
    position.realized_pnl += pnl;
    position.qty += signed_qty;
    if position.qty.abs() < 1e-12 {
        position.qty = 0.0;
        position.avg_price = 0.0;
    } else if position.qty.signum() == signed_qty.signum() && closing_qty < qty {
        position.avg_price = price;
    }
}

fn update_unrealized(position: &mut PaperPosition, last_price: f64) {
    if position.qty > 0.0 {
        position.unrealized_pnl = (last_price - position.avg_price) * position.qty;
    } else if position.qty < 0.0 {
        position.unrealized_pnl = (position.avg_price - last_price) * position.qty.abs();
    } else {
        position.unrealized_pnl = 0.0;
    }
}

fn recompute_equity(
    state: &mut PaperTradeState,
    now: i64,
    updated_accounts: &mut HashMap<String, PaperAccount>,
) {
    let mut equity_map: HashMap<String, f64> = HashMap::new();
    for account in state.accounts.values() {
        equity_map.insert(account.id.clone(), account.balance);
    }
    for position in state.positions.values() {
        let entry = equity_map
            .entry(position.account_id.clone())
            .or_insert(0.0);
        *entry += position.unrealized_pnl;
    }
    for (account_id, equity) in equity_map {
        if let Some(account) = state.accounts.get_mut(&account_id) {
            account.equity = equity;
            account.updated_at = now;
            updated_accounts.insert(account_id, account.clone());
        }
    }
}
