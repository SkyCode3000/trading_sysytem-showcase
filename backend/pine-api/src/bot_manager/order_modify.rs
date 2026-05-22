use super::*;

#[allow(clippy::too_many_arguments)]
pub(super) async fn modify_bot_order_runtime(
    state: &AppState,
    exchange: &PaperExchangeAdapter,
    calibration_repo: &ExchangeCalibrationRepository,
    calibration_context: &BotCalibrationContext,
    bot_repo: &BotRepository,
    paper_repo: &PaperRepository,
    bot: &crate::repositories::bot_repo::BotRecord,
    owner_id: Uuid,
    run_id: Option<Uuid>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    bot_order_ids: &mut HashSet<String>,
    pending_order_bindings: &mut HashMap<String, PendingOrderBinding>,
    stats: &mut BotRuntimeStats,
    order_id: &str,
    price: Option<f64>,
    stop_price: Option<f64>,
) -> Result<PaperOrder, String> {
    let bot_order = bot_repo
        .get_bot_order_by_order_id(bot.id, order_id)
        .await
        .map_err(|e| format!("Failed to load bot order: {e}"))?
        .ok_or_else(|| "Order not found.".to_string())?;

    let status = bot_order.status.to_lowercase();
    if status != "new" && status != "partially_filled" {
        return Err("Order is not modifiable.".to_string());
    }

    let current_order = exchange
        .list_orders(Some(&owner_id.to_string()))
        .await
        .map_err(|error| error.message)?
        .into_iter()
        .find(|order| order.id == order_id);
    let Some(current_order) = current_order else {
        mark_missing_bot_order_canceled(bot_repo, bot.id, order_id)
            .await
            .map_err(|e| format!("Failed to mark missing order canceled: {e}"))?;
        bot_order_ids.remove(order_id);
        bot_orders.remove(order_id);
        pending_order_bindings.retain(|_, binding| binding.paper_order_id != order_id);
        return Err("Order is no longer active.".to_string());
    };
    if current_order.account_id != owner_id.to_string() {
        return Err("Forbidden.".to_string());
    }

    let (next_price, next_stop_price) =
        resolve_modified_order_prices(&current_order, price, stop_price)?;
    let remaining_qty = (current_order.qty - current_order.filled_qty).max(0.0);
    if remaining_qty <= 0.0 {
        persist_bot_order_snapshot(bot_repo, bot.id, &current_order).await?;
        paper_repo
            .upsert_orders(owner_id, &[current_order])
            .await
            .map_err(|e| format!("Failed to persist canceled order: {e}"))?;
        return Err("Order has no remaining quantity.".to_string());
    }

    let replace = exchange
        .amend_order(
            order_id,
            PaperOrderReplaceRequest {
                price: next_price,
                stop_price: next_stop_price,
            },
        )
        .await
        .map_err(|error| error.message)?;
    let current_order = replace.canceled_order;
    let replacement = replace.replacement_order;
    let replace_events = replace
        .events
        .iter()
        .filter_map(|event| match event {
            crate::exchange_adapter::ExchangeAdapterEvent::Order(event) => Some(event.clone()),
            _ => None,
        })
        .collect::<Vec<_>>();

    paper_repo
        .upsert_orders(owner_id, &[current_order.clone(), replacement.clone()])
        .await
        .map_err(|e| format!("Failed to persist orders: {e}"))?;
    persist_bot_order_snapshot(bot_repo, bot.id, &current_order).await?;
    persist_bot_order_snapshot(bot_repo, bot.id, &replacement).await?;
    record_calibration_for_order(
        calibration_repo,
        bot_repo,
        bot.id,
        run_id,
        stats,
        calibration_context,
        BotLiquidityRegime::Unknown,
        &replacement,
        replacement
            .price
            .or(replacement.stop_price)
            .unwrap_or_default(),
        replacement.updated_at,
    )
    .await;
    record_calibration_for_update(
        calibration_repo,
        bot_repo,
        bot.id,
        run_id,
        stats,
        calibration_context,
        BotLiquidityRegime::Unknown,
        &PaperMarketUpdate {
            fills: Vec::new(),
            orders: vec![current_order.clone(), replacement.clone()],
            positions: Vec::new(),
            accounts: Vec::new(),
            events: replace_events,
            market_gaps: Vec::new(),
        },
        bot_order_ids,
        bot_orders,
        replacement
            .price
            .or(replacement.stop_price)
            .unwrap_or_default(),
        replacement.updated_at,
    )
    .await;

    if replacement.status == PaperOrderStatus::Rejected {
        return Err(format!(
            "Replacement order rejected: {}.",
            replacement
                .rejection_reason
                .as_deref()
                .unwrap_or("unknown_reason")
        ));
    }

    bot_order_ids.insert(replacement.id.clone());
    bot_orders.insert(
        replacement.id.clone(),
        BotOrderMeta {
            side: replacement.side,
            order_type: replacement.order_type,
            qty: replacement.qty,
            price: replacement.price,
            stop_price: replacement.stop_price,
            created_at: replacement.created_at,
        },
    );
    for binding in pending_order_bindings.values_mut() {
        if binding.paper_order_id == order_id {
            binding.paper_order_id = replacement.id.clone();
            break;
        }
    }
    stats.orders = stats.orders.saturating_add(1);
    if let Some(run_id) = run_id {
        let _ = bot_repo.update_run_stats(run_id, stats.to_json()).await;
        emit_bot_update(state, owner_id, bot.id, "running", Some(stats));
    }

    Ok(replacement)
}

fn resolve_modified_order_prices(
    order: &PaperOrder,
    price: Option<f64>,
    stop_price: Option<f64>,
) -> Result<(Option<f64>, Option<f64>), String> {
    if price.is_none() && stop_price.is_none() {
        return Err("No order level was provided.".to_string());
    }
    if let Some(value) = price {
        validate_positive_price(value)?;
    }
    if let Some(value) = stop_price {
        validate_positive_price(value)?;
    }
    match order.order_type {
        PaperOrderType::Market => Err("Market orders cannot be modified.".to_string()),
        PaperOrderType::Limit => Ok((price.or(order.price), None)),
        PaperOrderType::Stop => Ok((None, stop_price.or(price).or(order.stop_price))),
        PaperOrderType::StopLimit => Ok((price.or(order.price), stop_price.or(order.stop_price))),
    }
}

fn validate_positive_price(value: f64) -> Result<(), String> {
    if value.is_finite() && value > 0.0 {
        Ok(())
    } else {
        Err("Order level must be a positive finite price.".to_string())
    }
}

async fn persist_bot_order_snapshot(
    bot_repo: &BotRepository,
    bot_id: Uuid,
    order: &PaperOrder,
) -> Result<(), String> {
    let status = format!("{:?}", order.status).to_lowercase();
    let side = format!("{:?}", order.side).to_lowercase();
    let order_type = format!("{:?}", order.order_type).to_lowercase();
    bot_repo
        .upsert_bot_order(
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
        .map_err(|e| format!("Failed to persist bot order: {e}"))
}
