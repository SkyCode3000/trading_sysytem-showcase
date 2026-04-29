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
use crate::runtime_safety;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};
mod health_endpoints;
mod lifecycle_endpoints;
mod query_endpoints;
mod repeat_endpoints;
mod run_endpoints;
mod summary;
mod types;

pub use health_endpoints::{
    optimizer_health_policies, optimizer_health_policy_upsert, optimizer_health_snapshots,
};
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
    OptimizeRunsQuery, OptimizeRunsResponse, OptimizerHealthPoliciesResponse,
    OptimizerHealthPolicyActionSummary, OptimizerHealthPolicySummary,
    OptimizerHealthSnapshotSummary, OptimizerHealthSnapshotsQuery,
    OptimizerHealthSnapshotsResponse, UpsertOptimizerHealthPolicyRequest,
};

fn optimizer_runtime_disabled_error() -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::SERVICE_UNAVAILABLE,
        ErrorCode::ApiExecution,
        runtime_safety::inline_runtime_disabled_message(
            "Optimizer Pine execution",
            runtime_safety::ALLOW_INLINE_OPTIMIZER_ENV,
        ),
        ErrorMetadata::default(),
    )
}
