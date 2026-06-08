//! Realtime execution endpoints

use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, State,
    },
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::{Deserialize, Serialize};
use tokio::sync::broadcast;
use uuid::Uuid;

use pine_runtime::interpreter::Bar;
use pine_runtime::plots::{BarPlot, CandlePlot, FillDef, HlineDef, PlotDef};
use pine_runtime::Interpreter;
use pine_runtime::RealtimeSnapshot;
use pine_runtime::{
    AlertConditionDef, AlertConditionState, AlertEvent, Box, Label, Line, LineFill, Polyline, Table,
};

use super::backtest::{
    build_syminfo, json_to_ir_value, ExecutionModel, StrategySettingsPatch, TimeRange,
};
use super::common::{
    debug_log, error_response, error_response_with_code, ErrorResponse, HandlerError,
};
use crate::compiler_cache::ENGINE_SEMANTICS_VERSION;
use crate::data::{BarData, MarketTick, SymbolMetadata};
use crate::error::ApiError;
use crate::handlers::ws::build_ws_envelope;
use crate::performance::{
    compile_performance_response, performance_response_if_present, runtime_performance_response,
    PerformanceResponse,
};
use crate::realtime_support::{
    chart_suffix_from_timeframe, timeframe_close_time_ms, TickAggregation, TickAggregator,
};
use crate::runtime_provider::RuntimeDataProvider;
use crate::runtime_safety;
use crate::state::{AppState, ExecutionModelState, RateLimitInfo, RateLimitState, RealtimeSession};
use pine_ir::{ErrorCode, ErrorMetadata};

mod apply_updates;
mod delta;
mod market_driver;
mod support;
mod types;

pub use types::{
    BarDelta, CandleDelta, IndexedValue, ObjectDelta, RealtimeDelta, RealtimeHistoryRequest,
    RealtimeHistoryResponse, RealtimeStartRequest, RealtimeStartResponse, RealtimeStopRequest,
    RealtimeStopResponse, RealtimeTickRequest, RealtimeUpdateRequest, RealtimeUpdateResponse,
};

use apply_updates::{apply_bar_update, apply_tick_update};
use delta::compute_delta;
use market_driver::spawn_realtime_market_driver;
use support::*;

fn realtime_disabled_error() -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::SERVICE_UNAVAILABLE,
        ErrorCode::ApiExecution,
        runtime_safety::inline_runtime_disabled_message(
            "Realtime Pine execution",
            runtime_safety::ALLOW_INLINE_REALTIME_ENV,
        ),
        ErrorMetadata::default(),
    )
}

fn realtime_worker_error(
    error: crate::realtime_worker::RealtimeWorkerError,
) -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        error.status,
        ErrorCode::ApiExecution,
        error.message,
        ErrorMetadata::default(),
    )
}

fn realtime_worker_response_error(error: crate::realtime_worker::RealtimeWorkerError) -> Response {
    let (status, body) = realtime_worker_error(error);
    (status, body).into_response()
}

fn ensure_inline_realtime_allowed() -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    runtime_safety::inline_realtime_allowed()
        .then_some(())
        .ok_or_else(realtime_disabled_error)
}

mod history;
mod start;
mod stream;
mod updates;

pub use history::realtime_history;
pub(crate) use history::realtime_history_inline;
pub use start::realtime_start;
pub(crate) use start::start_realtime_session_inline;
pub use stream::realtime_stream;
pub use updates::{realtime_stop, realtime_tick, realtime_update};
pub(crate) use updates::{realtime_tick_inline, realtime_update_inline};
