use super::*;

#[tokio::test]
async fn market_buy_is_clamped_to_affordable_qty_and_fills_cleanly() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 50_000.0).await;
    service
        .set_symbol_rules(
            "BTCUSDT",
            SymbolRules {
                mintick: Some(0.01),
                min_price: None,
                max_price: None,
                min_qty: Some(0.00001),
                max_qty: None,
                qty_step: Some(0.00001),
                min_notional: Some(5.0),
            },
        )
        .await;
    service.set_last_price("BTCUSDT", 67_267.19).await;

    let qty = service
        .clamp_market_order_qty("acct", "BTCUSDT", PaperSide::Buy, 1.0)
        .await;
    assert!(qty > 0.0);
    assert!(qty < 1.0);

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty,
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.status, PaperOrderStatus::New);

    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 67_267.19,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert_eq!(update.fills.len(), 1);
    let updated_order = update
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("updated order should be returned");
    assert_eq!(updated_order.status, PaperOrderStatus::Filled);
}

#[tokio::test]
async fn market_roundtrip_flattens_position_and_records_two_fills() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service
        .set_symbol_rules(
            "BTCUSDT",
            SymbolRules {
                mintick: Some(0.01),
                min_price: None,
                max_price: None,
                min_qty: Some(0.00001),
                max_qty: None,
                qty_step: Some(0.00001),
                min_notional: Some(5.0),
            },
        )
        .await;
    service.set_last_price("BTCUSDT", 67_267.19).await;

    let buy_qty = service
        .clamp_market_order_qty("acct", "BTCUSDT", PaperSide::Buy, 1.0)
        .await;
    let buy_order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: buy_qty,
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    let buy_update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 67_267.19,
                volume: f64::INFINITY,
            },
        )
        .await;
    let filled_buy = buy_update
        .orders
        .iter()
        .find(|candidate| candidate.id == buy_order.id)
        .expect("buy order should be updated");
    assert_eq!(filled_buy.status, PaperOrderStatus::Filled);

    service.set_last_price("BTCUSDT", 70_293.02).await;
    let sell_order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: buy_qty,
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    let sell_update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 70_293.02,
                volume: f64::INFINITY,
            },
        )
        .await;
    let filled_sell = sell_update
        .orders
        .iter()
        .find(|candidate| candidate.id == sell_order.id)
        .expect("sell order should be updated");
    assert_eq!(filled_sell.status, PaperOrderStatus::Filled);

    let positions = service.list_positions(Some("acct")).await;
    assert!(positions.iter().all(|position| position.qty.abs() < 1e-12));
    let fills = service.list_fills(Some("acct")).await;
    assert_eq!(fills.len(), 2);
}

#[tokio::test]
async fn short_market_sell_opens_short_when_enabled() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service
        .set_symbol_rules(
            "BTCUSDT",
            SymbolRules {
                mintick: Some(0.01),
                min_price: None,
                max_price: None,
                min_qty: Some(0.00001),
                max_qty: None,
                qty_step: Some(0.00001),
                min_notional: Some(5.0),
            },
        )
        .await;
    service.set_last_price("BTCUSDT", 70_000.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.status, PaperOrderStatus::New);

    service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 70_000.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    let mut updated_order = service
        .list_orders(Some("acct"))
        .await
        .into_iter()
        .find(|candidate| candidate.id == order.id)
        .expect("updated short order should exist");
    if updated_order.status != PaperOrderStatus::Filled {
        service
            .process_tick(
                "BTCUSDT",
                PaperMarketTick {
                    time: 2,
                    price: 70_000.0,
                    volume: f64::INFINITY,
                },
            )
            .await;
        updated_order = service
            .list_orders(Some("acct"))
            .await
            .into_iter()
            .find(|candidate| candidate.id == order.id)
            .expect("updated short order should exist after second tick");
    }
    assert!(
        matches!(
            updated_order.status,
            PaperOrderStatus::Filled | PaperOrderStatus::PartiallyFilled
        ),
        "unexpected short order status: {:?}",
        updated_order
    );
    assert!(updated_order.filled_qty > 0.0);

    let positions = service.list_positions(Some("acct")).await;
    let position = positions
        .iter()
        .find(|candidate| candidate.symbol == "BTCUSDT")
        .expect("short position should exist");
    assert!(position.qty < 0.0);
}

#[tokio::test]
async fn stop_limit_buy_triggers_and_fills_end_to_end() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 500_000.0).await;
    service
        .set_symbol_rules(
            "BTCUSDT",
            SymbolRules {
                mintick: Some(0.01),
                min_price: None,
                max_price: None,
                min_qty: Some(0.00001),
                max_qty: None,
                qty_step: Some(0.00001),
                min_notional: Some(5.0),
            },
        )
        .await;
    service.set_last_price("BTCUSDT", 70_000.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::StopLimit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(70_100.0),
            stop_price: Some(70_100.0),
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.status, PaperOrderStatus::New);

    service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 70_100.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    let mut updated_order = service
        .list_orders(Some("acct"))
        .await
        .into_iter()
        .find(|candidate| candidate.id == order.id)
        .expect("updated stop-limit order should exist");
    if updated_order.status != PaperOrderStatus::Filled {
        service
            .process_tick(
                "BTCUSDT",
                PaperMarketTick {
                    time: 2,
                    price: 70_100.0,
                    volume: f64::INFINITY,
                },
            )
            .await;
        updated_order = service
            .list_orders(Some("acct"))
            .await
            .into_iter()
            .find(|candidate| candidate.id == order.id)
            .expect("updated stop-limit order should exist after second tick");
    }
    assert!(updated_order.stop_triggered);
    assert!(matches!(
        updated_order.status,
        PaperOrderStatus::Filled | PaperOrderStatus::PartiallyFilled
    ));
    assert!(updated_order.filled_qty > 0.0);
}

#[tokio::test]
async fn moved_stop_and_take_profit_orders_execute_at_replacement_levels() {
    let service = PaperTradeService::new();
    service.upsert_account("stop-acct", "USDT", 100_000.0).await;
    service
        .upsert_account("target-acct", "USDT", 100_000.0)
        .await;
    service
        .set_symbol_rules(
            "BTCUSDT",
            SymbolRules {
                mintick: Some(0.01),
                min_price: None,
                max_price: None,
                min_qty: Some(0.00001),
                max_qty: None,
                qty_step: Some(0.00001),
                min_notional: Some(5.0),
            },
        )
        .await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let mut stop_qty = 0.0;
    let mut target_qty = 0.0;
    for account_id in ["stop-acct", "target-acct"] {
        let entry = service
            .submit_order(PaperOrderRequest {
                account_id: account_id.to_string(),
                symbol: "BTCUSDT".to_string(),
                side: PaperSide::Buy,
                order_type: PaperOrderType::Market,
                time_in_force: PaperTimeInForce::Gtc,
                qty: 1.0,
                price: None,
                stop_price: None,
                fee_bps: None,
                maker_fee_bps: None,
                taker_fee_bps: None,
                slippage_bps: None,
                post_only: false,
                reduce_only: false,
            })
            .await;
        let update = service
            .process_tick_for_account(
                account_id,
                "BTCUSDT",
                PaperMarketTick {
                    time: 1,
                    price: 100.0,
                    volume: f64::INFINITY,
                },
            )
            .await;
        let filled_entry = update
            .orders
            .iter()
            .find(|order| order.id == entry.id)
            .expect("entry order should update");
        assert!(matches!(
            filled_entry.status,
            PaperOrderStatus::Filled | PaperOrderStatus::PartiallyFilled
        ));
        let positions = service.list_positions(Some(account_id)).await;
        let opened_qty = positions
            .iter()
            .find(|position| position.symbol == "BTCUSDT")
            .map(|position| position.qty.abs())
            .unwrap_or(0.0);
        assert!(opened_qty > 0.0);
        if account_id == "stop-acct" {
            stop_qty = opened_qty;
        } else {
            target_qty = opened_qty;
        }
    }

    let original_stop = service
        .submit_order(PaperOrderRequest {
            account_id: "stop-acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Stop,
            time_in_force: PaperTimeInForce::Gtc,
            qty: stop_qty,
            price: None,
            stop_price: Some(95.0),
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    let canceled_stop = service
        .cancel_order(&original_stop.id)
        .await
        .expect("original stop should cancel");
    assert_eq!(canceled_stop.status, PaperOrderStatus::Canceled);
    let moved_stop = service
        .submit_order(PaperOrderRequest {
            account_id: "stop-acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Stop,
            time_in_force: PaperTimeInForce::Gtc,
            qty: stop_qty,
            price: None,
            stop_price: Some(98.0),
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    let stop_update = service
        .process_tick_for_account(
            "stop-acct",
            "BTCUSDT",
            PaperMarketTick {
                time: 2,
                price: 96.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert_eq!(stop_update.fills.len(), 1);
    assert_eq!(stop_update.fills[0].order_id, moved_stop.id);
    let filled_stop = stop_update
        .orders
        .iter()
        .find(|order| order.id == moved_stop.id)
        .expect("moved stop should update");
    assert_eq!(filled_stop.status, PaperOrderStatus::Filled);
    assert_eq!(filled_stop.stop_price, Some(98.0));

    let original_target = service
        .submit_order(PaperOrderRequest {
            account_id: "target-acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: target_qty,
            price: Some(110.0),
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    let canceled_target = service
        .cancel_order(&original_target.id)
        .await
        .expect("original target should cancel");
    assert_eq!(canceled_target.status, PaperOrderStatus::Canceled);
    let moved_target = service
        .submit_order(PaperOrderRequest {
            account_id: "target-acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: target_qty,
            price: Some(112.0),
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    let before_target_update = service
        .process_tick_for_account(
            "target-acct",
            "BTCUSDT",
            PaperMarketTick {
                time: 2,
                price: 111.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert!(before_target_update.fills.is_empty());

    let target_update = service
        .process_tick_for_account(
            "target-acct",
            "BTCUSDT",
            PaperMarketTick {
                time: 3,
                price: 112.5,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert_eq!(target_update.fills.len(), 1);
    assert_eq!(target_update.fills[0].order_id, moved_target.id);
    let filled_target = target_update
        .orders
        .iter()
        .find(|order| order.id == moved_target.id)
        .expect("moved target should update");
    assert_eq!(filled_target.status, PaperOrderStatus::Filled);
    assert_eq!(target_update.fills[0].price, 112.5);
    assert_eq!(filled_target.avg_fill_price, Some(112.5));
}

#[tokio::test]
async fn account_scoped_tick_does_not_fill_other_accounts_orders() {
    let service = PaperTradeService::new();
    service.upsert_account("acct-a", "USDT", 100_000.0).await;
    service.upsert_account("acct-b", "USDT", 100_000.0).await;
    service
        .set_symbol_rules(
            "BTCUSDT",
            SymbolRules {
                mintick: Some(0.01),
                min_price: None,
                max_price: None,
                min_qty: Some(0.00001),
                max_qty: None,
                qty_step: Some(0.00001),
                min_notional: Some(5.0),
            },
        )
        .await;
    service.set_last_price("BTCUSDT", 50_000.0).await;

    let order_a = service
        .submit_order(PaperOrderRequest {
            account_id: "acct-a".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 0.1,
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    let order_b = service
        .submit_order(PaperOrderRequest {
            account_id: "acct-b".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 0.1,
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order_a.status, PaperOrderStatus::New);
    assert_eq!(order_b.status, PaperOrderStatus::New);

    let update = service
        .process_tick_for_account(
            "acct-a",
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 50_000.0,
                volume: f64::INFINITY,
            },
        )
        .await;

    assert_eq!(update.fills.len(), 1);
    assert_eq!(update.fills[0].account_id, "acct-a");
    assert!(update
        .orders
        .iter()
        .all(|order| order.account_id == "acct-a"));
    assert!(update
        .positions
        .iter()
        .all(|position| position.account_id == "acct-a"));
    assert!(update.accounts.iter().all(|account| account.id == "acct-a"));

    let updated_a = service
        .list_orders(Some("acct-a"))
        .await
        .into_iter()
        .find(|order| order.id == order_a.id)
        .expect("acct-a order should exist");
    let updated_b = service
        .list_orders(Some("acct-b"))
        .await
        .into_iter()
        .find(|order| order.id == order_b.id)
        .expect("acct-b order should exist");

    assert_eq!(updated_a.status, PaperOrderStatus::Filled);
    assert_eq!(updated_b.status, PaperOrderStatus::New);
    assert_eq!(updated_b.filled_qty, 0.0);
}

#[tokio::test]
async fn rejected_order_keeps_rejection_reason() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service
        .set_symbol_rules(
            "BTCUSDT",
            SymbolRules {
                mintick: Some(0.05),
                min_price: None,
                max_price: None,
                min_qty: Some(0.001),
                max_qty: None,
                qty_step: Some(0.001),
                min_notional: Some(5.0),
            },
        )
        .await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(100.03),
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    assert_eq!(order.status, PaperOrderStatus::Rejected);
    assert_eq!(
        order.rejection_reason.as_deref(),
        Some("invalid_price_tick")
    );

    let stored = service
        .list_orders(Some("acct"))
        .await
        .into_iter()
        .find(|candidate| candidate.id == order.id)
        .expect("rejected order should remain inspectable");
    assert_eq!(
        stored.rejection_reason.as_deref(),
        Some("invalid_price_tick")
    );
}

#[tokio::test]
async fn price_filter_rejects_prices_outside_exchange_bounds() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service
        .set_symbol_rules(
            "BTCUSDT",
            SymbolRules {
                mintick: Some(0.01),
                min_price: Some(10.0),
                max_price: Some(1_000.0),
                min_qty: Some(0.001),
                max_qty: Some(100.0),
                qty_step: Some(0.001),
                min_notional: Some(5.0),
            },
        )
        .await;

    let too_low = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(9.99),
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(too_low.status, PaperOrderStatus::Rejected);
    assert_eq!(
        too_low.rejection_reason.as_deref(),
        Some("invalid_price_tick")
    );

    let too_high = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(1_000.01),
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(too_high.status, PaperOrderStatus::Rejected);
    assert_eq!(
        too_high.rejection_reason.as_deref(),
        Some("invalid_price_tick")
    );
}

#[tokio::test]
async fn finite_liquidity_fills_orders_fifo() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let first = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    let second = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.0,
                volume: 1.5,
            },
        )
        .await;

    let first_fill = update
        .fills
        .iter()
        .find(|fill| fill.order_id == first.id)
        .expect("first order should fill first");
    let second_fill = update
        .fills
        .iter()
        .find(|fill| fill.order_id == second.id)
        .expect("second order should receive leftover liquidity");
    assert_eq!(first_fill.qty, 1.0);
    assert_eq!(second_fill.qty, 0.5);

    let first_order = update
        .orders
        .iter()
        .find(|order| order.id == first.id)
        .expect("first order should update");
    let second_order = update
        .orders
        .iter()
        .find(|order| order.id == second.id)
        .expect("second order should update");
    assert_eq!(first_order.status, PaperOrderStatus::Filled);
    assert_eq!(second_order.status, PaperOrderStatus::PartiallyFilled);
}

#[tokio::test]
async fn exact_step_multiples_do_not_create_dust_remainders() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service
        .set_symbol_rules(
            "BTCUSDT",
            SymbolRules {
                mintick: Some(0.01),
                min_price: None,
                max_price: None,
                min_qty: Some(0.00001),
                max_qty: None,
                qty_step: Some(0.00001),
                min_notional: Some(5.0),
            },
        )
        .await;
    service.set_last_price("BTCUSDT", 70_000.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 70_000.0,
                volume: f64::INFINITY,
            },
        )
        .await;

    let updated_order = update
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("order should be updated");
    assert_eq!(updated_order.status, PaperOrderStatus::Filled);
    assert_eq!(updated_order.filled_qty, 1.0);
}

#[tokio::test]
async fn marketable_limit_order_receives_price_improvement() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let buy = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(100.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let buy_update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 99.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert_eq!(buy_update.fills[0].order_id, buy.id);
    assert_eq!(buy_update.fills[0].price, 99.0);

    let sell = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(100.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let sell_update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 2,
                price: 101.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert_eq!(sell_update.fills[0].order_id, sell.id);
    assert_eq!(sell_update.fills[0].price, 101.0);
}

#[tokio::test]
async fn fok_order_cancels_instead_of_partially_filling_after_balance_change() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 1_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Fok,
            qty: 2.0,
            price: Some(100.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.status, PaperOrderStatus::New);

    service.upsert_account("acct", "USDT", 100.0).await;
    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.0,
                volume: f64::INFINITY,
            },
        )
        .await;

    assert!(update.fills.is_empty());
    let updated_order = update
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("FOK order should be updated");
    assert_eq!(updated_order.status, PaperOrderStatus::Canceled);
    assert_eq!(updated_order.filled_qty, 0.0);
}

#[tokio::test]
async fn market_order_cancels_when_no_liquidity_is_available() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.0,
                volume: 0.0,
            },
        )
        .await;

    assert!(update.fills.is_empty());
    let updated_order = update
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("market order should be updated");
    assert_eq!(updated_order.status, PaperOrderStatus::Canceled);
}

#[tokio::test]
async fn market_ioc_fills_available_liquidity_and_cancels_remainder() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Ioc,
            qty: 2.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.status, PaperOrderStatus::New);

    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.0,
                volume: 1.25,
            },
        )
        .await;

    assert_eq!(update.fills.len(), 1);
    assert_eq!(update.fills[0].qty, 1.25);
    let updated_order = update
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("IOC market order should update");
    assert_eq!(updated_order.status, PaperOrderStatus::Canceled);
    assert_eq!(updated_order.filled_qty, 1.25);
}

#[tokio::test]
async fn market_fok_cancels_when_full_liquidity_is_unavailable() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Fok,
            qty: 2.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.status, PaperOrderStatus::New);

    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.0,
                volume: 1.25,
            },
        )
        .await;

    assert!(update.fills.is_empty());
    let updated_order = update
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("FOK market order should update");
    assert_eq!(updated_order.status, PaperOrderStatus::Canceled);
    assert_eq!(updated_order.filled_qty, 0.0);
}

#[tokio::test]
async fn stop_market_bar_fill_is_not_better_than_stop() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let entry = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    let entry_update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert_eq!(entry_update.fills[0].order_id, entry.id);

    let stop = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Stop,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: Some(98.0),
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let update = service
        .process_bar(
            "BTCUSDT",
            PaperMarketBar {
                time: 2,
                open: 100.0,
                high: 101.0,
                low: 95.0,
                close: 99.0,
                volume: f64::INFINITY,
            },
        )
        .await;

    assert_eq!(update.fills[0].order_id, stop.id);
    assert_eq!(update.fills[0].price, 98.0);
}

#[tokio::test]
async fn taker_fill_includes_half_spread_and_market_impact() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        spread_bps: 2.0,
        market_impact_bps: 10.0,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 5.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.status, PaperOrderStatus::New);

    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.0,
                volume: 10.0,
            },
        )
        .await;

    assert_eq!(update.fills.len(), 1);
    assert_eq!(update.fills[0].order_id, order.id);
    assert_eq!(update.fills[0].qty, 5.0);
    assert!((update.fills[0].price - 100.06).abs() < 1e-9);
}

#[tokio::test]
async fn maker_fill_does_not_pay_spread_or_market_impact() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        spread_bps: 20.0,
        market_impact_bps: 50.0,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 101.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(100.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.status, PaperOrderStatus::New);
    assert_eq!(order.liquidity_role, PaperLiquidityRole::Maker);

    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 99.0,
                volume: 10.0,
            },
        )
        .await;

    assert_eq!(update.fills.len(), 1);
    assert_eq!(update.fills[0].order_id, order.id);
    assert_eq!(update.fills[0].price, 99.0);
}

#[tokio::test]
async fn volume_participation_caps_available_liquidity() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        volume_participation_rate: 0.25,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 10.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.status, PaperOrderStatus::New);

    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.0,
                volume: 8.0,
            },
        )
        .await;

    assert_eq!(update.fills.len(), 1);
    assert_eq!(update.fills[0].qty, 2.0);
    let updated_order = update
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("order should be updated");
    assert_eq!(updated_order.status, PaperOrderStatus::PartiallyFilled);
}

#[tokio::test]
async fn order_latency_delays_execution_until_market_time_reaches_activation() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        latency_ms: 1_000,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price_at("BTCUSDT", 100.0, 1_000).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.status, PaperOrderStatus::New);
    assert_eq!(order.activate_at, Some(2_000));

    let early_update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1_500,
                price: 100.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert!(early_update.fills.is_empty());
    assert!(early_update.orders.is_empty());

    let fill_update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 2_000,
                price: 100.0,
                volume: f64::INFINITY,
            },
        )
        .await;

    assert_eq!(fill_update.fills.len(), 1);
    assert_eq!(fill_update.fills[0].order_id, order.id);
    let updated_order = fill_update
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("order should fill after latency");
    assert_eq!(updated_order.status, PaperOrderStatus::Filled);
}

#[tokio::test]
async fn market_buy_uses_ask_depth_vwap_without_double_counting_synthetic_spread() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        spread_bps: 20.0,
        market_impact_bps: 0.0,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 2.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let update = service
        .process_tick_with_book(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.0,
                volume: 100.0,
            },
            Some(PaperMarketBook {
                bids: vec![PaperMarketDepthLevel {
                    price: 99.9,
                    qty: 10.0,
                }],
                asks: vec![
                    PaperMarketDepthLevel {
                        price: 100.1,
                        qty: 1.0,
                    },
                    PaperMarketDepthLevel {
                        price: 100.2,
                        qty: 1.0,
                    },
                ],
            }),
        )
        .await;

    assert_eq!(update.fills.len(), 1);
    assert_eq!(update.fills[0].order_id, order.id);
    assert_eq!(update.fills[0].qty, 2.0);
    assert!((update.fills[0].price - 100.15).abs() < 1e-9);
}

#[tokio::test]
async fn market_sell_uses_bid_depth_vwap() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        spread_bps: 20.0,
        market_impact_bps: 0.0,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 3.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let update = service
        .process_tick_with_book(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.0,
                volume: 100.0,
            },
            Some(PaperMarketBook {
                bids: vec![
                    PaperMarketDepthLevel {
                        price: 99.9,
                        qty: 1.0,
                    },
                    PaperMarketDepthLevel {
                        price: 99.8,
                        qty: 2.0,
                    },
                ],
                asks: vec![PaperMarketDepthLevel {
                    price: 100.1,
                    qty: 10.0,
                }],
            }),
        )
        .await;

    assert_eq!(update.fills.len(), 1);
    assert_eq!(update.fills[0].order_id, order.id);
    assert_eq!(update.fills[0].qty, 3.0);
    assert!((update.fills[0].price - 99.83333333333333).abs() < 1e-9);
}

#[tokio::test]
async fn book_aware_limit_buy_waits_when_best_ask_is_above_limit() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(100.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let update = service
        .process_tick_with_book(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 99.0,
                volume: 100.0,
            },
            Some(PaperMarketBook {
                bids: vec![PaperMarketDepthLevel {
                    price: 99.0,
                    qty: 10.0,
                }],
                asks: vec![PaperMarketDepthLevel {
                    price: 101.0,
                    qty: 10.0,
                }],
            }),
        )
        .await;

    assert!(update.fills.is_empty());
    assert!(update.orders.is_empty());
    let stored = service
        .list_orders(Some("acct"))
        .await
        .into_iter()
        .find(|candidate| candidate.id == order.id)
        .expect("order should remain open");
    assert_eq!(stored.status, PaperOrderStatus::New);
    assert_eq!(stored.filled_qty, 0.0);
}

#[tokio::test]
async fn post_only_limit_rejects_when_it_would_take_liquidity() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service
        .process_tick_with_book(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.5,
                volume: 0.0,
            },
            Some(PaperMarketBook {
                bids: vec![PaperMarketDepthLevel {
                    price: 100.0,
                    qty: 10.0,
                }],
                asks: vec![PaperMarketDepthLevel {
                    price: 100.5,
                    qty: 10.0,
                }],
            }),
        )
        .await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(101.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: true,
            reduce_only: false,
        })
        .await;

    assert_eq!(order.status, PaperOrderStatus::Rejected);
    assert_eq!(
        order.rejection_reason.as_deref(),
        Some("post_only_would_cross")
    );
}

#[tokio::test]
async fn replace_order_preserves_post_only_flag() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 101.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(100.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: true,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.status, PaperOrderStatus::New);
    assert!(order.post_only);

    let result = service
        .replace_order(
            &order.id,
            PaperOrderReplaceRequest {
                price: Some(99.0),
                stop_price: None,
            },
        )
        .await
        .expect("replace should succeed");
    assert!(result.replacement_order.post_only);
    assert_eq!(result.replacement_order.price, Some(99.0));
}

#[tokio::test]
async fn passive_queue_model_waits_for_visible_queue_before_maker_fill() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        passive_queue_model: true,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service
        .process_tick_with_book(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.5,
                volume: 0.0,
            },
            Some(PaperMarketBook {
                bids: vec![PaperMarketDepthLevel {
                    price: 100.0,
                    qty: 5.0,
                }],
                asks: vec![PaperMarketDepthLevel {
                    price: 101.0,
                    qty: 10.0,
                }],
            }),
        )
        .await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 2.0,
            price: Some(100.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.liquidity_role, PaperLiquidityRole::Maker);
    assert_eq!(order.queue_price, Some(100.0));
    assert_eq!(order.queue_ahead_qty, Some(5.0));

    let queue_update = service
        .process_tick_with_book(
            "BTCUSDT",
            PaperMarketTick {
                time: 2,
                price: 100.0,
                volume: 2.0,
            },
            Some(PaperMarketBook {
                bids: vec![PaperMarketDepthLevel {
                    price: 100.0,
                    qty: 3.0,
                }],
                asks: vec![PaperMarketDepthLevel {
                    price: 101.0,
                    qty: 10.0,
                }],
            }),
        )
        .await;
    assert!(queue_update.fills.is_empty());
    let queued_order = queue_update
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("queue-only update should include order");
    assert_eq!(queued_order.queue_ahead_qty, Some(3.0));
    assert_eq!(queued_order.filled_qty, 0.0);

    let fill_update = service
        .process_tick_with_book(
            "BTCUSDT",
            PaperMarketTick {
                time: 3,
                price: 100.0,
                volume: 4.0,
            },
            Some(PaperMarketBook {
                bids: Vec::new(),
                asks: vec![PaperMarketDepthLevel {
                    price: 101.0,
                    qty: 10.0,
                }],
            }),
        )
        .await;
    assert_eq!(fill_update.fills.len(), 1);
    assert_eq!(fill_update.fills[0].order_id, order.id);
    assert_eq!(fill_update.fills[0].qty, 1.0);
    assert_eq!(fill_update.fills[0].price, 100.0);
    let partially_filled = fill_update
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("partial fill should update order");
    assert_eq!(partially_filled.status, PaperOrderStatus::PartiallyFilled);
    assert_eq!(partially_filled.queue_ahead_qty, Some(0.0));
}

#[tokio::test]
async fn passive_queue_model_resets_queue_when_order_is_replaced() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        passive_queue_model: true,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service
        .process_tick_with_book(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.5,
                volume: 0.0,
            },
            Some(PaperMarketBook {
                bids: vec![
                    PaperMarketDepthLevel {
                        price: 100.0,
                        qty: 5.0,
                    },
                    PaperMarketDepthLevel {
                        price: 99.0,
                        qty: 2.0,
                    },
                ],
                asks: vec![PaperMarketDepthLevel {
                    price: 101.0,
                    qty: 10.0,
                }],
            }),
        )
        .await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 2.0,
            price: Some(100.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.queue_ahead_qty, Some(5.0));

    let replaced = service
        .replace_order(
            &order.id,
            PaperOrderReplaceRequest {
                price: Some(99.0),
                stop_price: None,
            },
        )
        .await
        .expect("replace should succeed");
    assert_eq!(replaced.replacement_order.price, Some(99.0));
    assert_eq!(replaced.replacement_order.queue_price, Some(99.0));
    assert_eq!(replaced.replacement_order.queue_ahead_qty, Some(2.0));

    let queue_update = service
        .process_tick_with_book(
            "BTCUSDT",
            PaperMarketTick {
                time: 2,
                price: 99.0,
                volume: 1.0,
            },
            Some(PaperMarketBook {
                bids: vec![PaperMarketDepthLevel {
                    price: 99.0,
                    qty: 1.0,
                }],
                asks: vec![PaperMarketDepthLevel {
                    price: 101.0,
                    qty: 10.0,
                }],
            }),
        )
        .await;
    assert!(queue_update.fills.is_empty());
    let replacement = queue_update
        .orders
        .iter()
        .find(|candidate| candidate.id == replaced.replacement_order.id)
        .expect("replacement queue should update");
    assert_eq!(replacement.queue_ahead_qty, Some(1.0));
}

#[tokio::test]
async fn book_depth_participation_caps_displayed_liquidity() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        volume_participation_rate: 0.5,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 4.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let update = service
        .process_tick_with_book(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.0,
                volume: 100.0,
            },
            Some(PaperMarketBook {
                bids: Vec::new(),
                asks: vec![PaperMarketDepthLevel {
                    price: 100.1,
                    qty: 4.0,
                }],
            }),
        )
        .await;

    assert_eq!(update.fills.len(), 1);
    assert_eq!(update.fills[0].order_id, order.id);
    assert_eq!(update.fills[0].qty, 2.0);
    let updated_order = update
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("order should be updated");
    assert_eq!(updated_order.status, PaperOrderStatus::PartiallyFilled);
}

#[tokio::test]
async fn submit_order_records_exchange_like_open_lifecycle_events() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(99.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    assert_eq!(order.status, PaperOrderStatus::New);
    assert_eq!(order.lifecycle, PaperOrderLifecycle::Open);
    let events = service.list_order_events(Some("acct")).await;
    let kinds = events.iter().map(|event| event.kind).collect::<Vec<_>>();
    assert_eq!(
        kinds,
        vec![
            PaperOrderEventKind::Submitted,
            PaperOrderEventKind::Accepted,
            PaperOrderEventKind::Opened,
        ]
    );
}

#[tokio::test]
async fn latency_order_stays_submitted_until_activation_then_emits_ack_events() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        latency_ms: 1_000,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price_at("BTCUSDT", 100.0, 1_000).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.lifecycle, PaperOrderLifecycle::Submitted);

    let initial_events = service.list_order_events(Some("acct")).await;
    assert_eq!(initial_events.len(), 1);
    assert_eq!(initial_events[0].kind, PaperOrderEventKind::Submitted);

    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 2_000,
                price: 100.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    let event_kinds = update
        .events
        .iter()
        .map(|event| event.kind)
        .collect::<Vec<_>>();
    assert_eq!(
        event_kinds,
        vec![
            PaperOrderEventKind::Accepted,
            PaperOrderEventKind::Opened,
            PaperOrderEventKind::Filled,
        ]
    );
}

#[tokio::test]
async fn cancel_order_records_canceled_lifecycle_event() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(99.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let canceled = service
        .cancel_order(&order.id)
        .await
        .expect("order should cancel");
    assert_eq!(canceled.status, PaperOrderStatus::Canceled);
    assert_eq!(canceled.lifecycle, PaperOrderLifecycle::Canceled);
    let events = service.list_order_events(Some("acct")).await;
    assert_eq!(
        events.last().map(|event| event.kind),
        Some(PaperOrderEventKind::Canceled)
    );
}

#[tokio::test]
async fn delayed_cancel_ack_cancels_order_on_market_time() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        command_latency_ms: 1_000,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price_at("BTCUSDT", 100.0, 1_000).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(90.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let cancel_pending = service
        .cancel_order(&order.id)
        .await
        .expect("cancel request should be accepted");
    assert_eq!(cancel_pending.status, PaperOrderStatus::New);
    assert_eq!(cancel_pending.cancel_requested_at, Some(1_000));
    assert_eq!(cancel_pending.cancel_effective_at, Some(2_000));

    let early = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1_500,
                price: 100.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert!(early.fills.is_empty());
    assert!(early
        .orders
        .iter()
        .all(|candidate| candidate.status != PaperOrderStatus::Canceled));

    let canceled = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 2_000,
                price: 100.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    let order_update = canceled
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("cancel ack should update the order");
    assert_eq!(order_update.status, PaperOrderStatus::Canceled);
    assert_eq!(order_update.cancel_requested_at, None);
    assert_eq!(order_update.cancel_effective_at, None);
    assert_eq!(
        canceled.events.last().map(|event| event.kind),
        Some(PaperOrderEventKind::Canceled)
    );
}

#[tokio::test]
async fn delayed_cancel_can_lose_race_to_fill_before_ack() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        command_latency_ms: 1_000,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price_at("BTCUSDT", 100.0, 1_000).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    service
        .cancel_order(&order.id)
        .await
        .expect("cancel request should be accepted");

    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1_500,
                price: 100.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert_eq!(update.fills.len(), 1);
    let filled = update
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("fill should update the order");
    assert_eq!(filled.status, PaperOrderStatus::Filled);
    assert_eq!(filled.cancel_requested_at, None);
    assert_eq!(filled.cancel_effective_at, None);
    let event_kinds = update
        .events
        .iter()
        .map(|event| event.kind)
        .collect::<Vec<_>>();
    assert_eq!(
        event_kinds,
        vec![
            PaperOrderEventKind::Filled,
            PaperOrderEventKind::CancelRejected,
        ]
    );
}

#[tokio::test]
async fn delayed_replace_ack_amends_order_on_market_time() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        command_latency_ms: 1_000,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price_at("BTCUSDT", 100.0, 1_000).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(90.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let pending = service
        .replace_order(
            &order.id,
            PaperOrderReplaceRequest {
                price: Some(95.0),
                stop_price: None,
            },
        )
        .await
        .expect("replace request should be accepted");
    let pending_order = pending
        .pending_order
        .expect("delayed replace should return pending order");
    assert_eq!(pending_order.price, Some(90.0));
    assert_eq!(pending_order.replace_price, Some(95.0));
    assert_eq!(pending_order.replace_requested_at, Some(1_000));
    assert_eq!(pending_order.replace_effective_at, Some(2_000));
    assert_eq!(
        pending.events[0].kind,
        PaperOrderEventKind::ReplaceRequested
    );

    let early = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1_500,
                price: 100.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert!(early.fills.is_empty());
    assert!(early.events.is_empty());

    let ack = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 2_000,
                price: 100.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    let replaced = ack
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("replace ack should update the order");
    assert_eq!(replaced.status, PaperOrderStatus::New);
    assert_eq!(replaced.price, Some(95.0));
    assert_eq!(replaced.replace_requested_at, None);
    assert_eq!(replaced.replace_effective_at, None);
    assert_eq!(
        ack.events.last().map(|event| event.kind),
        Some(PaperOrderEventKind::Replaced)
    );
}

#[tokio::test]
async fn delayed_replace_can_lose_race_to_fill_before_ack() {
    let service = PaperTradeService::with_config(PaperTradeConfig {
        command_latency_ms: 1_000,
        ..PaperTradeConfig::default()
    });
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price_at("BTCUSDT", 101.0, 1_000).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(100.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    service
        .replace_order(
            &order.id,
            PaperOrderReplaceRequest {
                price: Some(90.0),
                stop_price: None,
            },
        )
        .await
        .expect("replace request should be accepted");

    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1_500,
                price: 99.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert_eq!(update.fills.len(), 1);
    let filled = update
        .orders
        .iter()
        .find(|candidate| candidate.id == order.id)
        .expect("fill should update the order");
    assert_eq!(filled.status, PaperOrderStatus::Filled);
    assert_eq!(filled.replace_requested_at, None);
    assert_eq!(filled.replace_effective_at, None);
    let event_kinds = update
        .events
        .iter()
        .map(|event| event.kind)
        .collect::<Vec<_>>();
    assert_eq!(
        event_kinds,
        vec![
            PaperOrderEventKind::Filled,
            PaperOrderEventKind::ReplaceRejected,
        ]
    );
}

#[tokio::test]
async fn replace_order_records_cancel_new_linked_lifecycle_events() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(99.0),
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    let replaced = service
        .replace_order(
            &order.id,
            PaperOrderReplaceRequest {
                price: Some(98.0),
                stop_price: None,
            },
        )
        .await
        .expect("limit order should be replaceable");

    assert_eq!(replaced.canceled_order.status, PaperOrderStatus::Canceled);
    assert_eq!(replaced.replacement_order.status, PaperOrderStatus::New);
    assert_eq!(replaced.replacement_order.price, Some(98.0));
    let event_kinds = replaced
        .events
        .iter()
        .map(|event| event.kind)
        .collect::<Vec<_>>();
    assert_eq!(
        event_kinds,
        vec![
            PaperOrderEventKind::ReplaceRequested,
            PaperOrderEventKind::Canceled,
            PaperOrderEventKind::Submitted,
            PaperOrderEventKind::Accepted,
            PaperOrderEventKind::Opened,
            PaperOrderEventKind::Replaced,
        ]
    );
    let replaced_event = replaced
        .events
        .last()
        .expect("replace link event should exist");
    assert_eq!(
        replaced_event.previous_order_id.as_deref(),
        Some(order.id.as_str())
    );
    assert_eq!(
        replaced_event.replacement_order_id.as_deref(),
        Some(replaced.replacement_order.id.as_str())
    );
}

#[tokio::test]
async fn market_stream_delta_reconstructs_book_for_paper_fills() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;

    service
        .apply_market_stream_event(PaperMarketStreamEvent {
            symbol: "BTCUSDT".to_string(),
            sequence: 1,
            previous_sequence: None,
            timestamp: 1,
            kind: PaperMarketStreamKind::Snapshot,
            price: Some(100.5),
            volume: Some(0.0),
            high: None,
            low: None,
            close: None,
            book: Some(PaperMarketBook {
                bids: vec![PaperMarketDepthLevel {
                    price: 100.0,
                    qty: 10.0,
                }],
                asks: vec![PaperMarketDepthLevel {
                    price: 101.0,
                    qty: 1.0,
                }],
            }),
        })
        .await;

    service
        .apply_market_stream_event(PaperMarketStreamEvent {
            symbol: "BTCUSDT".to_string(),
            sequence: 2,
            previous_sequence: Some(1),
            timestamp: 2,
            kind: PaperMarketStreamKind::Delta,
            price: Some(100.5),
            volume: Some(0.0),
            high: None,
            low: None,
            close: None,
            book: Some(PaperMarketBook {
                bids: Vec::new(),
                asks: vec![
                    PaperMarketDepthLevel {
                        price: 101.0,
                        qty: 0.0,
                    },
                    PaperMarketDepthLevel {
                        price: 100.5,
                        qty: 2.0,
                    },
                ],
            }),
        })
        .await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.status, PaperOrderStatus::New);

    let update = service
        .apply_market_stream_event(PaperMarketStreamEvent {
            symbol: "BTCUSDT".to_string(),
            sequence: 3,
            previous_sequence: Some(2),
            timestamp: 3,
            kind: PaperMarketStreamKind::Trade,
            price: Some(100.5),
            volume: Some(100.0),
            high: None,
            low: None,
            close: None,
            book: None,
        })
        .await;

    assert!(update.market_gaps.is_empty());
    assert_eq!(update.fills.len(), 1);
    assert_eq!(update.fills[0].order_id, order.id);
    assert_eq!(update.fills[0].price, 100.5);
    assert_eq!(
        service
            .list_market_stream_events(Some("BTCUSDT"))
            .await
            .len(),
        3
    );
}

#[tokio::test]
async fn market_stream_gap_invalidates_stale_book_for_fill_pricing() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;

    service
        .apply_market_stream_event(PaperMarketStreamEvent {
            symbol: "BTCUSDT".to_string(),
            sequence: 1,
            previous_sequence: None,
            timestamp: 1,
            kind: PaperMarketStreamKind::Snapshot,
            price: Some(90.0),
            volume: Some(0.0),
            high: None,
            low: None,
            close: None,
            book: Some(PaperMarketBook {
                bids: vec![PaperMarketDepthLevel {
                    price: 89.5,
                    qty: 10.0,
                }],
                asks: vec![PaperMarketDepthLevel {
                    price: 90.0,
                    qty: 10.0,
                }],
            }),
        })
        .await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: None,
            fee_bps: Some(0.0),
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(order.status, PaperOrderStatus::New);

    let update = service
        .apply_market_stream_event(PaperMarketStreamEvent {
            symbol: "BTCUSDT".to_string(),
            sequence: 3,
            previous_sequence: Some(1),
            timestamp: 3,
            kind: PaperMarketStreamKind::Trade,
            price: Some(100.0),
            volume: Some(100.0),
            high: None,
            low: None,
            close: None,
            book: None,
        })
        .await;

    assert_eq!(update.market_gaps.len(), 1);
    assert_eq!(update.market_gaps[0].reason, "sequence_gap");
    assert_eq!(update.market_gaps[0].expected_sequence, 2);
    assert_eq!(update.market_gaps[0].actual_sequence, 3);
    assert_eq!(update.fills.len(), 1);
    assert_eq!(update.fills[0].order_id, order.id);
    assert_eq!(update.fills[0].price, 100.0);
}

#[tokio::test]
async fn market_stream_delta_without_book_is_reported_as_gap() {
    let service = PaperTradeService::new();
    service
        .apply_market_stream_event(PaperMarketStreamEvent {
            symbol: "BTCUSDT".to_string(),
            sequence: 1,
            previous_sequence: None,
            timestamp: 1,
            kind: PaperMarketStreamKind::Snapshot,
            price: Some(100.0),
            volume: Some(0.0),
            high: None,
            low: None,
            close: None,
            book: Some(PaperMarketBook {
                bids: vec![PaperMarketDepthLevel {
                    price: 99.5,
                    qty: 10.0,
                }],
                asks: vec![PaperMarketDepthLevel {
                    price: 100.5,
                    qty: 10.0,
                }],
            }),
        })
        .await;

    let update = service
        .apply_market_stream_event(PaperMarketStreamEvent {
            symbol: "BTCUSDT".to_string(),
            sequence: 2,
            previous_sequence: Some(1),
            timestamp: 2,
            kind: PaperMarketStreamKind::Delta,
            price: Some(100.0),
            volume: Some(0.0),
            high: None,
            low: None,
            close: None,
            book: None,
        })
        .await;

    assert_eq!(update.market_gaps.len(), 1);
    assert_eq!(update.market_gaps[0].reason, "delta_without_book");
    assert_eq!(
        service.list_market_replay_gaps(Some("BTCUSDT")).await.len(),
        1
    );
}

#[tokio::test]
async fn replay_market_stream_returns_updates_and_gap_report() {
    let service = PaperTradeService::new();
    let report = service
        .replay_market_stream(vec![
            PaperMarketStreamEvent {
                symbol: "ETHUSDT".to_string(),
                sequence: 10,
                previous_sequence: None,
                timestamp: 10,
                kind: PaperMarketStreamKind::Snapshot,
                price: Some(2_000.0),
                volume: Some(0.0),
                high: None,
                low: None,
                close: None,
                book: Some(PaperMarketBook {
                    bids: vec![PaperMarketDepthLevel {
                        price: 1_999.5,
                        qty: 5.0,
                    }],
                    asks: vec![PaperMarketDepthLevel {
                        price: 2_000.5,
                        qty: 5.0,
                    }],
                }),
            },
            PaperMarketStreamEvent {
                symbol: "ETHUSDT".to_string(),
                sequence: 11,
                previous_sequence: Some(10),
                timestamp: 11,
                kind: PaperMarketStreamKind::Bar,
                price: None,
                volume: Some(12.0),
                high: Some(2_010.0),
                low: Some(1_990.0),
                close: Some(2_005.0),
                book: None,
            },
        ])
        .await;

    assert_eq!(report.updates.len(), 2);
    assert!(report.gaps.is_empty());
    assert_eq!(report.last_sequence, Some(11));
    let snapshot = service.snapshot().await;
    assert_eq!(snapshot.market_events.len(), 2);
    assert!(snapshot.market_gaps.is_empty());
}

#[tokio::test]
async fn spot_account_rejects_opening_short_even_when_shorting_is_globally_enabled() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 1_000.0).await;
    service
        .set_account_mode(
            "acct",
            PaperAccountMode::Spot,
            PaperMarginMode::Cross,
            1.0,
            0.005,
        )
        .await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let order = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;

    assert_eq!(order.status, PaperOrderStatus::Rejected);
    assert_eq!(
        order.rejection_reason.as_deref(),
        Some("insufficient_position")
    );
}

#[tokio::test]
async fn symbol_execution_rules_reject_unsupported_types_precision_and_post_only() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 10_000.0).await;
    service.set_last_price("BTCUSDT", 100.0).await;
    service
        .set_symbol_execution_rules(
            "BTCUSDT",
            SymbolExecutionRules {
                price_precision: Some(2),
                qty_precision: Some(3),
                supported_order_types: Some(vec![PaperOrderType::Limit]),
                post_only: Some(false),
                reduce_only: Some(true),
                max_leverage: Some(5.0),
            },
        )
        .await;

    let market = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(market.status, PaperOrderStatus::Rejected);
    assert_eq!(
        market.rejection_reason.as_deref(),
        Some("unsupported_order_type")
    );

    let invalid_precision = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(100.123),
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(invalid_precision.status, PaperOrderStatus::Rejected);
    assert_eq!(
        invalid_precision.rejection_reason.as_deref(),
        Some("invalid_price")
    );

    let post_only = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(90.0),
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: true,
            reduce_only: false,
        })
        .await;
    assert_eq!(post_only.status, PaperOrderStatus::Rejected);
    assert_eq!(
        post_only.rejection_reason.as_deref(),
        Some("post_only_unsupported")
    );
}

#[tokio::test]
async fn reduce_only_buy_closing_short_does_not_require_free_balance() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 1_000.0).await;
    service
        .set_account_mode(
            "acct",
            PaperAccountMode::Futures,
            PaperMarginMode::Cross,
            10.0,
            0.005,
        )
        .await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let short = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 2.0,
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(short.status, PaperOrderStatus::New);
    service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert_eq!(service.list_positions(Some("acct")).await[0].qty, -2.0);

    service.upsert_account("acct", "USDT", 0.0).await;
    let close = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 2.0,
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

    assert_eq!(close.status, PaperOrderStatus::New);
    assert_eq!(close.rejection_reason, None);
}

#[tokio::test]
async fn futures_reduce_only_funding_margin_and_liquidation_follow_account_mode() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 1_000.0).await;
    service
        .set_account_mode(
            "acct",
            PaperAccountMode::Futures,
            PaperMarginMode::Cross,
            10.0,
            0.005,
        )
        .await;
    service.set_last_price("BTCUSDT", 100.0).await;

    let short = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 2.0,
            price: None,
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: false,
        })
        .await;
    assert_eq!(short.status, PaperOrderStatus::New);

    service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 1,
                price: 100.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    let position = service.list_positions(Some("acct")).await.remove(0);
    assert_eq!(position.mode, PaperAccountMode::Futures);
    assert_eq!(position.qty, -2.0);
    assert!((position.initial_margin - 20.0).abs() < 1e-9);
    assert!(position.liquidation_price.is_some());

    let rejected_reduce_only = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Sell,
            order_type: PaperOrderType::Market,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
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
    assert_eq!(rejected_reduce_only.status, PaperOrderStatus::Rejected);
    assert_eq!(
        rejected_reduce_only.rejection_reason.as_deref(),
        Some("reduce_only_would_increase")
    );

    let resting_reduce_only = service
        .submit_order(PaperOrderRequest {
            account_id: "acct".to_string(),
            symbol: "BTCUSDT".to_string(),
            side: PaperSide::Buy,
            order_type: PaperOrderType::Limit,
            time_in_force: PaperTimeInForce::Gtc,
            qty: 1.0,
            price: Some(90.0),
            stop_price: None,
            fee_bps: None,
            maker_fee_bps: None,
            taker_fee_bps: None,
            slippage_bps: None,
            post_only: false,
            reduce_only: true,
        })
        .await;
    assert_eq!(resting_reduce_only.status, PaperOrderStatus::New);

    let before_funding = service.get_account("acct").await.unwrap().balance;
    let accounts = service
        .apply_funding_rate_bps(Some("acct"), "BTCUSDT", 10.0, 2)
        .await;
    assert_eq!(accounts.len(), 1);
    assert!(accounts[0].balance > before_funding);
    assert!(service.list_positions(Some("acct")).await[0].funding_paid < 0.0);

    let update = service
        .process_tick(
            "BTCUSDT",
            PaperMarketTick {
                time: 3,
                price: 110.0,
                volume: f64::INFINITY,
            },
        )
        .await;
    assert!(update
        .fills
        .iter()
        .any(|fill| fill.order_id.starts_with("liquidation-")));
    assert!(update
        .orders
        .iter()
        .any(|order| order.id == resting_reduce_only.id
            && order.status == PaperOrderStatus::Canceled));
    let liquidated_position = service.list_positions(Some("acct")).await.remove(0);
    assert_eq!(liquidated_position.qty, 0.0);
    assert_eq!(liquidated_position.initial_margin, 0.0);
    assert!(liquidated_position.liquidation_price.is_none());
}
