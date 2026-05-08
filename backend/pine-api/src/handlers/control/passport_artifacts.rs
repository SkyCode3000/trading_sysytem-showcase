use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::Deserialize;

use super::context::{load_control_context, parse_uuid};
use super::types::{
    StrategyPassportArtifactDetailResponse, StrategyPassportArtifactListResponse,
    StrategyPassportArtifactSummary,
};
use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, ErrorResponse};
use crate::repositories::strategy_passport_artifact_repo::{
    StrategyPassportArtifactRecord, StrategyPassportArtifactRepository,
};
use crate::state::AppState;

const DEFAULT_ARTIFACT_LIMIT: i64 = 20;
const MAX_ARTIFACT_LIMIT: i64 = 100;

#[derive(Debug, Deserialize)]
pub struct StrategyPassportArtifactListQuery {
    pub limit: Option<i64>,
}

pub async fn list_strategy_passport_artifacts(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(script_id): Path<String>,
    Query(query): Query<StrategyPassportArtifactListQuery>,
) -> Result<Json<StrategyPassportArtifactListResponse>, (StatusCode, Json<ErrorResponse>)> {
    let context = load_control_context(&state, auth.id, &script_id).await?;
    let limit = query
        .limit
        .unwrap_or(DEFAULT_ARTIFACT_LIMIT)
        .clamp(1, MAX_ARTIFACT_LIMIT);
    let repo = StrategyPassportArtifactRepository::new(state.db().pool().clone());
    let items = repo
        .list_for_script(auth.id, context.script_uuid, limit)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .iter()
        .map(artifact_summary)
        .collect();

    Ok(Json(StrategyPassportArtifactListResponse { items }))
}

pub async fn strategy_passport_artifact_detail(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((script_id, artifact_id)): Path<(String, String)>,
) -> Result<Json<StrategyPassportArtifactDetailResponse>, (StatusCode, Json<ErrorResponse>)> {
    let context = load_control_context(&state, auth.id, &script_id).await?;
    let artifact_uuid = parse_uuid(&artifact_id, "artifact_id")?;
    let repo = StrategyPassportArtifactRepository::new(state.db().pool().clone());
    let record = repo
        .get_for_script(auth.id, context.script_uuid, artifact_uuid)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| error_response(ApiError::not_found("Passport artifact not found.")))?;

    Ok(Json(StrategyPassportArtifactDetailResponse {
        artifact: artifact_summary(&record),
        evidence: record.evidence,
        passport: record.passport,
        snapshot: record.snapshot,
    }))
}

pub(super) fn artifact_summary(
    record: &StrategyPassportArtifactRecord,
) -> StrategyPassportArtifactSummary {
    StrategyPassportArtifactSummary {
        id: record.id.to_string(),
        script_id: record.script_id.to_string(),
        certification_job_id: record.certification_job_id.map(|value| value.to_string()),
        artifact_key: record.artifact_key.clone(),
        readiness_state: record.readiness_state.clone(),
        trust_score: record.trust_score,
        risk_level: record.risk_level.clone(),
        code_checksum: record.code_checksum.clone(),
        grid_hash: record.grid_hash.clone(),
        market_slots: record.market_slots,
        coverage_score: record.coverage_score,
        confidence_score: record.confidence_score,
        created_at: record.created_at.timestamp_millis(),
    }
}
