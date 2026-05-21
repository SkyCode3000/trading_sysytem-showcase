use super::*;
use crate::paper_trade::{
    PaperMarketDepthLevel, PaperMarketStreamEvent, PaperMarketTick, PaperOrderRequest,
    PaperOrderStatus, PaperOrderType, PaperSide, PaperTimeInForce, PaperTradeService,
};

fn market_order(account_id: &str) -> PaperOrderRequest {
    PaperOrderRequest {
        account_id: account_id.to_string(),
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
    }
}

#[tokio::test]
async fn paper_adapter_emits_normalized_events_for_order_and_fill() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    let adapter = PaperExchangeAdapter::new(service);
    adapter
        .set_last_price_at("BTCUSDT", 100.0, 1)
        .await
        .expect("price should update");

    let order = adapter
        .submit_order(market_order("acct"))
        .await
        .expect("order should submit");
    assert_eq!(order.venue, ExchangeVenue::Paper);
    assert_eq!(order.order.status, PaperOrderStatus::New);
    assert!(order
        .events
        .iter()
        .any(|event| matches!(event, ExchangeAdapterEvent::Order(_))));

    let update = adapter
        .process_tick_for_account(
            "acct",
            "BTCUSDT",
            PaperMarketTick {
                time: 2,
                price: 100.0,
                volume: f64::INFINITY,
            },
        )
        .await
        .expect("tick should process");
    assert_eq!(update.venue, ExchangeVenue::Paper);
    assert!(update
        .events
        .iter()
        .any(|event| matches!(event, ExchangeAdapterEvent::Fill(_))));
}

#[tokio::test]
async fn testnet_adapter_uses_same_workflow_contract_as_paper() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    let adapter = PaperExchangeAdapter::for_venue(service, ExchangeVenue::Testnet)
        .expect("testnet adapter should be available through normalized boundary");
    assert_eq!(adapter.venue(), ExchangeVenue::Testnet);
    assert!(adapter.capabilities().submit_order);

    adapter
        .set_last_price_at("BTCUSDT", 100.0, 1)
        .await
        .expect("price should update");
    let order = adapter
        .submit_order(market_order("acct"))
        .await
        .expect("order should submit");
    assert_eq!(order.venue, ExchangeVenue::Testnet);
}

#[tokio::test]
async fn reconciliation_snapshot_restores_paper_adapter_state() {
    let service = PaperTradeService::new();
    service.upsert_account("acct", "USDT", 100_000.0).await;
    let source = PaperExchangeAdapter::new(service);
    source
        .set_last_price_at("BTCUSDT", 100.0, 1)
        .await
        .expect("price should update");
    let order = source
        .submit_order(market_order("acct"))
        .await
        .expect("order should submit");
    source
        .process_market_stream_event_for_account(
            "acct",
            PaperMarketStreamEvent {
                symbol: "BTCUSDT".to_string(),
                sequence: 1,
                previous_sequence: None,
                timestamp: 2,
                kind: crate::paper_trade::PaperMarketStreamKind::Snapshot,
                price: Some(100.0),
                volume: Some(10.0),
                high: None,
                low: None,
                close: None,
                book: Some(crate::paper_trade::PaperMarketBook {
                    bids: vec![PaperMarketDepthLevel {
                        price: 99.5,
                        qty: 10.0,
                    }],
                    asks: vec![PaperMarketDepthLevel {
                        price: 100.0,
                        qty: 10.0,
                    }],
                }),
            },
        )
        .await
        .expect("market stream should process");

    let snapshot = source
        .reconcile(Some("acct"))
        .await
        .expect("snapshot should reconcile");
    assert_eq!(snapshot.orders.len(), 1);
    assert_eq!(snapshot.market_events.len(), 1);

    let target = PaperExchangeAdapter::new(PaperTradeService::new());
    let restored = target
        .restore_reconciliation_snapshot(snapshot)
        .await
        .expect("snapshot should restore");
    assert_eq!(restored.orders.len(), 1);
    assert_eq!(restored.orders[0].id, order.order.id);
    assert_eq!(restored.market_events.len(), 1);
}

#[test]
fn live_adapter_requires_explicit_credentialed_implementation() {
    let err = match PaperExchangeAdapter::for_venue(PaperTradeService::new(), ExchangeVenue::Live) {
        Ok(_) => panic!("paper adapter must not silently masquerade as live"),
        Err(err) => err,
    };
    assert_eq!(err.code, "live_adapter_unavailable");
}
