use super::*;

pub(super) async fn close_paper_position(
    state: &AppState,
    repo: &BotRepository,
    owner_id: Uuid,
    bot_id: Uuid,
    bot: BotRecord,
) -> errors::HandlerResult<BotPositionActionResponse> {
    hydrate_symbol_rules(state, &bot.symbol).await;

    let account_id = owner_id.to_string();
    let account_currency = state
        .resolve_account_currency(&account_id, &bot.symbol)
        .await;
    state
        .paper_trade()
        .ensure_account(&account_id, &account_currency)
        .await;

    let position = current_position(state, &account_id, &bot.symbol).await?;
    let (last_price, last_time) = latest_price(state, &bot).await?;
    let order = submit_close_order(
        state,
        &account_id,
        &bot.symbol,
        &position,
        last_price,
        last_time,
    )
    .await?;
    let update = state
        .paper_trade()
        .process_tick_for_account(
            &account_id,
            &bot.symbol,
            PaperMarketTick {
                time: last_time,
                price: last_price,
                volume: f64::INFINITY,
            },
        )
        .await;

    persistence::persist_paper_update(state, owner_id, &order, &update).await?;
    let updated_order = update
        .orders
        .iter()
        .find(|item| item.id == order.id)
        .cloned()
        .unwrap_or(order);
    persistence::persist_bot_order(repo, bot_id, &updated_order).await?;

    let bot_fills: Vec<_> = update
        .fills
        .iter()
        .filter(|fill| fill.order_id == updated_order.id)
        .cloned()
        .collect();
    if !bot_fills.is_empty() {
        repo.insert_bot_fills(bot_id, &bot_fills)
            .await
            .map_err(errors::internal)?;
    }

    persistence::update_latest_run_stats(
        repo,
        bot_id,
        &account_id,
        &bot.symbol,
        &update,
        &bot_fills,
        last_price,
        last_time,
    )
    .await?;

    Ok(BotPositionActionResponse {
        order: responses::order_response_with_order_id(&updated_order),
        fills: bot_fills
            .into_iter()
            .map(responses::fill_response)
            .collect(),
    })
}

async fn current_position(
    state: &AppState,
    account_id: &str,
    symbol: &str,
) -> errors::HandlerResult<crate::paper_trade::PaperPosition> {
    let positions = state.paper_trade().list_positions(Some(account_id)).await;
    let position = positions
        .iter()
        .find(|pos| pos.symbol == symbol)
        .cloned()
        .ok_or_else(|| errors::bad_request("No open position for this symbol."))?;
    if position.qty.abs() < 1e-12 {
        return Err(errors::bad_request("Position size is zero."));
    }
    Ok(position)
}

async fn latest_price(state: &AppState, bot: &BotRecord) -> errors::HandlerResult<(f64, i64)> {
    let bars = state
        .data_provider()
        .get_ohlcv(&bot.symbol, &bot.timeframe, None, None, Some(1))
        .await
        .map_err(errors::internal)?;
    let last_bar = bars
        .last()
        .ok_or_else(|| errors::bad_request("Unable to fetch latest price."))?;
    Ok((last_bar.close, last_bar.time))
}

async fn submit_close_order(
    state: &AppState,
    account_id: &str,
    symbol: &str,
    position: &crate::paper_trade::PaperPosition,
    last_price: f64,
    last_time: i64,
) -> errors::HandlerResult<crate::paper_trade::PaperOrder> {
    let side = if position.qty > 0.0 {
        PaperSide::Sell
    } else {
        PaperSide::Buy
    };
    state
        .paper_trade()
        .set_last_price_at(symbol, last_price, last_time)
        .await;
    let order = state
        .paper_trade()
        .submit_order(PaperOrderRequest {
            account_id: account_id.to_string(),
            symbol: symbol.to_string(),
            side,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: position.qty.abs(),
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: true,
        })
        .await;
    if order.status == PaperOrderStatus::Rejected {
        return Err(errors::bad_request(format!(
            "Close order rejected: {}.",
            order
                .rejection_reason
                .as_deref()
                .unwrap_or("unknown_reason")
        )));
    }
    Ok(order)
}
