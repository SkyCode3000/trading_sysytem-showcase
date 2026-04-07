use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::{
    DateTime, Datelike, Duration as ChronoDuration, LocalResult, Months, NaiveDate, TimeZone,
    Utc,
};
use chrono::Timelike;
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
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum OptimizerScheduleCadence {
    Interval {
        every_minutes: i64,
    },
    Daily {
        hour: u8,
        minute: u8,
    },
    Weekly {
        weekdays: Vec<u8>,
        hour: u8,
        minute: u8,
    },
}

#[derive(Debug, Deserialize)]
pub struct CreateOptimizerScheduleRequest {
    pub strategy_id: String,
    pub name: String,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
    pub timezone: String,
    pub cadence: OptimizerScheduleCadence,
    pub request: GridOptimizeApiRequest,
}

#[derive(Debug, Deserialize)]
pub struct UpdateOptimizerScheduleRequest {
    pub strategy_id: String,
    pub name: String,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
    pub timezone: String,
    pub cadence: OptimizerScheduleCadence,
    pub request: GridOptimizeApiRequest,
}

#[derive(Debug, Serialize)]
pub struct OptimizerScheduleResponse {
    pub id: String,
    pub strategy_id: String,
    pub name: String,
    pub enabled: bool,
    pub timezone: String,
    pub cadence: OptimizerScheduleCadence,
    pub request: GridOptimizeApiRequest,
    pub request_summary: OptimizerScheduleRequestSummary,
    pub next_run_at: Option<i64>,
    pub last_run_at: Option<i64>,
    pub last_error: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct OptimizerScheduleListResponse {
    pub schedules: Vec<OptimizerScheduleResponse>,
}

#[derive(Debug, Clone, Serialize)]
pub struct OptimizerScheduleRequestSummary {
    pub symbols: Vec<String>,
    pub timeframes: Vec<String>,
    pub range: Option<TimeRange>,
    pub lookback: Option<RelativeTimeRange>,
    pub execution_mode: String,
    pub sort_by: String,
    pub top_k: usize,
    pub param_count: usize,
}

fn default_enabled() -> bool {
    true
}

fn parse_uuid(value: &str, field_name: &str) -> Result<Uuid, (StatusCode, Json<ErrorResponse>)> {
    Uuid::parse_str(value).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid {field_name}"),
            ErrorMetadata::default(),
        )
    })
}

fn normalize_name(name: &str) -> Result<String, (StatusCode, Json<ErrorResponse>)> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Schedule name cannot be empty",
            ErrorMetadata::default(),
        ));
    }
    if trimmed.chars().count() > 120 {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Schedule name is too long",
            ErrorMetadata::default(),
        ));
    }
    Ok(trimmed.to_string())
}

fn parse_timezone(value: &str) -> Result<Tz, (StatusCode, Json<ErrorResponse>)> {
    value.parse::<Tz>().map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Unsupported timezone",
            ErrorMetadata::default(),
        )
    })
}

fn validate_cadence(
    cadence: &OptimizerScheduleCadence,
) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    match cadence {
        OptimizerScheduleCadence::Interval { every_minutes } => {
            if *every_minutes < 5 || *every_minutes > 60 * 24 * 31 {
                return Err(error_response_with_code(
                    StatusCode::BAD_REQUEST,
                    ErrorCode::ApiInvalidRequest,
                    "Interval must be between 5 minutes and 31 days",
                    ErrorMetadata::default(),
                ));
            }
        }
        OptimizerScheduleCadence::Daily { hour, minute } => {
            if *hour > 23 || *minute > 59 {
                return Err(error_response_with_code(
                    StatusCode::BAD_REQUEST,
                    ErrorCode::ApiInvalidRequest,
                    "Daily schedule time is invalid",
                    ErrorMetadata::default(),
                ));
            }
        }
        OptimizerScheduleCadence::Weekly {
            weekdays,
            hour,
            minute,
        } => {
            if weekdays.is_empty()
                || weekdays.iter().any(|value| *value == 0 || *value > 7)
                || *hour > 23
                || *minute > 59
            {
                return Err(error_response_with_code(
                    StatusCode::BAD_REQUEST,
                    ErrorCode::ApiInvalidRequest,
                    "Weekly schedule settings are invalid",
                    ErrorMetadata::default(),
                ));
            }
        }
    }
    Ok(())
}

async fn ensure_visible_strategy(
    state: &AppState,
    auth: &AuthUser,
    strategy_id: Uuid,
) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    let strategy = state
        .strategy_repo()
        .get(strategy_id)
        .await
        .map_err(|e| error_response(crate::error::ApiError::internal(e.to_string())))?;

    match strategy {
        Some(strategy) if strategy.strategy.is_public || strategy.strategy.owner_id == auth.id => {
            Ok(())
        }
        _ => Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Strategy {strategy_id} not found"),
            ErrorMetadata::default(),
        )),
    }
}

fn summarize_request(request: &GridOptimizeApiRequest) -> OptimizerScheduleRequestSummary {
    OptimizerScheduleRequestSummary {
        symbols: request.symbols.clone(),
        timeframes: request.timeframes.clone(),
        range: request.range.clone(),
        lookback: request.lookback,
        execution_mode: request.execution_mode.clone(),
        sort_by: request.sort_by.clone(),
        top_k: request.top_k,
        param_count: request.param_overrides.len(),
    }
}

fn validate_lookback(
    lookback: Option<RelativeTimeRange>,
) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    let Some(lookback) = lookback else {
        return Ok(());
    };

    if lookback.amount <= 0 {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Lookback amount must be greater than 0",
            ErrorMetadata::default(),
        ));
    }

    let valid = match lookback.unit {
        RelativeTimeRangeUnit::Hour => lookback.amount <= 24 * 90,
        RelativeTimeRangeUnit::Day => lookback.amount <= 365,
        RelativeTimeRangeUnit::Week => lookback.amount <= 104,
        RelativeTimeRangeUnit::Month => lookback.amount <= 36,
    };

    if !valid {
        return Err(error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Lookback depth is outside the supported range",
            ErrorMetadata::default(),
        ));
    }

    Ok(())
}

fn resolve_relative_time_range(
    lookback: RelativeTimeRange,
    now: DateTime<Utc>,
) -> Result<TimeRange, String> {
    if lookback.amount <= 0 {
        return Err("Lookback amount must be greater than 0".to_string());
    }

    let from = match lookback.unit {
        RelativeTimeRangeUnit::Hour => now - ChronoDuration::hours(lookback.amount),
        RelativeTimeRangeUnit::Day => now - ChronoDuration::days(lookback.amount),
        RelativeTimeRangeUnit::Week => now - ChronoDuration::weeks(lookback.amount),
        RelativeTimeRangeUnit::Month => now
            .checked_sub_months(Months::new(lookback.amount as u32))
            .ok_or_else(|| "Lookback month range is invalid".to_string())?,
    };

    Ok(TimeRange {
        from: from.timestamp_millis(),
        to: now.timestamp_millis(),
    })
}

fn materialize_schedule_request(
    request: &GridOptimizeApiRequest,
    now: DateTime<Utc>,
) -> Result<GridOptimizeApiRequest, String> {
    let mut resolved = request.clone();
    if let Some(lookback) = request.lookback {
        resolved.range = Some(resolve_relative_time_range(lookback, now)?);
        resolved.lookback = None;
    }
    Ok(resolved)
}

fn resolve_local_datetime(tz: Tz, date: NaiveDate, hour: u8, minute: u8) -> Option<DateTime<Utc>> {
    let naive = date.and_hms_opt(hour as u32, minute as u32, 0)?;
    match tz.from_local_datetime(&naive) {
        LocalResult::Single(value) => Some(value.with_timezone(&Utc)),
        LocalResult::Ambiguous(lhs, rhs) => Some(lhs.min(rhs).with_timezone(&Utc)),
        LocalResult::None => {
            for minutes in 1..=180 {
                let adjusted = naive + ChronoDuration::minutes(minutes);
                match tz.from_local_datetime(&adjusted) {
                    LocalResult::Single(value) => return Some(value.with_timezone(&Utc)),
                    LocalResult::Ambiguous(lhs, rhs) => {
                        return Some(lhs.min(rhs).with_timezone(&Utc))
                    }
                    LocalResult::None => continue,
                }
            }
            None
        }
    }
}

pub(crate) fn compute_next_schedule_run_at(
    cadence: &OptimizerScheduleCadence,
    timezone: &str,
    after: DateTime<Utc>,
) -> Result<DateTime<Utc>, String> {
    let tz = timezone
        .parse::<Tz>()
        .map_err(|_| format!("Unsupported timezone: {timezone}"))?;

    match cadence {
        OptimizerScheduleCadence::Interval { every_minutes } => {
            let aligned_after = after
                .with_second(0)
                .and_then(|value| value.with_nanosecond(0))
                .unwrap_or(after);
            Ok(aligned_after + ChronoDuration::minutes(*every_minutes))
        }
        OptimizerScheduleCadence::Daily { hour, minute } => {
            for offset in 0..=7 {
                let local = after.with_timezone(&tz);
                let date = local.date_naive() + ChronoDuration::days(offset);
                if let Some(candidate) = resolve_local_datetime(tz, date, *hour, *minute) {
                    if candidate > after {
                        return Ok(candidate);
                    }
                }
            }
            Err("Could not compute the next daily run".to_string())
        }
        OptimizerScheduleCadence::Weekly {
            weekdays,
            hour,
            minute,
        } => {
            for offset in 0..=14 {
                let local = after.with_timezone(&tz);
                let date = local.date_naive() + ChronoDuration::days(offset);
                let weekday = (date.weekday().num_days_from_monday() + 1) as u8;
                if !weekdays.contains(&weekday) {
                    continue;
                }
                if let Some(candidate) = resolve_local_datetime(tz, date, *hour, *minute) {
                    if candidate > after {
                        return Ok(candidate);
                    }
                }
            }
            Err("Could not compute the next weekly run".to_string())
        }
    }
}

fn to_response(
    record: OptimizerScheduleRecord,
) -> Result<OptimizerScheduleResponse, (StatusCode, Json<ErrorResponse>)> {
    let cadence: OptimizerScheduleCadence = serde_json::from_value(record.cadence.clone())
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let request: GridOptimizeApiRequest = serde_json::from_value(record.request.clone())
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    Ok(OptimizerScheduleResponse {
        id: record.id.to_string(),
        strategy_id: record.strategy_id.to_string(),
        name: record.name,
        enabled: record.enabled,
        timezone: record.timezone,
        cadence,
        request_summary: summarize_request(&request),
        request,
        next_run_at: record.next_run_at.map(|value| value.timestamp_millis()),
        last_run_at: record.last_run_at.map(|value| value.timestamp_millis()),
        last_error: record.last_error,
        created_at: record.created_at.timestamp_millis(),
        updated_at: record.updated_at.timestamp_millis(),
    })
}

async fn enqueue_schedule_run(
    state: &AppState,
    user_id: Uuid,
    schedule_id: Uuid,
    name: &str,
    request: &GridOptimizeApiRequest,
) -> Result<(), ApiError> {
    let resolved_request =
        materialize_schedule_request(request, Utc::now()).map_err(ApiError::invalid_request)?;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let request_json =
        serde_json::to_value(&resolved_request).map_err(|e| ApiError::internal(e.to_string()))?;
    let record = repo
        .create_run(
            user_id,
            Some(name),
            "scheduled",
            Some(schedule_id),
            &request_json,
            None,
        )
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;
    if let Err(err) = state
        .optimizer_queue()
        .enqueue(record.id, user_id, resolved_request)
        .await
    {
        let _ = repo.delete_run(user_id, record.id).await;
        return Err(ApiError::internal(err.to_string()));
    }

    let queue_position = state
        .optimizer_queue()
        .queue_position(record.id)
        .await
        .map(|value| value as i64);

    state.emit_event(AppEvent::new(
        user_id,
        AppEventPayload::OptimizerUpdate {
            run_id: record.id.to_string(),
            trigger_source: Some(record.trigger_source.clone()),
            schedule_id: record.schedule_id.map(|value| value.to_string()),
            status: record.status.clone(),
            stage: None,
            stage_progress: None,
            stage_current: None,
            stage_total: None,
            message: None,
            processed_configs: record.processed_configs,
            total_configs: record.total_configs,
            progress: record.progress,
            queue_position,
            eta_ms: None,
            execution_time_ms: record.execution_time_ms,
            queued_at: Some(record.queued_at.timestamp_millis()),
            started_at: record.started_at.map(|value| value.timestamp_millis()),
            finished_at: record.finished_at.map(|value| value.timestamp_millis()),
            error: record.error.clone(),
            partial_results: None,
        },
    ));

    Ok(())
}

pub(crate) async fn process_due_optimizer_schedules(state: &AppState) {
    let due_schedules = match state
        .optimizer_schedule_repo()
        .list_due(Utc::now(), 32)
        .await
    {
        Ok(value) => value,
        Err(error) => {
            tracing::warn!("Failed to list due optimizer schedules: {}", error);
            return;
        }
    };

    for schedule in due_schedules {
        let cadence: OptimizerScheduleCadence = match serde_json::from_value(
            schedule.cadence.clone(),
        ) {
            Ok(value) => value,
            Err(error) => {
                tracing::warn!(schedule_id = %schedule.id, "Invalid optimizer schedule cadence: {}", error);
                let _ = state
                    .optimizer_schedule_repo()
                    .mark_failed(
                        schedule.id,
                        schedule.next_run_at,
                        None,
                        &format!("Invalid schedule cadence: {error}"),
                    )
                    .await;
                continue;
            }
        };
        let request: GridOptimizeApiRequest = match serde_json::from_value(schedule.request.clone())
        {
            Ok(value) => value,
            Err(error) => {
                tracing::warn!(schedule_id = %schedule.id, "Invalid optimizer schedule request: {}", error);
                let next_run_at =
                    compute_next_schedule_run_at(&cadence, &schedule.timezone, Utc::now()).ok();
                let _ = state
                    .optimizer_schedule_repo()
                    .mark_failed(
                        schedule.id,
                        schedule.next_run_at,
                        next_run_at,
                        &format!("Invalid schedule request: {error}"),
                    )
                    .await;
                continue;
            }
        };

        let scheduled_for = schedule.next_run_at.unwrap_or_else(Utc::now);
        let next_run_at = match compute_next_schedule_run_at(
            &cadence,
            &schedule.timezone,
            scheduled_for,
        ) {
            Ok(value) => Some(value),
            Err(error) => {
                tracing::warn!(schedule_id = %schedule.id, "Failed to compute next optimizer schedule run: {}", error);
                let _ = state
                    .optimizer_schedule_repo()
                    .mark_failed(schedule.id, schedule.next_run_at, None, &error)
                    .await;
                continue;
            }
        };

        match enqueue_schedule_run(
            state,
            schedule.user_id,
            schedule.id,
            &schedule.name,
            &request,
        )
        .await
        {
            Ok(()) => {
                let _ = state
                    .optimizer_schedule_repo()
                    .mark_triggered(schedule.id, schedule.next_run_at, Utc::now(), next_run_at)
                    .await;
            }
            Err(error) => {
                tracing::warn!(
                    schedule_id = %schedule.id,
                    error = %error.message,
                    "Failed to enqueue scheduled optimizer run"
                );
                let _ = state
                    .optimizer_schedule_repo()
                    .mark_failed(
                        schedule.id,
                        schedule.next_run_at,
                        next_run_at,
                        &error.message,
                    )
                    .await;
            }
        }
    }
}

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
    let strategy_id = parse_uuid(&body.strategy_id, "strategy_id")?;
    ensure_visible_strategy(&state, &auth, strategy_id).await?;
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
            strategy_id,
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
    let strategy_id = parse_uuid(&body.strategy_id, "strategy_id")?;
    ensure_visible_strategy(&state, &auth, strategy_id).await?;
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
            strategy_id,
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
