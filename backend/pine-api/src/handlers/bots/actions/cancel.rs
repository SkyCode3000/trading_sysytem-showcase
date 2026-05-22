use super::*;

pub(super) async fn cancel_bot_order_for_owner(
    state: &AppState,
    owner_id: Uuid,
    bot_id: Uuid,
    order_id: String,
) -> errors::HandlerResult<BotOrderResponse> {
    let repo = BotRepository::new(state.db().pool().clone());
    ensure_owned_bot(&repo, owner_id, bot_id).await?;

    if state.bot_manager().can_accept_commands(bot_id).await {
        return cancel_running_order(state, bot_id, order_id).await;
    }
    if state.bot_manager().is_running(bot_id).await {
        return Err(errors::running_bot_commands_unavailable());
    }

    cancel_paper_order(state, &repo, owner_id, bot_id, order_id).await
}

async fn ensure_owned_bot(
    repo: &BotRepository,
    owner_id: Uuid,
    bot_id: Uuid,
) -> errors::HandlerResult<()> {
    let bot = repo
        .get(bot_id)
        .await
        .map_err(errors::internal)?
        .ok_or_else(errors::bot_not_found)?;
    if bot.owner_id != owner_id {
        return Err(errors::forbidden());
    }
    Ok(())
}

async fn cancel_running_order(
    state: &AppState,
    bot_id: Uuid,
    order_id: String,
) -> errors::HandlerResult<BotOrderResponse> {
    let order = state
        .bot_manager()
        .cancel_order(bot_id, order_id)
        .await
        .map_err(errors::bad_request)?;

    Ok(responses::order_response_with_order_id(&order))
}

async fn cancel_paper_order(
    state: &AppState,
    repo: &BotRepository,
    owner_id: Uuid,
    bot_id: Uuid,
    order_id: String,
) -> errors::HandlerResult<BotOrderResponse> {
    let bot_order = repo
        .get_bot_order_by_order_id(bot_id, &order_id)
        .await
        .map_err(errors::internal)?
        .ok_or_else(errors::order_not_found)?;

    let status = bot_order.status.to_lowercase();
    if status != "new" && status != "partially_filled" {
        return Err(errors::conflict("Order is not cancelable."));
    }

    let order = state
        .paper_trade()
        .cancel_order(&order_id)
        .await
        .ok_or_else(errors::order_not_found)?;
    if order.account_id != owner_id.to_string() {
        return Err(errors::forbidden());
    }

    let paper_repo = PaperRepository::new(state.db().pool().clone());
    paper_repo
        .upsert_orders(owner_id, &[order.clone()])
        .await
        .map_err(errors::internal)?;

    let status = format!("{:?}", order.status).to_lowercase();
    let side = format!("{:?}", order.side).to_lowercase();
    let order_type = format!("{:?}", order.order_type).to_lowercase();
    repo.upsert_bot_order(
        bot_id,
        Some(order.id.as_str()),
        &side,
        &order_type,
        order.qty,
        order.price,
        order.stop_price,
        &status,
        order.rejection_reason.as_deref(),
        order.filled_qty,
        order.avg_fill_price,
    )
    .await
    .map_err(errors::internal)?;

    Ok(responses::order_response(bot_order.id.to_string(), &order))
}
