use chrono::{Datelike, Duration, NaiveDate};
use reqwest::Client;
use sqlx::postgres::PgPool;
use sqlx::Row;
use thiserror::Error;
use uuid::Uuid;

mod parse;

use parse::{
    normalize_symbol, normalize_timeframe, parse_checksum_sha256, parse_monthly_kline_zip,
    sha256_hex, timeframe_millis, ParsedArchive,
};

const SOURCE: &str = "binance.data.vision";
const MARKET_TYPE: &str = "spot";
const DATA_KIND: &str = "klines";
const DEFAULT_BASE_URL: &str = "https://data.binance.vision";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BinanceKlineArchivePeriod {
    Monthly,
    Daily,
}

impl BinanceKlineArchivePeriod {
    fn as_str(self) -> &'static str {
        match self {
            Self::Monthly => "monthly",
            Self::Daily => "daily",
        }
    }
}

#[derive(Debug, Clone)]
pub struct BinanceKlineImportRequest {
    pub symbol: String,
    pub timeframe: String,
    pub year: i32,
    pub month: u32,
    pub day: Option<u32>,
    pub period: BinanceKlineArchivePeriod,
    pub force: bool,
    pub strict_gaps: bool,
}

impl BinanceKlineImportRequest {
    pub fn monthly(
        symbol: impl Into<String>,
        timeframe: impl Into<String>,
        year: i32,
        month: u32,
    ) -> Self {
        Self {
            symbol: symbol.into(),
            timeframe: timeframe.into(),
            year,
            month,
            day: None,
            period: BinanceKlineArchivePeriod::Monthly,
            force: false,
            strict_gaps: true,
        }
    }

    pub fn daily(
        symbol: impl Into<String>,
        timeframe: impl Into<String>,
        year: i32,
        month: u32,
        day: u32,
    ) -> Self {
        Self {
            symbol: symbol.into(),
            timeframe: timeframe.into(),
            year,
            month,
            day: Some(day),
            period: BinanceKlineArchivePeriod::Daily,
            force: false,
            strict_gaps: true,
        }
    }
}

#[derive(Debug, Clone)]
pub struct BinanceKlineImporter {
    pool: PgPool,
    client: Client,
    base_url: String,
}

#[derive(Debug, Clone)]
pub struct ImportStats {
    pub rows_seen: i64,
    pub rows_inserted: i64,
    pub rows_updated: i64,
    pub rows_unchanged: i64,
    pub duplicates_in_file: i64,
    pub gaps_detected: i64,
    pub first_open_time: Option<i64>,
    pub last_open_time: Option<i64>,
}

#[derive(Debug, Clone)]
pub struct GapSample {
    pub expected_open_time: i64,
    pub actual_open_time: i64,
    pub missing_bars: i64,
}

#[derive(Debug, Clone)]
pub struct ImportSummary {
    pub import_id: Option<Uuid>,
    pub symbol: String,
    pub timeframe: String,
    pub period_kind: String,
    pub period_start: NaiveDate,
    pub period_end: NaiveDate,
    pub url: String,
    pub checksum_sha256: String,
    pub downloaded_sha256: String,
    pub zip_bytes: i64,
    pub skipped: bool,
    pub stats: ImportStats,
}

#[derive(Debug, Error)]
pub enum MarketDataImportError {
    #[error("invalid symbol: {0}")]
    InvalidSymbol(String),
    #[error("unsupported Binance kline timeframe: {0}")]
    InvalidTimeframe(String),
    #[error("invalid import month: {year:04}-{month:02}")]
    InvalidMonth { year: i32, month: u32 },
    #[error("invalid import day: {year:04}-{month:02}-{day:02}")]
    InvalidDay { year: i32, month: u32, day: u32 },
    #[error("download failed for {url}: {source}")]
    Download {
        url: String,
        #[source]
        source: reqwest::Error,
    },
    #[error("download returned HTTP {status} for {url}")]
    HttpStatus {
        url: String,
        status: reqwest::StatusCode,
    },
    #[error("checksum file did not contain a SHA-256 hash")]
    InvalidChecksumFile,
    #[error("archive checksum mismatch: expected {expected}, got {actual}")]
    ChecksumMismatch { expected: String, actual: String },
    #[error("zip archive parse failed: {0}")]
    Zip(#[from] zip::result::ZipError),
    #[error("CSV parse failed: {0}")]
    Csv(#[from] csv::Error),
    #[error("CSV row {line} is missing required kline fields")]
    MissingFields { line: u64 },
    #[error("CSV row {line} contains invalid {field}: {value}")]
    InvalidField {
        line: u64,
        field: &'static str,
        value: String,
    },
    #[error("open time is not aligned to milliseconds after microsecond normalization: {0}")]
    UnalignedTimestamp(i64),
    #[error("CSV is not strictly ordered at row {line}: previous open time {previous}, current {current}")]
    OutOfOrder {
        line: u64,
        previous: i64,
        current: i64,
    },
    #[error("duplicate kline open time {time} at row {line}")]
    DuplicateOpenTime { line: u64, time: i64 },
    #[error("archive has {count} gap(s); rerun with --allow-gaps to import and record them")]
    GapsDetected { count: i64 },
    #[error("blocking parse task failed: {0}")]
    Join(#[from] tokio::task::JoinError),
    #[error("database error: {0}")]
    Sqlx(#[from] sqlx::Error),
}

#[derive(Debug, Clone)]
struct ArchiveLocation {
    symbol: String,
    timeframe: String,
    period: BinanceKlineArchivePeriod,
    year: i32,
    month: u32,
    day: Option<u32>,
    period_start: NaiveDate,
    period_end: NaiveDate,
    partition_start_ms: i64,
    partition_end_ms: i64,
    url: String,
    checksum_url: String,
}

impl BinanceKlineImporter {
    pub fn new(pool: PgPool) -> Self {
        Self::with_base_url(pool, DEFAULT_BASE_URL)
    }

    pub fn with_base_url(pool: PgPool, base_url: impl Into<String>) -> Self {
        Self {
            pool,
            client: Client::new(),
            base_url: base_url.into().trim_end_matches('/').to_string(),
        }
    }

    pub async fn import_monthly_klines(
        &self,
        request: BinanceKlineImportRequest,
    ) -> Result<ImportSummary, MarketDataImportError> {
        let location = self.build_location(&request)?;
        let checksum_text = self.download_text(&location.checksum_url).await?;
        let checksum_sha256 = parse_checksum_sha256(&checksum_text)?.to_string();

        if !request.force {
            if let Some(summary) = self
                .completed_import_summary(&location, &checksum_sha256)
                .await?
            {
                return Ok(summary);
            }
        }

        let zip_bytes = self.download_bytes(&location.url).await?;
        let downloaded_sha256 = sha256_hex(&zip_bytes);
        if !downloaded_sha256.eq_ignore_ascii_case(&checksum_sha256) {
            let error = MarketDataImportError::ChecksumMismatch {
                expected: checksum_sha256.clone(),
                actual: downloaded_sha256.clone(),
            };
            let stats = ImportStats::empty();
            let _ = self
                .persist_import_record(
                    &location,
                    &checksum_sha256,
                    &downloaded_sha256,
                    zip_bytes.len() as i64,
                    "failed",
                    Some(&error.to_string()),
                    &stats,
                    &[],
                )
                .await;
            return Err(error);
        }

        let parse_symbol = location.symbol.clone();
        let parse_timeframe = location.timeframe.clone();
        let interval_ms = timeframe_millis(&location.timeframe);
        let zip_for_parse = zip_bytes.clone();
        let parsed = match tokio::task::spawn_blocking(move || {
            parse_monthly_kline_zip(&zip_for_parse, &parse_symbol, &parse_timeframe, interval_ms)
        })
        .await
        {
            Ok(Ok(parsed)) => parsed,
            Ok(Err(err)) => {
                let stats = ImportStats::empty();
                let _ = self
                    .persist_import_record(
                        &location,
                        &checksum_sha256,
                        &downloaded_sha256,
                        zip_bytes.len() as i64,
                        "failed",
                        Some(&err.to_string()),
                        &stats,
                        &[],
                    )
                    .await;
                return Err(err);
            }
            Err(err) => {
                let stats = ImportStats::empty();
                let _ = self
                    .persist_import_record(
                        &location,
                        &checksum_sha256,
                        &downloaded_sha256,
                        zip_bytes.len() as i64,
                        "failed",
                        Some(&err.to_string()),
                        &stats,
                        &[],
                    )
                    .await;
                return Err(MarketDataImportError::Join(err));
            }
        };

        if request.strict_gaps && parsed.stats.gaps_detected > 0 {
            let _import_id = self
                .persist_import_record(
                    &location,
                    &checksum_sha256,
                    &downloaded_sha256,
                    zip_bytes.len() as i64,
                    "failed",
                    Some("gaps detected in Binance kline archive"),
                    &parsed.stats,
                    &parsed.gap_samples,
                )
                .await?;
            return Err(MarketDataImportError::GapsDetected {
                count: parsed.stats.gaps_detected,
            });
        }

        match self
            .merge_parsed_archive(
                &location,
                &checksum_sha256,
                &downloaded_sha256,
                zip_bytes.len() as i64,
                parsed,
            )
            .await
        {
            Ok(summary) => Ok(summary),
            Err(err) => {
                let stats = ImportStats::empty();
                let _ = self
                    .persist_import_record(
                        &location,
                        &checksum_sha256,
                        &downloaded_sha256,
                        zip_bytes.len() as i64,
                        "failed",
                        Some(&err.to_string()),
                        &stats,
                        &[],
                    )
                    .await;
                Err(err)
            }
        }
    }

    fn build_location(
        &self,
        request: &BinanceKlineImportRequest,
    ) -> Result<ArchiveLocation, MarketDataImportError> {
        let symbol = normalize_symbol(&request.symbol)?;
        let timeframe = normalize_timeframe(&request.timeframe)?;
        let partition_start = NaiveDate::from_ymd_opt(request.year, request.month, 1).ok_or(
            MarketDataImportError::InvalidMonth {
                year: request.year,
                month: request.month,
            },
        )?;
        let partition_end = next_month(partition_start)?;
        let (period_start, period_end, file_name, path_scope) = match request.period {
            BinanceKlineArchivePeriod::Monthly => {
                let file_name = format!(
                    "{}-{}-{:04}-{:02}.zip",
                    symbol, timeframe, request.year, request.month
                );
                (partition_start, partition_end, file_name, "monthly")
            }
            BinanceKlineArchivePeriod::Daily => {
                let day = request.day.ok_or(MarketDataImportError::InvalidDay {
                    year: request.year,
                    month: request.month,
                    day: 0,
                })?;
                let day_start = NaiveDate::from_ymd_opt(request.year, request.month, day).ok_or(
                    MarketDataImportError::InvalidDay {
                        year: request.year,
                        month: request.month,
                        day,
                    },
                )?;
                let file_name = format!(
                    "{}-{}-{:04}-{:02}-{:02}.zip",
                    symbol, timeframe, request.year, request.month, day
                );
                (day_start, next_day(day_start)?, file_name, "daily")
            }
        };
        let partition_start_ms = partition_start
            .and_hms_opt(0, 0, 0)
            .expect("valid midnight")
            .and_utc()
            .timestamp_millis();
        let partition_end_ms = partition_end
            .and_hms_opt(0, 0, 0)
            .expect("valid midnight")
            .and_utc()
            .timestamp_millis();
        let path = format!("data/spot/{path_scope}/klines/{symbol}/{timeframe}/{file_name}");
        let url = format!("{}/{}", self.base_url, path);
        let checksum_url = format!("{url}.CHECKSUM");
        Ok(ArchiveLocation {
            symbol,
            timeframe,
            period: request.period,
            year: request.year,
            month: request.month,
            day: request.day,
            period_start,
            period_end,
            partition_start_ms,
            partition_end_ms,
            url,
            checksum_url,
        })
    }

    async fn download_text(&self, url: &str) -> Result<String, MarketDataImportError> {
        let response = self.client.get(url).send().await.map_err(|source| {
            MarketDataImportError::Download {
                url: url.to_string(),
                source,
            }
        })?;
        let status = response.status();
        if !status.is_success() {
            return Err(MarketDataImportError::HttpStatus {
                url: url.to_string(),
                status,
            });
        }
        response
            .text()
            .await
            .map_err(|source| MarketDataImportError::Download {
                url: url.to_string(),
                source,
            })
    }

    async fn download_bytes(&self, url: &str) -> Result<Vec<u8>, MarketDataImportError> {
        let response = self.client.get(url).send().await.map_err(|source| {
            MarketDataImportError::Download {
                url: url.to_string(),
                source,
            }
        })?;
        let status = response.status();
        if !status.is_success() {
            return Err(MarketDataImportError::HttpStatus {
                url: url.to_string(),
                status,
            });
        }
        response
            .bytes()
            .await
            .map(|bytes| bytes.to_vec())
            .map_err(|source| MarketDataImportError::Download {
                url: url.to_string(),
                source,
            })
    }

    async fn completed_import_summary(
        &self,
        location: &ArchiveLocation,
        checksum_sha256: &str,
    ) -> Result<Option<ImportSummary>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, downloaded_sha256, zip_bytes, rows_seen, rows_inserted, rows_updated,
                   rows_unchanged, duplicates_in_file, gaps_detected, first_open_time, last_open_time
            FROM market_data_imports
            WHERE source = $1
              AND market_type = $2
              AND data_kind = $3
              AND period_kind = $4
              AND symbol = $5
              AND timeframe = $6
              AND period_start = $7
              AND checksum_sha256 = $8
              AND status = 'completed'
            LIMIT 1
            "#,
        )
        .bind(SOURCE)
        .bind(MARKET_TYPE)
        .bind(DATA_KIND)
        .bind(location.period.as_str())
        .bind(&location.symbol)
        .bind(&location.timeframe)
        .bind(location.period_start)
        .bind(checksum_sha256)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(|row| ImportSummary {
            import_id: row.get("id"),
            symbol: location.symbol.clone(),
            timeframe: location.timeframe.clone(),
            period_kind: location.period.as_str().to_string(),
            period_start: location.period_start,
            period_end: location.period_end,
            url: location.url.clone(),
            checksum_sha256: checksum_sha256.to_string(),
            downloaded_sha256: row
                .try_get::<Option<String>, _>("downloaded_sha256")
                .ok()
                .flatten()
                .unwrap_or_default(),
            zip_bytes: row.get("zip_bytes"),
            skipped: true,
            stats: ImportStats {
                rows_seen: row.get("rows_seen"),
                rows_inserted: row.get("rows_inserted"),
                rows_updated: row.get("rows_updated"),
                rows_unchanged: row.get("rows_unchanged"),
                duplicates_in_file: row.get("duplicates_in_file"),
                gaps_detected: row.get("gaps_detected"),
                first_open_time: row.get("first_open_time"),
                last_open_time: row.get("last_open_time"),
            },
        }))
    }

    async fn merge_parsed_archive(
        &self,
        location: &ArchiveLocation,
        checksum_sha256: &str,
        downloaded_sha256: &str,
        zip_bytes: i64,
        parsed: ParsedArchive,
    ) -> Result<ImportSummary, MarketDataImportError> {
        let mut conn = self.pool.acquire().await?;
        sqlx::query("BEGIN").execute(&mut *conn).await?;

        let result = self
            .merge_parsed_archive_in_transaction(
                &mut conn,
                location,
                checksum_sha256,
                downloaded_sha256,
                zip_bytes,
                parsed,
            )
            .await;

        match result {
            Ok(summary) => {
                sqlx::query("COMMIT").execute(&mut *conn).await?;
                Ok(summary)
            }
            Err(err) => {
                let _ = sqlx::query("ROLLBACK").execute(&mut *conn).await;
                Err(err)
            }
        }
    }

    async fn merge_parsed_archive_in_transaction(
        &self,
        conn: &mut sqlx::pool::PoolConnection<sqlx::Postgres>,
        location: &ArchiveLocation,
        checksum_sha256: &str,
        downloaded_sha256: &str,
        zip_bytes: i64,
        parsed: ParsedArchive,
    ) -> Result<ImportSummary, MarketDataImportError> {
        let lock_key = format!(
            "{}:{}:{}:{}:{}:{:04}-{:02}-{:02}",
            SOURCE,
            MARKET_TYPE,
            DATA_KIND,
            location.period.as_str(),
            location.symbol,
            location.year,
            location.month,
            location.day.unwrap_or(0)
        );
        sqlx::query("SELECT pg_advisory_xact_lock(hashtext($1))")
            .bind(lock_key)
            .execute(&mut **conn)
            .await?;

        create_ohlcv_partition(conn, location).await?;

        sqlx::query(
            r#"
            CREATE TEMP TABLE tmp_binance_klines_import (
                symbol TEXT NOT NULL,
                timeframe TEXT NOT NULL,
                time BIGINT NOT NULL,
                open DOUBLE PRECISION NOT NULL,
                high DOUBLE PRECISION NOT NULL,
                low DOUBLE PRECISION NOT NULL,
                close DOUBLE PRECISION NOT NULL,
                volume DOUBLE PRECISION NOT NULL,
                PRIMARY KEY (symbol, timeframe, time)
            ) ON COMMIT DROP
            "#,
        )
        .execute(&mut **conn)
        .await?;

        copy_chunks_into_staging(conn, &parsed.copy_chunks).await?;

        let copied_rows: i64 =
            sqlx::query_scalar("SELECT COUNT(*)::bigint FROM tmp_binance_klines_import")
                .fetch_one(&mut **conn)
                .await?;
        if copied_rows != parsed.stats.rows_seen {
            return Err(MarketDataImportError::Sqlx(sqlx::Error::Protocol(format!(
                "COPY row count mismatch: parsed {}, copied {}",
                parsed.stats.rows_seen, copied_rows
            ))));
        }

        let rows_inserted: i64 = sqlx::query_scalar(
            r#"
            WITH inserted AS (
                INSERT INTO ohlcv (symbol, timeframe, time, open, high, low, close, volume)
                SELECT symbol, timeframe, time, open, high, low, close, volume
                FROM tmp_binance_klines_import
                ON CONFLICT (symbol, timeframe, time) DO NOTHING
                RETURNING 1
            )
            SELECT COUNT(*)::bigint FROM inserted
            "#,
        )
        .fetch_one(&mut **conn)
        .await?;

        let rows_updated: i64 = sqlx::query_scalar(
            r#"
            WITH updated AS (
                UPDATE ohlcv AS target
                SET open = source.open,
                    high = source.high,
                    low = source.low,
                    close = source.close,
                    volume = source.volume
                FROM tmp_binance_klines_import AS source
                WHERE target.symbol = source.symbol
                  AND target.timeframe = source.timeframe
                  AND target.time = source.time
                  AND (
                      target.open IS DISTINCT FROM source.open
                      OR target.high IS DISTINCT FROM source.high
                      OR target.low IS DISTINCT FROM source.low
                      OR target.close IS DISTINCT FROM source.close
                      OR target.volume IS DISTINCT FROM source.volume
                  )
                RETURNING 1
            )
            SELECT COUNT(*)::bigint FROM updated
            "#,
        )
        .fetch_one(&mut **conn)
        .await?;

        let mut stats = parsed.stats.clone();
        stats.rows_inserted = rows_inserted;
        stats.rows_updated = rows_updated;
        stats.rows_unchanged = stats
            .rows_seen
            .saturating_sub(rows_inserted)
            .saturating_sub(rows_updated);

        let import_id = persist_import_record_on_connection(
            conn,
            location,
            checksum_sha256,
            downloaded_sha256,
            zip_bytes,
            "completed",
            None,
            &stats,
        )
        .await?;
        replace_gap_samples_on_connection(conn, import_id, location, &parsed.gap_samples).await?;
        analyze_partition(conn, location).await?;

        Ok(ImportSummary {
            import_id: Some(import_id),
            symbol: location.symbol.clone(),
            timeframe: location.timeframe.clone(),
            period_kind: location.period.as_str().to_string(),
            period_start: location.period_start,
            period_end: location.period_end,
            url: location.url.clone(),
            checksum_sha256: checksum_sha256.to_string(),
            downloaded_sha256: downloaded_sha256.to_string(),
            zip_bytes,
            skipped: false,
            stats,
        })
    }

    async fn persist_import_record(
        &self,
        location: &ArchiveLocation,
        checksum_sha256: &str,
        downloaded_sha256: &str,
        zip_bytes: i64,
        status: &str,
        error: Option<&str>,
        stats: &ImportStats,
        gap_samples: &[GapSample],
    ) -> Result<Uuid, sqlx::Error> {
        let mut conn = self.pool.acquire().await?;
        sqlx::query("BEGIN").execute(&mut *conn).await?;
        let result = async {
            let import_id = persist_import_record_on_connection(
                &mut conn,
                location,
                checksum_sha256,
                downloaded_sha256,
                zip_bytes,
                status,
                error,
                stats,
            )
            .await?;
            replace_gap_samples_on_connection(&mut conn, import_id, location, gap_samples).await?;
            Ok::<Uuid, sqlx::Error>(import_id)
        }
        .await;
        match result {
            Ok(import_id) => {
                sqlx::query("COMMIT").execute(&mut *conn).await?;
                Ok(import_id)
            }
            Err(err) => {
                let _ = sqlx::query("ROLLBACK").execute(&mut *conn).await;
                Err(err)
            }
        }
    }
}

impl ImportStats {
    fn empty() -> Self {
        Self {
            rows_seen: 0,
            rows_inserted: 0,
            rows_updated: 0,
            rows_unchanged: 0,
            duplicates_in_file: 0,
            gaps_detected: 0,
            first_open_time: None,
            last_open_time: None,
        }
    }
}

async fn create_ohlcv_partition(
    conn: &mut sqlx::pool::PoolConnection<sqlx::Postgres>,
    location: &ArchiveLocation,
) -> Result<(), sqlx::Error> {
    let partition_name = format!("ohlcv_{:04}_{:02}", location.year, location.month);
    let sql = format!(
        "CREATE TABLE IF NOT EXISTS public.{partition_name} \
         PARTITION OF public.ohlcv FOR VALUES FROM ({}) TO ({})",
        location.partition_start_ms, location.partition_end_ms
    );
    sqlx::query(&sql).execute(&mut **conn).await?;
    Ok(())
}

async fn copy_chunks_into_staging(
    conn: &mut sqlx::pool::PoolConnection<sqlx::Postgres>,
    chunks: &[Vec<u8>],
) -> Result<u64, sqlx::Error> {
    let mut copy = conn
        .copy_in_raw(
            "COPY tmp_binance_klines_import \
             (symbol, timeframe, time, open, high, low, close, volume) \
             FROM STDIN WITH (FORMAT csv)",
        )
        .await?;
    for chunk in chunks {
        if let Err(err) = copy.send(chunk.as_slice()).await {
            let _ = copy.abort("failed to stream Binance kline archive").await;
            return Err(err);
        }
    }
    copy.finish().await
}

async fn persist_import_record_on_connection(
    conn: &mut sqlx::pool::PoolConnection<sqlx::Postgres>,
    location: &ArchiveLocation,
    checksum_sha256: &str,
    downloaded_sha256: &str,
    zip_bytes: i64,
    status: &str,
    error: Option<&str>,
    stats: &ImportStats,
) -> Result<Uuid, sqlx::Error> {
    sqlx::query_scalar(
        r#"
        INSERT INTO market_data_imports (
            id,
            source,
            market_type,
            data_kind,
            period_kind,
            symbol,
            timeframe,
            period_start,
            period_end,
            url,
            checksum_url,
            checksum_sha256,
            downloaded_sha256,
            zip_bytes,
            rows_seen,
            rows_inserted,
            rows_updated,
            rows_unchanged,
            duplicates_in_file,
            gaps_detected,
            first_open_time,
            last_open_time,
            status,
            error,
            imported_at,
            updated_at
        )
        VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
            $11, $12, $13, $14, $15, $16, $17, $18,
            $19, $20, $21, $22, $23, $24, now(), now()
        )
        ON CONFLICT (source, market_type, data_kind, period_kind, symbol, timeframe, period_start)
        DO UPDATE SET
            period_end = EXCLUDED.period_end,
            url = EXCLUDED.url,
            checksum_url = EXCLUDED.checksum_url,
            checksum_sha256 = EXCLUDED.checksum_sha256,
            downloaded_sha256 = EXCLUDED.downloaded_sha256,
            zip_bytes = EXCLUDED.zip_bytes,
            rows_seen = EXCLUDED.rows_seen,
            rows_inserted = EXCLUDED.rows_inserted,
            rows_updated = EXCLUDED.rows_updated,
            rows_unchanged = EXCLUDED.rows_unchanged,
            duplicates_in_file = EXCLUDED.duplicates_in_file,
            gaps_detected = EXCLUDED.gaps_detected,
            first_open_time = EXCLUDED.first_open_time,
            last_open_time = EXCLUDED.last_open_time,
            status = EXCLUDED.status,
            error = EXCLUDED.error,
            imported_at = now(),
            updated_at = now()
        RETURNING id
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(SOURCE)
    .bind(MARKET_TYPE)
    .bind(DATA_KIND)
    .bind(location.period.as_str())
    .bind(&location.symbol)
    .bind(&location.timeframe)
    .bind(location.period_start)
    .bind(location.period_end)
    .bind(&location.url)
    .bind(&location.checksum_url)
    .bind(checksum_sha256)
    .bind(downloaded_sha256)
    .bind(zip_bytes)
    .bind(stats.rows_seen)
    .bind(stats.rows_inserted)
    .bind(stats.rows_updated)
    .bind(stats.rows_unchanged)
    .bind(stats.duplicates_in_file)
    .bind(stats.gaps_detected)
    .bind(stats.first_open_time)
    .bind(stats.last_open_time)
    .bind(status)
    .bind(error)
    .fetch_one(&mut **conn)
    .await
}

async fn replace_gap_samples_on_connection(
    conn: &mut sqlx::pool::PoolConnection<sqlx::Postgres>,
    import_id: Uuid,
    location: &ArchiveLocation,
    gap_samples: &[GapSample],
) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM market_data_import_gaps WHERE import_id = $1")
        .bind(import_id)
        .execute(&mut **conn)
        .await?;
    for gap in gap_samples {
        sqlx::query(
            r#"
            INSERT INTO market_data_import_gaps (
                import_id,
                symbol,
                timeframe,
                expected_open_time,
                actual_open_time,
                missing_bars
            )
            VALUES ($1, $2, $3, $4, $5, $6)
            "#,
        )
        .bind(import_id)
        .bind(&location.symbol)
        .bind(&location.timeframe)
        .bind(gap.expected_open_time)
        .bind(gap.actual_open_time)
        .bind(gap.missing_bars)
        .execute(&mut **conn)
        .await?;
    }
    Ok(())
}

async fn analyze_partition(
    conn: &mut sqlx::pool::PoolConnection<sqlx::Postgres>,
    location: &ArchiveLocation,
) -> Result<(), sqlx::Error> {
    let sql = format!(
        "ANALYZE public.ohlcv_{:04}_{:02}",
        location.year, location.month
    );
    sqlx::query(&sql).execute(&mut **conn).await?;
    Ok(())
}

fn next_month(date: NaiveDate) -> Result<NaiveDate, MarketDataImportError> {
    let (year, month) = if date.month() == 12 {
        (date.year() + 1, 1)
    } else {
        (date.year(), date.month() + 1)
    };
    NaiveDate::from_ymd_opt(year, month, 1)
        .ok_or(MarketDataImportError::InvalidMonth { year, month })
}

fn next_day(date: NaiveDate) -> Result<NaiveDate, MarketDataImportError> {
    date.checked_add_signed(Duration::days(1))
        .ok_or(MarketDataImportError::InvalidDay {
            year: date.year(),
            month: date.month(),
            day: date.day(),
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn builds_monthly_archive_location() {
        let importer = BinanceKlineImporter::with_base_url(
            PgPool::connect_lazy("postgres://postgres:postgres@localhost/pine").unwrap(),
            "https://data.binance.vision/",
        );
        let request = BinanceKlineImportRequest::monthly("btcusdt", "1M", 2026, 5);
        let location = importer.build_location(&request).unwrap();

        assert_eq!(location.symbol, "BTCUSDT");
        assert_eq!(location.timeframe, "1mo");
        assert_eq!(
            location.url,
            "https://data.binance.vision/data/spot/monthly/klines/BTCUSDT/1mo/BTCUSDT-1mo-2026-05.zip"
        );
    }

    #[tokio::test]
    async fn builds_daily_archive_location() {
        let importer = BinanceKlineImporter::with_base_url(
            PgPool::connect_lazy("postgres://postgres:postgres@localhost/pine").unwrap(),
            "https://data.binance.vision/",
        );
        let request = BinanceKlineImportRequest::daily("btcusdt", "1m", 2026, 5, 29);
        let location = importer.build_location(&request).unwrap();

        assert_eq!(location.symbol, "BTCUSDT");
        assert_eq!(location.period, BinanceKlineArchivePeriod::Daily);
        assert_eq!(
            location.period_start,
            NaiveDate::from_ymd_opt(2026, 5, 29).unwrap()
        );
        assert_eq!(
            location.period_end,
            NaiveDate::from_ymd_opt(2026, 5, 30).unwrap()
        );
        assert_eq!(
            location.url,
            "https://data.binance.vision/data/spot/daily/klines/BTCUSDT/1m/BTCUSDT-1m-2026-05-29.zip"
        );
    }
}
