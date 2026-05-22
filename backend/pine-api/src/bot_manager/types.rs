use super::*;

#[derive(Debug, Clone)]
pub(super) struct BotOrderMeta {
    pub(super) side: PaperSide,
    pub(super) order_type: PaperOrderType,
    pub(super) qty: f64,
    pub(super) price: Option<f64>,
    pub(super) stop_price: Option<f64>,
    pub(super) created_at: i64,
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
    pub(super) last_bar: Option<Bar>,
    pub(super) last_confirmed_bar: Option<Bar>,
    pub(super) calibration: super::calibration::BotCalibrationState,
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
            "last_bar": self.last_bar.as_ref().map(bar_to_json),
            "last_confirmed_bar": self.last_confirmed_bar.as_ref().map(bar_to_json),
            "calibration": if self.calibration.is_empty() { json!(null) } else { self.calibration.to_json() },
        })
    }
}

fn bar_to_json(bar: &Bar) -> serde_json::Value {
    json!({
        "time": bar.time,
        "open": bar.open,
        "high": bar.high,
        "low": bar.low,
        "close": bar.close,
        "volume": bar.volume,
        "close_time": bar.close_time,
    })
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

pub(super) fn binding_points_to_active_order(
    known_by_id: &HashMap<String, PaperOrder>,
    binding: &PendingOrderBinding,
) -> bool {
    known_by_id
        .get(&binding.paper_order_id)
        .is_some_and(|order| is_active_order_status(order.status))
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
