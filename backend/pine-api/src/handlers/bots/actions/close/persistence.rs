use super::*;

pub(super) async fn persist_paper_update(
    state: &AppState,
    owner_id: Uuid,
    order: &crate::paper_trade::PaperOrder,
    update: &crate::paper_trade::PaperMarketUpdate,
) -> errors::HandlerResult<()> {
    let paper_repo = PaperRepository::new(state.db().pool().clone());
    paper_repo
        .upsert_orders(owner_id, &[order.clone()])
        .await
        .map_err(errors::internal)?;
    paper_repo
        .upsert_positions(owner_id, &update.positions)
        .await
        .map_err(errors::internal)?;
    paper_repo
        .insert_fills(owner_id, &update.fills)
        .await
        .map_err(errors::internal)?;
    paper_repo
        .upsert_orders(owner_id, &update.orders)
        .await
        .map_err(errors::internal)?;
    Ok(())
}

pub(super) async fn persist_bot_order(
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

#[allow(clippy::too_many_arguments)]
pub(super) async fn update_latest_run_stats(
    repo: &BotRepository,
    bot_id: Uuid,
    account_id: &str,
    symbol: &str,
    update: &crate::paper_trade::PaperMarketUpdate,
    bot_fills: &[crate::paper_trade::PaperFill],
    last_price: f64,
    last_time: i64,
) -> errors::HandlerResult<()> {
    let Some(run) = repo.latest_run(bot_id).await.map_err(errors::internal)? else {
        return Ok(());
    };

    let mut stats = BotStatsPayload::from_value(Some(run.stats));
    stats.orders = stats.orders.saturating_add(1);
    stats.trades = stats.trades.saturating_add(bot_fills.len() as u64);
    stats.fees_paid += bot_fills.iter().map(|fill| fill.commission).sum::<f64>();
    let position_state = update
        .positions
        .iter()
        .find(|pos| pos.account_id == account_id && pos.symbol == symbol);
    stats.apply_position(position_state);
    stats.last_price = Some(last_price);
    stats.last_update = Some(last_time);
    stats.finalize();
    repo.update_run_stats(run.id, stats.to_value())
        .await
        .map_err(errors::internal)
}
