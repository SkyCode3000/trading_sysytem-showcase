//! Bot management handlers

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use chrono::{TimeZone, Utc};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::paper_trade::{
    PaperMarketTick, PaperOrderRequest, PaperOrderStatus, PaperOrderType, PaperSide,
    PaperTimeInForce, SymbolRules,
};
use crate::repositories::bot_repo::{BotRecord, BotRepository};
use crate::repositories::paper_repo::PaperRepository;
use crate::runtime_safety;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

mod actions;
mod history;
mod lifecycle;
mod types;

pub use actions::{cancel_bot_order, close_bot_position, modify_bot_order};
pub use history::{list_bot_fills, list_bot_logs, list_bot_orders};
pub use lifecycle::{create_bot, delete_bot, list_bots, start_bot, stop_bot};
use types::BotStatsPayload;
pub use types::{
    BotFillResponse, BotListQuery, BotLogResponse, BotLogsQuery, BotOrderResponse,
    BotPositionActionResponse, BotResponse, CreateBotRequest, ModifyBotOrderRequest,
};

async fn hydrate_symbol_rules(state: &AppState, symbol: &str) {
    if let Ok(meta) = state.data_provider().get_symbol_metadata(symbol).await {
        let rules = SymbolRules {
            mintick: meta.mintick,
            min_price: None,
            max_price: None,
            min_qty: meta.min_qty,
            max_qty: meta.max_qty,
            qty_step: meta.qty_step,
            min_notional: meta.min_notional,
        };
        state.paper_trade().set_symbol_rules(symbol, rules).await;
    }
}

fn bot_runtime_disabled_error() -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::SERVICE_UNAVAILABLE,
        ErrorCode::ApiExecution,
        runtime_safety::inline_runtime_disabled_message(
            "Bot Pine execution",
            runtime_safety::ALLOW_INLINE_BOTS_ENV,
        ),
        ErrorMetadata::default(),
    )
}
