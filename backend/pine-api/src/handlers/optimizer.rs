//! Optimizer run persistence endpoints.

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use chrono::Utc;
use serde_json::json;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::api_models::gpu::GridOptimizeApiRequest;
use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::events::{AppEvent, AppEventPayload};
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::handlers::gpu::grid_optimize_checkpoint_from_value;
use crate::repositories::optimizer_repo::OptimizerRepository;
use crate::repositories::user_action_log_repo::UserActionLogParams;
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

async fn record_optimizer_activity(
    state: &AppState,
    actor_id: Uuid,
    action: &'static str,
    run_id: Uuid,
    path: &'static str,
    metadata: serde_json::Value,
) {
    let target_id = run_id.to_string();
    let _ = state
        .user_action_log_repo()
        .record(UserActionLogParams {
            user_id: Some(actor_id),
            action,
            category: "optimizer",
            risk_level: "medium",
            method: Some("POST"),
            path: Some(path),
            status_code: None,
            success: true,
            source: "api",
            target_kind: Some("optimizer_run"),
            target_id: Some(&target_id),
            request_id: None,
            ip_hash: None,
            user_agent: None,
            duration_ms: None,
            metadata,
        })
        .await;
}

fn optimizer_scan_metadata(
    run_id: Uuid,
    name: Option<&str>,
    trigger_source: &'static str,
    request: &GridOptimizeApiRequest,
    source_run_id: Option<Uuid>,
    resume_from_checkpoint: bool,
) -> serde_json::Value {
    let request_json = serde_json::to_value(request).unwrap_or_else(|_| json!({}));
    json!({
        "run_id": run_id,
        "name": name,
        "trigger_source": trigger_source,
        "source_run_id": source_run_id,
        "resume_from_checkpoint": resume_from_checkpoint,
        "request_summary": summarize_request(&request_json),
        "payload": {
            "script_id": &request.script_id,
            "symbols": &request.symbols,
            "timeframes": &request.timeframes,
            "range": &request.range,
            "lookback": &request.lookback,
            "param_overrides": &request.param_overrides,
            "top_k": request.top_k,
            "sort_by": &request.sort_by,
            "execution_mode": &request.execution_mode,
            "adaptive_max_evals": request.adaptive_max_evals,
            "adaptive_scout_evals": request.adaptive_scout_evals,
            "adaptive_seed": request.adaptive_seed,
            "adaptive_quality": &request.adaptive_quality,
            "adaptive_profile": &request.adaptive_profile,
            "code_hash": sha256_hex(&request.code),
            "code_length": request.code.chars().count(),
        },
    })
}

fn optimizer_cancel_metadata(
    run_id: Uuid,
    status_before: &str,
    request: &serde_json::Value,
) -> serde_json::Value {
    json!({
        "run_id": run_id,
        "status_before": status_before,
        "request_summary": summarize_request(request),
        "payload": sanitize_optimizer_request_value(request),
    })
}

fn sanitize_optimizer_request_value(request: &serde_json::Value) -> serde_json::Value {
    let mut payload = request.clone();
    if let Some(object) = payload.as_object_mut() {
        if let Some(code) = object
            .remove("code")
            .and_then(|value| value.as_str().map(str::to_owned))
        {
            object.insert("code_hash".to_string(), json!(sha256_hex(&code)));
            object.insert("code_length".to_string(), json!(code.chars().count()));
        }
    }
    payload
}

fn sha256_hex(value: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(value.as_bytes());
    hex::encode(hasher.finalize())
}

#[cfg(test)]
mod activity_tests {
    use super::*;

    #[test]
    fn optimizer_scan_metadata_keeps_payload_without_raw_code() {
        let request: GridOptimizeApiRequest = serde_json::from_value(json!({
            "script_id": "script-1",
            "code": "strategy(\"demo\")",
            "symbols": ["BTCUSDT", "ETHUSDT"],
            "timeframes": ["1h"],
            "param_overrides": {
                "fast_length": { "min": 5.0, "max": 20.0, "step": 5.0 }
            },
            "top_k": 12,
            "sort_by": "total_return",
            "execution_mode": "cpu_adaptive"
        }))
        .expect("valid optimizer request");
        let run_id = Uuid::nil();

        let metadata = optimizer_scan_metadata(
            run_id,
            Some("Momentum scan"),
            "manual",
            &request,
            None,
            false,
        );

        assert_eq!(metadata["payload"]["script_id"], "script-1");
        assert_eq!(metadata["payload"]["symbols"][0], "BTCUSDT");
        assert_eq!(
            metadata["payload"]["param_overrides"]["fast_length"]["min"],
            5.0
        );
        assert!(metadata["payload"].get("code").is_none());
        assert_eq!(
            metadata["payload"]["code_hash"],
            sha256_hex("strategy(\"demo\")")
        );
        assert_eq!(metadata["payload"]["code_length"], 16);
    }

    #[test]
    fn optimizer_cancel_payload_sanitizes_stored_request_code() {
        let request = json!({
            "script_id": "script-1",
            "code": "plot(close)",
            "symbols": ["SOLUSDT"],
            "timeframes": ["15m"],
            "top_k": 20
        });

        let sanitized = sanitize_optimizer_request_value(&request);

        assert!(sanitized.get("code").is_none());
        assert_eq!(sanitized["code_hash"], sha256_hex("plot(close)"));
        assert_eq!(sanitized["code_length"], 11);
        assert_eq!(sanitized["symbols"][0], "SOLUSDT");
    }
}
