use super::*;
use crate::services::query::optional_trimmed_owned;

pub(super) fn parse_uuid(
    value: &str,
    field_name: &str,
) -> Result<Uuid, (StatusCode, Json<ErrorResponse>)> {
    Uuid::parse_str(value).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            format!("Invalid {field_name}"),
            ErrorMetadata::default(),
        )
    })
}

pub(super) fn normalize_name(name: &str) -> Result<String, (StatusCode, Json<ErrorResponse>)> {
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

pub(super) fn parse_timezone(value: &str) -> Result<Tz, (StatusCode, Json<ErrorResponse>)> {
    value.parse::<Tz>().map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Unsupported timezone",
            ErrorMetadata::default(),
        )
    })
}

pub(super) fn normalize_timezone(value: &str) -> Result<String, (StatusCode, Json<ErrorResponse>)> {
    let timezone = optional_trimmed_owned(Some(value)).unwrap_or_default();
    parse_timezone(&timezone)?;
    Ok(timezone)
}

pub(super) fn validate_cadence(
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

pub(super) async fn ensure_visible_script(
    state: &AppState,
    auth: &AuthUser,
    script_id: Uuid,
) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    let script = state
        .script_repo()
        .get(script_id)
        .await
        .map_err(|e| error_response(crate::error::ApiError::internal(e.to_string())))?;

    match script {
        Some(script) if script.script.is_public || script.script.owner_id == auth.id => Ok(()),
        _ => Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Script {script_id} not found"),
            ErrorMetadata::default(),
        )),
    }
}

pub(super) fn summarize_request(
    request: &GridOptimizeApiRequest,
) -> OptimizerScheduleRequestSummary {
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

pub(super) fn validate_lookback(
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
