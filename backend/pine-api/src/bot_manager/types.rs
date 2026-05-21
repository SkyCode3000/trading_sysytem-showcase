use super::*;

#[derive(Debug, Clone)]
pub(super) struct BotOrderMeta {
    pub(super) side: PaperSide,
    pub(super) order_type: PaperOrderType,
    pub(super) qty: f64,
    pub(super) price: Option<f64>,
    pub(super) stop_price: Option<f64>,
}

#[derive(Debug, Clone)]
pub(super) struct PendingOrderBinding {
    pub(super) paper_order_id: String,
    pub(super) fingerprint: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum BotExecutionMode {
    BarClose,
    Intrabar,
    TickDriven,
}

#[derive(Debug, Default, Clone)]
pub(super) struct BotPositionState {
    pub(super) qty: f64,
    pub(super) avg_price: f64,
    pub(super) realized_pnl: f64,
    pub(super) fees_paid: f64,
}

#[derive(Debug, Default, Clone)]
pub(super) struct BotRuntimeStats {
    pub(super) realized_pnl: f64,
    pub(super) unrealized_pnl: f64,
    pub(super) position_qty: f64,
    pub(super) position_avg_price: f64,
    pub(super) fees_paid: f64,
    pub(super) orders: u64,
    pub(super) trades: u64,
    pub(super) last_price: f64,
    pub(super) last_update: i64,
}

impl BotRuntimeStats {
    pub(super) fn to_json(&self) -> serde_json::Value {
        json!({
            "realized_pnl": self.realized_pnl,
            "unrealized_pnl": self.unrealized_pnl,
            "net_pnl": self.realized_pnl + self.unrealized_pnl - self.fees_paid,
            "position_qty": self.position_qty,
            "position_avg_price": self.position_avg_price,
            "fees_paid": self.fees_paid,
            "orders": self.orders,
            "trades": self.trades,
            "last_price": if self.last_price == 0.0 { json!(null) } else { json!(self.last_price) },
            "last_update": if self.last_update == 0 { json!(null) } else { json!(self.last_update) },
        })
    }
}

pub(super) fn parse_execution_mode(config: &serde_json::Value) -> BotExecutionMode {
    match config
        .get("execution_mode")
        .and_then(|value| value.as_str())
        .map(|value| value.trim().to_ascii_lowercase())
        .as_deref()
    {
        Some("bar_close") | Some("bar-close") | Some("close") => BotExecutionMode::BarClose,
        Some("tick_driven") | Some("tick-driven") | Some("tick") => BotExecutionMode::TickDriven,
        _ => BotExecutionMode::Intrabar,
    }
}

pub(super) fn is_active_order_status(status: PaperOrderStatus) -> bool {
    matches!(
        status,
        PaperOrderStatus::New | PaperOrderStatus::PartiallyFilled
    )
}

pub(super) fn pending_order_fingerprint(order: &PendingOrder) -> String {
    let trailing = order
        .trailing
        .as_ref()
        .map(|value| {
            format!(
                "{:.12}:{:.12}:{}:{:.12}:{:?}",
                value.activation_price,
                value.offset,
                value.activated,
                value.extreme,
                value.position_direction
            )
        })
        .unwrap_or_default();
    let order_type = match &order.order_type {
        StrategyOrderType::Market => "market".to_string(),
        StrategyOrderType::Limit { price } => format!("limit:{price:.12}"),
        StrategyOrderType::Stop { price } => format!("stop:{price:.12}"),
        StrategyOrderType::StopLimit { stop, limit } => {
            format!("stop_limit:{stop:.12}:{limit:.12}")
        }
    };
    format!(
        "{:?}|{order_type}|{:.12}|{}|{:?}|{}|{}|{}|{}",
        order.direction,
        order.qty,
        order.from_entry,
        order.oca_type,
        order.immediate,
        order.disable_alert,
        order.oca_name.as_deref().unwrap_or(""),
        trailing
    )
}

pub(super) fn map_pending_order(
    order: &PendingOrder,
) -> (PaperSide, PaperOrderType, Option<f64>, Option<f64>) {
    let side = match order.direction {
        TradeDirection::Long => PaperSide::Buy,
        TradeDirection::Short => PaperSide::Sell,
    };
    match &order.order_type {
        StrategyOrderType::Market => (side, PaperOrderType::Market, None, None),
        StrategyOrderType::Limit { price } => (side, PaperOrderType::Limit, Some(*price), None),
        StrategyOrderType::Stop { price } => (side, PaperOrderType::Stop, None, Some(*price)),
        StrategyOrderType::StopLimit { stop, limit } => {
            (side, PaperOrderType::StopLimit, Some(*limit), Some(*stop))
        }
    }
}

pub(super) fn pending_order_ready_for_paper(order: &PendingOrder) -> bool {
    order
        .trailing
        .as_ref()
        .map_or(true, |trailing| trailing.activated)
}

pub(super) fn snap_pending_order_prices(
    price: Option<f64>,
    stop_price: Option<f64>,
    mintick: Option<f64>,
) -> (Option<f64>, Option<f64>) {
    (
        price.map(|value| snap_order_price_to_mintick(value, mintick)),
        stop_price.map(|value| snap_order_price_to_mintick(value, mintick)),
    )
}

fn snap_order_price_to_mintick(value: f64, mintick: Option<f64>) -> f64 {
    let Some(mintick) = mintick else {
        return value;
    };
    if !value.is_finite() || !mintick.is_finite() || mintick <= 0.0 {
        return value;
    }
    let snapped = (value / mintick).round() * mintick;
    if snapped.abs() < 1e-12 {
        0.0
    } else {
        snapped
    }
}

pub(super) fn pending_order_qty_reference_price(
    pending_order: &PendingOrder,
    price: Option<f64>,
    stop_price: Option<f64>,
    last_price: f64,
) -> f64 {
    if pending_order.placement_price_for_qty.is_finite()
        && pending_order.placement_price_for_qty > 0.0
    {
        return pending_order.placement_price_for_qty;
    }
    price.or(stop_price).unwrap_or(last_price)
}

pub(super) fn normalized_pending_order_qty(
    pending_order: &PendingOrder,
    position_qty: f64,
    price_for_qty: f64,
    account_equity: f64,
) -> f64 {
    if !pending_order.from_entry.is_empty() {
        return pending_order.qty.abs().min(position_qty.abs());
    }

    match pending_order.qty_type {
        pine_ir::program::QtyType::Contracts => pending_order.qty.abs(),
        pine_ir::program::QtyType::Cash => cash_sized_order_qty(pending_order, price_for_qty),
        pine_ir::program::QtyType::PercentOfEquity => {
            if !account_equity.is_finite() || account_equity <= 0.0 {
                return 0.0;
            }
            cash_sized_qty_to_contracts(
                pending_order,
                account_equity * pending_order.qty_value.abs() / 100.0,
                price_for_qty,
            )
        }
    }
}

fn cash_sized_order_qty(pending_order: &PendingOrder, price_for_qty: f64) -> f64 {
    cash_sized_qty_to_contracts(pending_order, pending_order.qty_value.abs(), price_for_qty)
}

fn cash_sized_qty_to_contracts(
    pending_order: &PendingOrder,
    account_cash: f64,
    price_for_qty: f64,
) -> f64 {
    if !account_cash.is_finite()
        || account_cash <= 0.0
        || !price_for_qty.is_finite()
        || price_for_qty <= 0.0
    {
        return 0.0;
    }
    let account_to_symbol_rate = if pending_order.defer_initial_qty_conversion {
        1.0
    } else if pending_order.qty_account_to_symbol_rate.is_finite()
        && pending_order.qty_account_to_symbol_rate > f64::EPSILON
    {
        pending_order.qty_account_to_symbol_rate
    } else {
        1.0
    };
    account_cash * account_to_symbol_rate / price_for_qty
}
