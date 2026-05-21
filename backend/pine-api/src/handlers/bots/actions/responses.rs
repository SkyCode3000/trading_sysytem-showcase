use super::*;

pub(super) fn order_response(
    id: String,
    order: &crate::paper_trade::PaperOrder,
) -> BotOrderResponse {
    let status = format!("{:?}", order.status).to_lowercase();
    let side = format!("{:?}", order.side).to_lowercase();
    let order_type = format!("{:?}", order.order_type).to_lowercase();

    BotOrderResponse {
        id,
        order_id: Some(order.id.clone()),
        side,
        order_type,
        qty: order.qty,
        price: order.price,
        stop_price: order.stop_price,
        status,
        rejection_reason: order.rejection_reason.clone(),
        filled_qty: order.filled_qty,
        avg_fill_price: order.avg_fill_price,
        created_at: order.created_at,
    }
}

pub(super) fn order_response_with_order_id(
    order: &crate::paper_trade::PaperOrder,
) -> BotOrderResponse {
    order_response(order.id.clone(), order)
}

pub(super) fn fill_response(fill: crate::paper_trade::PaperFill) -> BotFillResponse {
    BotFillResponse {
        id: fill.order_id.clone(),
        order_id: Some(fill.order_id),
        price: fill.price,
        qty: fill.qty,
        fee: fill.commission,
        timestamp: fill.timestamp,
    }
}
