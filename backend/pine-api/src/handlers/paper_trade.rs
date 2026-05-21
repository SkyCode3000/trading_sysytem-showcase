//! Paper trading handlers

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::Deserialize;

use super::common::{error_response_with_code, ErrorResponse};
use crate::auth::AuthUser;
use crate::exchange_adapter::{
    fetch_binance_symbol_rules, parse_binance_exchange_info, BinanceRuleMarket,
    BinanceSymbolRuleSet,
};
use crate::paper_trade::{
    PaperAccount, PaperAccountMetrics, PaperAccountMode, PaperMarginMode, PaperMarketBar,
    PaperMarketBook, PaperMarketReplayGap, PaperMarketReplayReport, PaperMarketStreamEvent,
    PaperMarketTick, PaperMarketUpdate, PaperOrder, PaperOrderReplaceRequest,
    PaperOrderReplaceResult, PaperOrderRequest, PaperTradeSnapshot, SymbolExecutionRules,
    SymbolRules,
};
use crate::repositories::paper_repo::PaperRepository;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

mod accounts;
mod helpers;
mod market;
mod orders;
mod requests;

pub use accounts::{
    paper_apply_funding, paper_get_account, paper_set_account_mode, paper_snapshot,
    paper_upsert_account,
};
pub use market::{
    paper_list_market_gaps, paper_list_market_stream, paper_process_bar,
    paper_process_stream_event, paper_process_tick, paper_replay_market_stream,
    paper_set_symbol_execution_rules, paper_sync_binance_symbol_rules,
};
pub use orders::{
    paper_cancel_order, paper_list_fills, paper_list_orders, paper_list_positions, paper_metrics,
    paper_replace_order, paper_submit_order,
};
pub use requests::{
    PaperAccountModeRequest, PaperAccountQuery, PaperAccountRequest, PaperFundingRequest,
    PaperMarketBarRequest, PaperMarketReplayRequest, PaperMarketStreamEventRequest,
    PaperMarketStreamQuery, PaperMarketTickRequest, PaperSymbolExecutionRulesRequest,
    PaperSyncBinanceRulesRequest,
};
