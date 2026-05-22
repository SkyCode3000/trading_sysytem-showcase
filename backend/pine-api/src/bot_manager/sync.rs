use super::*;

pub(super) async fn sync_strategy_state(
    state: &AppState,
    exchange: &PaperExchangeAdapter,
    calibration_repo: &ExchangeCalibrationRepository,
    calibration_context: &BotCalibrationContext,
    bot_repo: &BotRepository,
    paper_repo: &PaperRepository,
    strategy_state: &pine_runtime::strategy::StrategyState,
    bot_id: Uuid,
    bot_symbol: &str,
    owner_id: Uuid,
    run_id: Option<Uuid>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    bot_order_ids: &mut HashSet<String>,
    pending_order_bindings: &mut HashMap<String, PendingOrderBinding>,
    position_state: &mut BotPositionState,
    stats: &mut BotRuntimeStats,
    last_price: f64,
    last_time: i64,
) {
    let account_id = owner_id.to_string();
    let known_orders = exchange
        .list_orders(Some(&account_id))
        .await
        .unwrap_or_default();
    let mut known_by_id = known_orders
        .into_iter()
        .map(|order| (order.id.clone(), order))
        .collect::<HashMap<_, _>>();
    let current_pending_ids = strategy_state
        .pending_orders
        .iter()
        .map(|order| order.id.clone())
        .collect::<HashSet<_>>();

    let stale_ids = pending_order_bindings
        .keys()
        .filter(|order_id| !current_pending_ids.contains(*order_id))
        .cloned()
        .collect::<Vec<_>>();
    for strategy_order_id in stale_ids {
        if let Some(binding) = pending_order_bindings.remove(&strategy_order_id) {
            if let Some(existing) = known_by_id.get(&binding.paper_order_id) {
                if is_active_order_status(existing.status) {
                    cancel_pending_paper_order(
                        state,
                        exchange,
                        calibration_repo,
                        calibration_context,
                        bot_repo,
                        paper_repo,
                        bot_id,
                        owner_id,
                        run_id,
                        &binding.paper_order_id,
                        bot_order_ids,
                        bot_orders,
                        position_state,
                        stats,
                        last_price,
                        last_time,
                    )
                    .await;
                }
            } else {
                let _ = mark_missing_bot_order_canceled(bot_repo, bot_id, &binding.paper_order_id)
                    .await;
            }
        }
    }

    for pending_order in &strategy_state.pending_orders {
        let fingerprint = pending_order_fingerprint(pending_order);
        let mut needs_submit = true;
        if let Some(binding) = pending_order_bindings.get(&pending_order.id) {
            if binding.fingerprint == fingerprint
                && binding_points_to_active_order(&known_by_id, binding)
            {
                needs_submit = false;
            } else {
                if let Some(existing) = known_by_id.get(&binding.paper_order_id) {
                    if is_active_order_status(existing.status) {
                        cancel_pending_paper_order(
                            state,
                            exchange,
                            calibration_repo,
                            calibration_context,
                            bot_repo,
                            paper_repo,
                            bot_id,
                            owner_id,
                            run_id,
                            &binding.paper_order_id,
                            bot_order_ids,
                            bot_orders,
                            position_state,
                            stats,
                            last_price,
                            last_time,
                        )
                        .await;
                    }
                } else {
                    let _ =
                        mark_missing_bot_order_canceled(bot_repo, bot_id, &binding.paper_order_id)
                            .await;
                }
                pending_order_bindings.remove(&pending_order.id);
            }
        }
        if !needs_submit {
            continue;
        }
        if let Some(order) = submit_pending_paper_order(
            state,
            exchange,
            paper_repo,
            owner_id,
            bot_symbol,
            pending_order,
            position_state,
            strategy_state,
            last_price,
            last_time,
        )
        .await
        {
            known_by_id.insert(order.id.clone(), order.clone());
            record_bot_order(
                calibration_repo,
                calibration_context,
                bot_repo,
                bot_id,
                &order,
                run_id,
                bot_orders,
                bot_order_ids,
                stats,
                BotLiquidityRegime::Unknown,
                last_price,
                last_time,
            )
            .await;
            pending_order_bindings.insert(
                pending_order.id.clone(),
                PendingOrderBinding {
                    paper_order_id: order.id.clone(),
                    fingerprint,
                },
            );
        }
    }

    stats.unrealized_pnl = compute_unrealized(position_state, last_price);
    stats.last_price = last_price;
    stats.last_update = last_time;
}
