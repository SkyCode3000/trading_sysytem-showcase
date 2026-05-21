use super::*;

#[tokio::test]
async fn market_buy_is_clamped_to_affordable_qty_and_fills_cleanly() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    service
        .set_symbol_rules(
            "BTCUSDT",
            SymbolRules {
                mintick: Some(0.01),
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
    assert!(matches!(
        updated_order.status,
        PaperOrderStatus::Filled | PaperOrderStatus::PartiallyFilled
    ));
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
    assert_eq!(filled_target.price, Some(112.0));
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
