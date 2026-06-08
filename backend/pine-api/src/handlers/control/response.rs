use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use std::collections::HashSet;

use super::context::{load_control_context, snapshot_from_context};
use super::types::{
    StrategyControlBatchStatusItem, StrategyControlBatchStatusRequest,
    StrategyControlBatchStatusResponse, StrategyControlSnapshot,
};
use crate::auth::AuthUser;
use crate::handlers::common::ErrorResponse;
use crate::services::query::optional_trimmed_owned;
use crate::state::AppState;

const MAX_BATCH_STATUS_SCRIPTS: usize = 80;

pub async fn strategy_control_status(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(script_id): Path<String>,
) -> Result<Json<StrategyControlSnapshot>, (StatusCode, Json<ErrorResponse>)> {
    load_strategy_control_snapshot(&state, auth.id, &script_id)
        .await
        .map(Json)
}

pub async fn load_strategy_control_snapshot(
    state: &AppState,
    user_id: uuid::Uuid,
    script_id: &str,
) -> Result<StrategyControlSnapshot, (StatusCode, Json<ErrorResponse>)> {
    let context = load_control_context(state, user_id, script_id).await?;
    Ok(snapshot_from_context(context))
}

pub async fn strategy_control_status_batch(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<StrategyControlBatchStatusRequest>,
) -> Result<Json<StrategyControlBatchStatusResponse>, (StatusCode, Json<ErrorResponse>)> {
    let mut seen = HashSet::new();
    let script_ids = body
        .script_ids
        .into_iter()
        .filter_map(|script_id| optional_trimmed_owned(Some(&script_id)))
        .filter(|script_id| seen.insert(script_id.clone()))
        .take(MAX_BATCH_STATUS_SCRIPTS)
        .collect::<Vec<_>>();

    let mut items = Vec::with_capacity(script_ids.len());
    for script_id in script_ids {
        match load_strategy_control_snapshot(&state, auth.id, &script_id).await {
            Ok(snapshot) => items.push(StrategyControlBatchStatusItem {
                script_id,
                snapshot: Some(snapshot),
                error: None,
            }),
            Err((_status, Json(error))) => items.push(StrategyControlBatchStatusItem {
                script_id,
                snapshot: None,
                error: Some(error.message),
            }),
        }
    }

    Ok(Json(StrategyControlBatchStatusResponse { items }))
}
