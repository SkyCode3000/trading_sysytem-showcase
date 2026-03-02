//! Realtime support helpers (tick aggregation, timeframe parsing)

use chrono::{Datelike, Duration, NaiveDate, NaiveDateTime, TimeZone, Utc};

use pine_runtime::chart_types::ChartType;
use pine_runtime::interpreter::Bar;

#[derive(Debug, Clone, Copy)]
enum TimeframeUnit {
    Seconds,
    Minutes,
    Days,
    Weeks,
    Months,
}

#[derive(Debug, Clone, Copy)]
struct TimeframeSpec {
    unit: TimeframeUnit,
    multiplier: i64,
}

impl TimeframeSpec {
    fn align_start(&self, timestamp_ms: i64) -> Option<i64> {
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

    fn bar_end(&self, start_ms: i64) -> Option<i64> {
        match self.unit {
            TimeframeUnit::Seconds => Some(start_ms + self.multiplier * 1000),
            TimeframeUnit::Minutes => Some(start_ms + self.multiplier * 60 * 1000),
            TimeframeUnit::Days => Some(start_ms + self.multiplier * 86_400_000),
            TimeframeUnit::Weeks => Some(start_ms + self.multiplier * 7 * 86_400_000),
            TimeframeUnit::Months => add_months(start_ms, self.multiplier),
        }
    }
}

fn chart_type_from_timeframe(timeframe: &str) -> ChartType {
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

fn is_price_based_timeframe(timeframe: &str) -> bool {
    matches!(
        chart_type_from_timeframe(timeframe),
        ChartType::Renko { .. }
            | ChartType::Kagi { .. }
            | ChartType::LineBreak { .. }
            | ChartType::PointFigure { .. }
            | ChartType::Range { .. }
    )
}

fn parse_timeframe_spec(raw: &str) -> Result<TimeframeSpec, String> {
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

fn parse_tick_count(raw: &str) -> Result<u64, String> {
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

#[derive(Debug, Clone)]
pub struct TickAggregation {
    pub bar: Bar,
    pub is_new_bar: bool,
    pub confirmed_bar: Option<Bar>,
    pub is_confirmed: bool,
    pub bar_close_time: Option<i64>,
    pub confirmed_close_time: Option<i64>,
}

#[derive(Debug, Clone)]
enum TickAggregationMode {
    TimeBased {
        spec: TimeframeSpec,
        current_start: Option<i64>,
        current_bar: Option<Bar>,
    },
    TickBased {
        ticks_per_bar: u64,
        ticks_in_bar: u64,
        current_bar: Option<Bar>,
    },
    PriceBased,
}

#[derive(Debug, Clone)]
pub struct TickAggregator {
    mode: TickAggregationMode,
}

impl TickAggregator {
    pub fn new(timeframe: &str) -> Result<Self, String> {
        if is_price_based_timeframe(timeframe) {
            return Ok(Self {
                mode: TickAggregationMode::PriceBased,
            });
        }
        if timeframe.trim().to_uppercase().ends_with('T') {
            let ticks_per_bar = parse_tick_count(timeframe)?;
            return Ok(Self {
                mode: TickAggregationMode::TickBased {
                    ticks_per_bar,
                    ticks_in_bar: 0,
                    current_bar: None,
                },
            });
        }
        let spec = parse_timeframe_spec(timeframe)?;
        Ok(Self {
            mode: TickAggregationMode::TimeBased {
                spec,
                current_start: None,
                current_bar: None,
            },
        })
    }

    pub fn update_tick(
        &mut self,
        time_ms: i64,
        price: f64,
        volume: f64,
    ) -> Result<TickAggregation, String> {
        match &mut self.mode {
            TickAggregationMode::PriceBased => {
                let bar = Bar {
                    time: time_ms,
                    open: price,
                    high: price,
                    low: price,
                    close: price,
                    close_time: None,
                    volume,
                };
                Ok(TickAggregation {
                    bar,
                    is_new_bar: true,
                    confirmed_bar: None,
                    is_confirmed: false,
                    bar_close_time: None,
                    confirmed_close_time: None,
                })
            }
            TickAggregationMode::TickBased {
                ticks_per_bar,
                ticks_in_bar,
                current_bar,
            } => {
                let mut is_new_bar = false;
                if *ticks_in_bar >= *ticks_per_bar {
                    *ticks_in_bar = 0;
                    *current_bar = None;
                }

                let mut bar = current_bar.clone().unwrap_or_else(|| {
                    is_new_bar = true;
                    Bar {
                        time: time_ms,
                        open: price,
                        high: price,
                        low: price,
                        close: price,
                        close_time: None,
                        volume: 0.0,
                    }
                });

                if is_new_bar {
                    bar.time = time_ms;
                    bar.open = price;
                    bar.high = price;
                    bar.low = price;
                    bar.close = price;
                    bar.volume = 0.0;
                } else {
                    bar.high = bar.high.max(price);
                    bar.low = bar.low.min(price);
                    bar.close = price;
                }
                bar.volume += volume;

                *ticks_in_bar = ticks_in_bar.saturating_add(1);
                let is_confirmed = *ticks_in_bar >= *ticks_per_bar;
                *current_bar = Some(bar.clone());

                Ok(TickAggregation {
                    bar,
                    is_new_bar,
                    confirmed_bar: None,
                    is_confirmed,
                    bar_close_time: is_confirmed.then_some(time_ms),
                    confirmed_close_time: None,
                })
            }
            TickAggregationMode::TimeBased {
                spec,
                current_start,
                current_bar,
            } => {
                let start = spec
                    .align_start(time_ms)
                    .ok_or_else(|| "Failed to align timeframe".to_string())?;
                match *current_start {
                    None => {
                        let bar = Bar {
                            time: start,
                            open: price,
                            high: price,
                            low: price,
                            close: price,
                            close_time: None,
                            volume,
                        };
                        *current_start = Some(start);
                        *current_bar = Some(bar.clone());
                        Ok(TickAggregation {
                            bar,
                            is_new_bar: true,
                            confirmed_bar: None,
                            is_confirmed: false,
                            bar_close_time: None,
                            confirmed_close_time: None,
                        })
                    }
                    Some(curr_start) if start == curr_start => {
                        let mut bar = current_bar.clone().unwrap_or(Bar {
                            time: start,
                            open: price,
                            high: price,
                            low: price,
                            close: price,
                            close_time: None,
                            volume: 0.0,
                        });
                        if bar.time != start {
                            bar.time = start;
                            bar.open = price;
                            bar.high = price;
                            bar.low = price;
                            bar.close = price;
                            bar.volume = 0.0;
                        }
                        bar.high = bar.high.max(price);
                        bar.low = bar.low.min(price);
                        bar.close = price;
                        bar.volume += volume;
                        *current_bar = Some(bar.clone());
                        Ok(TickAggregation {
                            bar,
                            is_new_bar: false,
                            confirmed_bar: None,
                            is_confirmed: false,
                            bar_close_time: None,
                            confirmed_close_time: None,
                        })
                    }
                    Some(curr_start) if start > curr_start => {
                        let confirmed = current_bar.clone();
                        let bar = Bar {
                            time: start,
                            open: price,
                            high: price,
                            low: price,
                            close: price,
                            close_time: None,
                            volume,
                        };
                        *current_start = Some(start);
                        *current_bar = Some(bar.clone());
                        Ok(TickAggregation {
                            bar,
                            is_new_bar: true,
                            confirmed_bar: confirmed,
                            is_confirmed: false,
                            bar_close_time: None,
                            confirmed_close_time: Some(start),
                        })
                    }
                    Some(_) => Err("Tick time is older than current bar".to_string()),
                }
            }
        }
    }

    pub fn current_bar(&self) -> Option<&Bar> {
        match &self.mode {
            TickAggregationMode::TimeBased { current_bar, .. } => current_bar.as_ref(),
            TickAggregationMode::TickBased { current_bar, .. } => current_bar.as_ref(),
            TickAggregationMode::PriceBased => None,
        }
    }

    /// Seed the aggregator with an existing bar (e.g., last historical bar)
    /// so that incoming ticks continue updating that bar instead of creating a new one
    pub fn seed_with_bar(&mut self, bar: Bar) {
        match &mut self.mode {
            TickAggregationMode::TimeBased {
                current_start,
                current_bar,
                ..
            } => {
                *current_start = Some(bar.time);
                *current_bar = Some(bar);
            }
            TickAggregationMode::TickBased {
                current_bar,
                ticks_in_bar,
                ..
            } => {
                *current_bar = Some(bar);
                // Assume 1 tick already in the bar
                *ticks_in_bar = 1;
            }
            TickAggregationMode::PriceBased => {
                // Price-based doesn't maintain state
            }
        }
    }
}
