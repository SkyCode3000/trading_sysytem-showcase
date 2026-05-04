use axum::{
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
};
use chrono::{DateTime, TimeZone, Utc};
use sha2::{Digest, Sha256};

use crate::data::BarData;

pub(super) struct OhlcvHttpCache {
    etag: String,
    etag_value: Option<HeaderValue>,
    last_modified: Option<DateTime<Utc>>,
    cache_control: HeaderValue,
}

impl OhlcvHttpCache {
    pub(super) fn new(
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
        bars: &[BarData],
    ) -> Self {
        let etag = compute_etag(symbol, timeframe, start_time, end_time, limit, bars);
        let etag_value = HeaderValue::from_str(&etag).ok();
        Self {
            etag,
            etag_value,
            last_modified: last_modified_from_bars(bars),
            cache_control: HeaderValue::from_static("private, max-age=0, must-revalidate"),
        }
    }

    pub(super) fn not_modified_response(
        &self,
        headers: &HeaderMap,
        allow_modified_since: bool,
    ) -> Option<Response> {
        if self.etag_value.is_some() {
            if let Some(if_none_match) = headers.get(header::IF_NONE_MATCH) {
                if etag_matches(if_none_match, &self.etag) {
                    let mut resp = StatusCode::NOT_MODIFIED.into_response();
                    self.apply(resp.headers_mut());
                    return Some(resp);
                }
            }
        }

        if allow_modified_since {
            if let (Some(modified_since), Some(last_modified)) = (
                parse_if_modified_since(headers),
                self.last_modified.as_ref(),
            ) {
                if modified_since >= *last_modified {
                    let mut resp = StatusCode::NOT_MODIFIED.into_response();
                    self.apply(resp.headers_mut());
                    return Some(resp);
                }
            }
        }

        None
    }

    pub(super) fn apply(&self, headers: &mut HeaderMap) {
        headers.insert(header::CACHE_CONTROL, self.cache_control.clone());
        if let Some(value) = self.etag_value.as_ref() {
            headers.insert(header::ETAG, value.clone());
        }
        if let Some(last_modified) = self.last_modified.as_ref().and_then(format_http_date) {
            headers.insert(header::LAST_MODIFIED, last_modified);
        }
    }
}

fn compute_etag(
    symbol: &str,
    timeframe: &str,
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
    bars: &[BarData],
) -> String {
    let mut hasher = Sha256::new();
    hasher.update(symbol.as_bytes());
    hasher.update(b"|");
    hasher.update(timeframe.as_bytes());
    hash_opt_i64(&mut hasher, start_time);
    hash_opt_i64(&mut hasher, end_time);
    hash_opt_u32(&mut hasher, limit);
    let len = bars.len() as u64;
    hasher.update(len.to_le_bytes());
    if let Some(first) = bars.first() {
        hasher.update(first.time.to_le_bytes());
    }
    if let Some(last) = bars.last() {
        hasher.update(last.time.to_le_bytes());
        hasher.update(last.open.to_le_bytes());
        hasher.update(last.high.to_le_bytes());
        hasher.update(last.low.to_le_bytes());
        hasher.update(last.close.to_le_bytes());
        hasher.update(last.volume.to_le_bytes());
    }
    format!("\"{}\"", hex::encode(hasher.finalize()))
}

fn hash_opt_i64(hasher: &mut Sha256, value: Option<i64>) {
    match value {
        Some(value) => {
            hasher.update([1]);
            hasher.update(value.to_le_bytes());
        }
        None => hasher.update([0]),
    }
}

fn hash_opt_u32(hasher: &mut Sha256, value: Option<u32>) {
    match value {
        Some(value) => {
            hasher.update([1]);
            hasher.update(value.to_le_bytes());
        }
        None => hasher.update([0]),
    }
}

fn etag_matches(value: &HeaderValue, etag: &str) -> bool {
    let Ok(value) = value.to_str() else {
        return false;
    };
    for part in value.split(',') {
        let token = part.trim();
        if token == "*" || token == etag || token == format!("W/{etag}") {
            return true;
        }
    }
    false
}

fn last_modified_from_bars(bars: &[BarData]) -> Option<DateTime<Utc>> {
    let last = bars.last()?;
    Utc.timestamp_millis_opt(last.time).single()
}

fn parse_if_modified_since(headers: &HeaderMap) -> Option<DateTime<Utc>> {
    let value = headers.get(header::IF_MODIFIED_SINCE)?;
    let value = value.to_str().ok()?;
    let parsed = DateTime::parse_from_rfc2822(value).ok()?;
    Some(parsed.with_timezone(&Utc))
}

fn format_http_date(value: &DateTime<Utc>) -> Option<HeaderValue> {
    let formatted = value.format("%a, %d %b %Y %H:%M:%S GMT").to_string();
    HeaderValue::from_str(&formatted).ok()
}
