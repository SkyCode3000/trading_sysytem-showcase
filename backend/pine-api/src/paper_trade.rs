use std::cmp::Ordering;
use std::collections::{HashMap, VecDeque};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;

use crate::config::PaperFeeTier;

mod execution;
mod types;

use execution::*;
pub use types::{
    PaperAccount, PaperAccountMetrics, PaperFeeTierSnapshot, PaperFill, PaperLiquidityRole,
    PaperMarketBar, PaperMarketTick, PaperMarketUpdate, PaperOrder, PaperOrderRequest,
    PaperOrderStatus, PaperOrderType, PaperPosition, PaperSide, PaperTimeInForce, PaperTradeConfig,
    PaperTradeSnapshot, SymbolRules,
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
        state
            .accounts
            .insert(account_id.to_string(), account.clone());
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
        state
            .accounts
            .insert(account_id.to_string(), account.clone());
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

    pub async fn get_metrics(&self, account_id: &str) -> Option<PaperAccountMetrics> {
        let mut state = self.inner.write().await;
        if !state.accounts.contains_key(account_id) {
            return None;
        }
        let now = unix_now_ms();
        let (
            volume_30d,
            maker_volume_30d,
            taker_volume_30d,
            fees_paid_30d,
            trades_30d,
            total_volume,
            total_fees,
            total_trades,
            tier,
        ) = {
            let metrics = state
                .account_metrics
                .entry(account_id.to_string())
                .or_default();
            metrics.prune(now, self.config.fee_tier_window_ms);
            (
                metrics.volume_30d,
                metrics.maker_volume_30d,
                metrics.taker_volume_30d,
                metrics.fees_30d,
                metrics.trades_30d,
                metrics.total_volume,
                metrics.total_fees,
                metrics.total_trades,
                select_fee_tier(&self.config, metrics.volume_30d),
            )
        };

        let mut realized_pnl = 0.0;
        let mut unrealized_pnl = 0.0;
        for position in state.positions.values() {
            if position.account_id != account_id {
                continue;
            }
            realized_pnl += position.realized_pnl;
            unrealized_pnl += position.unrealized_pnl;
        }

        Some(PaperAccountMetrics {
            account_id: account_id.to_string(),
            volume_30d,
            maker_volume_30d,
            taker_volume_30d,
            fees_paid_30d,
            trades_30d,
            total_volume,
            total_fees,
            total_trades,
            realized_pnl,
            unrealized_pnl,
            net_pnl: realized_pnl + unrealized_pnl - total_fees,
            fee_tier: tier,
        })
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

    pub async fn set_last_price(&self, symbol: &str, price: f64) {
        let mut state = self.inner.write().await;
        state.last_prices.insert(symbol.to_string(), price);
    }

    pub async fn clamp_market_order_qty(
        &self,
        account_id: &str,
        symbol: &str,
        side: PaperSide,
        qty: f64,
    ) -> f64 {
        if !qty.is_finite() || qty <= 0.0 {
            return 0.0;
        }
        let mut state = self.inner.write().await;
        let mut adjusted_qty = qty;
        match side {
            PaperSide::Buy => {
                let Some(last_price) = state.last_prices.get(symbol).copied() else {
                    return qty;
                };
                let Some(balance) = state
                    .accounts
                    .get(account_id)
                    .map(|account| account.balance)
                else {
                    return qty;
                };
                let tier = resolve_fee_tier(&mut state, &self.config, account_id, unix_now_ms());
                adjusted_qty =
                    adjusted_qty.min(max_affordable_qty(balance, last_price, tier.taker_fee_bps));
            }
            PaperSide::Sell => {
                if !self.config.allow_short {
                    let pos_key = position_key(account_id, symbol);
                    let position_qty = state
                        .positions
                        .get(&pos_key)
                        .map(|position| position.qty)
                        .unwrap_or(0.0);
                    let reserved = reserved_sell_qty(&state, account_id, symbol);
                    adjusted_qty = adjusted_qty.min((position_qty - reserved).max(0.0));
                }
            }
        }
        if let Some(rules) = state.symbol_rules.get(symbol) {
            adjusted_qty = rules.quantize_fill_qty(adjusted_qty);
        }
        if adjusted_qty.is_finite() {
            adjusted_qty.max(0.0)
        } else {
            0.0
        }
    }

    pub async fn submit_order(&self, request: PaperOrderRequest) -> PaperOrder {
        let mut state = self.inner.write().await;
        let now = unix_now_ms();
        state.next_order_id = state.next_order_id.saturating_add(1);
        let order_id = format!("pt-{}", state.next_order_id);
        let mut status = PaperOrderStatus::New;
        if !request.qty.is_finite() || request.qty <= 0.0 || request.symbol.trim().is_empty() {
            status = PaperOrderStatus::Rejected;
        }
        if !state.accounts.contains_key(&request.account_id) {
            status = PaperOrderStatus::Rejected;
        }
        match request.order_type {
            PaperOrderType::Market => {
                if request.price.is_some() || request.stop_price.is_some() {
                    status = PaperOrderStatus::Rejected;
                }
            }
            PaperOrderType::Limit => {
                if request.price.is_none() || request.stop_price.is_some() {
                    status = PaperOrderStatus::Rejected;
                }
            }
            PaperOrderType::Stop => {
                if request.stop_price.is_none() || request.price.is_some() {
                    status = PaperOrderStatus::Rejected;
                }
            }
            PaperOrderType::StopLimit => {
                if request.stop_price.is_none() || request.price.is_none() {
                    status = PaperOrderStatus::Rejected;
                }
            }
        }
        if matches!(
            request.order_type,
            PaperOrderType::Market | PaperOrderType::Stop
        ) && request.time_in_force != PaperTimeInForce::Gtc
        {
            status = PaperOrderStatus::Rejected;
        }
        let fee_locked = request.maker_fee_bps.is_some()
            || request.taker_fee_bps.is_some()
            || request.fee_bps.is_some();
        let (maker_fee_bps, taker_fee_bps) = if fee_locked {
            (
                sanitize_bps(
                    request
                        .maker_fee_bps
                        .or(request.fee_bps)
                        .unwrap_or(self.config.maker_fee_bps),
                ),
                sanitize_bps(
                    request
                        .taker_fee_bps
                        .or(request.fee_bps)
                        .unwrap_or(self.config.taker_fee_bps),
                ),
            )
        } else {
            let tier = resolve_fee_tier(&mut state, &self.config, &request.account_id, now);
            (tier.maker_fee_bps, tier.taker_fee_bps)
        };
        let slippage_bps = sanitize_bps(request.slippage_bps.unwrap_or(self.config.slippage_bps));
        let rules = state.symbol_rules.get(&request.symbol).cloned();
        let qty = request.qty;
        let price = request.price;
        let stop_price = request.stop_price;
        if let Some(value) = price {
            if !value.is_finite() || value <= 0.0 {
                status = PaperOrderStatus::Rejected;
            }
        }
        if let Some(value) = stop_price {
            if !value.is_finite() || value <= 0.0 {
                status = PaperOrderStatus::Rejected;
            }
        }
        if let Some(rules) = &rules {
            if !rules.validate_qty(qty) {
                status = PaperOrderStatus::Rejected;
            }
            if let Some(value) = price {
                if !rules.validate_price(value) {
                    status = PaperOrderStatus::Rejected;
                }
            }
            if let Some(value) = stop_price {
                if !rules.validate_price(value) {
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
                    let position_qty = state
                        .positions
                        .get(&pos_key)
                        .map(|pos| pos.qty)
                        .unwrap_or(0.0);
                    let reserved = reserved_sell_qty(&state, &request.account_id, &request.symbol);
                    if position_qty - reserved + 1e-12 < qty {
                        status = PaperOrderStatus::Rejected;
                    }
                }
                let price_check = match request.order_type {
                    PaperOrderType::Market => state.last_prices.get(&request.symbol).copied(),
                    PaperOrderType::Limit => price,
                    PaperOrderType::Stop => {
                        stop_price.or_else(|| state.last_prices.get(&request.symbol).copied())
                    }
                    PaperOrderType::StopLimit => price,
                };
                if let Some(price_check) = price_check {
                    if let Some(rules) = &rules {
                        if !rules.meets_min_notional(price_check * qty) {
                            status = PaperOrderStatus::Rejected;
                        }
                    }
                    if request.side == PaperSide::Buy {
                        let fee_rate = match request.order_type {
                            PaperOrderType::Limit => match liquidity_role {
                                PaperLiquidityRole::Maker => maker_fee_bps,
                                PaperLiquidityRole::Taker => taker_fee_bps,
                            },
                            PaperOrderType::StopLimit
                            | PaperOrderType::Stop
                            | PaperOrderType::Market => taker_fee_bps,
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
            fee_locked,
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

    pub async fn process_bar(&self, symbol: &str, bar: PaperMarketBar) -> PaperMarketUpdate {
        self.process_market(
            symbol,
            bar.high,
            bar.low,
            bar.close,
            bar.time,
            Some(bar.volume),
        )
        .await
    }

    pub async fn process_tick(&self, symbol: &str, tick: PaperMarketTick) -> PaperMarketUpdate {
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
            metrics: None,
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
        state.last_prices.insert(symbol.to_string(), last_price);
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
            let triggered = order_snapshot.stop_triggered || should_trigger_stop;

            if should_trigger_stop {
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
                && matches!(
                    order_snapshot.time_in_force,
                    PaperTimeInForce::Ioc | PaperTimeInForce::Fok
                )
            {
                let cancel = match order_snapshot.order_type {
                    PaperOrderType::Market | PaperOrderType::Limit => true,
                    PaperOrderType::Stop | PaperOrderType::StopLimit => triggered,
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
                if let Some(rules) = &rules {
                    fill_qty = rules.quantize_fill_qty(fill_qty);
                }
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

                let mut liquidity_role = order_snapshot.liquidity_role;
                if should_trigger_stop && order_snapshot.order_type == PaperOrderType::StopLimit {
                    liquidity_role = resolve_liquidity_role(
                        order_snapshot.order_type,
                        order_snapshot.side,
                        order_snapshot.price,
                        order_snapshot.stop_price,
                        Some(last_price),
                        true,
                    );
                }
                let (maker_fee_bps, taker_fee_bps) = if order_snapshot.fee_locked {
                    (order_snapshot.maker_fee_bps, order_snapshot.taker_fee_bps)
                } else {
                    let tier = resolve_fee_tier(
                        &mut state,
                        &self.config,
                        &order_snapshot.account_id,
                        timestamp,
                    );
                    (tier.maker_fee_bps, tier.taker_fee_bps)
                };
                let fee_rate = match liquidity_role {
                    PaperLiquidityRole::Maker => maker_fee_bps,
                    PaperLiquidityRole::Taker => taker_fee_bps,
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

                let account_id = order_snapshot.account_id.clone();
                let order_symbol = order_snapshot.symbol.clone();
                let side = order_snapshot.side;
                let commission = compute_commission(adjusted_price, fill_qty, fee_rate);

                if !self.config.allow_short && side == PaperSide::Sell {
                    let pos_key = position_key(&account_id, &order_symbol);
                    let position_qty = state
                        .positions
                        .get(&pos_key)
                        .map(|pos| pos.qty)
                        .unwrap_or(0.0);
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
                        if let Some(rules) = &rules {
                            fill_qty = rules.quantize_fill_qty(fill_qty);
                        }
                    }
                }

                if let Some(account) = state.accounts.get(&account_id) {
                    if side == PaperSide::Buy {
                        let max_affordable =
                            max_affordable_qty(account.balance, adjusted_price, fee_rate);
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
                            if let Some(rules) = &rules {
                                fill_qty = rules.quantize_fill_qty(fill_qty);
                            }
                        }
                    }
                }

                if fill_qty <= 0.0 {
                    continue;
                }

                if let Some(order) = state.orders.get_mut(&order_id) {
                    if triggered {
                        order.stop_triggered = true;
                    }
                    if !order.fee_locked {
                        order.maker_fee_bps = maker_fee_bps;
                        order.taker_fee_bps = taker_fee_bps;
                    }
                    order.liquidity_role = liquidity_role;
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

                let notional = adjusted_price * fill_qty;
                record_metrics(
                    &mut state,
                    &self.config,
                    &account_id,
                    notional,
                    commission,
                    liquidity_role,
                    timestamp,
                );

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
                let position = state
                    .positions
                    .entry(pos_key.clone())
                    .or_insert(PaperPosition {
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

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn market_buy_is_clamped_to_affordable_qty_and_fills_cleanly() {
        let service = PaperTradeService::new();
        service.upsert_account("acct", "USDT", 100_000.0).await;
        service
            .set_symbol_rules(
                "BTCUSDT",
                SymbolRules {
                    mintick: Some(0.01),
                    min_qty: Some(0.00001),
                    max_qty: None,
                    qty_step: Some(0.00001),
                    min_notional: Some(5.0),
                },
            )
            .await;
        service.set_last_price("BTCUSDT", 67_267.19).await;

        let qty = service
            .clamp_market_order_qty("acct", "BTCUSDT", PaperSide::Buy, 1.0)
            .await;
        assert!(qty > 0.0);
        assert!(qty < 1.0);

        let order = service
            .submit_order(PaperOrderRequest {
                account_id: "acct".to_string(),
                symbol: "BTCUSDT".to_string(),
                side: PaperSide::Buy,
                order_type: PaperOrderType::Market,
                time_in_force: PaperTimeInForce::Gtc,
                qty,
                price: None,
                stop_price: None,
                fee_bps: None,
                maker_fee_bps: None,
                taker_fee_bps: None,
                slippage_bps: None,
            })
            .await;
        assert_eq!(order.status, PaperOrderStatus::New);

        let update = service
            .process_tick(
                "BTCUSDT",
                PaperMarketTick {
                    time: 1,
                    price: 67_267.19,
                    volume: f64::INFINITY,
                },
            )
            .await;
        assert_eq!(update.fills.len(), 1);
        let updated_order = update
            .orders
            .iter()
            .find(|candidate| candidate.id == order.id)
            .expect("updated order should be returned");
        assert_eq!(updated_order.status, PaperOrderStatus::Filled);
    }

    #[tokio::test]
    async fn market_roundtrip_flattens_position_and_records_two_fills() {
        let service = PaperTradeService::new();
        service.upsert_account("acct", "USDT", 100_000.0).await;
        service
            .set_symbol_rules(
                "BTCUSDT",
                SymbolRules {
                    mintick: Some(0.01),
                    min_qty: Some(0.00001),
                    max_qty: None,
                    qty_step: Some(0.00001),
                    min_notional: Some(5.0),
                },
            )
            .await;
        service.set_last_price("BTCUSDT", 67_267.19).await;

        let buy_qty = service
            .clamp_market_order_qty("acct", "BTCUSDT", PaperSide::Buy, 1.0)
            .await;
        let buy_order = service
            .submit_order(PaperOrderRequest {
                account_id: "acct".to_string(),
                symbol: "BTCUSDT".to_string(),
                side: PaperSide::Buy,
                order_type: PaperOrderType::Market,
                time_in_force: PaperTimeInForce::Gtc,
                qty: buy_qty,
                price: None,
                stop_price: None,
                fee_bps: None,
                maker_fee_bps: None,
                taker_fee_bps: None,
                slippage_bps: None,
            })
            .await;
        let buy_update = service
            .process_tick(
                "BTCUSDT",
                PaperMarketTick {
                    time: 1,
                    price: 67_267.19,
                    volume: f64::INFINITY,
                },
            )
            .await;
        let filled_buy = buy_update
            .orders
            .iter()
            .find(|candidate| candidate.id == buy_order.id)
            .expect("buy order should be updated");
        assert_eq!(filled_buy.status, PaperOrderStatus::Filled);

        service.set_last_price("BTCUSDT", 70_293.02).await;
        let sell_order = service
            .submit_order(PaperOrderRequest {
                account_id: "acct".to_string(),
                symbol: "BTCUSDT".to_string(),
                side: PaperSide::Sell,
                order_type: PaperOrderType::Market,
                time_in_force: PaperTimeInForce::Gtc,
                qty: buy_qty,
                price: None,
                stop_price: None,
                fee_bps: None,
                maker_fee_bps: None,
                taker_fee_bps: None,
                slippage_bps: None,
            })
            .await;
        let sell_update = service
            .process_tick(
                "BTCUSDT",
                PaperMarketTick {
                    time: 1,
                    price: 70_293.02,
                    volume: f64::INFINITY,
                },
            )
            .await;
        let filled_sell = sell_update
            .orders
            .iter()
            .find(|candidate| candidate.id == sell_order.id)
            .expect("sell order should be updated");
        assert_eq!(filled_sell.status, PaperOrderStatus::Filled);

        let positions = service.list_positions(Some("acct")).await;
        assert!(positions.iter().all(|position| position.qty.abs() < 1e-12));
        let fills = service.list_fills(Some("acct")).await;
        assert_eq!(fills.len(), 2);
    }

    #[tokio::test]
    async fn short_market_sell_opens_short_when_enabled() {
        let service = PaperTradeService::new();
        service.upsert_account("acct", "USDT", 100_000.0).await;
        service
            .set_symbol_rules(
                "BTCUSDT",
                SymbolRules {
                    mintick: Some(0.01),
                    min_qty: Some(0.00001),
                    max_qty: None,
                    qty_step: Some(0.00001),
                    min_notional: Some(5.0),
                },
            )
            .await;
        service.set_last_price("BTCUSDT", 70_000.0).await;

        let order = service
            .submit_order(PaperOrderRequest {
                account_id: "acct".to_string(),
                symbol: "BTCUSDT".to_string(),
                side: PaperSide::Sell,
                order_type: PaperOrderType::Market,
                time_in_force: PaperTimeInForce::Gtc,
                qty: 1.0,
                price: None,
                stop_price: None,
                fee_bps: None,
                maker_fee_bps: None,
                taker_fee_bps: None,
                slippage_bps: None,
            })
            .await;
        assert_eq!(order.status, PaperOrderStatus::New);

        service
            .process_tick(
                "BTCUSDT",
                PaperMarketTick {
                    time: 1,
                    price: 70_000.0,
                    volume: f64::INFINITY,
                },
            )
            .await;
        let mut updated_order = service
            .list_orders(Some("acct"))
            .await
            .into_iter()
            .find(|candidate| candidate.id == order.id)
            .expect("updated short order should exist");
        if updated_order.status != PaperOrderStatus::Filled {
            service
                .process_tick(
                    "BTCUSDT",
                    PaperMarketTick {
                        time: 2,
                        price: 70_000.0,
                        volume: f64::INFINITY,
                    },
                )
                .await;
            updated_order = service
                .list_orders(Some("acct"))
                .await
                .into_iter()
                .find(|candidate| candidate.id == order.id)
                .expect("updated short order should exist after second tick");
        }
        assert!(matches!(
            updated_order.status,
            PaperOrderStatus::Filled | PaperOrderStatus::PartiallyFilled
        ));
        assert!(updated_order.filled_qty > 0.0);

        let positions = service.list_positions(Some("acct")).await;
        let position = positions
            .iter()
            .find(|candidate| candidate.symbol == "BTCUSDT")
            .expect("short position should exist");
        assert!(position.qty < 0.0);
    }

    #[tokio::test]
    async fn stop_limit_buy_triggers_and_fills_end_to_end() {
        let service = PaperTradeService::new();
        service.upsert_account("acct", "USDT", 500_000.0).await;
        service
            .set_symbol_rules(
                "BTCUSDT",
                SymbolRules {
                    mintick: Some(0.01),
                    min_qty: Some(0.00001),
                    max_qty: None,
                    qty_step: Some(0.00001),
                    min_notional: Some(5.0),
                },
            )
            .await;
        service.set_last_price("BTCUSDT", 70_000.0).await;

        let order = service
            .submit_order(PaperOrderRequest {
                account_id: "acct".to_string(),
                symbol: "BTCUSDT".to_string(),
                side: PaperSide::Buy,
                order_type: PaperOrderType::StopLimit,
                time_in_force: PaperTimeInForce::Gtc,
                qty: 1.0,
                price: Some(70_100.0),
                stop_price: Some(70_100.0),
                fee_bps: None,
                maker_fee_bps: None,
                taker_fee_bps: None,
                slippage_bps: None,
            })
            .await;
        assert_eq!(order.status, PaperOrderStatus::New);

        service
            .process_tick(
                "BTCUSDT",
                PaperMarketTick {
                    time: 1,
                    price: 70_100.0,
                    volume: f64::INFINITY,
                },
            )
            .await;
        let mut updated_order = service
            .list_orders(Some("acct"))
            .await
            .into_iter()
            .find(|candidate| candidate.id == order.id)
            .expect("updated stop-limit order should exist");
        if updated_order.status != PaperOrderStatus::Filled {
            service
                .process_tick(
                    "BTCUSDT",
                    PaperMarketTick {
                        time: 2,
                        price: 70_100.0,
                        volume: f64::INFINITY,
                    },
                )
                .await;
            updated_order = service
                .list_orders(Some("acct"))
                .await
                .into_iter()
                .find(|candidate| candidate.id == order.id)
                .expect("updated stop-limit order should exist after second tick");
        }
        assert!(updated_order.stop_triggered);
        assert!(matches!(
            updated_order.status,
            PaperOrderStatus::Filled | PaperOrderStatus::PartiallyFilled
        ));
        assert!(updated_order.filled_qty > 0.0);
    }
}
