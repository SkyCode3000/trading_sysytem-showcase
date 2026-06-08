use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::{header, HeaderValue, Response, StatusCode},
    Json,
};
use chrono::{DateTime, Utc};
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{collections::HashSet, io::ErrorKind, path::Path as FsPath, time::Duration};
use uuid::Uuid;

use super::common::{error_response, ErrorResponse};
use super::script::{
    queue_owned_script_compile, save_owned_script_and_queue_compile,
    save_owned_script_without_queue_compile, ScriptResponse,
};
use crate::auth::AuthUser;
use crate::collector_service::TradingViewCollectorServiceSnapshot;
use crate::compile_jobs::ScriptCompileStatus;
use crate::error::ApiError;
use crate::events::{AppEvent, AppEventPayload};
use crate::paths::tradingview_preview_cache_dir;
use crate::repositories::script_repo::ScriptSaveRequest;
use crate::repositories::script_source_comment_repo::{
    ScriptSourceCommentSummary, ScriptSourceCommentUpsertRequest,
};
use crate::repositories::script_source_metadata_repo::{
    ScriptSourceMetadataSummary, ScriptSourceMetadataUpsertRequest,
};
use crate::repositories::tradingview_ignored_attempt_repo::{
    TradingViewIgnoredAttemptSummary, TradingViewIgnoredAttemptUpsertRequest,
};
use crate::services::query::optional_trimmed_owned;
use crate::state::AppState;
use crate::tradingview_collector::{
    append_log, TradingViewCollectorConfig, TradingViewCollectorFeedCursor,
    TradingViewCollectorSnapshot,
};
use sha2::{Digest, Sha256};

const TRADINGVIEW_PROVIDER: &str = "tradingview";
const TRADINGVIEW_BASE_URL: &str = "https://www.tradingview.com";
const TRADINGVIEW_HOST: &str = "www.tradingview.com";
const PINE_FACADE_BASE_URL: &str = "https://pine-facade.tradingview.com/pine-facade";
const TRADINGVIEW_PREVIEW_PROXY_PATH: &str = "/v1/tradingview/preview";
const REQUEST_TIMEOUT_SECS: u64 = 30;
const MAX_SEARCH_PAGES: u32 = 10;
const MAX_SEARCH_LIMIT: usize = 200;
const MAX_FETCHED_COMMENTS: usize = 2_000;
const MAX_COLLECTOR_PAGES_PER_FEED: u32 = 50;
const MIN_COLLECTOR_REQUEST_DELAY_MS: u64 = 100;
const MAX_COLLECTOR_REQUEST_DELAY_MS: u64 = 5_000;
const MAX_COLLECTOR_CYCLE_DELAY_MS: u64 = 120_000;
const TRADINGVIEW_SEARCH_PAGE_SIZE: usize = 24;
mod artifact_endpoints;
mod collector;
mod collector_endpoints;
mod collector_loop;
mod comments;
mod import_endpoints;
mod imports;
mod preview;
mod search;
mod search_endpoints;
mod snapshots;
mod terms;
mod types;

pub use artifact_endpoints::{download_tradingview_import_artifact, tradingview_preview};
use collector::*;
pub use collector_endpoints::{
    tradingview_collector_service_start, tradingview_collector_service_status,
    tradingview_collector_service_stop, tradingview_collector_start, tradingview_collector_status,
    tradingview_collector_stop,
};
use collector_loop::run_tradingview_collector;
use comments::*;
pub use import_endpoints::{
    list_tradingview_ignored_attempts, list_tradingview_import_comments,
    list_tradingview_import_updates, list_tradingview_imports, recheck_tradingview_imports,
    tradingview_import,
};
use imports::perform_tradingview_import;
use preview::*;
use search::*;
pub use search_endpoints::tradingview_search;
pub use snapshots::resume_tradingview_collectors;
use snapshots::{
    emit_collector_snapshot, finish_collector, ignored_attempt_from_summary,
    imported_script_from_summary, is_ignorable_tradingview_error,
    should_resume_collector_from_snapshot, tradingview_import_outcome_label,
    update_collector_snapshot,
};
use terms::collector_query_terms;
use types::{
    SearchPayload, TradingViewCollectorFeed, TradingViewCollectorResumePoint,
    TradingViewImportExecution, TradingViewImportOutcome,
};
pub use types::{
    TradingViewCollectorServiceStatusResponse, TradingViewCollectorStartRequest,
    TradingViewCollectorStatusQuery, TradingViewCollectorStatusResponse,
    TradingViewCommentsResponse, TradingViewIgnoredAttempt, TradingViewIgnoredAttemptsResponse,
    TradingViewImportRequest, TradingViewImportResponse, TradingViewImportedScript,
    TradingViewImportsResponse, TradingViewImportsUpdatesQuery, TradingViewPreviewRequest,
    TradingViewRecheckImportsRequest, TradingViewRecheckImportsResponse, TradingViewSearchItem,
    TradingViewSearchRequest, TradingViewSearchResponse, TradingViewStoredComment,
};

fn import_artifact_path_and_content_type(
    metadata: &ScriptSourceMetadataSummary,
    kind: &str,
) -> Option<(String, &'static str)> {
    let normalized = kind.trim().to_ascii_lowercase();
    let (path, content_type) = match normalized.as_str() {
        "report" => (
            metadata.last_tv_run_report_path.as_deref(),
            "application/json",
        ),
        "local_report" => (
            metadata.last_tv_run_local_report_path.as_deref(),
            "application/json",
        ),
        "bars" => (
            metadata.last_tv_run_bars_path.as_deref(),
            "application/json",
        ),
        "logs" => (
            metadata.last_tv_run_logs_path.as_deref(),
            "text/csv; charset=utf-8",
        ),
        "trades" => (
            metadata.last_tv_run_trades_path.as_deref(),
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ),
        "table_data" => (
            metadata.last_tv_run_table_data_path.as_deref(),
            "text/csv; charset=utf-8",
        ),
        "local_table_data" => (
            metadata.last_tv_run_local_table_data_path.as_deref(),
            "text/csv; charset=utf-8",
        ),
        "screenshot" => (
            metadata.last_tv_run_golden_screenshot_path.as_deref(),
            "image/png",
        ),
        "local_screenshot" => (
            metadata.last_tv_run_local_screenshot_path.as_deref(),
            "image/png",
        ),
        _ => return None,
    };

    path.and_then(|value| optional_trimmed_owned(Some(value)))
        .map(|value| (value, content_type))
}

fn normalize_collector_config(req: TradingViewCollectorStartRequest) -> TradingViewCollectorConfig {
    let mut config = TradingViewCollectorConfig::default();
    if let Some(value) = req.include_all_results {
        config.include_all_results = value;
    }
    if let Some(value) = req.include_strategies {
        config.include_strategies = value;
    }
    if let Some(value) = req.include_indicators {
        config.include_indicators = value;
    }
    if let Some(value) = req.include_libraries {
        config.include_libraries = value;
    }
    if let Some(value) = req.include_recent_sort {
        config.include_recent_sort = value;
    }
    if let Some(value) = req.include_default_sort {
        config.include_default_sort = value;
    }
    if let Some(value) = req.queue_compile_after_import {
        config.queue_compile_after_import = value;
    }
    if let Some(value) = req.pages_per_feed {
        config.pages_per_feed = value.clamp(1, MAX_COLLECTOR_PAGES_PER_FEED);
    }
    if let Some(value) = req.continuous {
        config.continuous = value;
    }
    if let Some(value) = req.request_delay_ms {
        config.request_delay_ms = value.clamp(
            MIN_COLLECTOR_REQUEST_DELAY_MS,
            MAX_COLLECTOR_REQUEST_DELAY_MS,
        );
    }
    if let Some(value) = req.cycle_delay_ms {
        config.cycle_delay_ms = value.clamp(0, MAX_COLLECTOR_CYCLE_DELAY_MS);
    }

    if !config.include_all_results
        && !config.include_strategies
        && !config.include_indicators
        && !config.include_libraries
    {
        config.include_all_results = true;
        config.include_strategies = true;
        config.include_indicators = true;
        config.include_libraries = true;
    }
    if !config.include_recent_sort && !config.include_default_sort {
        config.include_recent_sort = true;
        config.include_default_sort = true;
    }

    config
}

#[cfg(test)]
mod tests {
    use super::collector_query_terms;
    use std::collections::HashSet;

    #[test]
    fn collector_query_terms_are_large_and_deduplicated() {
        let terms = collector_query_terms();
        let unique: HashSet<&str> = terms.iter().copied().collect();

        assert_eq!(terms.len(), unique.len());
        assert!(
            terms.len() >= 350,
            "expected a much larger collector dictionary"
        );
        assert!(terms.contains(&"bos"));
        assert!(terms.contains(&"order block"));
        assert!(terms.contains(&"ema ribbon"));
        assert!(terms.contains(&"liquidity sweep"));
        assert!(terms.contains(&"kernel regression"));
        assert!(terms.contains(&"opening range breakout"));
    }
}
