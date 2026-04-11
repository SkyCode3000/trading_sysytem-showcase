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
use super::strategy::{
    queue_owned_strategy_compile, save_owned_strategy_and_queue_compile,
    save_owned_strategy_without_queue_compile, StrategyResponse,
};
use crate::auth::AuthUser;
use crate::collector_service::TradingViewCollectorServiceSnapshot;
use crate::compile_jobs::StrategyCompileStatus;
use crate::error::ApiError;
use crate::events::{AppEvent, AppEventPayload};
use crate::paths::tradingview_preview_cache_dir;
use crate::repositories::strategy_repo::StrategySaveRequest;
use crate::repositories::strategy_source_comment_repo::{
    StrategySourceCommentSummary, StrategySourceCommentUpsertRequest,
};
use crate::repositories::strategy_source_metadata_repo::{
    StrategySourceMetadataSummary, StrategySourceMetadataUpsertRequest,
};
use crate::repositories::tradingview_ignored_attempt_repo::{
    TradingViewIgnoredAttemptSummary, TradingViewIgnoredAttemptUpsertRequest,
};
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
mod collector;
mod collector_loop;
mod comments;
mod imports;
mod preview;
mod search;
mod snapshots;
mod terms;
mod types;

use collector::*;
use collector_loop::run_tradingview_collector;
use comments::*;
use imports::perform_tradingview_import;
use preview::*;
use search::*;
pub use snapshots::resume_tradingview_collectors;
use snapshots::{
    emit_collector_snapshot, finish_collector, ignored_attempt_from_summary,
    imported_strategy_from_summary, is_ignorable_tradingview_error,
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
    TradingViewImportRequest, TradingViewImportResponse, TradingViewImportedStrategy,
    TradingViewImportsResponse, TradingViewImportsUpdatesQuery, TradingViewPreviewRequest,
    TradingViewRecheckImportsRequest, TradingViewRecheckImportsResponse, TradingViewSearchItem,
    TradingViewSearchRequest, TradingViewSearchResponse, TradingViewStoredComment,
};

pub async fn tradingview_search(
    _auth: AuthUser,
    Json(req): Json<TradingViewSearchRequest>,
) -> Result<Json<TradingViewSearchResponse>, (StatusCode, Json<ErrorResponse>)> {
    let client = tradingview_http_client().map_err(error_response)?;
    let pages = req.pages.unwrap_or(1).clamp(1, MAX_SEARCH_PAGES);
    let limit = req.limit.unwrap_or(20).clamp(1, MAX_SEARCH_LIMIT);
    let query = req.query.and_then(|value| {
        let trimmed = value.trim().to_string();
        (!trimmed.is_empty()).then_some(trimmed)
    });
    let script_type = normalize_script_type(req.script_type.as_deref());
    let sort = normalize_search_sort(req.sort.as_deref());
    let search_url = build_search_url(
        query.as_deref(),
        req.search_url.as_deref(),
        script_type,
        sort,
    )
    .map_err(error_response)?;

    let mut current_url = search_url.clone();
    let mut pages_scanned = 0;
    let mut items = Vec::new();
    let mut total_available_results = None;

    for _ in 0..pages {
        pages_scanned += 1;
        let html = fetch_text(&client, &current_url)
            .await
            .map_err(error_response)?;
        let payload = extract_search_payload(&html).map_err(error_response)?;
        if total_available_results.is_none() {
            total_available_results = payload.total;
        }

        for item in payload.items {
            let item_script_type = item
                .get("script_type")
                .and_then(Value::as_str)
                .unwrap_or_default();
            if script_type != "all" && item_script_type != script_type {
                continue;
            }

            let candidate = search_item_from_value(item);
            if items
                .iter()
                .any(|existing: &TradingViewSearchItem| existing.detail_url == candidate.detail_url)
            {
                continue;
            }
            items.push(candidate);
            if items.len() >= limit {
                break;
            }
        }

        if items.len() >= limit {
            break;
        }

        let Some(next_url) = payload.next_url else {
            break;
        };
        current_url =
            merge_search_pagination_url(&current_url, &next_url).map_err(error_response)?;
    }

    Ok(Json(TradingViewSearchResponse {
        search_url,
        pages_scanned,
        query,
        script_type: script_type.to_string(),
        total_results: items.len(),
        total_available_results,
        total_available_pages: total_available_results
            .map(|value| value.div_ceil(TRADINGVIEW_SEARCH_PAGE_SIZE) as u32),
        items,
    }))
}

pub async fn tradingview_import(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TradingViewImportRequest>,
) -> Result<Json<TradingViewImportResponse>, (StatusCode, Json<ErrorResponse>)> {
    let client = tradingview_http_client().map_err(error_response)?;
    let imported = perform_tradingview_import(
        &state,
        auth.id,
        &client,
        &req.detail_url,
        req.search_item,
        true,
    )
    .await
    .map_err(error_response)?;

    Ok(Json(TradingViewImportResponse {
        strategy: imported.strategy,
        source_metadata: imported.source_metadata,
        queued_compile: imported.queued_compile,
    }))
}

pub async fn tradingview_collector_status(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<TradingViewCollectorStatusQuery>,
) -> Result<Json<TradingViewCollectorStatusResponse>, (StatusCode, Json<ErrorResponse>)> {
    let snapshot = collector_snapshot_or_persisted(&state, auth.id).await;
    let cursor_ms = Utc::now().timestamp_millis();
    let (import_updates, ignored_updates) = if let Some(updated_after_ms) = query.updated_after_ms {
        let updated_after =
            DateTime::<Utc>::from_timestamp_millis(updated_after_ms).ok_or_else(|| {
                error_response(ApiError::invalid_request(
                    "updated_after_ms must be a valid unix timestamp in milliseconds",
                ))
            })?;
        let imports = state
            .strategy_source_metadata_repo()
            .list_owned_by_provider_updated_since(auth.id, TRADINGVIEW_PROVIDER, updated_after)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        let ignored = state
            .tradingview_ignored_attempt_repo()
            .list_owned_by_provider_updated_since(auth.id, TRADINGVIEW_PROVIDER, updated_after)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        (
            imports
                .into_iter()
                .map(imported_strategy_from_summary)
                .collect(),
            ignored
                .into_iter()
                .map(ignored_attempt_from_summary)
                .collect(),
        )
    } else {
        (Vec::new(), Vec::new())
    };
    Ok(Json(TradingViewCollectorStatusResponse {
        snapshot,
        cursor_ms,
        import_updates,
        ignored_updates,
    }))
}

pub async fn tradingview_collector_service_status(
    State(state): State<AppState>,
    _auth: AuthUser,
) -> Result<Json<TradingViewCollectorServiceStatusResponse>, (StatusCode, Json<ErrorResponse>)> {
    let snapshot = state.tradingview_collector_service().status().await;
    Ok(Json(TradingViewCollectorServiceStatusResponse { snapshot }))
}

pub async fn tradingview_collector_service_start(
    State(state): State<AppState>,
    _auth: AuthUser,
) -> Result<Json<TradingViewCollectorServiceStatusResponse>, (StatusCode, Json<ErrorResponse>)> {
    let snapshot = state
        .tradingview_collector_service()
        .start()
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?;
    Ok(Json(TradingViewCollectorServiceStatusResponse { snapshot }))
}

pub async fn tradingview_collector_service_stop(
    State(state): State<AppState>,
    _auth: AuthUser,
) -> Result<Json<TradingViewCollectorServiceStatusResponse>, (StatusCode, Json<ErrorResponse>)> {
    let snapshot = state
        .tradingview_collector_service()
        .stop()
        .await
        .map_err(|err| error_response(ApiError::invalid_request(err.to_string())))?;
    Ok(Json(TradingViewCollectorServiceStatusResponse { snapshot }))
}

pub async fn tradingview_collector_start(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TradingViewCollectorStartRequest>,
) -> Result<Json<TradingViewCollectorStatusResponse>, (StatusCode, Json<ErrorResponse>)> {
    let config = normalize_collector_config(req);
    let persisted_snapshot = collector_snapshot_or_persisted(&state, auth.id).await;
    let resume_snapshot = if should_resume_collector_from_snapshot(&persisted_snapshot, &config) {
        Some(persisted_snapshot)
    } else {
        None
    };

    let snapshot = if let Some(mut snapshot) = resume_snapshot {
        snapshot.status = "running".to_string();
        snapshot.stop_requested = false;
        snapshot.finished_at = None;
        snapshot.config = config.clone();
        append_log(
            &mut snapshot,
            "warning",
            "Resuming TradingView collector from the saved checkpoint.",
        );
        state
            .tradingview_collector()
            .restore_snapshot(auth.id, snapshot.clone())
            .await;
        persist_and_emit_collector_snapshot(&state, auth.id, snapshot.clone()).await;
        let session_id = snapshot.session_id.clone();
        tokio::spawn(run_tradingview_collector(
            state.clone(),
            auth.id,
            session_id,
            config,
            Some(snapshot.clone()),
        ));
        snapshot
    } else {
        match state
            .tradingview_collector()
            .try_start(auth.id, config.clone())
            .await
        {
            Ok(snapshot) => {
                persist_and_emit_collector_snapshot(&state, auth.id, snapshot.clone()).await;
                let session_id = snapshot.session_id.clone();
                tokio::spawn(run_tradingview_collector(
                    state.clone(),
                    auth.id,
                    session_id,
                    config,
                    None,
                ));
                snapshot
            }
            Err(snapshot) => snapshot,
        }
    };

    Ok(Json(TradingViewCollectorStatusResponse {
        snapshot,
        cursor_ms: Utc::now().timestamp_millis(),
        import_updates: Vec::new(),
        ignored_updates: Vec::new(),
    }))
}

pub async fn tradingview_collector_stop(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<TradingViewCollectorStatusResponse>, (StatusCode, Json<ErrorResponse>)> {
    let snapshot = state.tradingview_collector().request_stop(auth.id).await;
    persist_and_emit_collector_snapshot(&state, auth.id, snapshot.clone()).await;
    Ok(Json(TradingViewCollectorStatusResponse {
        snapshot,
        cursor_ms: Utc::now().timestamp_millis(),
        import_updates: Vec::new(),
        ignored_updates: Vec::new(),
    }))
}

pub async fn list_tradingview_imports(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<TradingViewImportsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let cursor_ms = Utc::now().timestamp_millis();
    let items = state
        .strategy_source_metadata_repo()
        .list_owned_by_provider(auth.id, TRADINGVIEW_PROVIDER)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(TradingViewImportsResponse {
        items: items
            .into_iter()
            .map(imported_strategy_from_summary)
            .collect(),
        cursor_ms,
    }))
}

pub async fn list_tradingview_import_updates(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<TradingViewImportsUpdatesQuery>,
) -> Result<Json<TradingViewImportsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let updated_after =
        DateTime::<Utc>::from_timestamp_millis(query.updated_after_ms).ok_or_else(|| {
            error_response(ApiError::invalid_request(
                "updated_after_ms must be a valid unix timestamp in milliseconds",
            ))
        })?;
    let cursor_ms = Utc::now().timestamp_millis();
    let items = state
        .strategy_source_metadata_repo()
        .list_owned_by_provider_updated_since(auth.id, TRADINGVIEW_PROVIDER, updated_after)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(TradingViewImportsResponse {
        items: items
            .into_iter()
            .map(imported_strategy_from_summary)
            .collect(),
        cursor_ms,
    }))
}

pub async fn list_tradingview_ignored_attempts(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<TradingViewIgnoredAttemptsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let items = state
        .tradingview_ignored_attempt_repo()
        .list_owned_by_provider(auth.id, TRADINGVIEW_PROVIDER)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(TradingViewIgnoredAttemptsResponse {
        items: items
            .into_iter()
            .map(ignored_attempt_from_summary)
            .collect(),
    }))
}

pub async fn recheck_tradingview_imports(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TradingViewRecheckImportsRequest>,
) -> Result<Json<TradingViewRecheckImportsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let scope = normalize_import_recheck_scope(req.scope.as_deref());
    let limit = req.limit.unwrap_or(100).clamp(1, 500);
    let imports = state
        .strategy_source_metadata_repo()
        .list_owned_by_provider(auth.id, TRADINGVIEW_PROVIDER)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let candidates = imports
        .into_iter()
        .filter(|item| import_matches_recheck_scope(item, scope))
        .take(limit)
        .collect::<Vec<_>>();

    let total_candidates = candidates.len();
    let mut queued = Vec::with_capacity(total_candidates);

    for item in candidates {
        let Some(strategy) = state
            .strategy_repo()
            .get(item.strategy_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        else {
            continue;
        };

        if strategy.strategy.owner_id != auth.id {
            continue;
        }

        let status = queue_owned_strategy_compile(&state, auth.id, strategy).await;
        queued.push(status);
    }

    Ok(Json(TradingViewRecheckImportsResponse {
        scope: scope.to_string(),
        total_candidates,
        queued_count: queued.len(),
        items: queued,
    }))
}

pub async fn list_tradingview_import_comments(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(strategy_id): Path<String>,
) -> Result<Json<TradingViewCommentsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = Uuid::parse_str(&strategy_id).map_err(|_| {
        error_response(ApiError::invalid_request(
            "TradingView comment request requires a valid strategy id",
        ))
    })?;

    let mut comments = state
        .strategy_source_comment_repo()
        .list_owned_by_strategy(auth.id, strategy_id, TRADINGVIEW_PROVIDER)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    if comments.is_empty() {
        let metadata = state
            .strategy_source_metadata_repo()
            .get_owned_by_strategy(auth.id, strategy_id, TRADINGVIEW_PROVIDER)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

        if let Some(metadata) = metadata {
            let should_fetch_comments = metadata.comments_count.unwrap_or(0) > 0;
            let comments_idea_id =
                (!metadata.external_id.starts_with("http")).then_some(metadata.external_id.clone());

            if should_fetch_comments {
                if let Some(idea_id) = comments_idea_id.as_deref() {
                    let client = tradingview_http_client().map_err(error_response)?;
                    match fetch_all_comments(
                        &client,
                        idea_id,
                        &metadata.detail_url,
                        metadata
                            .comments_count
                            .and_then(|value| usize::try_from(value).ok()),
                    )
                    .await
                    {
                        Ok(fetched_comments) => {
                            let comment_rows = build_comment_upsert_requests(
                                strategy_id,
                                &fetched_comments,
                                TRADINGVIEW_PROVIDER,
                            )
                            .map_err(error_response)?;
                            state
                                .strategy_source_comment_repo()
                                .replace_for_strategy(
                                    strategy_id,
                                    TRADINGVIEW_PROVIDER,
                                    &comment_rows,
                                )
                                .await
                                .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
                            comments = state
                                .strategy_source_comment_repo()
                                .list_owned_by_strategy(auth.id, strategy_id, TRADINGVIEW_PROVIDER)
                                .await
                                .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
                        }
                        Err(err) if is_ignorable_tradingview_error(&err) => {}
                        Err(err) => return Err(error_response(err)),
                    }
                }
            }
        }
    }

    Ok(Json(TradingViewCommentsResponse {
        strategy_id: strategy_id.to_string(),
        total_comments: comments.len(),
        items: comments
            .into_iter()
            .map(stored_comment_from_summary)
            .collect(),
    }))
}

pub async fn download_tradingview_import_artifact(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((strategy_id, kind)): Path<(String, String)>,
) -> Result<Response<Body>, (StatusCode, Json<ErrorResponse>)> {
    let strategy_id = Uuid::parse_str(strategy_id.trim()).map_err(|_| {
        error_response(ApiError::invalid_request(
            "TradingView import artifact requires a valid strategy id",
        ))
    })?;

    let metadata = state
        .strategy_source_metadata_repo()
        .get_owned_by_strategy(auth.id, strategy_id, TRADINGVIEW_PROVIDER)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| {
            error_response(ApiError::invalid_request("TradingView import not found."))
        })?;

    let (artifact_path, content_type) = import_artifact_path_and_content_type(&metadata, &kind)
        .ok_or_else(|| {
            error_response(ApiError::invalid_request(
                "TradingView import artifact not found.",
            ))
        })?;

    let bytes = tokio::fs::read(&artifact_path)
        .await
        .map_err(|error| match error.kind() {
            ErrorKind::NotFound => error_response(ApiError::invalid_request(
                "TradingView import artifact file is missing.",
            )),
            _ => error_response(ApiError::internal(error.to_string())),
        })?;

    let file_name = FsPath::new(&artifact_path)
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("artifact");
    let content_type = HeaderValue::from_str(content_type)
        .map_err(|error| error_response(ApiError::internal(error.to_string())))?;
    let disposition = HeaderValue::from_str(&format!("inline; filename=\"{file_name}\""))
        .map_err(|error| error_response(ApiError::internal(error.to_string())))?;

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, content_type)
        .header(header::CONTENT_DISPOSITION, disposition)
        .body(Body::from(bytes))
        .map_err(|error| error_response(ApiError::internal(error.to_string())))
}

pub async fn tradingview_preview(
    Query(req): Query<TradingViewPreviewRequest>,
) -> Result<Response<Body>, (StatusCode, Json<ErrorResponse>)> {
    let client = tradingview_http_client().map_err(error_response)?;
    let source_url = normalize_preview_source_url(&req.url).map_err(error_response)?;
    let (bytes, content_type) = cache_tradingview_preview(&client, &source_url)
        .await
        .map_err(error_response)?;

    let mut response = Response::new(Body::from(bytes));
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_str(content_type)
            .unwrap_or_else(|_| HeaderValue::from_static("application/octet-stream")),
    );
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=86400, immutable"),
    );
    Ok(response)
}

fn import_artifact_path_and_content_type(
    metadata: &StrategySourceMetadataSummary,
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

    path.filter(|value| !value.trim().is_empty())
        .map(|value| (value.to_string(), content_type))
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
