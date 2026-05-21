use super::*;

#[allow(clippy::too_many_arguments)]
pub(super) async fn sync_initial_strategy_state(
    state: &AppState,
    exchange: &PaperExchangeAdapter,
    calibration_repo: &ExchangeCalibrationRepository,
    calibration_context: &BotCalibrationContext,
    bot_repo: &BotRepository,
    paper_repo: &PaperRepository,
    strategy_state: &pine_runtime::strategy::StrategyState,
    bot_id: Uuid,
    symbol: &str,
    owner_id: Uuid,
    run_id: Option<Uuid>,
    bot_orders: &mut HashMap<String, BotOrderMeta>,
    bot_order_ids: &mut HashSet<String>,
    pending_order_bindings: &mut HashMap<String, PendingOrderBinding>,
    position_state: &mut BotPositionState,
    stats: &mut BotRuntimeStats,
    startup_price: f64,
    startup_time: i64,
) {
    for trade in &strategy_state.open_trades {
        let side = match trade.direction {
            TradeDirection::Long => PaperSide::Buy,
            TradeDirection::Short => PaperSide::Sell,
        };
        if let Some((order, update)) = execute_paper_trade(
            state,
            exchange,
            paper_repo,
            owner_id,
            symbol,
            side,
            trade.qty.abs(),
            trade.entry_price,
            trade.entry_time,
        )
        .await
        {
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
                startup_price,
                startup_time,
            )
            .await;
            record_bot_updates(
                calibration_repo,
                calibration_context,
                bot_repo,
                bot_id,
                &update,
                run_id,
                bot_order_ids,
                bot_orders,
                position_state,
                stats,
                BotLiquidityRegime::Unknown,
                startup_price,
                startup_time,
            )
            .await;
        }
    }

    sync_strategy_state(
        state,
        exchange,
        calibration_repo,
        calibration_context,
        bot_repo,
        paper_repo,
        strategy_state,
        bot_id,
        symbol,
        owner_id,
        run_id,
        bot_orders,
        bot_order_ids,
        pending_order_bindings,
        position_state,
        stats,
        startup_price,
        startup_time,
    )
    .await;
}
