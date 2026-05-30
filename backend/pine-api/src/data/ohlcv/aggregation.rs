use super::*;

const ONE_MINUTE_MS: i64 = 60_000;
const MAX_DERIVED_INTRADAY_MS: i64 = 12 * 60 * ONE_MINUTE_MS;

impl DataProvider {
    pub(super) async fn try_load_ohlcv_from_canonical_one_minute(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Option<Vec<Bar>> {
        if !self.inner.binance_data_vision_derive_intraday_from_1m {
            return None;
        }
        let target_ms = derivable_intraday_timeframe_ms(timeframe)?;
        let (source_start, source_end) =
            one_minute_source_range(start_time, end_time, limit, target_ms)?;

        self.maybe_backfill_ohlcv_from_data_vision(
            symbol,
            "1m",
            Some(source_start),
            Some(source_end),
            None,
        )
        .await;

        let source = match self
            .load_ohlcv_from_db(symbol, "1m", Some(source_start), Some(source_end), None)
            .await
        {
            Ok(Some(source)) => source,
            Ok(None) => return None,
            Err(err) => {
                record_cache_error("ohlcv", "1m_derived");
                tracing::warn!(
                    symbol = %symbol,
                    timeframe = %timeframe,
                    error = %err,
                    "Failed to read canonical 1m OHLCV for derived timeframe"
                );
                return None;
            }
        };

        let bars = aggregate_one_minute_bars(&source, target_ms, start_time, end_time, limit);
        if bars_cover_request(&bars, timeframe, start_time, end_time, limit) {
            Some(bars)
        } else {
            record_cache_result("ohlcv", "1m_derived", false);
            None
        }
    }
}

fn derivable_intraday_timeframe_ms(timeframe: &str) -> Option<i64> {
    let timeframe_ms = timeframe_millis(timeframe)?;
    (timeframe_ms > ONE_MINUTE_MS
        && timeframe_ms <= MAX_DERIVED_INTRADAY_MS
        && timeframe_ms % ONE_MINUTE_MS == 0)
        .then_some(timeframe_ms)
}

fn one_minute_source_range(
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
    target_ms: i64,
) -> Option<(i64, i64)> {
    let end = end_time?;
    let last_bucket = align_down(end, target_ms);
    let first_bucket = match start_time {
        Some(start) => align_down(start, target_ms),
        None => {
            let limit = limit?.max(1) as i64;
            last_bucket.saturating_sub(limit.saturating_sub(1).saturating_mul(target_ms))
        }
    };
    if first_bucket > last_bucket {
        return None;
    }
    Some((
        first_bucket,
        last_bucket
            .saturating_add(target_ms)
            .saturating_sub(ONE_MINUTE_MS),
    ))
}

fn aggregate_one_minute_bars(
    source: &[Bar],
    target_ms: i64,
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
) -> Vec<Bar> {
    if source.is_empty() || target_ms <= ONE_MINUTE_MS || target_ms % ONE_MINUTE_MS != 0 {
        return Vec::new();
    }

    let expected_minutes = (target_ms / ONE_MINUTE_MS) as usize;
    let mut out = Vec::new();
    let mut index = 0usize;

    while index < source.len() {
        let bucket = align_down(source[index].time, target_ms);
        let bucket_end = bucket
            .saturating_add(target_ms)
            .saturating_sub(ONE_MINUTE_MS);
        let mut end = index;
        while end < source.len()
            && source[end].time >= bucket
            && source[end].time <= bucket_end
            && align_down(source[end].time, target_ms) == bucket
        {
            end += 1;
        }

        let slice = &source[index..end];
        if slice.len() == expected_minutes && one_minute_slice_is_contiguous(slice) {
            if start_time
                .map(|start| bucket < align_down(start, target_ms))
                .unwrap_or(false)
            {
                index = end;
                continue;
            }
            if end_time
                .map(|finish| bucket > align_down(finish, target_ms))
                .unwrap_or(false)
            {
                break;
            }

            let first = &slice[0];
            let last = &slice[slice.len() - 1];
            out.push(Bar {
                time: bucket,
                open: first.open,
                high: slice
                    .iter()
                    .map(|bar| bar.high)
                    .fold(f64::NEG_INFINITY, f64::max),
                low: slice
                    .iter()
                    .map(|bar| bar.low)
                    .fold(f64::INFINITY, f64::min),
                close: last.close,
                close_time: Some(bucket.saturating_add(target_ms)),
                volume: slice.iter().map(|bar| bar.volume).sum(),
            });
        }

        index = end;
    }

    if let Some(limit) = limit {
        let limit = limit as usize;
        if out.len() > limit && start_time.is_none() {
            out = out[out.len() - limit..].to_vec();
        } else if out.len() > limit {
            out.truncate(limit);
        }
    }
    out
}

fn one_minute_slice_is_contiguous(slice: &[Bar]) -> bool {
    slice.windows(2).all(|window| {
        window[1]
            .time
            .checked_sub(window[0].time)
            .map(|delta| delta == ONE_MINUTE_MS)
            .unwrap_or(false)
    })
}

fn align_down(value: i64, step: i64) -> i64 {
    value.div_euclid(step).saturating_mul(step)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bar(minute: i64, open: f64, high: f64, low: f64, close: f64, volume: f64) -> Bar {
        Bar {
            time: minute * ONE_MINUTE_MS,
            open,
            high,
            low,
            close,
            close_time: Some((minute + 1) * ONE_MINUTE_MS),
            volume,
        }
    }

    #[test]
    fn only_derives_supported_intraday_timeframes() {
        assert_eq!(
            derivable_intraday_timeframe_ms("5m"),
            Some(5 * ONE_MINUTE_MS)
        );
        assert_eq!(
            derivable_intraday_timeframe_ms("1h"),
            Some(60 * ONE_MINUTE_MS)
        );
        assert_eq!(
            derivable_intraday_timeframe_ms("12h"),
            Some(720 * ONE_MINUTE_MS)
        );
        assert_eq!(derivable_intraday_timeframe_ms("1m"), None);
        assert_eq!(derivable_intraday_timeframe_ms("1d"), None);
        assert_eq!(derivable_intraday_timeframe_ms("1w"), None);
        assert_eq!(derivable_intraday_timeframe_ms("1M"), None);
    }

    #[test]
    fn expands_target_range_to_complete_source_minutes() {
        let (start, end) = one_minute_source_range(
            Some(7 * ONE_MINUTE_MS),
            Some(15 * ONE_MINUTE_MS),
            None,
            5 * ONE_MINUTE_MS,
        )
        .unwrap();

        assert_eq!(start, 5 * ONE_MINUTE_MS);
        assert_eq!(end, 19 * ONE_MINUTE_MS);
    }

    #[test]
    fn aggregates_complete_one_minute_groups() {
        let source = vec![
            bar(0, 1.0, 2.0, 0.5, 1.5, 10.0),
            bar(1, 1.5, 3.0, 1.0, 2.5, 11.0),
            bar(2, 2.5, 2.8, 1.8, 2.0, 12.0),
            bar(3, 2.0, 2.2, 1.2, 1.7, 13.0),
            bar(4, 1.7, 2.4, 1.4, 2.1, 14.0),
        ];

        let bars = aggregate_one_minute_bars(&source, 5 * ONE_MINUTE_MS, Some(0), Some(0), None);

        assert_eq!(bars.len(), 1);
        assert_eq!(bars[0].time, 0);
        assert_eq!(bars[0].open, 1.0);
        assert_eq!(bars[0].high, 3.0);
        assert_eq!(bars[0].low, 0.5);
        assert_eq!(bars[0].close, 2.1);
        assert_eq!(bars[0].volume, 60.0);
    }

    #[test]
    fn skips_incomplete_groups() {
        let source = vec![
            bar(0, 1.0, 2.0, 0.5, 1.5, 10.0),
            bar(1, 1.5, 3.0, 1.0, 2.5, 11.0),
            bar(3, 2.0, 2.2, 1.2, 1.7, 13.0),
            bar(4, 1.7, 2.4, 1.4, 2.1, 14.0),
        ];

        let bars = aggregate_one_minute_bars(&source, 5 * ONE_MINUTE_MS, Some(0), Some(0), None);

        assert!(bars.is_empty());
    }

    #[tokio::test]
    #[ignore = "downloads Binance Data Vision archives for parity validation"]
    async fn data_vision_daily_archives_match_derived_intraday_timeframes() {
        let symbol = "BTCUSDT";
        let date = chrono::NaiveDate::from_ymd_opt(2025, 1, 15).unwrap();
        let one_minute = download_data_vision_daily_klines(symbol, "1m", date).await;
        assert_eq!(one_minute.len(), 24 * 60);

        for timeframe in ["5m", "15m", "1h", "4h"] {
            let target_ms = derivable_intraday_timeframe_ms(timeframe).unwrap();
            let expected = download_data_vision_daily_klines(symbol, timeframe, date).await;
            let actual = aggregate_one_minute_bars(
                &one_minute,
                target_ms,
                Some(
                    date.and_hms_opt(0, 0, 0)
                        .unwrap()
                        .and_utc()
                        .timestamp_millis(),
                ),
                Some(
                    date.and_hms_opt(23, 59, 59)
                        .unwrap()
                        .and_utc()
                        .timestamp_millis(),
                ),
                None,
            );

            assert_eq!(
                actual.len(),
                expected.len(),
                "bar count mismatch for {timeframe}"
            );
            for (index, (actual, expected)) in actual.iter().zip(expected.iter()).enumerate() {
                assert_eq!(
                    actual.time, expected.time,
                    "time mismatch for {timeframe} #{index}"
                );
                assert_float_eq(actual.open, expected.open, timeframe, index, "open");
                assert_float_eq(actual.high, expected.high, timeframe, index, "high");
                assert_float_eq(actual.low, expected.low, timeframe, index, "low");
                assert_float_eq(actual.close, expected.close, timeframe, index, "close");
                assert_float_eq(actual.volume, expected.volume, timeframe, index, "volume");
            }
            println!(
                "validated {symbol} {timeframe} {}: {} bars derived from 1m match Data Vision",
                date,
                actual.len()
            );
        }
    }

    async fn download_data_vision_daily_klines(
        symbol: &str,
        timeframe: &str,
        date: chrono::NaiveDate,
    ) -> Vec<Bar> {
        let file_name = format!(
            "{symbol}-{timeframe}-{:04}-{:02}-{:02}.zip",
            date.year(),
            date.month(),
            date.day()
        );
        let url = format!(
            "https://data.binance.vision/data/spot/daily/klines/{symbol}/{timeframe}/{file_name}"
        );
        let checksum_url = format!("{url}.CHECKSUM");
        let client = reqwest::Client::new();
        let checksum_text = client
            .get(&checksum_url)
            .send()
            .await
            .unwrap()
            .error_for_status()
            .unwrap()
            .text()
            .await
            .unwrap();
        let expected_checksum = checksum_text.split_whitespace().next().unwrap().to_string();
        let zip_bytes = client
            .get(&url)
            .send()
            .await
            .unwrap()
            .error_for_status()
            .unwrap()
            .bytes()
            .await
            .unwrap();

        let mut hasher = sha2::Sha256::new();
        use sha2::Digest as _;
        hasher.update(&zip_bytes);
        assert_eq!(hex::encode(hasher.finalize()), expected_checksum);

        parse_data_vision_kline_zip(zip_bytes.as_ref())
    }

    fn parse_data_vision_kline_zip(zip_bytes: &[u8]) -> Vec<Bar> {
        let reader = std::io::Cursor::new(zip_bytes);
        let mut archive = zip::ZipArchive::new(reader).unwrap();
        let csv_index = (0..archive.len())
            .find(|index| archive.by_index(*index).unwrap().name().ends_with(".csv"))
            .unwrap();
        let file = archive.by_index(csv_index).unwrap();
        let mut reader = csv::ReaderBuilder::new()
            .has_headers(false)
            .from_reader(file);
        let mut bars = Vec::new();
        for record in reader.records() {
            let record = record.unwrap();
            let open_time = normalize_test_timestamp_ms(record.get(0).unwrap().parse().unwrap());
            bars.push(Bar {
                time: open_time,
                open: record.get(1).unwrap().parse().unwrap(),
                high: record.get(2).unwrap().parse().unwrap(),
                low: record.get(3).unwrap().parse().unwrap(),
                close: record.get(4).unwrap().parse().unwrap(),
                volume: record.get(5).unwrap().parse().unwrap(),
                close_time: None,
            });
        }
        bars.sort_by_key(|bar| bar.time);
        bars
    }

    fn normalize_test_timestamp_ms(raw: i64) -> i64 {
        if raw >= 10_000_000_000_000 {
            raw / 1000
        } else {
            raw
        }
    }

    fn assert_float_eq(actual: f64, expected: f64, timeframe: &str, index: usize, field: &str) {
        let tolerance = if field == "volume" { 1e-8 } else { 0.0 };
        assert!(
            (actual - expected).abs() <= tolerance,
            "{field} mismatch for {timeframe} #{index}: actual={actual}, expected={expected}"
        );
    }
}
