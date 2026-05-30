use chrono::{Datelike, NaiveDate, Utc};

use super::*;
use crate::market_data_import::{
    BinanceKlineImportRequest, BinanceKlineImporter, MarketDataImportError,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct BackfillMonth {
    year: i32,
    month: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct BackfillDay {
    year: i32,
    month: u32,
    day: u32,
}

impl DataProvider {
    pub(super) async fn maybe_backfill_ohlcv_from_data_vision(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> bool {
        if !self.inner.binance_data_vision_backfill_enabled || self.db_pool().is_none() {
            return false;
        }

        let now_ms = Utc::now().timestamp_millis();
        let months = data_vision_backfill_months(
            start_time,
            end_time,
            limit,
            timeframe,
            now_ms,
            self.inner.binance_data_vision_max_auto_months,
        )
        .unwrap_or_default();
        let days = data_vision_backfill_days(
            start_time,
            end_time,
            limit,
            timeframe,
            now_ms,
            self.inner
                .binance_data_vision_max_auto_months
                .saturating_mul(31),
        )
        .unwrap_or_default();
        if months.is_empty() && days.is_empty() {
            return false;
        }

        let pool = match self.db_pool() {
            Some(pool) => pool.clone(),
            None => return false,
        };
        let importer =
            BinanceKlineImporter::with_base_url(pool, self.inner.binance_data_vision_url.clone());
        let mut imported_or_known = false;

        for month in months {
            let mut request =
                BinanceKlineImportRequest::monthly(symbol, timeframe, month.year, month.month);
            request.strict_gaps = self.inner.binance_data_vision_strict_gaps;

            let started = std::time::Instant::now();
            match importer.import_monthly_klines(request).await {
                Ok(summary) => {
                    record_external_latency(
                        "binance_data_vision",
                        "monthly_klines",
                        "ok",
                        started.elapsed().as_secs_f64(),
                    );
                    imported_or_known = true;
                    tracing::info!(
                        symbol = %summary.symbol,
                        timeframe = %summary.timeframe,
                        period_start = %summary.period_start,
                        skipped = summary.skipped,
                        rows_seen = summary.stats.rows_seen,
                        rows_inserted = summary.stats.rows_inserted,
                        rows_updated = summary.stats.rows_updated,
                        gaps_detected = summary.stats.gaps_detected,
                        "Binance Data Vision OHLCV backfill month is available"
                    );
                }
                Err(MarketDataImportError::HttpStatus { status, url })
                    if status.as_u16() == 404 =>
                {
                    record_external_latency(
                        "binance_data_vision",
                        "monthly_klines",
                        "not_found",
                        started.elapsed().as_secs_f64(),
                    );
                    tracing::debug!(
                        symbol = %symbol,
                        timeframe = %timeframe,
                        year = month.year,
                        month = month.month,
                        url = %url,
                        "Binance Data Vision monthly archive is not available; trying daily archives before REST fallback"
                    );
                    imported_or_known |= self
                        .backfill_data_vision_days(
                            &importer,
                            symbol,
                            timeframe,
                            monthly_fallback_days(
                                start_time,
                                end_time,
                                limit,
                                timeframe,
                                now_ms,
                                month,
                                self.inner
                                    .binance_data_vision_max_auto_months
                                    .saturating_mul(31),
                            )
                            .unwrap_or_default(),
                        )
                        .await;
                }
                Err(err) => {
                    record_external_latency(
                        "binance_data_vision",
                        "monthly_klines",
                        "error",
                        started.elapsed().as_secs_f64(),
                    );
                    tracing::warn!(
                        symbol = %symbol,
                        timeframe = %timeframe,
                        year = month.year,
                        month = month.month,
                        error = %err,
                        "Binance Data Vision OHLCV backfill failed; REST fallback remains active"
                    );
                }
            }
        }

        imported_or_known |= self
            .backfill_data_vision_days(&importer, symbol, timeframe, days)
            .await;

        imported_or_known
    }

    async fn backfill_data_vision_days(
        &self,
        importer: &BinanceKlineImporter,
        symbol: &str,
        timeframe: &str,
        days: Vec<BackfillDay>,
    ) -> bool {
        let mut imported_or_known = false;
        for day in days {
            let mut request =
                BinanceKlineImportRequest::daily(symbol, timeframe, day.year, day.month, day.day);
            request.strict_gaps = self.inner.binance_data_vision_strict_gaps;

            let started = std::time::Instant::now();
            match importer.import_monthly_klines(request).await {
                Ok(summary) => {
                    record_external_latency(
                        "binance_data_vision",
                        "daily_klines",
                        "ok",
                        started.elapsed().as_secs_f64(),
                    );
                    imported_or_known = true;
                    tracing::info!(
                        symbol = %summary.symbol,
                        timeframe = %summary.timeframe,
                        period_start = %summary.period_start,
                        skipped = summary.skipped,
                        rows_seen = summary.stats.rows_seen,
                        rows_inserted = summary.stats.rows_inserted,
                        rows_updated = summary.stats.rows_updated,
                        gaps_detected = summary.stats.gaps_detected,
                        "Binance Data Vision OHLCV backfill day is available"
                    );
                }
                Err(MarketDataImportError::HttpStatus { status, url })
                    if status.as_u16() == 404 =>
                {
                    record_external_latency(
                        "binance_data_vision",
                        "daily_klines",
                        "not_found",
                        started.elapsed().as_secs_f64(),
                    );
                    tracing::debug!(
                        symbol = %symbol,
                        timeframe = %timeframe,
                        year = day.year,
                        month = day.month,
                        day = day.day,
                        url = %url,
                        "Binance Data Vision daily archive is not available; REST fallback remains active"
                    );
                }
                Err(err) => {
                    record_external_latency(
                        "binance_data_vision",
                        "daily_klines",
                        "error",
                        started.elapsed().as_secs_f64(),
                    );
                    tracing::warn!(
                        symbol = %symbol,
                        timeframe = %timeframe,
                        year = day.year,
                        month = day.month,
                        day = day.day,
                        error = %err,
                        "Binance Data Vision daily OHLCV backfill failed; REST fallback remains active"
                    );
                }
            }
        }
        imported_or_known
    }
}

fn data_vision_backfill_months(
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
    timeframe: &str,
    now_ms: i64,
    max_months: u32,
) -> Option<Vec<BackfillMonth>> {
    if max_months == 0 {
        return None;
    }

    let (start_bound, end_bound) = bounded_request_range(start_time, end_time, limit, timeframe)?;

    let current_month = month_start_from_ms(now_ms)?;
    let first_month = month_start_from_ms(start_bound)?;
    let requested_last_month = month_start_from_ms(end_bound)?;
    let last_completed_month = previous_month(current_month)?;
    let last_month = if requested_last_month >= current_month {
        last_completed_month
    } else {
        requested_last_month
    };

    if first_month > last_month {
        return None;
    }

    let mut months = Vec::new();
    let mut cursor = first_month;
    while cursor <= last_month {
        if months.len() >= max_months as usize {
            tracing::warn!(
                requested_start = %first_month,
                requested_end = %last_month,
                max_months,
                "Skipping Binance Data Vision auto backfill because the request exceeds the safety cap"
            );
            return None;
        }
        months.push(BackfillMonth {
            year: cursor.year(),
            month: cursor.month(),
        });
        cursor = next_month(cursor)?;
    }
    Some(months)
}

fn data_vision_backfill_days(
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
    timeframe: &str,
    now_ms: i64,
    max_days: u32,
) -> Option<Vec<BackfillDay>> {
    let current_month = month_start_from_ms(now_ms)?;
    days_in_range_for_month(
        start_time,
        end_time,
        limit,
        timeframe,
        now_ms,
        current_month,
        max_days,
    )
}

fn monthly_fallback_days(
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
    timeframe: &str,
    now_ms: i64,
    month: BackfillMonth,
    max_days: u32,
) -> Option<Vec<BackfillDay>> {
    let month_start = NaiveDate::from_ymd_opt(month.year, month.month, 1)?;
    days_in_range_for_month(
        start_time,
        end_time,
        limit,
        timeframe,
        now_ms,
        month_start,
        max_days,
    )
}

fn days_in_range_for_month(
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
    timeframe: &str,
    now_ms: i64,
    month_start: NaiveDate,
    max_days: u32,
) -> Option<Vec<BackfillDay>> {
    if max_days == 0 {
        return None;
    }
    let (start_bound, end_bound) = bounded_request_range(start_time, end_time, limit, timeframe)?;
    let today = chrono::DateTime::<Utc>::from_timestamp_millis(now_ms)?.date_naive();
    let latest_completed_day = today.checked_sub_signed(chrono::Duration::days(1))?;
    let month_end_exclusive = next_month(month_start)?;
    let mut first_day = date_from_ms(start_bound)?.max(month_start);
    let last_requested_day = date_from_ms(end_bound)?;
    let last_day = last_requested_day
        .min(month_end_exclusive.checked_sub_signed(chrono::Duration::days(1))?)
        .min(latest_completed_day);

    if first_day > last_day {
        return None;
    }

    let mut days = Vec::new();
    while first_day <= last_day {
        if days.len() >= max_days as usize {
            tracing::warn!(
                requested_start = %first_day,
                requested_end = %last_day,
                max_days,
                "Skipping Binance Data Vision daily auto backfill because the request exceeds the safety cap"
            );
            return None;
        }
        days.push(BackfillDay {
            year: first_day.year(),
            month: first_day.month(),
            day: first_day.day(),
        });
        first_day = first_day.checked_add_signed(chrono::Duration::days(1))?;
    }
    Some(days)
}

fn bounded_request_range(
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
    timeframe: &str,
) -> Option<(i64, i64)> {
    let end_bound = end_time?;
    let start_bound = match start_time {
        Some(start) => start,
        None => {
            let limit = limit?.max(1) as i64;
            let timeframe_ms = timeframe_millis(timeframe)?;
            let span = limit.saturating_sub(1).saturating_mul(timeframe_ms);
            end_bound.saturating_sub(span)
        }
    };
    (start_bound <= end_bound).then_some((start_bound, end_bound))
}

fn month_start_from_ms(timestamp_ms: i64) -> Option<NaiveDate> {
    let date = date_from_ms(timestamp_ms)?;
    NaiveDate::from_ymd_opt(date.year(), date.month(), 1)
}

fn date_from_ms(timestamp_ms: i64) -> Option<NaiveDate> {
    Some(chrono::DateTime::<Utc>::from_timestamp_millis(timestamp_ms)?.date_naive())
}

fn next_month(date: NaiveDate) -> Option<NaiveDate> {
    let (year, month) = if date.month() == 12 {
        (date.year() + 1, 1)
    } else {
        (date.year(), date.month() + 1)
    };
    NaiveDate::from_ymd_opt(year, month, 1)
}

fn previous_month(date: NaiveDate) -> Option<NaiveDate> {
    let (year, month) = if date.month() == 1 {
        (date.year() - 1, 12)
    } else {
        (date.year(), date.month() - 1)
    };
    NaiveDate::from_ymd_opt(year, month, 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ms(year: i32, month: u32, day: u32) -> i64 {
        NaiveDate::from_ymd_opt(year, month, day)
            .unwrap()
            .and_hms_opt(0, 0, 0)
            .unwrap()
            .and_utc()
            .timestamp_millis()
    }

    #[test]
    fn picks_completed_months_for_bounded_historical_range() {
        let months = data_vision_backfill_months(
            Some(ms(2025, 1, 15)),
            Some(ms(2025, 3, 10)),
            None,
            "1m",
            ms(2025, 5, 1),
            12,
        )
        .unwrap();

        assert_eq!(
            months,
            vec![
                BackfillMonth {
                    year: 2025,
                    month: 1
                },
                BackfillMonth {
                    year: 2025,
                    month: 2
                },
                BackfillMonth {
                    year: 2025,
                    month: 3
                }
            ]
        );
    }

    #[test]
    fn never_auto_backfills_current_month() {
        let months = data_vision_backfill_months(
            Some(ms(2025, 4, 1)),
            Some(ms(2025, 5, 20)),
            None,
            "1m",
            ms(2025, 5, 21),
            12,
        )
        .unwrap();

        assert_eq!(
            months,
            vec![BackfillMonth {
                year: 2025,
                month: 4
            }]
        );
    }

    #[test]
    fn picks_completed_daily_archives_for_current_month() {
        let days = data_vision_backfill_days(
            Some(ms(2025, 5, 1)),
            Some(ms(2025, 5, 20)),
            None,
            "1m",
            ms(2025, 5, 21),
            31,
        )
        .unwrap();

        assert_eq!(days.first().unwrap().day, 1);
        assert_eq!(days.last().unwrap().day, 20);
    }

    #[test]
    fn never_auto_backfills_current_day() {
        let days = data_vision_backfill_days(
            Some(ms(2025, 5, 20)),
            Some(ms(2025, 5, 21)),
            None,
            "1m",
            ms(2025, 5, 21),
            31,
        )
        .unwrap();

        assert_eq!(
            days,
            vec![BackfillDay {
                year: 2025,
                month: 5,
                day: 20
            }]
        );
    }

    #[test]
    fn derives_start_from_end_and_limit_for_fixed_intervals() {
        let months = data_vision_backfill_months(
            None,
            Some(ms(2025, 3, 1)),
            Some(60 * 24 * 40),
            "1m",
            ms(2025, 5, 1),
            12,
        )
        .unwrap();

        assert_eq!(months.first().unwrap().month, 1);
        assert_eq!(months.last().unwrap().month, 3);
    }

    #[test]
    fn skips_when_request_exceeds_safety_cap() {
        assert!(data_vision_backfill_months(
            Some(ms(2024, 1, 1)),
            Some(ms(2025, 1, 1)),
            None,
            "1m",
            ms(2025, 5, 1),
            3,
        )
        .is_none());
    }
}
