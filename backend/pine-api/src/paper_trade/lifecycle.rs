use super::*;

pub(super) fn push_order_event(
    state: &mut PaperTradeState,
    order: &PaperOrder,
    kind: PaperOrderEventKind,
    reason: Option<String>,
    previous_order_id: Option<String>,
    replacement_order_id: Option<String>,
    timestamp: i64,
) -> PaperOrderEvent {
    state.next_event_id = state.next_event_id.saturating_add(1);
    let event = PaperOrderEvent {
        id: format!("pte-{}", state.next_event_id),
        order_id: order.id.clone(),
        account_id: order.account_id.clone(),
        symbol: order.symbol.clone(),
        kind,
        status: order.status,
        lifecycle: order.lifecycle,
        reason,
        previous_order_id,
        replacement_order_id,
        timestamp,
    };
    state.order_events.push(event.clone());
    event
}

pub(super) fn activate_order(
    state: &mut PaperTradeState,
    order_id: &str,
    now: i64,
    market_time: i64,
    updated_orders: &mut HashMap<String, PaperOrder>,
    events: &mut Vec<PaperOrderEvent>,
) -> Option<PaperOrder> {
    let order = state.orders.get_mut(order_id)?;
    if order.lifecycle != PaperOrderLifecycle::Submitted {
        return Some(order.clone());
    }
    if order
        .activate_at
        .map_or(false, |activate_at| market_time < activate_at)
    {
        return Some(order.clone());
    }
    order.lifecycle = PaperOrderLifecycle::Accepted;
    order.updated_at = now;
    let accepted = order.clone();
    updated_orders.insert(order.id.clone(), accepted.clone());
    events.push(push_order_event(
        state,
        &accepted,
        PaperOrderEventKind::Accepted,
        None,
        None,
        None,
        market_time,
    ));

    let order = state.orders.get_mut(order_id)?;
    order.lifecycle = PaperOrderLifecycle::Open;
    order.updated_at = now;
    let opened = order.clone();
    updated_orders.insert(order.id.clone(), opened.clone());
    events.push(push_order_event(
        state,
        &opened,
        PaperOrderEventKind::Opened,
        None,
        None,
        None,
        market_time,
    ));
    Some(opened)
}

pub(super) fn set_order_canceled(
    state: &mut PaperTradeState,
    order_id: &str,
    now: i64,
    event_time: i64,
    reason: Option<String>,
    updated_orders: &mut HashMap<String, PaperOrder>,
    events: &mut Vec<PaperOrderEvent>,
) {
    if let Some(order) = state.orders.get_mut(order_id) {
        if !matches!(
            order.status,
            PaperOrderStatus::New | PaperOrderStatus::PartiallyFilled
        ) {
            return;
        }
        order.status = PaperOrderStatus::Canceled;
        order.lifecycle = PaperOrderLifecycle::Canceled;
        order.cancel_requested_at = None;
        order.cancel_effective_at = None;
        order.replace_requested_at = None;
        order.replace_effective_at = None;
        order.replace_price = None;
        order.replace_stop_price = None;
        order.updated_at = now;
        let canceled = order.clone();
        updated_orders.insert(canceled.id.clone(), canceled.clone());
        events.push(push_order_event(
            state,
            &canceled,
            PaperOrderEventKind::Canceled,
            reason,
            None,
            None,
            event_time,
        ));
    }
}
