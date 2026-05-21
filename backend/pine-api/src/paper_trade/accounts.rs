use super::*;

impl PaperTradeService {
    pub async fn ensure_account(&self, account_id: &str, currency: &str) -> PaperAccount {
        let mut state = self.inner.write().await;
        if let Some(account) = state.accounts.get(account_id) {
            return account.clone();
        }
        let now = unix_now_ms();
        let account = PaperAccount {
            id: account_id.to_string(),
            currency: currency.to_string(),
            mode: PaperAccountMode::Margin,
            margin_mode: PaperMarginMode::Cross,
            leverage: 1.0,
            maintenance_margin_rate: 0.005,
            balance: 0.0,
            equity: 0.0,
            used_margin: 0.0,
            maintenance_margin: 0.0,
            available_balance: 0.0,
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
        let existing = state.accounts.get(account_id);
        let mode = existing
            .map(|account| account.mode)
            .unwrap_or(PaperAccountMode::Margin);
        let margin_mode = existing
            .map(|account| account.margin_mode)
            .unwrap_or(PaperMarginMode::Cross);
        let leverage = existing.map(|account| account.leverage).unwrap_or(1.0);
        let maintenance_margin_rate = existing
            .map(|account| account.maintenance_margin_rate)
            .unwrap_or(0.005);
        let account = PaperAccount {
            id: account_id.to_string(),
            currency: currency.to_string(),
            mode,
            margin_mode,
            leverage,
            maintenance_margin_rate,
            balance,
            equity: balance,
            used_margin: 0.0,
            maintenance_margin: 0.0,
            available_balance: balance,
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

    pub async fn list_order_events(&self, account_id: Option<&str>) -> Vec<PaperOrderEvent> {
        let state = self.inner.read().await;
        state
            .order_events
            .iter()
            .filter(|event| account_id.map_or(true, |id| event.account_id == id))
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

    pub async fn set_symbol_execution_rules(
        &self,
        symbol: &str,
        rules: SymbolExecutionRules,
    ) -> SymbolExecutionRules {
        let mut state = self.inner.write().await;
        state
            .symbol_execution_rules
            .insert(symbol.to_string(), rules.clone());
        rules
    }

    pub async fn get_symbol_rules(&self, symbol: &str) -> Option<SymbolRules> {
        let state = self.inner.read().await;
        state.symbol_rules.get(symbol).cloned()
    }

    pub async fn set_account_mode(
        &self,
        account_id: &str,
        mode: PaperAccountMode,
        margin_mode: PaperMarginMode,
        leverage: f64,
        maintenance_margin_rate: f64,
    ) -> Option<PaperAccount> {
        let mut state = self.inner.write().await;
        let now = unix_now_ms();
        let account = state.accounts.get_mut(account_id)?;
        account.mode = mode;
        account.margin_mode = margin_mode;
        account.leverage = sanitize_leverage(leverage);
        account.maintenance_margin_rate = sanitize_maintenance_margin_rate(maintenance_margin_rate);
        account.updated_at = now;
        let account_snapshot = account.clone();
        let last_prices = state.last_prices.clone();
        for position in state.positions.values_mut() {
            if position.account_id != account_id {
                continue;
            }
            let last_price = last_prices
                .get(&position.symbol)
                .copied()
                .unwrap_or(position.avg_price);
            update_position_risk(position, Some(&account_snapshot), last_price);
            position.updated_at = now;
        }
        let mut updated_accounts = HashMap::new();
        recompute_equity(&mut state, Some(account_id), now, &mut updated_accounts);
        state.accounts.get(account_id).cloned()
    }

    pub async fn apply_funding_rate_bps(
        &self,
        account_id: Option<&str>,
        symbol: &str,
        rate_bps: f64,
        timestamp: i64,
    ) -> Vec<PaperAccount> {
        if !rate_bps.is_finite() || symbol.trim().is_empty() {
            return Vec::new();
        }
        let mut state = self.inner.write().await;
        let last_price = state.last_prices.get(symbol).copied();
        let payments: Vec<(String, String, f64)> = state
            .positions
            .iter()
            .filter_map(|(key, position)| {
                if position.symbol != symbol {
                    return None;
                }
                if account_id.map_or(false, |id| position.account_id != id) {
                    return None;
                }
                if position.mode != PaperAccountMode::Futures || position.qty.abs() < 1e-12 {
                    return None;
                }
                let mark_price = last_price.unwrap_or(position.avg_price);
                if mark_price <= 0.0 || !mark_price.is_finite() {
                    return None;
                }
                let payment =
                    position.qty.signum() * position.qty.abs() * mark_price * (rate_bps / 10000.0);
                Some((key.clone(), position.account_id.clone(), payment))
            })
            .collect();
        if payments.is_empty() {
            return Vec::new();
        }
        for (position_key, account_id, payment) in payments {
            if let Some(position) = state.positions.get_mut(&position_key) {
                position.funding_paid += payment;
                position.updated_at = timestamp;
            }
            if let Some(account) = state.accounts.get_mut(&account_id) {
                account.balance -= payment;
                account.updated_at = timestamp;
            }
        }
        let mut updated_accounts = HashMap::new();
        recompute_equity(&mut state, account_id, timestamp, &mut updated_accounts);
        updated_accounts.into_values().collect()
    }

    pub async fn set_last_price(&self, symbol: &str, price: f64) {
        let mut state = self.inner.write().await;
        state.last_prices.insert(symbol.to_string(), price);
        state.last_books.remove(symbol);
    }

    pub async fn set_last_price_at(&self, symbol: &str, price: f64, market_time: i64) {
        let mut state = self.inner.write().await;
        state.last_prices.insert(symbol.to_string(), price);
        state
            .last_market_times
            .insert(symbol.to_string(), market_time);
        state.last_books.remove(symbol);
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
                let Some(account) = state.accounts.get(account_id).cloned() else {
                    return qty;
                };
                let available = account_available_balance(&account);
                let tier = resolve_fee_tier(&mut state, &self.config, account_id, unix_now_ms());
                adjusted_qty = adjusted_qty.min(max_affordable_qty_for_account(
                    Some(&account),
                    available,
                    last_price,
                    tier.taker_fee_bps,
                ));
            }
            PaperSide::Sell => {
                let account = state.accounts.get(account_id);
                if !account_allows_short(account, self.config.allow_short) {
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

    pub async fn clamp_order_qty_at_price(
        &self,
        account_id: &str,
        symbol: &str,
        side: PaperSide,
        qty: f64,
        price: f64,
    ) -> f64 {
        if !qty.is_finite() || qty <= 0.0 {
            return 0.0;
        }
        let mut state = self.inner.write().await;
        let mut adjusted_qty = qty;
        match side {
            PaperSide::Buy => {
                if !price.is_finite() || price <= 0.0 {
                    return 0.0;
                }
                let Some(account) = state.accounts.get(account_id).cloned() else {
                    return qty;
                };
                let reserved = reserved_buy_notional(&state, account_id);
                let available_balance = (account_available_balance(&account) - reserved).max(0.0);
                let tier = resolve_fee_tier(&mut state, &self.config, account_id, unix_now_ms());
                adjusted_qty = adjusted_qty.min(max_affordable_qty_for_account(
                    Some(&account),
                    available_balance,
                    price,
                    tier.taker_fee_bps,
                ));
            }
            PaperSide::Sell => {
                let account = state.accounts.get(account_id);
                if !account_allows_short(account, self.config.allow_short) {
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
}
