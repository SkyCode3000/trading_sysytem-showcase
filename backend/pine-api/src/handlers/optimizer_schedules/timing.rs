use super::*;

pub(super) fn resolve_relative_time_range(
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

pub(super) fn materialize_schedule_request(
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
