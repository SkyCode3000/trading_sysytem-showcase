//! Paper trading handlers

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::Deserialize;

use super::common::{error_response_with_code, ErrorResponse};
use crate::auth::AuthUser;
use crate::paper_trade::{
    PaperAccount, PaperAccountMetrics, PaperMarketBar, PaperMarketBook, PaperMarketReplayGap,
    PaperMarketReplayReport, PaperMarketStreamEvent, PaperMarketTick, PaperMarketUpdate,
    PaperOrder, PaperOrderReplaceRequest, PaperOrderReplaceResult, PaperOrderRequest,
    PaperTradeSnapshot, SymbolRules,
};
use crate::repositories::paper_repo::PaperRepository;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

mod accounts;
mod helpers;
mod market;
mod orders;
mod requests;

pub use accounts::{paper_get_account, paper_snapshot, paper_upsert_account};
pub use market::{
    paper_list_market_gaps, paper_list_market_stream, paper_process_bar,
    paper_process_stream_event, paper_process_tick, paper_replay_market_stream,
};
pub use orders::{
    paper_cancel_order, paper_list_fills, paper_list_orders, paper_list_positions, paper_metrics,
    paper_replace_order, paper_submit_order,
};
pub use requests::{
    PaperAccountQuery, PaperAccountRequest, PaperMarketBarRequest, PaperMarketReplayRequest,
    PaperMarketStreamEventRequest, PaperMarketStreamQuery, PaperMarketTickRequest,
};
