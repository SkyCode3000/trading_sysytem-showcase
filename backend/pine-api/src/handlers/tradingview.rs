use axum::{extract::State, http::StatusCode, Json};
use chrono::{DateTime, Utc};
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;
use uuid::Uuid;

use super::common::{error_response, ErrorResponse};
use super::strategy::{save_owned_strategy_and_queue_compile, StrategyResponse};
use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::repositories::strategy_repo::StrategySaveRequest;
use crate::repositories::strategy_source_metadata_repo::{
    StrategySourceMetadataSummary, StrategySourceMetadataUpsertRequest,
};
use crate::state::AppState;

const TRADINGVIEW_PROVIDER: &str = "tradingview";
const TRADINGVIEW_BASE_URL: &str = "https://www.tradingview.com";
const TRADINGVIEW_HOST: &str = "www.tradingview.com";
const PINE_FACADE_BASE_URL: &str = "https://pine-facade.tradingview.com/pine-facade";
const REQUEST_TIMEOUT_SECS: u64 = 30;
const MAX_SEARCH_PAGES: u32 = 10;
const MAX_SEARCH_LIMIT: usize = 200;

#[derive(Debug, Deserialize)]
pub struct TradingViewSearchRequest {
    pub query: Option<String>,
    pub search_url: Option<String>,
    pub pages: Option<u32>,
    pub limit: Option<usize>,
    pub script_type: Option<String>,
}

#[derive(Debug, Serialize, Clone)]
pub struct TradingViewSearchItem {
    pub external_id: String,
    pub uuid: Option<String>,
    pub name: String,
    pub author_username: Option<String>,
    pub description: Option<String>,
    pub detail_url: String,
    pub chart_url: Option<String>,
    pub preview_image_url: Option<String>,
    pub script_type: Option<String>,
    pub script_access: Option<String>,
    pub script_id_part: Option<String>,
    pub version: Option<String>,
    pub likes_count: Option<i64>,
    pub comments_count: Option<i64>,
    pub views_count: Option<i64>,
    pub source_created_at: Option<i64>,
    pub source_updated_at: Option<i64>,
    pub raw_search_item: Value,
}

#[derive(Debug, Serialize)]
pub struct TradingViewSearchResponse {
    pub search_url: String,
    pub pages_scanned: u32,
    pub query: Option<String>,
    pub script_type: String,
    pub total_results: usize,
    pub items: Vec<TradingViewSearchItem>,
}

#[derive(Debug, Deserialize)]
pub struct TradingViewImportRequest {
    pub detail_url: String,
    pub search_item: Option<Value>,
}

#[derive(Debug, Serialize)]
pub struct TradingViewImportResponse {
    pub strategy: StrategyResponse,
    pub source_metadata: TradingViewImportedStrategy,
    pub queued_compile: bool,
}

#[derive(Debug, Serialize)]
pub struct TradingViewImportedStrategy {
    pub strategy_id: String,
    pub strategy_name: String,
    pub strategy_kind: String,
    pub strategy_version: i32,
    pub strategy_created_at: i64,
    pub strategy_updated_at: i64,
    pub provider: String,
    pub remote_name: String,
    pub external_id: String,
    pub detail_url: String,
    pub chart_url: Option<String>,
    pub preview_image_url: Option<String>,
    pub script_id_part: Option<String>,
    pub version_maj: Option<i32>,
    pub script_type: Option<String>,
    pub author_username: Option<String>,
    pub description: Option<String>,
    pub likes_count: Option<i64>,
    pub comments_count: Option<i64>,
    pub views_count: Option<i64>,
    pub downloads_count: Option<i64>,
    pub source_access: Option<String>,
    pub source_created_at: Option<i64>,
    pub source_updated_at: Option<i64>,
    pub metadata_created_at: i64,
    pub metadata_updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct TradingViewImportsResponse {
    pub items: Vec<TradingViewImportedStrategy>,
}

#[derive(Debug)]
struct SearchPayload {
    items: Vec<Value>,
    next_url: Option<String>,
}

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
    let search_url =
        build_search_url(query.as_deref(), req.search_url.as_deref()).map_err(error_response)?;

    let mut current_url = search_url.clone();
    let mut pages_scanned = 0;
    let mut items = Vec::new();

    for _ in 0..pages {
        pages_scanned += 1;
        let html = fetch_text(&client, &current_url).await?;
        let payload = extract_search_payload(&html).map_err(error_response)?;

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
        current_url = next_url;
    }

    Ok(Json(TradingViewSearchResponse {
        search_url,
        pages_scanned,
        query,
        script_type: script_type.to_string(),
        total_results: items.len(),
        items,
    }))
}

pub async fn tradingview_import(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TradingViewImportRequest>,
) -> Result<Json<TradingViewImportResponse>, (StatusCode, Json<ErrorResponse>)> {
    let client = tradingview_http_client().map_err(error_response)?;
    let detail_url = normalize_detail_url(&req.detail_url).map_err(error_response)?;
    let detail_html = fetch_text(&client, &detail_url).await?;
    let detail = extract_detail_payload(&detail_html).map_err(error_response)?;

    let script = detail
        .get("script")
        .and_then(Value::as_object)
        .ok_or_else(|| {
            error_response(ApiError::invalid_request(
                "TradingView detail page did not expose script metadata",
            ))
        })?;
    let script_id_part = script
        .get("script_id_part")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| {
            error_response(ApiError::invalid_request(
                "TradingView detail page did not expose script_id_part",
            ))
        })?;
    let version_maj = value_to_i32(script.get("version_maj")).ok_or_else(|| {
        error_response(ApiError::invalid_request(
            "TradingView detail page did not expose version_maj",
        ))
    })?;

    let source_url = format!(
        "{}/get/{}/{}",
        PINE_FACADE_BASE_URL,
        urlencoding::encode(&script_id_part),
        version_maj
    );
    let source_payload = fetch_json(&client, &source_url)
        .await
        .map_err(error_response)?;
    let source_code = source_payload
        .get("source")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| {
            error_response(ApiError::invalid_request(
                "TradingView source payload did not contain source code",
            ))
        })?;

    let external_id = detail
        .get("uuid")
        .and_then(Value::as_str)
        .map(str::to_string)
        .unwrap_or_else(|| detail_url.clone());
    let remote_name = detail
        .get("name")
        .and_then(Value::as_str)
        .map(str::to_string)
        .unwrap_or_else(|| "Imported TradingView strategy".to_string());
    let strategy_kind = match script.get("script_type").and_then(Value::as_str) {
        Some("indicator") => "indicator".to_string(),
        _ => "strategy".to_string(),
    };

    let existing_strategy_id = state
        .strategy_source_metadata_repo()
        .find_owned_strategy_id_by_provider_external_id(auth.id, TRADINGVIEW_PROVIDER, &external_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let mut queued_compile = true;
    let strategy = if let Some(strategy_id) = existing_strategy_id {
        let existing = state
            .strategy_repo()
            .get(strategy_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?
            .ok_or_else(|| {
                error_response(ApiError::internal(
                    "Imported TradingView strategy reference points to a missing local strategy",
                ))
            })?;

        if existing.code == source_code
            && existing.strategy.name == remote_name
            && existing.strategy.kind == strategy_kind
            && !existing.strategy.is_public
        {
            queued_compile = false;
            existing
        } else {
            let save_req = StrategySaveRequest {
                id: strategy_id,
                owner_id: auth.id,
                name: remote_name.clone(),
                kind: strategy_kind.clone(),
                is_public: false,
                code: source_code.clone(),
                inputs_schema: json!({}),
            };
            save_owned_strategy_and_queue_compile(&state, auth.id, save_req)
                .await
                .map_err(error_response)?
                .0
        }
    } else {
        let save_req = StrategySaveRequest {
            id: Uuid::new_v4(),
            owner_id: auth.id,
            name: remote_name.clone(),
            kind: strategy_kind.clone(),
            is_public: false,
            code: source_code.clone(),
            inputs_schema: json!({}),
        };
        save_owned_strategy_and_queue_compile(&state, auth.id, save_req)
            .await
            .map_err(error_response)?
            .0
    };

    let chart_url = detail
        .get("chart_url")
        .and_then(Value::as_str)
        .map(resolve_tradingview_url)
        .transpose()
        .map_err(error_response)?;

    state
        .strategy_source_metadata_repo()
        .upsert(StrategySourceMetadataUpsertRequest {
            strategy_id: strategy.strategy.id,
            provider: TRADINGVIEW_PROVIDER.to_string(),
            remote_name,
            external_id,
            detail_url: detail_url.clone(),
            chart_url,
            preview_image_url: extract_preview_image_url(&detail),
            script_id_part: Some(script_id_part),
            version_maj: Some(version_maj),
            script_type: script
                .get("script_type")
                .and_then(Value::as_str)
                .map(str::to_string),
            author_username: detail
                .get("user")
                .and_then(Value::as_object)
                .and_then(|user| user.get("username"))
                .and_then(Value::as_str)
                .map(str::to_string),
            description: detail
                .get("description")
                .and_then(Value::as_str)
                .map(str::to_string),
            likes_count: value_to_i64(detail.get("likes_count")),
            comments_count: value_to_i64(detail.get("comments_count")),
            views_count: value_to_i64(detail.get("views")),
            downloads_count: None,
            source_access: source_payload
                .get("scriptAccess")
                .and_then(Value::as_str)
                .map(str::to_string),
            source_created_at: parse_datetime(detail.get("created_at")),
            source_updated_at: parse_datetime(detail.get("updated_at")),
            search_payload: req.search_item.unwrap_or_else(|| json!({})),
            detail_payload: detail.clone(),
            source_payload,
        })
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let imports = state
        .strategy_source_metadata_repo()
        .list_owned_by_provider(auth.id, TRADINGVIEW_PROVIDER)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let imported = imports
        .into_iter()
        .find(|item| item.strategy_id == strategy.strategy.id)
        .ok_or_else(|| {
            error_response(ApiError::internal(
                "Imported TradingView metadata was not found after save",
            ))
        })?;

    Ok(Json(TradingViewImportResponse {
        strategy: StrategyResponse::from(strategy),
        source_metadata: imported_strategy_from_summary(imported),
        queued_compile,
    }))
}

pub async fn list_tradingview_imports(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<TradingViewImportsResponse>, (StatusCode, Json<ErrorResponse>)> {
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
    }))
}

fn imported_strategy_from_summary(
    summary: StrategySourceMetadataSummary,
) -> TradingViewImportedStrategy {
    TradingViewImportedStrategy {
        strategy_id: summary.strategy_id.to_string(),
        strategy_name: summary.strategy_name,
        strategy_kind: summary.strategy_kind,
        strategy_version: summary.strategy_version,
        strategy_created_at: summary.strategy_created_at.timestamp_millis(),
        strategy_updated_at: summary.strategy_updated_at.timestamp_millis(),
        provider: summary.provider,
        remote_name: summary.remote_name,
        external_id: summary.external_id,
        detail_url: summary.detail_url,
        chart_url: summary.chart_url,
        preview_image_url: summary.preview_image_url,
        script_id_part: summary.script_id_part,
        version_maj: summary.version_maj,
        script_type: summary.script_type,
        author_username: summary.author_username,
        description: summary.description,
        likes_count: summary.likes_count,
        comments_count: summary.comments_count,
        views_count: summary.views_count,
        downloads_count: summary.downloads_count,
        source_access: summary.source_access,
        source_created_at: summary
            .source_created_at
            .map(|value| value.timestamp_millis()),
        source_updated_at: summary
            .source_updated_at
            .map(|value| value.timestamp_millis()),
        metadata_created_at: summary.metadata_created_at.timestamp_millis(),
        metadata_updated_at: summary.metadata_updated_at.timestamp_millis(),
    }
}

fn normalize_script_type(raw: Option<&str>) -> &'static str {
    match raw.unwrap_or("strategy").trim() {
        "indicator" => "indicator",
        "library" => "library",
        "all" => "all",
        _ => "strategy",
    }
}

fn tradingview_http_client() -> Result<Client, ApiError> {
    Client::builder()
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) PineTerminal/1.0")
        .build()
        .map_err(|e| ApiError::internal(format!("Failed to build TradingView HTTP client: {e}")))
}

fn build_search_url(query: Option<&str>, explicit_url: Option<&str>) -> Result<String, ApiError> {
    if let Some(url) = explicit_url {
        return normalize_search_url(url);
    }

    let query = query.unwrap_or("strategy").trim();
    if query.is_empty() {
        return Err(ApiError::invalid_request(
            "TradingView query cannot be empty",
        ));
    }

    Ok(format!(
        "{}/scripts/search/{}/",
        TRADINGVIEW_BASE_URL,
        urlencoding::encode(query)
    ))
}

fn normalize_search_url(raw: &str) -> Result<String, ApiError> {
    let url = parse_allowed_tradingview_url(raw)?;
    if url.host_str() != Some(TRADINGVIEW_HOST) || !url.path().starts_with("/scripts/search/") {
        return Err(ApiError::invalid_request(
            "TradingView search URL must point to https://www.tradingview.com/scripts/search/...",
        ));
    }
    Ok(url.to_string())
}

fn normalize_detail_url(raw: &str) -> Result<String, ApiError> {
    let url = parse_allowed_tradingview_url(raw)?;
    if url.host_str() != Some(TRADINGVIEW_HOST) || !url.path().starts_with("/script/") {
        return Err(ApiError::invalid_request(
            "TradingView detail URL must point to https://www.tradingview.com/script/...",
        ));
    }
    Ok(url.to_string())
}

fn parse_allowed_tradingview_url(raw: &str) -> Result<Url, ApiError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(ApiError::invalid_request("TradingView URL cannot be empty"));
    }

    let parsed = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        Url::parse(trimmed)
    } else {
        Url::parse(TRADINGVIEW_BASE_URL).and_then(|base| base.join(trimmed))
    }
    .map_err(|e| ApiError::invalid_request(format!("Invalid TradingView URL: {e}")))?;

    match parsed.host_str() {
        Some("www.tradingview.com") | Some("tradingview.com") => Ok(parsed),
        _ => Err(ApiError::invalid_request(
            "Only public TradingView URLs are allowed",
        )),
    }
}

fn resolve_tradingview_url(raw: &str) -> Result<String, ApiError> {
    Url::parse(TRADINGVIEW_BASE_URL)
        .and_then(|base| base.join(raw))
        .map(|url| url.to_string())
        .map_err(|e| ApiError::invalid_request(format!("Invalid TradingView relative URL: {e}")))
}

async fn fetch_text(client: &Client, url: &str) -> Result<String, ApiError> {
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|e| ApiError::execution_error(format!("TradingView request failed: {e}")))?;
    let status = response.status();
    let text = response.text().await.map_err(|e| {
        ApiError::execution_error(format!("Failed to read TradingView response body: {e}"))
    })?;
    if !status.is_success() {
        let snippet = text
            .replace('\n', " ")
            .chars()
            .take(240)
            .collect::<String>();
        return Err(ApiError::execution_error(format!(
            "TradingView responded with {} for {}: {}",
            status, url, snippet
        )));
    }
    Ok(text)
}

async fn fetch_json(client: &Client, url: &str) -> Result<Value, ApiError> {
    let response =
        client.get(url).send().await.map_err(|e| {
            ApiError::execution_error(format!("TradingView JSON request failed: {e}"))
        })?;
    let status = response.status();
    let text = response.text().await.map_err(|e| {
        ApiError::execution_error(format!("Failed to read TradingView JSON body: {e}"))
    })?;
    if !status.is_success() {
        let snippet = text
            .replace('\n', " ")
            .chars()
            .take(240)
            .collect::<String>();
        return Err(ApiError::execution_error(format!(
            "TradingView JSON endpoint responded with {} for {}: {}",
            status, url, snippet
        )));
    }
    serde_json::from_str(&text).map_err(|e| {
        ApiError::execution_error(format!(
            "Failed to parse TradingView JSON from {}: {e}",
            url
        ))
    })
}

fn extract_search_payload(html: &str) -> Result<SearchPayload, ApiError> {
    for block in extract_prs_init_blocks(html)? {
        let mut ideas = Vec::new();
        find_values_by_key(&block, "ideas", &mut ideas);
        for candidate in ideas {
            let Some(data) = candidate.get("data") else {
                continue;
            };
            let Some(items) = data.get("items").and_then(Value::as_array) else {
                continue;
            };
            let next_url = data
                .get("next")
                .and_then(Value::as_str)
                .map(resolve_tradingview_url)
                .transpose()?;
            return Ok(SearchPayload {
                items: items.to_vec(),
                next_url,
            });
        }
    }
    Err(ApiError::execution_error(
        "Could not locate TradingView search SSR payload in HTML",
    ))
}

fn extract_detail_payload(html: &str) -> Result<Value, ApiError> {
    for block in extract_prs_init_blocks(html)? {
        let mut ideas = Vec::new();
        find_values_by_key(&block, "ssrIdeaData", &mut ideas);
        if let Some(detail) = ideas.into_iter().next() {
            return Ok(detail.clone());
        }
    }
    Err(ApiError::execution_error(
        "Could not locate TradingView detail SSR payload in HTML",
    ))
}

fn extract_prs_init_blocks(html: &str) -> Result<Vec<Value>, ApiError> {
    let needle = "application/prs.init-data+json";
    let mut offset = 0;
    let mut blocks = Vec::new();

    while let Some(found) = html[offset..].find(needle) {
        let marker_index = offset + found;
        let tag_end = html[marker_index..]
            .find('>')
            .map(|idx| marker_index + idx)
            .ok_or_else(|| ApiError::execution_error("Malformed TradingView script tag"))?;
        let body_start = tag_end + 1;
        let script_end = html[body_start..]
            .find("</script>")
            .map(|idx| body_start + idx)
            .ok_or_else(|| ApiError::execution_error("Malformed TradingView script payload"))?;
        let body = html[body_start..script_end].trim();
        if !body.is_empty() {
            let parsed = serde_json::from_str(body).map_err(|e| {
                ApiError::execution_error(format!(
                    "Failed to parse TradingView SSR JSON payload: {e}"
                ))
            })?;
            blocks.push(parsed);
        }
        offset = script_end + "</script>".len();
    }

    Ok(blocks)
}

fn find_values_by_key<'a>(value: &'a Value, key: &str, out: &mut Vec<&'a Value>) {
    match value {
        Value::Object(map) => {
            if let Some(found) = map.get(key) {
                out.push(found);
            }
            for child in map.values() {
                find_values_by_key(child, key, out);
            }
        }
        Value::Array(values) => {
            for child in values {
                find_values_by_key(child, key, out);
            }
        }
        _ => {}
    }
}

fn search_item_from_value(item: Value) -> TradingViewSearchItem {
    let detail_url = item
        .get("chart_url")
        .and_then(Value::as_str)
        .and_then(|value| resolve_tradingview_url(value).ok())
        .unwrap_or_else(|| TRADINGVIEW_BASE_URL.to_string());
    let uuid = item
        .get("chart_url")
        .and_then(Value::as_str)
        .and_then(extract_uuid_from_chart_url);

    TradingViewSearchItem {
        external_id: uuid.clone().unwrap_or_else(|| detail_url.clone()),
        uuid,
        name: item
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("Untitled")
            .to_string(),
        author_username: item
            .get("user")
            .and_then(Value::as_object)
            .and_then(|user| user.get("username"))
            .and_then(Value::as_str)
            .map(str::to_string),
        description: item
            .get("description")
            .and_then(Value::as_str)
            .map(str::to_string),
        detail_url,
        chart_url: item
            .get("chart_url")
            .and_then(Value::as_str)
            .and_then(|value| resolve_tradingview_url(value).ok()),
        preview_image_url: item
            .get("image")
            .and_then(Value::as_str)
            .map(str::to_string)
            .or_else(|| {
                item.get("image_url")
                    .and_then(Value::as_str)
                    .map(|value| format!("https://s3.tradingview.com/{}.png", value))
            }),
        script_type: item
            .get("script_type")
            .and_then(Value::as_str)
            .map(str::to_string),
        script_access: item
            .get("script_access")
            .and_then(value_to_i64_value)
            .map(|value| value.to_string())
            .or_else(|| {
                item.get("script_access")
                    .and_then(Value::as_str)
                    .map(str::to_string)
            }),
        script_id_part: item
            .get("script_id_part")
            .and_then(Value::as_str)
            .map(str::to_string),
        version: item
            .get("version")
            .and_then(Value::as_str)
            .map(str::to_string),
        likes_count: value_to_i64(item.get("likes_count")),
        comments_count: value_to_i64(item.get("comments_count")),
        views_count: value_to_i64(item.get("views_count")),
        source_created_at: item
            .get("date_timestamp")
            .and_then(value_to_i64_value)
            .map(|value| value * 1000),
        source_updated_at: item
            .get("updated_date_timestamp")
            .and_then(value_to_i64_value)
            .map(|value| value * 1000),
        raw_search_item: item,
    }
}

fn extract_uuid_from_chart_url(raw: &str) -> Option<String> {
    let url = resolve_tradingview_url(raw).ok()?;
    let parsed = Url::parse(&url).ok()?;
    let mut segments = parsed.path().trim_matches('/').split('/');
    let Some("script") = segments.next() else {
        return None;
    };
    let slug = segments.next()?;
    let uuid = slug.split('-').next()?.trim();
    (!uuid.is_empty()).then_some(uuid.to_string())
}

fn extract_preview_image_url(detail: &Value) -> Option<String> {
    let preview = detail.get("preview_image_urls")?.as_object()?;
    preview
        .get("thumb")
        .and_then(Value::as_str)
        .or_else(|| preview.get("mid").and_then(Value::as_str))
        .or_else(|| preview.get("original").and_then(Value::as_str))
        .map(str::to_string)
}

fn parse_datetime(value: Option<&Value>) -> Option<DateTime<Utc>> {
    let raw = value?.as_str()?;
    DateTime::parse_from_rfc3339(raw)
        .ok()
        .map(|parsed| parsed.with_timezone(&Utc))
}

fn value_to_i32(value: Option<&Value>) -> Option<i32> {
    value_to_i64(value).and_then(|value| i32::try_from(value).ok())
}

fn value_to_i64(value: Option<&Value>) -> Option<i64> {
    value.and_then(value_to_i64_value)
}

fn value_to_i64_value(value: &Value) -> Option<i64> {
    match value {
        Value::Number(number) => number.as_i64(),
        Value::String(text) => text.trim().parse::<i64>().ok(),
        _ => None,
    }
}
