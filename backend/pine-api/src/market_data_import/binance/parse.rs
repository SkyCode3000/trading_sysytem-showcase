use std::io::{Read, Write};

use sha2::{Digest, Sha256};
use zip::ZipArchive;

use super::{GapSample, ImportStats, MarketDataImportError};

const COPY_CHUNK_TARGET_BYTES: usize = 8 * 1024 * 1024;
const MAX_RECORDED_GAPS: usize = 256;

#[derive(Debug)]
pub(super) struct ParsedArchive {
    pub(super) copy_chunks: Vec<Vec<u8>>,
    pub(super) stats: ImportStats,
    pub(super) gap_samples: Vec<GapSample>,
}

pub(super) fn parse_monthly_kline_zip(
    zip_bytes: &[u8],
    symbol: &str,
    timeframe: &str,
    interval_ms: Option<i64>,
) -> Result<ParsedArchive, MarketDataImportError> {
    let reader = std::io::Cursor::new(zip_bytes);
    let mut archive = ZipArchive::new(reader)?;
    let csv_index = find_csv_file_index(&mut archive)?;
    let mut file = archive.by_index(csv_index)?;
    let mut csv_bytes = Vec::with_capacity(file.size() as usize);
    file.read_to_end(&mut csv_bytes)
        .map_err(|err| csv::Error::from(std::io::Error::new(err.kind(), err.to_string())))?;

    let mut reader = csv::ReaderBuilder::new()
        .has_headers(false)
        .flexible(true)
        .from_reader(csv_bytes.as_slice());
    let mut chunks = Vec::new();
    let mut current_chunk = Vec::with_capacity(COPY_CHUNK_TARGET_BYTES);
    let mut stats = ImportStats::empty();
    let mut gap_samples = Vec::new();
    let mut previous_open_time = None;
    let mut record = csv::StringRecord::new();

    while reader.read_record(&mut record)? {
        let line = reader.position().line();
        if record.len() < 6 {
            return Err(MarketDataImportError::MissingFields { line });
        }
        let raw_open_time = parse_i64_field(record.get(0), line, "open_time")?;
        let open_time = normalize_timestamp_to_millis(raw_open_time)?;
        if let Some(previous) = previous_open_time {
            if open_time == previous {
                return Err(MarketDataImportError::DuplicateOpenTime {
                    line,
                    time: open_time,
                });
            }
            if open_time < previous {
                return Err(MarketDataImportError::OutOfOrder {
                    line,
                    previous,
                    current: open_time,
                });
            }
            if let Some(interval_ms) = interval_ms {
                let expected = previous.saturating_add(interval_ms);
                if open_time != expected {
                    let missing = open_time
                        .saturating_sub(expected)
                        .checked_div(interval_ms)
                        .unwrap_or_default()
                        .max(1);
                    stats.gaps_detected = stats.gaps_detected.saturating_add(1);
                    if gap_samples.len() < MAX_RECORDED_GAPS {
                        gap_samples.push(GapSample {
                            expected_open_time: expected,
                            actual_open_time: open_time,
                            missing_bars: missing,
                        });
                    }
                }
            }
        }
        previous_open_time = Some(open_time);
        stats.first_open_time.get_or_insert(open_time);
        stats.last_open_time = Some(open_time);

        let open = parse_float_field(record.get(1), line, "open")?;
        let high = parse_float_field(record.get(2), line, "high")?;
        let low = parse_float_field(record.get(3), line, "low")?;
        let close = parse_float_field(record.get(4), line, "close")?;
        let volume = parse_float_field(record.get(5), line, "volume")?;

        writeln!(
            &mut current_chunk,
            "{symbol},{timeframe},{open_time},{open},{high},{low},{close},{volume}"
        )
        .expect("writing to Vec<u8> should not fail");
        stats.rows_seen = stats.rows_seen.saturating_add(1);
        if current_chunk.len() >= COPY_CHUNK_TARGET_BYTES {
            chunks.push(std::mem::take(&mut current_chunk));
            current_chunk = Vec::with_capacity(COPY_CHUNK_TARGET_BYTES);
        }
    }

    if !current_chunk.is_empty() {
        chunks.push(current_chunk);
    }

    Ok(ParsedArchive {
        copy_chunks: chunks,
        stats,
        gap_samples,
    })
}

fn find_csv_file_index<R: Read + std::io::Seek>(
    archive: &mut ZipArchive<R>,
) -> Result<usize, MarketDataImportError> {
    for index in 0..archive.len() {
        let file = archive.by_index(index)?;
        if file.is_file() && file.name().ends_with(".csv") {
            return Ok(index);
        }
    }
    Err(MarketDataImportError::Zip(
        zip::result::ZipError::FileNotFound,
    ))
}

fn parse_i64_field(
    value: Option<&str>,
    line: u64,
    field: &'static str,
) -> Result<i64, MarketDataImportError> {
    let value = value.unwrap_or_default().trim();
    value
        .parse::<i64>()
        .map_err(|_| MarketDataImportError::InvalidField {
            line,
            field,
            value: value.to_string(),
        })
}

fn parse_float_field(
    value: Option<&str>,
    line: u64,
    field: &'static str,
) -> Result<f64, MarketDataImportError> {
    let value = value.unwrap_or_default().trim();
    let parsed = value
        .parse::<f64>()
        .map_err(|_| MarketDataImportError::InvalidField {
            line,
            field,
            value: value.to_string(),
        })?;
    if !parsed.is_finite() {
        return Err(MarketDataImportError::InvalidField {
            line,
            field,
            value: value.to_string(),
        });
    }
    Ok(parsed)
}

pub(super) fn normalize_timestamp_to_millis(raw: i64) -> Result<i64, MarketDataImportError> {
    if raw >= 10_000_000_000_000 {
        if raw % 1000 != 0 {
            return Err(MarketDataImportError::UnalignedTimestamp(raw));
        }
        Ok(raw / 1000)
    } else {
        Ok(raw)
    }
}

pub(super) fn normalize_symbol(raw: &str) -> Result<String, MarketDataImportError> {
    let symbol = raw.trim().to_ascii_uppercase();
    let valid = !symbol.is_empty()
        && symbol
            .chars()
            .all(|ch| ch.is_ascii_uppercase() || ch.is_ascii_digit());
    valid
        .then_some(symbol)
        .ok_or_else(|| MarketDataImportError::InvalidSymbol(raw.to_string()))
}

pub(super) fn normalize_timeframe(raw: &str) -> Result<String, MarketDataImportError> {
    let trimmed = raw.trim();
    if trimmed == "1M" || trimmed.eq_ignore_ascii_case("1mo") {
        return Ok("1mo".to_string());
    }
    let lower = trimmed.to_ascii_lowercase();
    match lower.as_str() {
        "1s" | "1m" | "3m" | "5m" | "15m" | "30m" | "1h" | "2h" | "4h" | "6h" | "8h" | "12h"
        | "1d" | "3d" | "1w" => Ok(lower),
        _ => Err(MarketDataImportError::InvalidTimeframe(raw.to_string())),
    }
}

pub(super) fn timeframe_millis(timeframe: &str) -> Option<i64> {
    let split = timeframe
        .find(|ch: char| !ch.is_ascii_digit())
        .filter(|idx| *idx > 0)?;
    let (amount, unit) = timeframe.split_at(split);
    let amount = amount.parse::<i64>().ok()?.max(1);
    let multiplier = match unit {
        "s" => 1_000,
        "m" => 60_000,
        "h" => 60 * 60_000,
        "d" => 24 * 60 * 60_000,
        "w" => 7 * 24 * 60 * 60_000,
        "mo" => return None,
        _ => return None,
    };
    amount.checked_mul(multiplier)
}

pub(super) fn parse_checksum_sha256(text: &str) -> Result<&str, MarketDataImportError> {
    let hash = text
        .split_whitespace()
        .next()
        .ok_or(MarketDataImportError::InvalidChecksumFile)?;
    let valid = hash.len() == 64 && hash.chars().all(|ch| ch.is_ascii_hexdigit());
    valid
        .then_some(hash)
        .ok_or(MarketDataImportError::InvalidChecksumFile)
}

pub(super) fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex::encode(hasher.finalize())
}

#[cfg(test)]
mod tests {
    use std::io::{Cursor, Write};

    use zip::write::SimpleFileOptions;

    use super::*;

    #[test]
    fn normalizes_binance_microsecond_open_times_to_millis() {
        assert_eq!(
            normalize_timestamp_to_millis(1_735_689_600_000_000).unwrap(),
            1_735_689_600_000
        );
        assert_eq!(
            normalize_timestamp_to_millis(1_735_689_600_000).unwrap(),
            1_735_689_600_000
        );
    }

    #[test]
    fn parses_checksum_hash_from_binance_checksum_file() {
        let text = "8b00f533068a7c226fcfeaf6b4f4b6a52a12ad8ed2f2fa21fe774e0dd47f9908  BTCUSDT-1m-2026-05.zip";
        assert_eq!(
            parse_checksum_sha256(text).unwrap(),
            "8b00f533068a7c226fcfeaf6b4f4b6a52a12ad8ed2f2fa21fe774e0dd47f9908"
        );
    }

    #[test]
    fn keeps_minute_and_month_timeframes_distinct() {
        assert_eq!(normalize_timeframe("1m").unwrap(), "1m");
        assert_eq!(normalize_timeframe("1M").unwrap(), "1mo");
        assert_eq!(normalize_timeframe("1mo").unwrap(), "1mo");
    }

    #[test]
    fn parses_zip_and_detects_gaps() {
        let mut zip_data = Cursor::new(Vec::new());
        {
            let mut writer = zip::ZipWriter::new(&mut zip_data);
            writer
                .start_file(
                    "BTCUSDT-1m-2026-05.csv",
                    SimpleFileOptions::default()
                        .compression_method(zip::CompressionMethod::Deflated),
                )
                .unwrap();
            writer
                .write_all(
                    b"1735689600000000,1.0,2.0,0.5,1.5,10,1735689659999999,15,1,1,1,0\n\
1735689720000000,1.5,2.5,1.0,2.0,11,1735689779999999,20,1,1,1,0\n",
                )
                .unwrap();
            writer.finish().unwrap();
        }

        let parsed =
            parse_monthly_kline_zip(zip_data.get_ref(), "BTCUSDT", "1m", Some(60_000)).unwrap();

        assert_eq!(parsed.stats.rows_seen, 2);
        assert_eq!(parsed.stats.gaps_detected, 1);
        assert_eq!(parsed.gap_samples[0].expected_open_time, 1_735_689_660_000);
        assert_eq!(parsed.gap_samples[0].actual_open_time, 1_735_689_720_000);
        assert_eq!(parsed.gap_samples[0].missing_bars, 1);
    }
}
