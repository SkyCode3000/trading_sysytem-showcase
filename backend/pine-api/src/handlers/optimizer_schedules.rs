use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::Timelike;
use chrono::{
    DateTime, Datelike, Duration as ChronoDuration, LocalResult, Months, NaiveDate, TimeZone, Utc,
};
use chrono_tz::Tz;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::events::{AppEvent, AppEventPayload};
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::handlers::gpu::{
    GridOptimizeApiRequest, RelativeTimeRange, RelativeTimeRangeUnit, TimeRange,
};
use crate::repositories::optimizer_repo::OptimizerRepository;
use crate::repositories::optimizer_schedule_repo::OptimizerScheduleRecord;
use crate::runtime_safety;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

mod enqueue;
mod response;
mod timing;
mod types;
mod validation;

use enqueue::enqueue_schedule_run;
pub(crate) use enqueue::process_due_optimizer_schedules;
use response::to_response;
use timing::{compute_next_schedule_run_at, materialize_schedule_request};
pub use types::*;
use validation::{
    ensure_visible_script, normalize_name, parse_timezone, parse_uuid, summarize_request,
    validate_cadence, validate_lookback,
};

pub async fn optimizer_list_schedules(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<OptimizerScheduleListResponse>, (StatusCode, Json<ErrorResponse>)> {
    let schedules = state
        .optimizer_schedule_repo()
        .list_for_user(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let schedules = schedules
        .into_iter()
        .map(to_response)
        .collect::<Result<Vec<_>, _>>()?;

    Ok(Json(OptimizerScheduleListResponse { schedules }))
}

pub async fn optimizer_create_schedule(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(body): Json<CreateOptimizerScheduleRequest>,
) -> Result<Json<OptimizerScheduleResponse>, (StatusCode, Json<ErrorResponse>)> {
    let script_id = parse_uuid(&body.script_id, "script_id")?;
    ensure_visible_script(&state, &auth, script_id).await?;
    let name = normalize_name(&body.name)?;
    let timezone = body.timezone.trim().to_string();
    let _tz = parse_timezone(&timezone)?;
    validate_cadence(&body.cadence)?;
    validate_lookback(body.request.lookback)?;
    let next_run_at = if body.enabled {
        Some(
            compute_next_schedule_run_at(&body.cadence, &timezone, Utc::now()).map_err(
                |message| {
                    error_response_with_code(
                        StatusCode::BAD_REQUEST,
                        ErrorCode::ApiInvalidRequest,
                        message,
                        ErrorMetadata::default(),
                    )
                },
            )?,
        )
    } else {
        None
    };
    let cadence_json = serde_json::to_value(&body.cadence)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let request_json = serde_json::to_value(&body.request)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let record = state
        .optimizer_schedule_repo()
        .create(
            auth.id,
            script_id,
            &name,
            body.enabled,
            &timezone,
            &cadence_json,
            &request_json,
            next_run_at,
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(to_response(record)?))
}

pub async fn optimizer_update_schedule(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(body): Json<UpdateOptimizerScheduleRequest>,
) -> Result<Json<OptimizerScheduleResponse>, (StatusCode, Json<ErrorResponse>)> {
    let schedule_id = parse_uuid(&id, "schedule id")?;
    let script_id = parse_uuid(&body.script_id, "script_id")?;
    ensure_visible_script(&state, &auth, script_id).await?;
    let name = normalize_name(&body.name)?;
    let timezone = body.timezone.trim().to_string();
    let _tz = parse_timezone(&timezone)?;
    validate_cadence(&body.cadence)?;
    validate_lookback(body.request.lookback)?;
    let next_run_at = if body.enabled {
        Some(
            compute_next_schedule_run_at(&body.cadence, &timezone, Utc::now()).map_err(
                |message| {
                    error_response_with_code(
                        StatusCode::BAD_REQUEST,
                        ErrorCode::ApiInvalidRequest,
                        message,
                        ErrorMetadata::default(),
                    )
                },
            )?,
        )
    } else {
        None
    };
    let cadence_json = serde_json::to_value(&body.cadence)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let request_json = serde_json::to_value(&body.request)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let updated = state
        .optimizer_schedule_repo()
        .update(
            auth.id,
            schedule_id,
            script_id,
            &name,
            body.enabled,
            &timezone,
            &cadence_json,
            &request_json,
            next_run_at,
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let Some(updated) = updated else {
        return Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Optimizer schedule {schedule_id} not found"),
            ErrorMetadata::default(),
        ));
    };

    Ok(Json(to_response(updated)?))
}

pub async fn optimizer_delete_schedule(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    let schedule_id = parse_uuid(&id, "schedule id")?;
    let deleted = state
        .optimizer_schedule_repo()
        .delete(auth.id, schedule_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    if deleted {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Optimizer schedule {schedule_id} not found"),
            ErrorMetadata::default(),
        ))
    }
}

pub async fn optimizer_run_schedule_now(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    let schedule_id = parse_uuid(&id, "schedule id")?;
    let schedule = state
        .optimizer_schedule_repo()
        .get_owned(auth.id, schedule_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let Some(schedule) = schedule else {
        return Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Optimizer schedule {schedule_id} not found"),
            ErrorMetadata::default(),
        ));
    };

    let request: GridOptimizeApiRequest = serde_json::from_value(schedule.request)
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    enqueue_schedule_run(&state, auth.id, schedule.id, &schedule.name, &request)
        .await
        .map_err(error_response)?;

    Ok(StatusCode::ACCEPTED)
}
