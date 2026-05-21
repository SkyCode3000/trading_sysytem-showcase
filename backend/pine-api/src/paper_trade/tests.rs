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
