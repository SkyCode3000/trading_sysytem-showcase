//! Optimizer run persistence endpoints.

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use chrono::Utc;
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::events::{AppEvent, AppEventPayload};
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::handlers::gpu::{grid_optimize_checkpoint_from_value, GridOptimizeApiRequest};
use crate::repositories::optimizer_repo::OptimizerRepository;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};
mod lifecycle_endpoints;
mod query_endpoints;
mod repeat_endpoints;
mod run_endpoints;
mod summary;
mod types;

pub use lifecycle_endpoints::{optimizer_cancel, optimizer_delete};
pub use query_endpoints::{optimizer_get, optimizer_list};
pub use repeat_endpoints::optimizer_repeat;
pub use run_endpoints::optimizer_run;
use summary::{
    build_run_timing, estimate_running_eta_ms, repeat_resume_checkpoint, summarize_request,
    summarize_result, OptimizeRunTiming,
};
pub use types::{
    OptimizeRepeatRequest, OptimizeRunDetailResponse, OptimizeRunRequest,
    OptimizeRunRequestSummary, OptimizeRunResponse, OptimizeRunResultSummary, OptimizeRunSummary,
    OptimizeRunsQuery, OptimizeRunsResponse,
};
