use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};

use super::context::{load_control_context, snapshot_from_context};
use super::types::StrategyControlSnapshot;
use crate::auth::AuthUser;
use crate::handlers::common::ErrorResponse;
use crate::state::AppState;

pub async fn strategy_control_status(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(script_id): Path<String>,
) -> Result<Json<StrategyControlSnapshot>, (StatusCode, Json<ErrorResponse>)> {
    let context = load_control_context(&state, auth.id, &script_id).await?;
    Ok(Json(snapshot_from_context(context)))
}
