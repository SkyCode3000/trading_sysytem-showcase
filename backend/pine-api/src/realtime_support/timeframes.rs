use super::*;

#[derive(Debug, Clone, Copy)]
pub(super) enum TimeframeUnit {
    Seconds,
    Minutes,
    Days,
    Weeks,
    Months,
}

#[derive(Debug, Clone, Copy)]
pub(super) struct TimeframeSpec {
    unit: TimeframeUnit,
    multiplier: i64,
}

impl TimeframeSpec {
    pub(super) fn align_start(&self, timestamp_ms: i64) -> Option<i64> {
        match self.unit {
            TimeframeUnit::Seconds => {
                let step_ms = self.multiplier * 1000;
                let aligned = timestamp_ms.div_euclid(step_ms) * step_ms;
                Some(aligned)
            }
            TimeframeUnit::Minutes => {
                let step_ms = self.multiplier * 60 * 1000;
                let aligned = timestamp_ms.div_euclid(step_ms) * step_ms;
                Some(aligned)
            }
            TimeframeUnit::Days => {
                let dt = Utc.timestamp_millis_opt(timestamp_ms).single()?;
                let date = dt.date_naive();
                let epoch = NaiveDate::from_ymd_opt(1970, 1, 1)?;
                let days_since = date.signed_duration_since(epoch).num_days();
                let aligned_days = days_since.div_euclid(self.multiplier) * self.multiplier;
                let aligned_date = epoch + Duration::days(aligned_days);
                let naive =
                    NaiveDateTime::new(aligned_date, chrono::NaiveTime::from_hms_opt(0, 0, 0)?);
                Some(naive.and_utc().timestamp_millis())
            }
            TimeframeUnit::Weeks => {
                let dt = Utc.timestamp_millis_opt(timestamp_ms).single()?;
                let date = dt.date_naive();
                let weekday = date.weekday().num_days_from_monday() as i64;
                let week_start = date - Duration::days(weekday);
                let epoch = NaiveDate::from_ymd_opt(1970, 1, 5)?;
                let weeks_since = week_start
                    .signed_duration_since(epoch)
                    .num_days()
                    .div_euclid(7);
                let aligned_weeks = weeks_since.div_euclid(self.multiplier) * self.multiplier;
                let aligned_date = epoch + Duration::weeks(aligned_weeks);
                let naive =
                    NaiveDateTime::new(aligned_date, chrono::NaiveTime::from_hms_opt(0, 0, 0)?);
                Some(naive.and_utc().timestamp_millis())
            }
            TimeframeUnit::Months => {
                let dt = Utc.timestamp_millis_opt(timestamp_ms).single()?;
                let year = dt.year();
                let month = dt.month() as i32;
                let months_since_epoch = (year - 1970) * 12 + (month - 1);
                let aligned_months =
                    months_since_epoch.div_euclid(self.multiplier as i32) * self.multiplier as i32;
                let aligned_year = 1970 + aligned_months.div_euclid(12);
                let aligned_month = aligned_months.rem_euclid(12) + 1;
                let aligned_date = NaiveDate::from_ymd_opt(aligned_year, aligned_month as u32, 1)?;
                let naive =
                    NaiveDateTime::new(aligned_date, chrono::NaiveTime::from_hms_opt(0, 0, 0)?);
                Some(naive.and_utc().timestamp_millis())
            }
        }
    }

    pub(super) fn bar_end(&self, start_ms: i64) -> Option<i64> {
        match self.unit {
            TimeframeUnit::Seconds => Some(start_ms + self.multiplier * 1000),
            TimeframeUnit::Minutes => Some(start_ms + self.multiplier * 60 * 1000),
            TimeframeUnit::Days => Some(start_ms + self.multiplier * 86_400_000),
            TimeframeUnit::Weeks => Some(start_ms + self.multiplier * 7 * 86_400_000),
            TimeframeUnit::Months => add_months(start_ms, self.multiplier),
        }
    }
}

pub(super) fn chart_type_from_timeframe(timeframe: &str) -> ChartType {
    let synthetic = format!("X@{}", timeframe.trim());
    ChartType::from_ticker(&synthetic).1
}

pub fn chart_suffix_from_timeframe(timeframe: &str) -> Option<String> {
    let trimmed = timeframe.trim();
    if trimmed.is_empty() {
        return None;
    }
    match chart_type_from_timeframe(trimmed) {
        ChartType::Standard | ChartType::HeikinAshi => None,
        _ => Some(trimmed.to_string()),
    }
}

pub(super) fn is_price_based_timeframe(timeframe: &str) -> bool {
    matches!(
        chart_type_from_timeframe(timeframe),
        ChartType::Renko { .. }
            | ChartType::Kagi { .. }
            | ChartType::LineBreak { .. }
            | ChartType::PointFigure { .. }
            | ChartType::Range { .. }
    )
}

pub(super) fn parse_timeframe_spec(raw: &str) -> Result<TimeframeSpec, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Empty timeframe".to_string());
    }

    // Check original case for the last character to distinguish 'm' (minutes) from 'M' (months)
    let original_last = trimmed.chars().last().unwrap_or('0');

    let upper = trimmed.to_uppercase();
    if upper.ends_with('T') {
        return Err("Tick-based timeframe not supported for time aggregation".to_string());
    }

    let last = upper.chars().last().unwrap_or('0');
    if last.is_ascii_digit() {
        let multiplier = upper
            .parse::<i64>()
            .map_err(|_| "Invalid timeframe".to_string())?;
        if multiplier <= 0 {
            return Err("Invalid timeframe".to_string());
        }
        return Ok(TimeframeSpec {
            unit: TimeframeUnit::Minutes,
            multiplier,
        });
    }

    let number = &upper[..upper.len().saturating_sub(1)];
    let multiplier = if number.is_empty() {
        1
    } else {
        number
            .parse::<i64>()
            .map_err(|_| "Invalid timeframe".to_string())?
    };
    if multiplier <= 0 {
        return Err("Invalid timeframe".to_string());
    }

    // Use original case to distinguish 'm' (minutes) from 'M' (months)
    let unit = match original_last {
        's' | 'S' => TimeframeUnit::Seconds,
        'm' => TimeframeUnit::Minutes,       // lowercase 'm' = minutes
        'h' | 'H' => TimeframeUnit::Minutes, // hours -> convert to minutes
        'd' | 'D' => TimeframeUnit::Days,
        'w' | 'W' => TimeframeUnit::Weeks,
        'M' => TimeframeUnit::Months, // uppercase 'M' = months
        _ => return Err("Invalid timeframe".to_string()),
    };

    // Convert hours to minutes
    let multiplier = if original_last == 'h' || original_last == 'H' {
        multiplier * 60
    } else {
        multiplier
    };

    Ok(TimeframeSpec { unit, multiplier })
}

pub fn timeframe_close_time_ms(timeframe: &str, start_ms: i64) -> Option<i64> {
    let spec = parse_timeframe_spec(timeframe).ok()?;
    spec.bar_end(start_ms)
}

fn add_months(start_ms: i64, months: i64) -> Option<i64> {
    let dt = Utc.timestamp_millis_opt(start_ms).single()?;
    let date = dt.date_naive();
    let total_months = date.year() * 12 + date.month() as i32 - 1 + months as i32;
    let year = total_months.div_euclid(12);
    let month = total_months.rem_euclid(12) + 1;
    let new_date = NaiveDate::from_ymd_opt(year, month as u32, 1)?;
    let naive = NaiveDateTime::new(new_date, dt.time());
    Some(naive.and_utc().timestamp_millis())
}

pub(super) fn parse_tick_count(raw: &str) -> Result<u64, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Empty timeframe".to_string());
    }
    let upper = trimmed.to_uppercase();
    if !upper.ends_with('T') {
        return Err("Not a tick timeframe".to_string());
    }
    let number = &upper[..upper.len().saturating_sub(1)];
    let ticks = if number.is_empty() {
        1
    } else {
        number
            .parse::<u64>()
            .map_err(|_| "Invalid tick timeframe".to_string())?
    };
    if ticks == 0 {
        return Err("Invalid tick timeframe".to_string());
    }
    Ok(ticks)
}
