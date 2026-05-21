use crate::paper_trade::{
    PaperAccount, PaperFill, PaperMarketStreamEvent, PaperMarketTick, PaperOrder,
    PaperOrderReplaceRequest, PaperOrderRequest, PaperPosition, PaperTradeService, SymbolRules,
};

use super::types::*;

#[derive(Clone)]
pub struct PaperExchangeAdapter {
    service: PaperTradeService,
    venue: ExchangeVenue,
}

impl PaperExchangeAdapter {
    pub fn new(service: PaperTradeService) -> Self {
        Self {
            service,
            venue: ExchangeVenue::Paper,
        }
    }

    pub fn for_venue(
        service: PaperTradeService,
        venue: ExchangeVenue,
    ) -> Result<Self, ExchangeAdapterError> {
        if venue == ExchangeVenue::Live {
            return Err(ExchangeAdapterError::new(
                venue,
                "live_adapter_unavailable",
                "A credentialed live exchange adapter is not configured.",
            ));
        }
        Ok(Self { service, venue })
    }

    async fn order_events(&self, account_id: &str, order_id: &str) -> Vec<ExchangeAdapterEvent> {
        self.service
            .list_order_events(Some(account_id))
            .await
            .into_iter()
            .filter(|event| event.order_id == order_id)
            .map(ExchangeAdapterEvent::Order)
            .collect()
    }
}

impl ExchangeAdapter for PaperExchangeAdapter {
    fn venue(&self) -> ExchangeVenue {
        self.venue
    }

    fn capabilities(&self) -> ExchangeAdapterCapabilities {
        ExchangeAdapterCapabilities {
            submit_order: true,
            cancel_order: true,
            amend_order: true,
            balances: true,
            positions: true,
            orders: true,
            fills: true,
            market_data: true,
            reconciliation: true,
            external_venue: self.venue != ExchangeVenue::Paper,
        }
    }

    fn ensure_account<'a>(
        &'a self,
        account_id: &'a str,
        currency: &'a str,
    ) -> ExchangeAdapterFuture<'a, PaperAccount> {
        Box::pin(async move { Ok(self.service.ensure_account(account_id, currency).await) })
    }

    fn set_symbol_rules<'a>(
        &'a self,
        symbol: &'a str,
        rules: SymbolRules,
    ) -> ExchangeAdapterFuture<'a, SymbolRules> {
        Box::pin(async move { Ok(self.service.set_symbol_rules(symbol, rules).await) })
    }

    fn set_last_price_at<'a>(
        &'a self,
        symbol: &'a str,
        price: f64,
        market_time: i64,
    ) -> ExchangeAdapterFuture<'a, ()> {
        Box::pin(async move {
            self.service
                .set_last_price_at(symbol, price, market_time)
                .await;
            Ok(())
        })
    }

    fn clamp_market_order_qty<'a>(
        &'a self,
        account_id: &'a str,
        symbol: &'a str,
        side: crate::paper_trade::PaperSide,
        qty: f64,
    ) -> ExchangeAdapterFuture<'a, f64> {
        Box::pin(async move {
            Ok(self
                .service
                .clamp_market_order_qty(account_id, symbol, side, qty)
                .await)
        })
    }

    fn clamp_order_qty_at_price<'a>(
        &'a self,
        account_id: &'a str,
        symbol: &'a str,
        side: crate::paper_trade::PaperSide,
        qty: f64,
        price: f64,
    ) -> ExchangeAdapterFuture<'a, f64> {
        Box::pin(async move {
            Ok(self
                .service
                .clamp_order_qty_at_price(account_id, symbol, side, qty, price)
                .await)
        })
    }

    fn submit_order<'a>(
        &'a self,
        request: PaperOrderRequest,
    ) -> ExchangeAdapterFuture<'a, ExchangeOrderResponse> {
        Box::pin(async move {
            let order = self.service.submit_order(request).await;
            let events = self.order_events(&order.account_id, &order.id).await;
            Ok(ExchangeOrderResponse {
                venue: self.venue,
                order,
                events,
            })
        })
    }

    fn cancel_order<'a>(
        &'a self,
        order_id: &'a str,
    ) -> ExchangeAdapterFuture<'a, ExchangeOrderResponse> {
        Box::pin(async move {
            let order = self.service.cancel_order(order_id).await.ok_or_else(|| {
                ExchangeAdapterError::new(self.venue, "order_not_found", "Order not found.")
            })?;
            let events = self.order_events(&order.account_id, &order.id).await;
            Ok(ExchangeOrderResponse {
                venue: self.venue,
                order,
                events,
            })
        })
    }

    fn amend_order<'a>(
        &'a self,
        order_id: &'a str,
        request: PaperOrderReplaceRequest,
    ) -> ExchangeAdapterFuture<'a, ExchangeReplaceResponse> {
        Box::pin(async move {
            let result = self
                .service
                .replace_order(order_id, request)
                .await
                .map_err(|message| {
                    ExchangeAdapterError::new(self.venue, "amend_rejected", message)
                })?;
            Ok(ExchangeReplaceResponse {
                venue: self.venue,
                canceled_order: result.canceled_order,
                replacement_order: result.replacement_order,
                pending_order: result.pending_order,
                events: result
                    .events
                    .into_iter()
                    .map(ExchangeAdapterEvent::Order)
                    .collect(),
            })
        })
    }

    fn process_tick_for_account<'a>(
        &'a self,
        account_id: &'a str,
        symbol: &'a str,
        tick: PaperMarketTick,
    ) -> ExchangeAdapterFuture<'a, ExchangeMarketUpdate> {
        Box::pin(async move {
            let update = self
                .service
                .process_tick_for_account(account_id, symbol, tick)
                .await;
            let events = adapter_events_from_update(&update);
            Ok(ExchangeMarketUpdate {
                venue: self.venue,
                update,
                events,
            })
        })
    }

    fn process_market_stream_event_for_account<'a>(
        &'a self,
        account_id: &'a str,
        event: PaperMarketStreamEvent,
    ) -> ExchangeAdapterFuture<'a, ExchangeMarketUpdate> {
        Box::pin(async move {
            let update = self
                .service
                .apply_market_stream_event_for_account(account_id, event)
                .await;
            let events = adapter_events_from_update(&update);
            Ok(ExchangeMarketUpdate {
                venue: self.venue,
                update,
                events,
            })
        })
    }

    fn get_account<'a>(
        &'a self,
        account_id: &'a str,
    ) -> ExchangeAdapterFuture<'a, Option<PaperAccount>> {
        Box::pin(async move { Ok(self.service.get_account(account_id).await) })
    }

    fn list_orders<'a>(
        &'a self,
        account_id: Option<&'a str>,
    ) -> ExchangeAdapterFuture<'a, Vec<PaperOrder>> {
        Box::pin(async move { Ok(self.service.list_orders(account_id).await) })
    }

    fn list_positions<'a>(
        &'a self,
        account_id: Option<&'a str>,
    ) -> ExchangeAdapterFuture<'a, Vec<PaperPosition>> {
        Box::pin(async move { Ok(self.service.list_positions(account_id).await) })
    }

    fn list_fills<'a>(
        &'a self,
        account_id: Option<&'a str>,
    ) -> ExchangeAdapterFuture<'a, Vec<PaperFill>> {
        Box::pin(async move { Ok(self.service.list_fills(account_id).await) })
    }

    fn reconcile<'a>(
        &'a self,
        account_id: Option<&'a str>,
    ) -> ExchangeAdapterFuture<'a, ExchangeReconciliationSnapshot> {
        Box::pin(async move {
            let snapshot = self.service.snapshot().await;
            Ok(ExchangeReconciliationSnapshot {
                venue: self.venue,
                account_id: account_id.map(str::to_string),
                connected: true,
                reason: None,
                accounts: snapshot
                    .accounts
                    .into_iter()
                    .filter(|account| account_id.map_or(true, |id| account.id == id))
                    .collect(),
                orders: snapshot
                    .orders
                    .into_iter()
                    .filter(|order| account_id.map_or(true, |id| order.account_id == id))
                    .collect(),
                positions: snapshot
                    .positions
                    .into_iter()
                    .filter(|position| account_id.map_or(true, |id| position.account_id == id))
                    .collect(),
                fills: snapshot
                    .fills
                    .into_iter()
                    .filter(|fill| account_id.map_or(true, |id| fill.account_id == id))
                    .collect(),
                order_events: snapshot
                    .events
                    .into_iter()
                    .filter(|event| account_id.map_or(true, |id| event.account_id == id))
                    .collect(),
                market_events: snapshot.market_events,
                market_gaps: snapshot.market_gaps,
            })
        })
    }

    fn restore_reconciliation_snapshot<'a>(
        &'a self,
        snapshot: ExchangeReconciliationSnapshot,
    ) -> ExchangeAdapterFuture<'a, ExchangeReconciliationSnapshot> {
        Box::pin(async move {
            let account_id = snapshot.account_id.clone();
            self.service
                .restore_snapshot(snapshot.into_paper_snapshot())
                .await;
            self.reconcile(account_id.as_deref()).await
        })
    }
}
