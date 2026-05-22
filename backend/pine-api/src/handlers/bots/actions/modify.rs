use super::*;

pub(super) async fn modify_bot_order_for_owner(
    state: &AppState,
    owner_id: Uuid,
    bot_id: Uuid,
    order_id: String,
    req: ModifyBotOrderRequest,
) -> errors::HandlerResult<BotOrderResponse> {
    let repo = BotRepository::new(state.db().pool().clone());
    let bot = load_owned_bot(&repo, owner_id, bot_id).await?;

    if state.bot_manager().can_accept_commands(bot_id).await {
        return modify_running_order(state, bot_id, order_id, req).await;
    }
    if state.bot_manager().is_running(bot_id).await {
        return Err(errors::running_bot_commands_unavailable());
    }

    modify_paper_order(state, &repo, owner_id, &bot, order_id, req).await
}

async fn load_owned_bot(
    repo: &BotRepository,
    owner_id: Uuid,
    bot_id: Uuid,
) -> errors::HandlerResult<BotRecord> {
    let bot = repo
        .get(bot_id)
        .await
        .map_err(errors::internal)?
        .ok_or_else(errors::bot_not_found)?;
    if bot.owner_id != owner_id {
        return Err(errors::forbidden());
    }
    Ok(bot)
}

async fn modify_running_order(
    state: &AppState,
    bot_id: Uuid,
    order_id: String,
    req: ModifyBotOrderRequest,
) -> errors::HandlerResult<BotOrderResponse> {
    validate_requested_levels(req.price, req.stop_price)?;
    let order = state
        .bot_manager()
        .modify_order(bot_id, order_id, req.price, req.stop_price)
        .await
        .map_err(errors::bad_request)?;

    Ok(responses::order_response_with_order_id(&order))
}

async fn modify_paper_order(
    state: &AppState,
    repo: &BotRepository,
    owner_id: Uuid,
    bot: &BotRecord,
    order_id: String,
    req: ModifyBotOrderRequest,
) -> errors::HandlerResult<BotOrderResponse> {
    validate_requested_levels(req.price, req.stop_price)?;
    let bot_order = repo
        .get_bot_order_by_order_id(bot.id, &order_id)
        .await
        .map_err(errors::internal)?
        .ok_or_else(errors::order_not_found)?;

    let status = bot_order.status.to_lowercase();
    if status != "new" && status != "partially_filled" {
        return Err(errors::conflict("Order is not modifiable."));
    }

    let current_order = state
        .paper_trade()
        .cancel_order(&order_id)
        .await
        .ok_or_else(errors::order_not_found)?;
    if current_order.account_id != owner_id.to_string() {
        return Err(errors::forbidden());
    }

    let (next_price, next_stop_price) =
        resolve_modified_order_prices(&current_order, req.price, req.stop_price)?;
    let remaining_qty = (current_order.qty - current_order.filled_qty).max(0.0);
    if remaining_qty <= 0.0 {
        persist_paper_orders(state, owner_id, &[current_order.clone()]).await?;
        persist_bot_order(repo, bot.id, &current_order).await?;
        return Err(errors::conflict("Order has no remaining quantity."));
    }

    hydrate_symbol_rules(state, &current_order.symbol).await;
    let replacement = state
        .paper_trade()
        .submit_order(PaperOrderRequest {
            account_id: current_order.account_id.clone(),
            symbol: current_order.symbol.clone(),
            side: current_order.side,
            order_type: current_order.order_type,
            time_in_force: current_order.time_in_force,
            qty: remaining_qty,
            price: next_price,
            stop_price: next_stop_price,
            fee_bps: None,
            maker_fee_bps: Some(current_order.maker_fee_bps),
            taker_fee_bps: Some(current_order.taker_fee_bps),
            slippage_bps: Some(current_order.slippage_bps),
            post_only: current_order.post_only,
            reduce_only: current_order.reduce_only,
        })
        .await;

    persist_paper_orders(
        state,
        owner_id,
        &[current_order.clone(), replacement.clone()],
    )
    .await?;
    persist_bot_order(repo, bot.id, &current_order).await?;
    persist_bot_order(repo, bot.id, &replacement).await?;

    if replacement.status == PaperOrderStatus::Rejected {
        return Err(errors::bad_request(format!(
            "Replacement order rejected: {}.",
            replacement
                .rejection_reason
                .as_deref()
                .unwrap_or("unknown_reason")
        )));
    }

    Ok(responses::order_response_with_order_id(&replacement))
}

fn validate_requested_levels(
    price: Option<f64>,
    stop_price: Option<f64>,
) -> errors::HandlerResult<()> {
    if price.is_none() && stop_price.is_none() {
        return Err(errors::bad_request("No order level was provided."));
    }
    if let Some(value) = price {
        validate_price(value)?;
    }
    if let Some(value) = stop_price {
        validate_price(value)?;
    }
    Ok(())
}

fn validate_price(value: f64) -> errors::HandlerResult<()> {
    if value.is_finite() && value > 0.0 {
        Ok(())
    } else {
        Err(errors::bad_request(
            "Order level must be a positive finite price.",
        ))
    }
}

fn resolve_modified_order_prices(
    order: &crate::paper_trade::PaperOrder,
    price: Option<f64>,
    stop_price: Option<f64>,
) -> errors::HandlerResult<(Option<f64>, Option<f64>)> {
    match order.order_type {
        PaperOrderType::Market => Err(errors::conflict("Market orders cannot be modified.")),
        PaperOrderType::Limit => Ok((price.or(order.price), None)),
        PaperOrderType::Stop => Ok((None, stop_price.or(price).or(order.stop_price))),
        PaperOrderType::StopLimit => Ok((price.or(order.price), stop_price.or(order.stop_price))),
    }
}

async fn persist_paper_orders(
    state: &AppState,
    owner_id: Uuid,
    orders: &[crate::paper_trade::PaperOrder],
) -> errors::HandlerResult<()> {
    let paper_repo = PaperRepository::new(state.db().pool().clone());
    paper_repo
        .upsert_orders(owner_id, orders)
        .await
        .map_err(errors::internal)
}

async fn persist_bot_order(
    repo: &BotRepository,
    bot_id: Uuid,
    order: &crate::paper_trade::PaperOrder,
) -> errors::HandlerResult<()> {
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
    .map_err(errors::internal)
}
