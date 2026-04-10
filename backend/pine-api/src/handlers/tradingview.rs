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
const TRADINGVIEW_COLLECTOR_TERMS_VOLATILITY: &[&str] = &[
    "bb",
    "bollinger",
    "bollinger bands",
    "bollinger breakout",
    "bollinger squeeze",
    "bb squeeze",
    "kc",
    "keltner",
    "keltner channel",
    "donchian",
    "donchian channel",
    "atr",
    "atr bands",
    "atr trailing stop",
    "atr stop",
    "supertrend",
    "chandelier exit",
    "volatility",
    "volatility stop",
    "volatility breakout",
    "volatility contraction",
    "volatility expansion",
    "ttm squeeze",
    "squeeze",
    "lazybear squeeze",
    "vix fix",
    "vix",
    "range filter",
    "range breakout",
    "true range",
    "average true range",
    "standard deviation",
    "deviation",
    "price channel",
    "channel breakout",
    "envelope",
    "envelopes",
    "regression channel",
    "linear regression channel",
    "gaussian channel",
    "dynamic channel",
    "adaptive channel",
    "breakout",
    "break and retest",
    "retest",
    "pullback",
    "mean reversion",
    "reversion",
    "trend following",
    "trendline",
    "channel",
    "support resistance",
    "support and resistance",
    "dynamic support resistance",
    "pivot",
    "pivot points",
    "floor pivots",
    "camarilla",
    "woodie pivots",
    "fibonacci",
    "fib",
    "fibonacci retracement",
    "fibonacci extension",
    "fib extension",
    "harmonic",
    "harmonic pattern",
    "elliott wave",
    "wave count",
];

const TRADINGVIEW_COLLECTOR_TERMS_SMC: &[&str] = &[
    "market structure",
    "structure break",
    "bos",
    "break of structure",
    "choch",
    "change of character",
    "mss",
    "market structure shift",
    "smc",
    "smart money",
    "smart money concepts",
    "ict",
    "inner circle trader",
    "order block",
    "bullish order block",
    "bearish order block",
    "breaker block",
    "mitigation block",
    "rejection block",
    "propulsion block",
    "fvg",
    "fair value gap",
    "ifvg",
    "imbalance",
    "balanced price range",
    "bpr",
    "liquidity",
    "liquidity sweep",
    "liquidity grab",
    "liquidity void",
    "equal highs",
    "equal lows",
    "inducement",
    "displacement",
    "premium discount",
    "premium array",
    "discount array",
    "pd array",
    "dealing range",
    "ote",
    "optimal trade entry",
    "breaker",
    "mitigation",
    "supply demand",
    "supply",
    "demand",
    "demand zone",
    "supply zone",
    "session",
    "kill zone",
    "london kill zone",
    "new york kill zone",
    "asia session",
    "london session",
    "new york session",
    "judas swing",
    "silver bullet",
    "amd",
    "accumulation manipulation distribution",
    "smt divergence",
    "relative equal highs lows",
    "swing high low",
    "market maker",
    "liquidity pool",
    "stop hunt",
    "stop run",
];

const TRADINGVIEW_COLLECTOR_TERMS_TREND: &[&str] = &[
    "ema",
    "ema ribbon",
    "ema crossover",
    "ema cross",
    "9 ema",
    "20 ema",
    "21 ema",
    "34 ema",
    "50 ema",
    "55 ema",
    "100 ema",
    "200 ema",
    "sma",
    "sma crossover",
    "sma cross",
    "20 sma",
    "50 sma",
    "100 sma",
    "200 sma",
    "wma",
    "vwma",
    "hma",
    "rma",
    "alma",
    "tema",
    "triple ema",
    "dema",
    "double ema",
    "zlema",
    "kama",
    "vidya",
    "tilson t3",
    "t3",
    "trima",
    "jma",
    "jurik",
    "frama",
    "swma",
    "median moving average",
    "moving average",
    "moving average ribbon",
    "guppy",
    "gmma",
    "ma ribbon",
    "ma crossover",
    "triple crossover",
    "crossover",
    "crossunder",
    "linreg",
    "linear regression",
    "regression line",
    "psar",
    "parabolic sar",
    "alligator",
    "gann",
    "gann hilo",
    "hilo",
    "hilo activator",
    "ribbon",
    "trend filter",
    "trend strength",
    "trend confirmation",
    "trend continuation",
    "moving average cloud",
    "cloud",
    "baseline",
    "ssl",
    "ssl hybrid",
    "halftrend",
];

const TRADINGVIEW_COLLECTOR_TERMS_MOMENTUM: &[&str] = &[
    "rsi",
    "rsi divergence",
    "rsi strategy",
    "rsi bands",
    "rsi trendline",
    "macd",
    "macd crossover",
    "macd histogram",
    "macd divergence",
    "stoch",
    "stochastic",
    "stochastic crossover",
    "stoch rsi",
    "stoch divergence",
    "cci",
    "mfi",
    "roc",
    "momentum",
    "momentum strategy",
    "ao",
    "awesome oscillator",
    "ac oscillator",
    "tsi",
    "uo",
    "ultimate oscillator",
    "rvi",
    "relative vigor index",
    "vwap",
    "anchored vwap",
    "session vwap",
    "ichimoku",
    "ichimoku cloud",
    "tenkan kijun",
    "rci",
    "williams r",
    "wpr",
    "fisher",
    "fisher transform",
    "inverse fisher",
    "cmo",
    "adx",
    "dmi",
    "adx dmi",
    "dm",
    "ppo",
    "dpo",
    "ppo crossover",
    "pmo",
    "qqe",
    "smi",
    "stochastic momentum index",
    "coppock",
    "schaff trend cycle",
    "stc",
    "kst",
    "detrended price oscillator",
    "detrended oscillator",
    "ehlers",
    "hilbert",
    "sinewave",
    "roofing filter",
    "cyber cycle",
    "wave trend",
    "wavetrend",
    "wt",
    "elder ray",
    "bull bear power",
    "bear bull power",
];

const TRADINGVIEW_COLLECTOR_TERMS_VOLUME: &[&str] = &[
    "volume",
    "volume analysis",
    "volume breakout",
    "volume spike",
    "volume profile",
    "session volume profile",
    "fixed range volume profile",
    "anchored volume profile",
    "market profile",
    "tpo",
    "vpvr",
    "poc",
    "value area",
    "vah val",
    "obv",
    "cmf",
    "ad line",
    "accumulation distribution",
    "money flow",
    "chaikin",
    "nvi",
    "pvi",
    "force index",
    "ease of movement",
    "eom",
    "vzo",
    "volume zone oscillator",
    "delta",
    "cvd",
    "cumulative delta",
    "orderflow",
    "order flow",
    "footprint",
    "bid ask",
    "bid ask imbalance",
    "absorption",
    "iceberg",
    "liquidation",
    "open interest",
    "oi",
    "funding rate",
    "long short ratio",
    "taker buy sell",
    "taker volume",
    "whale",
    "whale activity",
    "dark pool",
    "on balance volume",
    "tick volume",
    "relative volume",
    "rv",
    "rvol",
];

const TRADINGVIEW_COLLECTOR_TERMS_PRICE_ACTION: &[&str] = &[
    "price action",
    "candlestick",
    "candlestick pattern",
    "engulfing",
    "bullish engulfing",
    "bearish engulfing",
    "pin bar",
    "inside bar",
    "outside bar",
    "doji",
    "hammer",
    "shooting star",
    "morning star",
    "evening star",
    "three white soldiers",
    "three black crows",
    "harami",
    "tweezer top",
    "tweezer bottom",
    "double top",
    "double bottom",
    "triple top",
    "triple bottom",
    "head and shoulders",
    "inverse head and shoulders",
    "cup and handle",
    "triangle",
    "ascending triangle",
    "descending triangle",
    "symmetrical triangle",
    "flag",
    "bull flag",
    "bear flag",
    "pennant",
    "wedge",
    "rising wedge",
    "falling wedge",
    "diamond pattern",
    "rectangle pattern",
    "support resistance flip",
    "trendline break",
    "break retest",
    "fake breakout",
    "failed breakout",
    "swing failure",
    "sfp",
    "fractal",
    "zigzag",
    "renko",
    "heikin ashi",
    "point and figure",
    "range bar",
    "orb",
    "opening range breakout",
    "opening range",
];

const TRADINGVIEW_COLLECTOR_TERMS_STRATEGY: &[&str] = &[
    "strategy",
    "trading strategy",
    "indicator strategy",
    "signal",
    "signal generator",
    "alert",
    "alert strategy",
    "grid",
    "grid bot",
    "grid trading",
    "dca",
    "dca bot",
    "martingale",
    "anti martingale",
    "hedge",
    "hedging",
    "hedge mode",
    "trailing stop",
    "trailing take profit",
    "take profit",
    "partial take profit",
    "stop loss",
    "breakeven",
    "tp sl",
    "risk management",
    "position sizing",
    "risk reward",
    "rr",
    "drawdown control",
    "max drawdown",
    "portfolio",
    "basket",
    "multi asset",
    "multi symbol",
    "multi timeframe",
    "mtf",
    "confirmation",
    "confluence",
    "scalping",
    "scalper",
    "day trading",
    "intraday",
    "swing",
    "swing trading",
    "position trading",
    "trend strategy",
    "breakout strategy",
    "mean reversion strategy",
    "reversal strategy",
    "sniper",
    "trend reversal",
    "pullback strategy",
    "crossover strategy",
    "divergence",
    "divergence strategy",
    "pair trading",
    "pairs",
    "arbitrage",
    "stat arb",
    "cointegration",
    "seasonality",
    "session strategy",
    "killzone strategy",
    "london open",
    "new york open",
    "asia range",
    "orb strategy",
    "long only",
    "short only",
    "long short",
];

const TRADINGVIEW_COLLECTOR_TERMS_QUANT: &[&str] = &[
    "ai",
    "artificial intelligence",
    "machine learning",
    "ml",
    "neural",
    "neural network",
    "lstm",
    "transformer",
    "xgboost",
    "random forest",
    "predictor",
    "prediction",
    "forecast",
    "forecasting",
    "regression",
    "linear model",
    "kernel regression",
    "polynomial regression",
    "kalman",
    "kalman filter",
    "adaptive",
    "adaptive moving average",
    "adaptive filter",
    "fractal",
    "chaos",
    "entropy",
    "hurst",
    "stationarity",
    "cointegration",
    "zscore",
    "z score",
    "spread",
    "beta",
    "alpha",
    "factor model",
    "bayesian",
    "bayes",
    "markov",
    "hidden markov",
    "hmm",
    "particle filter",
    "monte carlo",
    "gaussian",
    "gaussian process",
    "wavelet",
    "spectral",
    "fourier",
    "signal processing",
    "digital filter",
    "low pass",
    "high pass",
    "band pass",
    "notch filter",
    "laguerre",
    "ehlers filter",
];

const TRADINGVIEW_COLLECTOR_TERMS_MARKETS: &[&str] = &[
    "crypto",
    "bitcoin",
    "btc",
    "ethereum",
    "eth",
    "altcoin",
    "forex",
    "eurusd",
    "gbpusd",
    "usdjpy",
    "xauusd",
    "gold",
    "silver",
    "oil",
    "spx",
    "spy",
    "nasdaq",
    "qqq",
    "nq",
    "es",
    "futures",
    "options",
    "gamma",
    "delta neutral",
    "covered call",
    "wheel strategy",
    "0dte",
    "vix",
    "indices",
    "stocks",
    "equity",
    "screener",
    "scanner",
];

fn collector_query_terms() -> Vec<&'static str> {
    let groups = [
        TRADINGVIEW_COLLECTOR_TERMS_VOLATILITY,
        TRADINGVIEW_COLLECTOR_TERMS_SMC,
        TRADINGVIEW_COLLECTOR_TERMS_TREND,
        TRADINGVIEW_COLLECTOR_TERMS_MOMENTUM,
        TRADINGVIEW_COLLECTOR_TERMS_VOLUME,
        TRADINGVIEW_COLLECTOR_TERMS_PRICE_ACTION,
        TRADINGVIEW_COLLECTOR_TERMS_STRATEGY,
        TRADINGVIEW_COLLECTOR_TERMS_QUANT,
        TRADINGVIEW_COLLECTOR_TERMS_MARKETS,
    ];

    let mut seen = HashSet::new();
    let mut terms = Vec::new();

    for group in groups {
        for &term in group {
            let normalized = term.trim().to_ascii_lowercase();
            if seen.insert(normalized) {
                terms.push(term);
            }
        }
    }

    terms
}

#[derive(Debug, Deserialize)]
pub struct TradingViewSearchRequest {
    pub query: Option<String>,
    pub search_url: Option<String>,
    pub pages: Option<u32>,
    pub limit: Option<usize>,
    pub script_type: Option<String>,
    pub sort: Option<String>,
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
    pub total_available_results: Option<usize>,
    pub total_available_pages: Option<u32>,
    pub items: Vec<TradingViewSearchItem>,
}

#[derive(Debug, Deserialize)]
pub struct TradingViewImportRequest {
    pub detail_url: String,
    pub search_item: Option<Value>,
}

#[derive(Debug, Deserialize)]
pub struct TradingViewCollectorStartRequest {
    pub include_all_results: Option<bool>,
    pub include_strategies: Option<bool>,
    pub include_indicators: Option<bool>,
    pub include_libraries: Option<bool>,
    pub include_recent_sort: Option<bool>,
    pub include_default_sort: Option<bool>,
    pub queue_compile_after_import: Option<bool>,
    pub pages_per_feed: Option<u32>,
    pub continuous: Option<bool>,
    pub request_delay_ms: Option<u64>,
    pub cycle_delay_ms: Option<u64>,
}

#[derive(Debug, Deserialize)]
pub struct TradingViewPreviewRequest {
    pub url: String,
}

#[derive(Debug, Serialize)]
pub struct TradingViewCollectorStatusResponse {
    pub snapshot: TradingViewCollectorSnapshot,
    pub cursor_ms: i64,
    pub import_updates: Vec<TradingViewImportedStrategy>,
    pub ignored_updates: Vec<TradingViewIgnoredAttempt>,
}

#[derive(Debug, Deserialize)]
pub struct TradingViewCollectorStatusQuery {
    pub updated_after_ms: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct TradingViewCollectorServiceStatusResponse {
    pub snapshot: TradingViewCollectorServiceSnapshot,
}

#[derive(Debug, Serialize)]
pub struct TradingViewImportResponse {
    pub strategy: StrategyResponse,
    pub source_metadata: TradingViewImportedStrategy,
    pub queued_compile: bool,
}

#[derive(Debug, Clone, Serialize)]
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
    pub stored_comments_count: i64,
    pub engine_last_status: Option<String>,
    pub engine_last_stage: Option<String>,
    pub engine_last_message: Option<String>,
    pub engine_last_error: Option<String>,
    pub engine_last_failure_at: Option<i64>,
    pub engine_debug_required: bool,
    pub tv_parity_status: Option<String>,
    pub tv_parity_summary: Option<String>,
    pub tv_parity_message: Option<String>,
    pub tv_parity_target: Option<String>,
    pub tv_parity_checked_at: Option<i64>,
    pub tv_parity_metrics: Option<Value>,
    pub cpu_gpu_parity_status: Option<String>,
    pub cpu_gpu_parity_summary: Option<String>,
    pub cpu_gpu_parity_message: Option<String>,
    pub cpu_gpu_parity_checked_at: Option<i64>,
    pub cpu_gpu_parity_metrics: Option<Value>,
    pub cpu_gpu_exact_parity_status: Option<String>,
    pub cpu_gpu_exact_parity_summary: Option<String>,
    pub cpu_gpu_exact_parity_message: Option<String>,
    pub cpu_gpu_exact_parity_checked_at: Option<i64>,
    pub cpu_gpu_exact_parity_metrics: Option<Value>,
    pub cpu_gpu_fast_parity_status: Option<String>,
    pub cpu_gpu_fast_parity_summary: Option<String>,
    pub cpu_gpu_fast_parity_message: Option<String>,
    pub cpu_gpu_fast_parity_checked_at: Option<i64>,
    pub cpu_gpu_fast_parity_metrics: Option<Value>,
    pub performance_status: Option<String>,
    pub performance_summary: Option<String>,
    pub performance_message: Option<String>,
    pub performance_target: Option<String>,
    pub performance_checked_at: Option<i64>,
    pub cpu_runtime_ms: Option<f64>,
    pub gpu_exact_runtime_ms: Option<f64>,
    pub gpu_fast_runtime_ms: Option<f64>,
    pub last_tv_run_session_id: Option<String>,
    pub golden_screenshot_artifact_url: Option<String>,
    pub local_screenshot_artifact_url: Option<String>,
    pub golden_report_artifact_url: Option<String>,
    pub local_report_artifact_url: Option<String>,
    pub bars_artifact_url: Option<String>,
    pub trades_artifact_url: Option<String>,
    pub logs_artifact_url: Option<String>,
    pub metadata_created_at: i64,
    pub metadata_updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct TradingViewIgnoredAttempt {
    pub provider: String,
    pub external_id: String,
    pub remote_name: String,
    pub detail_url: String,
    pub script_type: Option<String>,
    pub author_username: Option<String>,
    pub status_code: Option<i32>,
    pub reason: String,
    pub last_session_id: Option<String>,
    pub last_cycle_index: Option<i64>,
    pub last_feed_script_type: Option<String>,
    pub last_sort: Option<String>,
    pub last_page: Option<i32>,
    pub occurrence_count: i64,
    pub first_seen_at: i64,
    pub last_seen_at: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct TradingViewImportsResponse {
    pub items: Vec<TradingViewImportedStrategy>,
    pub cursor_ms: i64,
}

#[derive(Debug, Deserialize)]
pub struct TradingViewImportsUpdatesQuery {
    pub updated_after_ms: i64,
}

#[derive(Debug, Serialize)]
pub struct TradingViewIgnoredAttemptsResponse {
    pub items: Vec<TradingViewIgnoredAttempt>,
}

#[derive(Debug, Deserialize)]
pub struct TradingViewRecheckImportsRequest {
    pub scope: Option<String>,
    pub limit: Option<usize>,
}

#[derive(Debug, Serialize)]
pub struct TradingViewRecheckImportsResponse {
    pub scope: String,
    pub total_candidates: usize,
    pub queued_count: usize,
    pub items: Vec<StrategyCompileStatus>,
}

#[derive(Debug, Serialize)]
pub struct TradingViewStoredComment {
    pub strategy_id: String,
    pub provider: String,
    pub comment_id: i64,
    pub parent_comment_id: Option<i64>,
    pub root_comment_id: i64,
    pub depth: i32,
    pub body_text: String,
    pub source_created_at: i64,
    pub editable_until: Option<i64>,
    pub likes_count: Option<i64>,
    pub user_vote: Option<i32>,
    pub author_external_id: Option<i64>,
    pub author_username: Option<String>,
    pub author_avatar_url: Option<String>,
    pub is_hidden: bool,
    pub platform: Option<String>,
    pub platform_link_url: Option<String>,
    pub platform_link_text: Option<String>,
    pub sort_index: i32,
}

#[derive(Debug, Serialize)]
pub struct TradingViewCommentsResponse {
    pub strategy_id: String,
    pub total_comments: usize,
    pub items: Vec<TradingViewStoredComment>,
}

#[derive(Debug)]
struct SearchPayload {
    items: Vec<Value>,
    next_url: Option<String>,
    total: Option<usize>,
}

#[derive(Debug, Clone, Copy)]
enum TradingViewImportOutcome {
    Created,
    Updated,
    Unchanged,
}

#[derive(Debug)]
struct TradingViewImportExecution {
    strategy: StrategyResponse,
    source_metadata: TradingViewImportedStrategy,
    queued_compile: bool,
    outcome: TradingViewImportOutcome,
}

#[derive(Debug, Clone)]
struct TradingViewCollectorFeed {
    query: &'static str,
    script_type: &'static str,
    sort: &'static str,
    search_url: String,
}

#[derive(Debug, Clone)]
struct TradingViewCollectorResumePoint {
    cycle_index: u64,
    feed_index: usize,
    resume_existing_feed: bool,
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
    let (import_updates, ignored_updates) =
        if let Some(updated_after_ms) = query.updated_after_ms {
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
    let updated_after = DateTime::<Utc>::from_timestamp_millis(query.updated_after_ms)
        .ok_or_else(|| {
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

async fn perform_tradingview_import(
    state: &AppState,
    owner_id: Uuid,
    client: &Client,
    detail_url: &str,
    search_item: Option<Value>,
    queue_compile_after_import: bool,
) -> Result<TradingViewImportExecution, ApiError> {
    let detail_url = normalize_detail_url(detail_url)?;
    let detail_html = fetch_text(client, &detail_url).await?;
    let detail = extract_detail_payload(&detail_html)?;

    let script = detail
        .get("script")
        .and_then(Value::as_object)
        .ok_or_else(|| {
            ApiError::invalid_request("TradingView detail page did not expose script metadata")
        })?;
    let script_id_part = script
        .get("script_id_part")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| {
            ApiError::invalid_request("TradingView detail page did not expose script_id_part")
        })?;
    let version_maj = value_to_i32(script.get("version_maj")).ok_or_else(|| {
        ApiError::invalid_request("TradingView detail page did not expose version_maj")
    })?;

    let source_url = format!(
        "{}/get/{}/{}",
        PINE_FACADE_BASE_URL,
        urlencoding::encode(&script_id_part),
        version_maj
    );
    let source_payload = fetch_json(client, &source_url).await?;
    let source_code = source_payload
        .get("source")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| {
            ApiError::invalid_request("TradingView source payload did not contain source code")
        })?;

    let comments_idea_id = detail
        .get("uuid")
        .and_then(Value::as_str)
        .map(str::to_string);
    let external_id = detail
        .get("uuid")
        .and_then(Value::as_str)
        .map(str::to_string)
        .unwrap_or_else(|| detail_url.clone());
    let remote_name = detail
        .get("name")
        .and_then(Value::as_str)
        .map(str::to_string)
        .unwrap_or_else(|| "Imported TradingView script".to_string());
    let strategy_kind = match script.get("script_type").and_then(Value::as_str) {
        Some("indicator") => "indicator".to_string(),
        Some("library") => "library".to_string(),
        _ => "strategy".to_string(),
    };

    let existing_strategy_id = state
        .strategy_source_metadata_repo()
        .find_owned_strategy_id_by_provider_external_id(
            owner_id,
            TRADINGVIEW_PROVIDER,
            &external_id,
        )
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;

    let (strategy, queued_compile, outcome) = if let Some(strategy_id) = existing_strategy_id {
        let existing = state
            .strategy_repo()
            .get(strategy_id)
            .await
            .map_err(|e| ApiError::internal(e.to_string()))?
            .ok_or_else(|| {
                ApiError::internal(
                    "Imported TradingView strategy reference points to a missing local strategy",
                )
            })?;

        if existing.code == source_code
            && existing.strategy.name == remote_name
            && existing.strategy.kind == strategy_kind
            && !existing.strategy.is_public
        {
            (existing, false, TradingViewImportOutcome::Unchanged)
        } else {
            let save_req = StrategySaveRequest {
                id: strategy_id,
                owner_id,
                name: remote_name.clone(),
                kind: strategy_kind.clone(),
                is_public: false,
                code: source_code.clone(),
                inputs_schema: json!({}),
            };
            let (strategy, queued_compile) = if queue_compile_after_import {
                (
                    save_owned_strategy_and_queue_compile(state, owner_id, save_req)
                        .await?
                        .0,
                    true,
                )
            } else {
                (
                    save_owned_strategy_without_queue_compile(state, owner_id, save_req)
                        .await?
                        .0,
                    false,
                )
            };
            (strategy, queued_compile, TradingViewImportOutcome::Updated)
        }
    } else {
        let save_req = StrategySaveRequest {
            id: Uuid::new_v4(),
            owner_id,
            name: remote_name.clone(),
            kind: strategy_kind.clone(),
            is_public: false,
            code: source_code.clone(),
            inputs_schema: json!({}),
        };
        let (strategy, queued_compile) = if queue_compile_after_import {
            (
                save_owned_strategy_and_queue_compile(state, owner_id, save_req)
                    .await?
                    .0,
                true,
            )
        } else {
            (
                save_owned_strategy_without_queue_compile(state, owner_id, save_req)
                    .await?
                    .0,
                false,
            )
        };
        (strategy, queued_compile, TradingViewImportOutcome::Created)
    };

    let chart_url = detail
        .get("chart_url")
        .and_then(Value::as_str)
        .map(resolve_tradingview_url)
        .transpose()?;
    let remote_comments_count = value_to_i64(detail.get("comments_count"));
    let fetch_comments_now = queue_compile_after_import;
    let stored_comments = if fetch_comments_now {
        if let Some(idea_id) = comments_idea_id.as_deref() {
            match fetch_all_comments(
                client,
                idea_id,
                &detail_url,
                remote_comments_count.and_then(|value| usize::try_from(value).ok()),
            )
            .await
            {
                Ok(comments) => Some(comments),
                Err(err) if is_ignorable_tradingview_error(&err) => None,
                Err(err) => return Err(err),
            }
        } else {
            Some(Vec::new())
        }
    } else {
        None
    };
    let preview_source_url = extract_preview_image_url(&detail);
    if let Some(url) = preview_source_url.as_deref() {
        let _ = cache_tradingview_preview(client, url).await;
    }

    state
        .strategy_source_metadata_repo()
        .upsert(StrategySourceMetadataUpsertRequest {
            strategy_id: strategy.strategy.id,
            provider: TRADINGVIEW_PROVIDER.to_string(),
            remote_name,
            external_id,
            detail_url: detail_url.clone(),
            chart_url,
            // Persist the raw TradingView asset URL so imports stay portable across
            // main API and standalone collector processes. Each API wraps it into
            // the local preview proxy when serializing responses.
            preview_image_url: preview_source_url.clone(),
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
            comments_count: remote_comments_count,
            views_count: value_to_i64(detail.get("views")),
            downloads_count: None,
            source_access: source_payload
                .get("scriptAccess")
                .and_then(Value::as_str)
                .map(str::to_string),
            source_created_at: parse_datetime(detail.get("created_at")),
            source_updated_at: parse_datetime(detail.get("updated_at")),
            search_payload: compact_search_payload(search_item.as_ref()),
            detail_payload: compact_detail_payload(&detail),
            source_payload: compact_source_payload(&source_payload, &source_code),
        })
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?;

    if let Some(stored_comments) = stored_comments {
        let comment_rows = build_comment_upsert_requests(
            strategy.strategy.id,
            &stored_comments,
            TRADINGVIEW_PROVIDER,
        )?;
        state
            .strategy_source_comment_repo()
            .replace_for_strategy(strategy.strategy.id, TRADINGVIEW_PROVIDER, &comment_rows)
            .await
            .map_err(|e| ApiError::internal(e.to_string()))?;
    }

    let imported = state
        .strategy_source_metadata_repo()
        .get_owned_by_strategy(owner_id, strategy.strategy.id, TRADINGVIEW_PROVIDER)
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?
        .ok_or_else(|| {
            ApiError::internal("Imported TradingView metadata was not found after save")
        })?;

    let source_metadata = imported_strategy_from_summary(imported);
    state.emit_event(AppEvent::new(
        owner_id,
        AppEventPayload::TradingViewImportUpserted {
            item: source_metadata.clone(),
            queued_compile,
            outcome: tradingview_import_outcome_label(outcome).to_string(),
        },
    ));

    Ok(TradingViewImportExecution {
        strategy: StrategyResponse::from(strategy),
        source_metadata,
        queued_compile,
        outcome,
    })
}

async fn run_tradingview_collector(
    state: AppState,
    owner_id: Uuid,
    session_id: String,
    config: TradingViewCollectorConfig,
    resume_snapshot: Option<TradingViewCollectorSnapshot>,
) {
    let client = match tradingview_http_client() {
        Ok(client) => client,
        Err(err) => {
            finish_collector(
                &state,
                owner_id,
                &session_id,
                "failed",
                Some("Collector failed to start."),
                Some(err.message.clone()),
            )
            .await;
            return;
        }
    };

    let existing_import_external_ids = match state
        .strategy_source_metadata_repo()
        .list_owned_external_ids_by_provider(owner_id, TRADINGVIEW_PROVIDER)
        .await
    {
        Ok(items) => items,
        Err(err) => {
            finish_collector(
                &state,
                owner_id,
                &session_id,
                "failed",
                Some("Collector failed to load existing imports."),
                Some(err.to_string()),
            )
            .await;
            return;
        }
    };
    let mut known_external_ids = existing_import_external_ids.into_iter().collect::<HashSet<_>>();

    let feeds = match build_collector_feeds(&config) {
        Ok(feeds) => feeds,
        Err(err) => {
            finish_collector(
                &state,
                owner_id,
                &session_id,
                "failed",
                Some("Collector configuration is invalid."),
                Some(err.message.clone()),
            )
            .await;
            return;
        }
    };

    let mut feed_cursors = restore_feed_cursors(&feeds, resume_snapshot.as_ref());
    let mut resume_point = resume_snapshot
        .as_ref()
        .and_then(|snapshot| collector_resume_point(&feeds, snapshot));
    if resume_snapshot.is_some() && resume_point.is_none() && !config.continuous {
        finish_collector(
            &state,
            owner_id,
            &session_id,
            "completed",
            Some("Collector finished the requested sweep."),
            None,
        )
        .await;
        return;
    }
    let mut cycle_index = resume_point
        .as_ref()
        .map(|point| point.cycle_index.saturating_sub(1))
        .unwrap_or(0_u64);
    loop {
        if state
            .tradingview_collector()
            .should_stop(owner_id, &session_id)
            .await
        {
            finish_collector(
                &state,
                owner_id,
                &session_id,
                "stopped",
                Some("Collector paused by user."),
                None,
            )
            .await;
            return;
        }

        cycle_index += 1;
        let cycle_resume = resume_point
            .take()
            .filter(|point| point.cycle_index == cycle_index);
        let cycle_resume_page = cycle_resume
            .as_ref()
            .and_then(|point| feed_cursor_for(&feed_cursors, &feeds[point.feed_index]))
            .map(|cursor| cursor.next_page)
            .unwrap_or(1);
        update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
            snapshot.cycle_index = cycle_index;
            snapshot.current_phase = if cycle_resume.is_some() {
                "resuming_cycle".to_string()
            } else {
                "starting_cycle".to_string()
            };
            snapshot.current_item_name = None;
            snapshot.current_item_kind = None;
            snapshot.feed_cursors = feed_cursors.clone();
            if let Some(point) = cycle_resume.as_ref() {
                append_log(
                    snapshot,
                    "warning",
                    format!(
                        "Resuming collector cycle {} from feed {} page {}.",
                        cycle_index,
                        point.feed_index + 1,
                        cycle_resume_page
                    ),
                );
            } else {
                append_log(
                    snapshot,
                    "info",
                    format!("Starting collector cycle {cycle_index}."),
                );
            }
        })
        .await;

        let start_feed_index = cycle_resume
            .as_ref()
            .map(|point| point.feed_index)
            .unwrap_or(0);
        for (feed_index, feed) in feeds.iter().enumerate().skip(start_feed_index) {
            if state
                .tradingview_collector()
                .should_stop(owner_id, &session_id)
                .await
            {
                finish_collector(
                    &state,
                    owner_id,
                    &session_id,
                    "stopped",
                    Some("Collector paused by user."),
                    None,
                )
                .await;
                return;
            }

            let resume_feed = cycle_resume
                .as_ref()
                .filter(|point| point.feed_index == feed_index);
            let feed_cursor = feed_cursor_for(&feed_cursors, feed).cloned().unwrap_or(
                TradingViewCollectorFeedCursor {
                    query: feed.query.to_string(),
                    script_type: feed.script_type.to_string(),
                    sort: feed.sort.to_string(),
                    next_page: 1,
                    next_url: feed.search_url.clone(),
                },
            );
            let feed_start_page = feed_cursor.next_page.max(1);
            let feed_start_url = feed_cursor.next_url.clone();
            let resume_existing_feed = resume_feed
                .map(|point| point.resume_existing_feed)
                .unwrap_or(feed_start_page > 1 || feed_start_url != feed.search_url);

            update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
                if !resume_existing_feed {
                    snapshot.feeds_started += 1;
                }
                snapshot.current_phase = if resume_existing_feed {
                    "resuming_feed".to_string()
                } else {
                    "scanning_feed".to_string()
                };
                snapshot.current_query = Some(feed.query.to_string());
                snapshot.current_script_type = Some(feed.script_type.to_string());
                snapshot.current_sort = Some(feed.sort.to_string());
                snapshot.current_page = Some(feed_start_page);
                snapshot.current_url = Some(feed_start_url.clone());
                snapshot.current_item_name = None;
                snapshot.current_item_kind = None;
                snapshot.feed_cursors = feed_cursors.clone();
                append_log(
                    snapshot,
                    if resume_existing_feed {
                        "warning"
                    } else {
                        "info"
                    },
                    if resume_existing_feed {
                        format!(
                            "Resuming query '{}' ({}, {}) from page {}.",
                            feed.query, feed.script_type, feed.sort, feed_start_page
                        )
                    } else {
                        format!(
                            "Scanning query '{}' ({}, {}).",
                            feed.query, feed.script_type, feed.sort
                        )
                    },
                );
            })
            .await;

            let mut current_url = feed_start_url;
            let mut current_page = feed_start_page;
            let mut cycle_seen = HashSet::new();

            loop {
                set_feed_cursor(&mut feed_cursors, feed, current_page, current_url.clone());
                update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
                    snapshot.current_phase = "fetching_page".to_string();
                    snapshot.current_page = Some(current_page);
                    snapshot.current_url = Some(current_url.clone());
                    snapshot.feed_cursors = feed_cursors.clone();
                })
                .await;

                let html = match fetch_text(&client, &current_url).await {
                    Ok(value) => value,
                    Err(err) => {
                        update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
                            if is_ignorable_tradingview_error(&err) {
                                snapshot.ignored_count += 1;
                                append_log(
                                    snapshot,
                                    "warning",
                                    format!(
                                        "Ignored {} while fetching query '{}' ({}, {}) page {}: {}",
                                        err.status,
                                        feed.query,
                                        feed.script_type,
                                        feed.sort,
                                        current_page,
                                        err.message
                                    ),
                                );
                            } else {
                                snapshot.failed_import_count += 1;
                                snapshot.last_error = Some(err.message.clone());
                                append_log(
                                    snapshot,
                                    "error",
                                    format!(
                                        "Failed to fetch query '{}' ({}, {}) page {}: {}",
                                        feed.query,
                                        feed.script_type,
                                        feed.sort,
                                        current_page,
                                        err.message
                                    ),
                                );
                            }
                        })
                        .await;
                        break;
                    }
                };
                let payload = match extract_search_payload(&html) {
                    Ok(value) => value,
                    Err(err) => {
                        update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
                            snapshot.failed_import_count += 1;
                            snapshot.last_error = Some(err.message.clone());
                            append_log(
                                snapshot,
                                "error",
                                format!(
                                    "Failed to parse query '{}' ({}, {}) page {}: {}",
                                    feed.query,
                                    feed.script_type,
                                    feed.sort,
                                    current_page,
                                    err.message
                                ),
                            );
                        })
                        .await;
                        break;
                    }
                };

                let SearchPayload {
                    items, next_url, ..
                } = payload;
                let seen_on_page = items.len() as u64;
                update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
                    snapshot.pages_scanned += 1;
                    snapshot.results_seen += seen_on_page;
                    snapshot.current_phase = "processing_page".to_string();
                })
                .await;

                let mut page_imported = 0_u64;
                let mut page_updated = 0_u64;
                let mut page_skipped_existing = 0_u64;
                let mut page_duplicates = 0_u64;
                let mut page_ignored = 0_u64;
                let mut page_failed = 0_u64;

                for raw_item in items {
                    if state
                        .tradingview_collector()
                        .should_stop(owner_id, &session_id)
                        .await
                    {
                        finish_collector(
                            &state,
                            owner_id,
                            &session_id,
                            "stopped",
                            Some("Collector paused by user."),
                            None,
                        )
                        .await;
                        return;
                    }

                    let candidate = search_item_from_value(raw_item);
                    if !cycle_seen.insert(candidate.external_id.clone()) {
                        update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
                            snapshot.duplicate_count += 1;
                        })
                        .await;
                        page_duplicates += 1;
                        continue;
                    }

                    if known_external_ids.contains(&candidate.external_id) {
                        update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
                            snapshot.skipped_existing_count += 1;
                        })
                        .await;
                        page_skipped_existing += 1;
                        continue;
                    }

                    update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
                        snapshot.current_phase = "importing_script".to_string();
                        snapshot.current_item_name = Some(candidate.name.clone());
                        snapshot.current_item_kind = Some(
                            candidate
                                .script_type
                                .clone()
                                .unwrap_or_else(|| "strategy".to_string()),
                        );
                    })
                    .await;

                    let candidate_name = candidate.name.clone();
                    let candidate_detail_url = candidate.detail_url.clone();
                    let candidate_external_id = candidate.external_id.clone();
                    match perform_tradingview_import(
                        &state,
                        owner_id,
                        &client,
                        &candidate_detail_url,
                        Some(candidate.raw_search_item.clone()),
                        config.queue_compile_after_import,
                    )
                    .await
                    {
                        Ok(imported) => {
                            known_external_ids.insert(candidate_external_id);
                            match imported.outcome {
                                TradingViewImportOutcome::Created => page_imported += 1,
                                TradingViewImportOutcome::Updated => page_updated += 1,
                                TradingViewImportOutcome::Unchanged => page_skipped_existing += 1,
                            }
                            update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
                                match imported.outcome {
                                    TradingViewImportOutcome::Created => {
                                        snapshot.imported_count += 1;
                                    }
                                    TradingViewImportOutcome::Updated => {
                                        snapshot.updated_count += 1;
                                    }
                                    TradingViewImportOutcome::Unchanged => {
                                        snapshot.skipped_existing_count += 1;
                                    }
                                }
                                if imported.queued_compile {
                                    snapshot.queued_compile_count += 1;
                                }
                                snapshot.last_error = None;
                                append_log(
                                    snapshot,
                                    "info",
                                    format!(
                                        "Imported {} as {}.",
                                        candidate_name, imported.source_metadata.strategy_kind
                                    ),
                                );
                            })
                            .await;
                        }
                        Err(err) => {
                            if is_ignorable_tradingview_error(&err) {
                                record_ignored_attempt(
                                    &state,
                                    owner_id,
                                    &session_id,
                                    cycle_index,
                                    feed,
                                    current_page,
                                    &candidate,
                                    &err,
                                )
                                .await;
                            }
                            let ignorable = is_ignorable_tradingview_error(&err);
                            if ignorable {
                                page_ignored += 1;
                            } else {
                                page_failed += 1;
                            }
                            update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
                                if ignorable {
                                    snapshot.ignored_count += 1;
                                    append_log(
                                        snapshot,
                                        "warning",
                                        format!("Ignored {}: {}", candidate_name, err.message),
                                    );
                                } else {
                                    snapshot.failed_import_count += 1;
                                    snapshot.last_error = Some(err.message.clone());
                                    append_log(
                                        snapshot,
                                        "error",
                                        format!(
                                            "Failed to import {}: {}",
                                            candidate_name, err.message
                                        ),
                                    );
                                }
                            })
                            .await;
                        }
                    }

                    sleep_with_stop_check(&state, owner_id, &session_id, config.request_delay_ms)
                        .await;
                }

                update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
                    snapshot.current_phase = "page_complete".to_string();
                    snapshot.current_item_name = None;
                    snapshot.current_item_kind = None;
                    snapshot.feed_cursors = feed_cursors.clone();
                    append_log(
                        snapshot,
                        "info",
                        format!(
                            "Query '{}' ({}, {}) page {} complete: seen {}, imported {}, updated {}, skipped existing {}, duplicates {}, ignored {}, failed {}.",
                            feed.query,
                            feed.script_type,
                            feed.sort,
                            current_page,
                            seen_on_page,
                            page_imported,
                            page_updated,
                            page_skipped_existing,
                            page_duplicates,
                            page_ignored,
                            page_failed
                        ),
                    );
                })
                .await;

                let next_cursor = next_url.as_ref().and_then(|next_url| {
                    merge_search_pagination_url(&current_url, next_url)
                        .ok()
                        .map(|url| (current_page + 1, url))
                });

                if current_page >= config.pages_per_feed {
                    if let Some((next_page, next_url)) = next_cursor {
                        set_feed_cursor(&mut feed_cursors, feed, next_page, next_url);
                    } else {
                        set_feed_cursor(&mut feed_cursors, feed, 1, feed.search_url.clone());
                    }
                    break;
                }

                let Some((next_page, next_merged_url)) = next_cursor else {
                    set_feed_cursor(&mut feed_cursors, feed, 1, feed.search_url.clone());
                    break;
                };
                current_page = next_page;
                current_url = next_merged_url.clone();
                set_feed_cursor(&mut feed_cursors, feed, next_page, next_merged_url);
                sleep_with_stop_check(&state, owner_id, &session_id, config.request_delay_ms).await;
            }

            update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
                snapshot.feeds_completed += 1;
                snapshot.current_item_name = None;
                snapshot.current_item_kind = None;
                snapshot.current_phase = "feed_complete".to_string();
                snapshot.feed_cursors = feed_cursors.clone();
            })
            .await;
        }

        if !config.continuous {
            finish_collector(
                &state,
                owner_id,
                &session_id,
                "completed",
                Some("Collector finished the requested sweep."),
                None,
            )
            .await;
            return;
        }

        let next_cycle_cursor = feed_cursor_for(&feed_cursors, &feeds[0]).cloned();
        update_collector_snapshot(&state, owner_id, &session_id, |snapshot| {
            snapshot.current_phase = "waiting_next_cycle".to_string();
            snapshot.current_query = next_cycle_cursor
                .as_ref()
                .map(|cursor| cursor.query.clone());
            snapshot.current_script_type = next_cycle_cursor
                .as_ref()
                .map(|cursor| cursor.script_type.clone());
            snapshot.current_sort = next_cycle_cursor.as_ref().map(|cursor| cursor.sort.clone());
            snapshot.current_page = next_cycle_cursor.as_ref().map(|cursor| cursor.next_page);
            snapshot.current_url = next_cycle_cursor
                .as_ref()
                .map(|cursor| cursor.next_url.clone());
            snapshot.current_item_name = None;
            snapshot.current_item_kind = None;
            snapshot.feed_cursors = feed_cursors.clone();
            append_log(
                snapshot,
                "info",
                format!("Cycle {cycle_index} complete. Waiting for the next pass."),
            );
        })
        .await;
        sleep_with_stop_check(&state, owner_id, &session_id, config.cycle_delay_ms).await;
    }
}

async fn sleep_with_stop_check(
    state: &AppState,
    owner_id: Uuid,
    session_id: &str,
    total_delay_ms: u64,
) {
    if total_delay_ms == 0 {
        return;
    }
    let mut remaining = total_delay_ms;
    while remaining > 0 {
        if state
            .tradingview_collector()
            .should_stop(owner_id, session_id)
            .await
        {
            return;
        }
        let step = remaining.min(250);
        tokio::time::sleep(Duration::from_millis(step)).await;
        remaining -= step;
    }
}

fn build_collector_feeds(
    config: &TradingViewCollectorConfig,
) -> Result<Vec<TradingViewCollectorFeed>, ApiError> {
    let mut feeds = Vec::new();
    let query_terms = collector_query_terms();
    let script_types = [
        (config.include_all_results, "all"),
        (config.include_strategies, "strategy"),
        (config.include_indicators, "indicator"),
        (config.include_libraries, "library"),
    ];
    let sorts = [
        (config.include_recent_sort, "recent"),
        (config.include_default_sort, "default"),
    ];

    for (include_script_type, script_type) in script_types {
        if !include_script_type {
            continue;
        }
        for (include_sort, sort) in sorts {
            if !include_sort {
                continue;
            }
            for &query in &query_terms {
                feeds.push(TradingViewCollectorFeed {
                    query,
                    script_type,
                    sort,
                    search_url: build_collector_feed_url(query, script_type, sort)?,
                });
            }
        }
    }

    Ok(feeds)
}

fn build_collector_feed_url(
    query: &str,
    script_type: &str,
    sort: &str,
) -> Result<String, ApiError> {
    build_search_url(Some(query), None, script_type, sort)
}

fn build_default_feed_cursors(
    feeds: &[TradingViewCollectorFeed],
) -> Vec<TradingViewCollectorFeedCursor> {
    feeds
        .iter()
        .map(|feed| TradingViewCollectorFeedCursor {
            query: feed.query.to_string(),
            script_type: feed.script_type.to_string(),
            sort: feed.sort.to_string(),
            next_page: 1,
            next_url: feed.search_url.clone(),
        })
        .collect()
}

fn restore_feed_cursors(
    feeds: &[TradingViewCollectorFeed],
    snapshot: Option<&TradingViewCollectorSnapshot>,
) -> Vec<TradingViewCollectorFeedCursor> {
    let mut cursors = build_default_feed_cursors(feeds);
    let Some(snapshot) = snapshot else {
        return cursors;
    };

    for cursor in &mut cursors {
        if let Some(saved) = snapshot.feed_cursors.iter().find(|saved| {
            saved.query == cursor.query
                && saved.script_type == cursor.script_type
                && saved.sort == cursor.sort
        }) {
            cursor.next_page = saved.next_page.max(1);
            cursor.next_url = saved.next_url.clone();
        }
    }

    cursors
}

fn feed_cursor_for<'a>(
    cursors: &'a [TradingViewCollectorFeedCursor],
    feed: &TradingViewCollectorFeed,
) -> Option<&'a TradingViewCollectorFeedCursor> {
    cursors.iter().find(|cursor| {
        cursor.query == feed.query
            && cursor.script_type == feed.script_type
            && cursor.sort == feed.sort
    })
}

fn set_feed_cursor(
    cursors: &mut Vec<TradingViewCollectorFeedCursor>,
    feed: &TradingViewCollectorFeed,
    next_page: u32,
    next_url: String,
) {
    if let Some(cursor) = cursors.iter_mut().find(|cursor| {
        cursor.query == feed.query
            && cursor.script_type == feed.script_type
            && cursor.sort == feed.sort
    }) {
        cursor.next_page = next_page.max(1);
        cursor.next_url = next_url;
        return;
    }

    cursors.push(TradingViewCollectorFeedCursor {
        query: feed.query.to_string(),
        script_type: feed.script_type.to_string(),
        sort: feed.sort.to_string(),
        next_page: next_page.max(1),
        next_url,
    });
}

async fn collector_snapshot_or_persisted(
    state: &AppState,
    user_id: Uuid,
) -> TradingViewCollectorSnapshot {
    let snapshot = state.tradingview_collector().snapshot(user_id).await;
    if snapshot.status != "idle" {
        return snapshot;
    }

    let persisted = match state.tradingview_collector_repo().get_state(user_id).await {
        Ok(value) => value,
        Err(error) => {
            tracing::warn!(user_id = %user_id, error = %error, "failed to load collector state");
            return snapshot;
        }
    };

    persisted
        .and_then(|record| {
            serde_json::from_value::<TradingViewCollectorSnapshot>(record.snapshot).ok()
        })
        .unwrap_or(snapshot)
}

const COLLECTOR_SNAPSHOT_PERSIST_THROTTLE_MS: i64 = 15_000;

fn should_persist_collector_snapshot(snapshot: &TradingViewCollectorSnapshot) -> bool {
    if snapshot.status != "running" || snapshot.stop_requested {
        return true;
    }

    if matches!(
        snapshot.current_phase.as_str(),
        "page_complete" | "feed_complete" | "waiting_next_cycle"
    ) {
        return true;
    }

    let last_persisted_at = snapshot.last_persisted_at.unwrap_or(0);
    snapshot.updated_at.saturating_sub(last_persisted_at)
        >= COLLECTOR_SNAPSHOT_PERSIST_THROTTLE_MS
}

async fn persist_collector_snapshot(
    state: &AppState,
    owner_id: Uuid,
    snapshot: &TradingViewCollectorSnapshot,
) {
    let persisted_at = Utc::now().timestamp_millis();
    let mut snapshot_to_persist = snapshot.clone();
    snapshot_to_persist.last_persisted_at = Some(persisted_at);
    let config_value = match serde_json::to_value(&snapshot.config) {
        Ok(value) => value,
        Err(error) => {
            tracing::warn!(
                user_id = %owner_id,
                error = %error,
                "failed to serialize collector config"
            );
            return;
        }
    };
    let snapshot_value = match serde_json::to_value(&snapshot_to_persist) {
        Ok(value) => value,
        Err(error) => {
            tracing::warn!(
                user_id = %owner_id,
                error = %error,
                "failed to serialize collector snapshot"
            );
            return;
        }
    };

    if let Err(error) = state
        .tradingview_collector_repo()
        .upsert_state(
            owner_id,
            &snapshot.session_id,
            &snapshot.status,
            &config_value,
            &snapshot_value,
        )
        .await
    {
        tracing::warn!(
            user_id = %owner_id,
            session_id = %snapshot.session_id,
            error = %error,
            "failed to persist collector snapshot"
        );
        return;
    }

    let _ = state
        .tradingview_collector()
        .mark_persisted(owner_id, &snapshot.session_id, persisted_at)
        .await;
}

async fn persist_and_emit_collector_snapshot(
    state: &AppState,
    user_id: Uuid,
    snapshot: TradingViewCollectorSnapshot,
) {
    persist_collector_snapshot(state, user_id, &snapshot).await;
    emit_collector_snapshot(state, user_id, snapshot);
}

async fn record_ignored_attempt(
    state: &AppState,
    owner_id: Uuid,
    session_id: &str,
    cycle_index: u64,
    feed: &TradingViewCollectorFeed,
    current_page: u32,
    candidate: &TradingViewSearchItem,
    err: &ApiError,
) {
    let status_code = if is_ignorable_tradingview_error(err) {
        Some(i32::from(err.status.as_u16()))
    } else {
        None
    };

    let upsert = TradingViewIgnoredAttemptUpsertRequest {
        user_id: owner_id,
        provider: TRADINGVIEW_PROVIDER.to_string(),
        external_id: candidate.external_id.clone(),
        remote_name: candidate.name.clone(),
        detail_url: candidate.detail_url.clone(),
        script_type: candidate.script_type.clone(),
        author_username: candidate.author_username.clone(),
        status_code,
        reason: err.message.clone(),
        last_session_id: Some(session_id.to_string()),
        last_cycle_index: i64::try_from(cycle_index).ok(),
        last_feed_script_type: Some(feed.script_type.to_string()),
        last_sort: Some(feed.sort.to_string()),
        last_page: i32::try_from(current_page).ok(),
    };

    if let Err(error) = state
        .tradingview_ignored_attempt_repo()
        .upsert(upsert)
        .await
    {
        tracing::warn!(
            user_id = %owner_id,
            external_id = %candidate.external_id,
            error = %error,
            "failed to persist tradingview ignored attempt"
        );
        return;
    }

    match state
        .tradingview_ignored_attempt_repo()
        .get_owned_by_external_id(owner_id, TRADINGVIEW_PROVIDER, &candidate.external_id)
        .await
    {
        Ok(Some(item)) => {
            state.emit_event(AppEvent::new(
                owner_id,
                AppEventPayload::TradingViewIgnoredAttemptUpserted {
                    item: ignored_attempt_from_summary(item),
                },
            ));
        }
        Ok(None) => {}
        Err(error) => {
            tracing::warn!(
                user_id = %owner_id,
                external_id = %candidate.external_id,
                error = %error,
                "failed to reload tradingview ignored attempt after upsert"
            );
        }
    }
}

fn collector_resume_point(
    feeds: &[TradingViewCollectorFeed],
    snapshot: &TradingViewCollectorSnapshot,
) -> Option<TradingViewCollectorResumePoint> {
    if feeds.is_empty() {
        return None;
    }

    let current_feed_index = snapshot
        .current_query
        .as_deref()
        .zip(snapshot.current_script_type.as_deref())
        .zip(snapshot.current_sort.as_deref())
        .and_then(|((query, script_type), sort)| {
            feeds.iter().position(|feed| {
                feed.query == query && feed.script_type == script_type && feed.sort == sort
            })
        });

    let cycle_index = snapshot.cycle_index.max(1);
    match snapshot.current_phase.as_str() {
        "waiting_next_cycle" => Some(TradingViewCollectorResumePoint {
            cycle_index: cycle_index + 1,
            feed_index: 0,
            resume_existing_feed: false,
        }),
        "feed_complete" => {
            let next_feed_index = current_feed_index.map(|value| value + 1).unwrap_or(0);
            if next_feed_index < feeds.len() {
                Some(TradingViewCollectorResumePoint {
                    cycle_index,
                    feed_index: next_feed_index,
                    resume_existing_feed: false,
                })
            } else if snapshot.config.continuous {
                Some(TradingViewCollectorResumePoint {
                    cycle_index: cycle_index + 1,
                    feed_index: 0,
                    resume_existing_feed: false,
                })
            } else {
                None
            }
        }
        "starting_cycle" | "resuming_cycle" => Some(TradingViewCollectorResumePoint {
            cycle_index,
            feed_index: 0,
            resume_existing_feed: false,
        }),
        _ => {
            let feed_index = current_feed_index.unwrap_or(0);
            Some(TradingViewCollectorResumePoint {
                cycle_index,
                feed_index,
                resume_existing_feed: true,
            })
        }
    }
}

fn tradingview_import_outcome_label(outcome: TradingViewImportOutcome) -> &'static str {
    match outcome {
        TradingViewImportOutcome::Created => "created",
        TradingViewImportOutcome::Updated => "updated",
        TradingViewImportOutcome::Unchanged => "unchanged",
    }
}

fn is_ignorable_tradingview_error(error: &ApiError) -> bool {
    matches!(
        error.status,
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN | StatusCode::NOT_FOUND | StatusCode::GONE
    )
}

fn should_resume_collector_from_snapshot(
    snapshot: &TradingViewCollectorSnapshot,
    config: &TradingViewCollectorConfig,
) -> bool {
    snapshot.status == "stopped"
        && snapshot.config == *config
        && !snapshot.session_id.is_empty()
        && (snapshot.current_query.is_some()
            || snapshot.current_script_type.is_some()
            || snapshot.current_url.is_some()
            || snapshot.current_page.is_some()
            || !snapshot.feed_cursors.is_empty()
            || snapshot.pages_scanned > 0)
}

pub async fn resume_tradingview_collectors(state: AppState) {
    let states = match state
        .tradingview_collector_repo()
        .list_running_states()
        .await
    {
        Ok(items) => items,
        Err(error) => {
            tracing::warn!(error = %error, "failed to load persisted tradingview collectors");
            return;
        }
    };

    if states.is_empty() {
        return;
    }

    for record in states {
        let config =
            match serde_json::from_value::<TradingViewCollectorConfig>(record.config.clone()) {
                Ok(value) => value,
                Err(error) => {
                    tracing::warn!(
                        user_id = %record.user_id,
                        session_id = %record.session_id,
                        error = %error,
                        "failed to deserialize persisted collector config"
                    );
                    continue;
                }
            };
        let mut snapshot =
            match serde_json::from_value::<TradingViewCollectorSnapshot>(record.snapshot.clone()) {
                Ok(value) => value,
                Err(error) => {
                    tracing::warn!(
                        user_id = %record.user_id,
                        session_id = %record.session_id,
                        error = %error,
                        "failed to deserialize persisted collector snapshot"
                    );
                    continue;
                }
            };

        snapshot.status = "running".to_string();
        snapshot.stop_requested = false;
        snapshot.finished_at = None;
        snapshot.config = config.clone();
        append_log(
            &mut snapshot,
            "warning",
            "Server restarted. Resuming TradingView collector from the last checkpoint.",
        );

        state
            .tradingview_collector()
            .restore_snapshot(record.user_id, snapshot.clone())
            .await;
        persist_and_emit_collector_snapshot(&state, record.user_id, snapshot.clone()).await;

        tokio::spawn(run_tradingview_collector(
            state.clone(),
            record.user_id,
            snapshot.session_id.clone(),
            config,
            Some(snapshot),
        ));
    }
}

async fn update_collector_snapshot<F>(state: &AppState, owner_id: Uuid, session_id: &str, apply: F)
where
    F: FnOnce(&mut TradingViewCollectorSnapshot),
{
    if let Some(snapshot) = state
        .tradingview_collector()
        .update(owner_id, session_id, apply)
        .await
    {
        if should_persist_collector_snapshot(&snapshot) {
            persist_collector_snapshot(state, owner_id, &snapshot).await;
        }
        emit_collector_snapshot(state, owner_id, snapshot);
    }
}

async fn finish_collector(
    state: &AppState,
    owner_id: Uuid,
    session_id: &str,
    final_status: &str,
    message: Option<&str>,
    error: Option<String>,
) {
    if let Some(snapshot) = state
        .tradingview_collector()
        .finish(owner_id, session_id, final_status, message, error)
        .await
    {
        persist_and_emit_collector_snapshot(state, owner_id, snapshot).await;
    }
}

fn emit_collector_snapshot(
    state: &AppState,
    user_id: Uuid,
    snapshot: TradingViewCollectorSnapshot,
) {
    state.emit_event(AppEvent::new(
        user_id,
        AppEventPayload::TradingViewCollectorUpdate { snapshot },
    ));
}

fn imported_strategy_from_summary(
    summary: StrategySourceMetadataSummary,
) -> TradingViewImportedStrategy {
    let strategy_id = summary.strategy_id.to_string();
    TradingViewImportedStrategy {
        strategy_id: strategy_id.clone(),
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
        preview_image_url: proxy_preview_image_url(summary.preview_image_url),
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
        stored_comments_count: summary.stored_comments_count,
        engine_last_status: summary.engine_last_status,
        engine_last_stage: summary.engine_last_stage,
        engine_last_message: summary.engine_last_message,
        engine_last_error: summary.engine_last_error,
        engine_last_failure_at: summary
            .engine_last_failure_at
            .map(|value| value.timestamp_millis()),
        engine_debug_required: summary.engine_debug_required,
        tv_parity_status: summary.tv_parity_status,
        tv_parity_summary: summary.tv_parity_summary,
        tv_parity_message: summary.tv_parity_message,
        tv_parity_target: summary.tv_parity_target,
        tv_parity_checked_at: summary
            .tv_parity_checked_at
            .map(|value| value.timestamp_millis()),
        tv_parity_metrics: summary.tv_parity_metrics,
        cpu_gpu_parity_status: summary.cpu_gpu_parity_status,
        cpu_gpu_parity_summary: summary.cpu_gpu_parity_summary,
        cpu_gpu_parity_message: summary.cpu_gpu_parity_message,
        cpu_gpu_parity_checked_at: summary
            .cpu_gpu_parity_checked_at
            .map(|value| value.timestamp_millis()),
        cpu_gpu_parity_metrics: summary.cpu_gpu_parity_metrics,
        cpu_gpu_exact_parity_status: summary.cpu_gpu_exact_parity_status,
        cpu_gpu_exact_parity_summary: summary.cpu_gpu_exact_parity_summary,
        cpu_gpu_exact_parity_message: summary.cpu_gpu_exact_parity_message,
        cpu_gpu_exact_parity_checked_at: summary
            .cpu_gpu_exact_parity_checked_at
            .map(|value| value.timestamp_millis()),
        cpu_gpu_exact_parity_metrics: summary.cpu_gpu_exact_parity_metrics,
        cpu_gpu_fast_parity_status: summary.cpu_gpu_fast_parity_status,
        cpu_gpu_fast_parity_summary: summary.cpu_gpu_fast_parity_summary,
        cpu_gpu_fast_parity_message: summary.cpu_gpu_fast_parity_message,
        cpu_gpu_fast_parity_checked_at: summary
            .cpu_gpu_fast_parity_checked_at
            .map(|value| value.timestamp_millis()),
        cpu_gpu_fast_parity_metrics: summary.cpu_gpu_fast_parity_metrics,
        performance_status: summary.performance_status,
        performance_summary: summary.performance_summary,
        performance_message: summary.performance_message,
        performance_target: summary.performance_target,
        performance_checked_at: summary
            .performance_checked_at
            .map(|value| value.timestamp_millis()),
        cpu_runtime_ms: summary.cpu_runtime_ms,
        gpu_exact_runtime_ms: summary.gpu_exact_runtime_ms,
        gpu_fast_runtime_ms: summary.gpu_fast_runtime_ms,
        last_tv_run_session_id: summary.last_tv_run_session_id,
        golden_screenshot_artifact_url: build_import_artifact_download_url(
            &strategy_id,
            "screenshot",
            summary.last_tv_run_golden_screenshot_path.as_deref(),
        ),
        local_screenshot_artifact_url: build_import_artifact_download_url(
            &strategy_id,
            "local_screenshot",
            summary.last_tv_run_local_screenshot_path.as_deref(),
        ),
        golden_report_artifact_url: build_import_artifact_download_url(
            &strategy_id,
            "report",
            summary.last_tv_run_report_path.as_deref(),
        ),
        local_report_artifact_url: build_import_artifact_download_url(
            &strategy_id,
            "local_report",
            summary.last_tv_run_local_report_path.as_deref(),
        ),
        bars_artifact_url: build_import_artifact_download_url(
            &strategy_id,
            "bars",
            summary.last_tv_run_bars_path.as_deref(),
        ),
        trades_artifact_url: build_import_artifact_download_url(
            &strategy_id,
            "trades",
            summary.last_tv_run_trades_path.as_deref(),
        ),
        logs_artifact_url: build_import_artifact_download_url(
            &strategy_id,
            "logs",
            summary.last_tv_run_logs_path.as_deref(),
        ),
        metadata_created_at: summary.metadata_created_at.timestamp_millis(),
        metadata_updated_at: summary.metadata_updated_at.timestamp_millis(),
    }
}

fn build_import_artifact_download_url(
    strategy_id: &str,
    kind: &str,
    stored_path: Option<&str>,
) -> Option<String> {
    stored_path
        .filter(|value| !value.trim().is_empty())
        .map(|_| format!("/v1/tradingview/imports/{strategy_id}/artifacts/{kind}"))
}

fn ignored_attempt_from_summary(
    summary: TradingViewIgnoredAttemptSummary,
) -> TradingViewIgnoredAttempt {
    TradingViewIgnoredAttempt {
        provider: summary.provider,
        external_id: summary.external_id,
        remote_name: summary.remote_name,
        detail_url: summary.detail_url,
        script_type: summary.script_type,
        author_username: summary.author_username,
        status_code: summary.status_code,
        reason: summary.reason,
        last_session_id: summary.last_session_id,
        last_cycle_index: summary.last_cycle_index,
        last_feed_script_type: summary.last_feed_script_type,
        last_sort: summary.last_sort,
        last_page: summary.last_page,
        occurrence_count: summary.occurrence_count,
        first_seen_at: summary.first_seen_at.timestamp_millis(),
        last_seen_at: summary.last_seen_at.timestamp_millis(),
        created_at: summary.created_at.timestamp_millis(),
        updated_at: summary.updated_at.timestamp_millis(),
    }
}

fn normalize_script_type(raw: Option<&str>) -> &'static str {
    match raw
        .unwrap_or("strategy")
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "indicator" | "indicators" => "indicator",
        "library" | "libraries" => "library",
        "all" => "all",
        _ => "strategy",
    }
}

fn normalize_import_recheck_scope(raw: Option<&str>) -> &'static str {
    match raw
        .unwrap_or("incorrect")
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "all" => "all",
        "pending" => "pending",
        _ => "incorrect",
    }
}

fn import_matches_recheck_scope(item: &StrategySourceMetadataSummary, scope: &str) -> bool {
    match scope {
        "all" => true,
        "pending" => {
            let status = item.engine_last_status.as_deref().unwrap_or_default();
            !item.engine_debug_required && status != "completed"
        }
        _ => item.engine_debug_required,
    }
}

fn tradingview_script_type_param(script_type: &str) -> Option<&'static str> {
    match script_type {
        "strategy" => Some("strategies"),
        "indicator" => Some("indicators"),
        "library" => Some("libraries"),
        _ => None,
    }
}

fn normalize_search_sort(raw: Option<&str>) -> &'static str {
    match raw
        .unwrap_or("default")
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "recent" => "recent",
        _ => "default",
    }
}

fn tradingview_http_client() -> Result<Client, ApiError> {
    Client::builder()
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) PineTerminal/1.0")
        .build()
        .map_err(|e| ApiError::internal(format!("Failed to build TradingView HTTP client: {e}")))
}

fn build_search_url(
    query: Option<&str>,
    explicit_url: Option<&str>,
    script_type: &str,
    sort: &str,
) -> Result<String, ApiError> {
    if let Some(url) = explicit_url {
        return normalize_search_url(url);
    }

    let query = query.unwrap_or("strategy").trim();
    if query.is_empty() {
        return Err(ApiError::invalid_request(
            "TradingView query cannot be empty",
        ));
    }

    let mut url = Url::parse(TRADINGVIEW_BASE_URL)
        .and_then(|base| base.join(&format!("/scripts/search/{}/", urlencoding::encode(query))))
        .map_err(|e| ApiError::invalid_request(format!("Invalid TradingView search URL: {e}")))?;

    {
        let mut pairs = url.query_pairs_mut();
        if let Some(script_type_param) = tradingview_script_type_param(script_type) {
            pairs.append_pair("script_type", script_type_param);
        }
        if sort != "default" {
            pairs.append_pair("sort", sort);
        }
    }

    Ok(url.to_string())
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

fn merge_search_pagination_url(current_url: &str, next_url: &str) -> Result<String, ApiError> {
    let current = parse_allowed_tradingview_url(current_url)?;
    let mut next = parse_allowed_tradingview_url(next_url)?;

    if next.query().is_some() {
        return Ok(next.to_string());
    }

    let inherited_pairs = current
        .query_pairs()
        .map(|(key, value)| (key.into_owned(), value.into_owned()))
        .collect::<Vec<_>>();

    if inherited_pairs.is_empty() {
        return Ok(next.to_string());
    }

    {
        let mut pairs = next.query_pairs_mut();
        for (key, value) in inherited_pairs {
            pairs.append_pair(&key, &value);
        }
    }

    Ok(next.to_string())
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
        let mut error =
            ApiError::execution_error(format_tradingview_http_error_message(status, url, &text));
        error.status = StatusCode::from_u16(status.as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
        return Err(error);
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
        let mut error =
            ApiError::execution_error(format_tradingview_http_error_message(status, url, &text));
        error.status = StatusCode::from_u16(status.as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
        return Err(error);
    }
    serde_json::from_str(&text).map_err(|e| {
        ApiError::execution_error(format!(
            "Failed to parse TradingView JSON from {}: {e}",
            url
        ))
    })
}

fn format_tradingview_http_error_message(
    status: reqwest::StatusCode,
    url: &str,
    body: &str,
) -> String {
    if matches!(
        status,
        reqwest::StatusCode::UNAUTHORIZED
            | reqwest::StatusCode::FORBIDDEN
            | reqwest::StatusCode::NOT_FOUND
            | reqwest::StatusCode::GONE
    ) {
        return format!("TradingView responded with {} for {}", status, url);
    }

    let snippet = body
        .replace('\n', " ")
        .chars()
        .take(240)
        .collect::<String>();
    format!(
        "TradingView responded with {} for {}: {}",
        status, url, snippet
    )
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
            let total =
                value_to_i64(data.get("total")).and_then(|value| usize::try_from(value).ok());
            return Ok(SearchPayload {
                items: items.to_vec(),
                next_url,
                total,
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
    let mut stack = vec![value];
    while let Some(current) = stack.pop() {
        match current {
            Value::Object(map) => {
                if let Some(found) = map.get(key) {
                    out.push(found);
                }
                for child in map.values() {
                    stack.push(child);
                }
            }
            Value::Array(values) => {
                for child in values {
                    stack.push(child);
                }
            }
            _ => {}
        }
    }
}

fn compact_search_payload(search_item: Option<&Value>) -> Value {
    let Some(item) = search_item else {
        return json!({});
    };

    json!({
        "_kind": "tradingview_search_item_snapshot",
        "_truncated_from_full_payload": true,
        "name": item.get("name").and_then(Value::as_str),
        "description": item.get("description").and_then(Value::as_str),
        "chart_url": item.get("chart_url").and_then(Value::as_str),
        "image_url": item.get("image_url").and_then(Value::as_str),
        "script_type": item.get("script_type").and_then(Value::as_str),
        "script_access": item.get("script_access").cloned().unwrap_or(Value::Null),
        "script_id_part": item.get("script_id_part").and_then(Value::as_str),
        "version": item.get("version").and_then(Value::as_str),
        "likes_count": item.get("likes_count").cloned().unwrap_or(Value::Null),
        "comments_count": item.get("comments_count").cloned().unwrap_or(Value::Null),
        "views_count": item.get("views_count").cloned().unwrap_or(Value::Null),
        "date_timestamp": item.get("date_timestamp").cloned().unwrap_or(Value::Null),
        "updated_date_timestamp": item.get("updated_date_timestamp").cloned().unwrap_or(Value::Null),
        "image": compact_search_image_payload(item.get("image")),
        "user": compact_user_payload(item.get("user")),
    })
}

fn compact_detail_payload(detail: &Value) -> Value {
    json!({
        "_kind": "tradingview_detail_snapshot",
        "_truncated_from_full_payload": true,
        "uuid": detail.get("uuid").and_then(Value::as_str),
        "name": detail.get("name").and_then(Value::as_str),
        "description": detail.get("description").and_then(Value::as_str),
        "chart_url": detail.get("chart_url").and_then(Value::as_str),
        "created_at": detail.get("created_at").and_then(Value::as_str),
        "updated_at": detail.get("updated_at").and_then(Value::as_str),
        "likes_count": detail.get("likes_count").cloned().unwrap_or(Value::Null),
        "comments_count": detail.get("comments_count").cloned().unwrap_or(Value::Null),
        "views": detail.get("views").cloned().unwrap_or(Value::Null),
        "preview_image_urls": compact_preview_urls_payload(detail.get("preview_image_urls")),
        "user": compact_user_payload(detail.get("user")),
        "script": compact_script_payload(detail.get("script")),
    })
}

fn compact_source_payload(source_payload: &Value, source_code: &str) -> Value {
    let mut hasher = Sha256::new();
    hasher.update(source_code.as_bytes());
    let source_sha256 = hex::encode(hasher.finalize());

    json!({
        "_kind": "tradingview_source_snapshot",
        "_truncated_from_full_payload": true,
        "scriptAccess": source_payload.get("scriptAccess").and_then(Value::as_str),
        "source_len": source_code.len(),
        "source_sha256": source_sha256,
    })
}

fn compact_search_image_payload(image: Option<&Value>) -> Value {
    let Some(image) = image else {
        return Value::Null;
    };
    if let Some(text) = image.as_str() {
        return Value::String(text.to_string());
    }
    let Some(map) = image.as_object() else {
        return Value::Null;
    };

    json!({
        "big": map.get("big").and_then(Value::as_str),
        "crop": map.get("crop").and_then(Value::as_str),
        "middle": map.get("middle").and_then(Value::as_str),
        "mid": map.get("mid").and_then(Value::as_str),
        "thumb": map.get("thumb").and_then(Value::as_str),
        "middle_webp": map.get("middle_webp").and_then(Value::as_str),
    })
}

fn compact_preview_urls_payload(preview: Option<&Value>) -> Value {
    let Some(map) = preview.and_then(Value::as_object) else {
        return Value::Null;
    };

    json!({
        "crop": map.get("crop").and_then(Value::as_str),
        "mid": map.get("mid").and_then(Value::as_str),
        "thumb": map.get("thumb").and_then(Value::as_str),
        "original": map.get("original").and_then(Value::as_str),
        "big": map.get("big").and_then(Value::as_str),
        "middle": map.get("middle").and_then(Value::as_str),
    })
}

fn compact_user_payload(user: Option<&Value>) -> Value {
    let Some(map) = user.and_then(Value::as_object) else {
        return Value::Null;
    };

    json!({
        "id": map.get("id").cloned().unwrap_or(Value::Null),
        "username": map.get("username").and_then(Value::as_str),
    })
}

fn compact_script_payload(script: Option<&Value>) -> Value {
    let Some(map) = script.and_then(Value::as_object) else {
        return Value::Null;
    };

    json!({
        "script_id_part": map.get("script_id_part").and_then(Value::as_str),
        "version_maj": map.get("version_maj").cloned().unwrap_or(Value::Null),
        "script_type": map.get("script_type").and_then(Value::as_str),
    })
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
        preview_image_url: extract_search_preview_image_url(&item)
            .map(|value| build_preview_proxy_url(&value)),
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
        .get("crop")
        .and_then(Value::as_str)
        .or_else(|| preview.get("mid").and_then(Value::as_str))
        .or_else(|| preview.get("original").and_then(Value::as_str))
        .or_else(|| preview.get("thumb").and_then(Value::as_str))
        .or_else(|| preview.get("big").and_then(Value::as_str))
        .or_else(|| preview.get("middle").and_then(Value::as_str))
        .map(str::to_string)
}

fn extract_search_preview_image_url(item: &Value) -> Option<String> {
    let image = item.get("image");
    image
        .and_then(Value::as_object)
        .and_then(|value| {
            value
                .get("big")
                .and_then(Value::as_str)
                .or_else(|| value.get("crop").and_then(Value::as_str))
                .or_else(|| value.get("middle").and_then(Value::as_str))
                .or_else(|| value.get("mid").and_then(Value::as_str))
                .or_else(|| value.get("middle_webp").and_then(Value::as_str))
                .or_else(|| value.get("thumb").and_then(Value::as_str))
        })
        .or_else(|| image.and_then(Value::as_str))
        .and_then(resolve_search_preview_image_url)
        .or_else(|| {
            item.get("image_url")
                .and_then(Value::as_str)
                .and_then(resolve_search_preview_image_url)
        })
}

fn resolve_search_preview_image_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }

    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        return Some(trimmed.to_string());
    }

    if trimmed.starts_with('/') {
        return resolve_tradingview_url(trimmed).ok();
    }

    let prefix = trimmed.chars().next()?.to_ascii_lowercase();
    Some(format!(
        "https://s3.tradingview.com/{prefix}/{trimmed}_big.png"
    ))
}

fn proxy_preview_image_url(raw: Option<String>) -> Option<String> {
    raw.map(|value| build_preview_proxy_url(&value))
}

fn build_preview_proxy_url(raw: &str) -> String {
    if raw.contains(TRADINGVIEW_PREVIEW_PROXY_PATH) {
        return raw.to_string();
    }

    format!(
        "{TRADINGVIEW_PREVIEW_PROXY_PATH}?url={}",
        urlencoding::encode(raw)
    )
}

fn normalize_preview_source_url(raw: &str) -> Result<String, ApiError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(ApiError::invalid_request(
            "TradingView preview URL cannot be empty",
        ));
    }

    let parsed = Url::parse(trimmed)
        .map_err(|e| ApiError::invalid_request(format!("Invalid TradingView preview URL: {e}")))?;

    let host = parsed
        .host_str()
        .ok_or_else(|| ApiError::invalid_request("TradingView preview URL must include a host"))?;
    let allowed_host = matches!(
        host,
        "s3.tradingview.com" | "static.tradingview.com" | "www.tradingview.com"
    );
    if !allowed_host || parsed.scheme() != "https" {
        return Err(ApiError::invalid_request(
            "Only public TradingView preview image URLs are allowed",
        ));
    }

    let path = parsed.path().to_ascii_lowercase();
    let is_image = [".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif"]
        .iter()
        .any(|ext| path.ends_with(ext));
    if !is_image {
        return Err(ApiError::invalid_request(
            "TradingView preview URL must point to an image asset",
        ));
    }

    Ok(parsed.to_string())
}

async fn cache_tradingview_preview(
    client: &Client,
    source_url: &str,
) -> Result<(Vec<u8>, &'static str), ApiError> {
    let normalized = normalize_preview_source_url(source_url)?;
    let extension = preview_extension(&normalized);
    let content_type = content_type_for_preview_extension(extension);
    let cache_dir = tradingview_preview_cache_dir();
    tokio::fs::create_dir_all(&cache_dir)
        .await
        .map_err(|e| ApiError::internal(format!("Failed to create preview cache dir: {e}")))?;

    let mut hasher = Sha256::new();
    hasher.update(normalized.as_bytes());
    let key = hex::encode(hasher.finalize());
    let cache_path = cache_dir.join(format!("{key}.{extension}"));

    if let Ok(bytes) = tokio::fs::read(&cache_path).await {
        if !bytes.is_empty() {
            return Ok((bytes, content_type));
        }
        let _ = tokio::fs::remove_file(&cache_path).await;
    }

    let response = client.get(&normalized).send().await.map_err(|e| {
        ApiError::internal(format!("Failed to fetch TradingView preview image: {e}"))
    })?;
    if !response.status().is_success() {
        return Err(ApiError::internal(format!(
            "TradingView preview image request failed with status {}",
            response.status()
        )));
    }
    let bytes = response.bytes().await.map_err(|e| {
        ApiError::internal(format!(
            "Failed to read TradingView preview image response: {e}"
        ))
    })?;
    let payload = bytes.to_vec();
    if payload.is_empty() {
        return Err(ApiError::internal(
            "TradingView preview image response was empty",
        ));
    }

    let temp_cache_path = cache_dir.join(format!("{key}.{}.tmp", Uuid::new_v4()));
    tokio::fs::write(&temp_cache_path, &payload)
        .await
        .map_err(|e| {
            ApiError::internal(format!("Failed to stage TradingView preview image: {e}"))
        })?;

    if let Err(error) = tokio::fs::rename(&temp_cache_path, &cache_path).await {
        if error.kind() != ErrorKind::AlreadyExists {
            if let Ok(existing_bytes) = tokio::fs::read(&cache_path).await {
                if !existing_bytes.is_empty() {
                    let _ = tokio::fs::remove_file(&temp_cache_path).await;
                    return Ok((existing_bytes, content_type));
                }
            }

            let _ = tokio::fs::remove_file(&temp_cache_path).await;
            return Err(ApiError::internal(format!(
                "Failed to finalize TradingView preview cache file: {error}"
            )));
        }

        let _ = tokio::fs::remove_file(&temp_cache_path).await;
    }

    Ok((payload, content_type))
}

fn preview_extension(source_url: &str) -> &'static str {
    let lower = source_url.to_ascii_lowercase();
    if lower.contains(".svg") {
        "svg"
    } else if lower.contains(".webp") {
        "webp"
    } else if lower.contains(".jpg") || lower.contains(".jpeg") {
        "jpg"
    } else if lower.contains(".gif") {
        "gif"
    } else {
        "png"
    }
}

fn content_type_for_preview_extension(extension: &str) -> &'static str {
    match extension {
        "svg" => "image/svg+xml",
        "webp" => "image/webp",
        "jpg" => "image/jpeg",
        "gif" => "image/gif",
        _ => "image/png",
    }
}

async fn fetch_all_comments(
    client: &Client,
    idea_id: &str,
    detail_url: &str,
    expected_total: Option<usize>,
) -> Result<Vec<Value>, ApiError> {
    if expected_total == Some(0) {
        return Ok(Vec::new());
    }

    let mut offset = 0usize;
    let mut seen = HashSet::new();
    let mut comments = Vec::new();

    loop {
        let page = fetch_comments_page(client, idea_id, detail_url, offset).await?;
        if page.is_empty() {
            break;
        }

        let mut added = 0usize;
        for comment in page {
            let Some(comment_id) = comment.get("id").and_then(value_to_i64_value) else {
                continue;
            };
            if seen.insert(comment_id) {
                comments.push(comment);
                added += 1;
            }
            if comments.len() >= MAX_FETCHED_COMMENTS {
                return Ok(comments);
            }
        }

        if added == 0 {
            break;
        }

        offset += added;
        if let Some(expected_total) = expected_total {
            if comments.len() >= expected_total {
                break;
            }
        }
    }

    Ok(comments)
}

async fn fetch_comments_page(
    client: &Client,
    idea_id: &str,
    detail_url: &str,
    offset: usize,
) -> Result<Vec<Value>, ApiError> {
    let url = format!(
        "{TRADINGVIEW_BASE_URL}/api/v1/ideas/{}/comments/tree/?offset={offset}",
        urlencoding::encode(idea_id)
    );

    let response = client
        .get(&url)
        .header("Referer", detail_url)
        .send()
        .await
        .map_err(|e| {
            ApiError::execution_error(format!("TradingView comments request failed: {e}"))
        })?;
    let status = response.status();
    let text = response.text().await.map_err(|e| {
        ApiError::execution_error(format!(
            "Failed to read TradingView comments response body: {e}"
        ))
    })?;

    if !status.is_success() {
        let snippet = text
            .replace('\n', " ")
            .chars()
            .take(240)
            .collect::<String>();
        let mut error = ApiError::execution_error(format!(
            "TradingView comments endpoint responded with {} for {}: {}",
            status, url, snippet
        ));
        error.status = StatusCode::from_u16(status.as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
        return Err(error);
    }

    let parsed: Value = serde_json::from_str(&text).map_err(|e| {
        ApiError::execution_error(format!(
            "Failed to parse TradingView comments JSON from {}: {e}",
            url
        ))
    })?;

    match parsed {
        Value::Array(items) => Ok(items),
        _ => Err(ApiError::execution_error(
            "TradingView comments endpoint did not return an array",
        )),
    }
}

fn build_comment_upsert_requests(
    strategy_id: Uuid,
    comments: &[Value],
    provider: &str,
) -> Result<Vec<StrategySourceCommentUpsertRequest>, ApiError> {
    let mut rows = Vec::with_capacity(comments.len());
    for (index, comment) in comments.iter().enumerate() {
        let comment_id = value_to_i64(comment.get("id")).ok_or_else(|| {
            ApiError::execution_error("TradingView comment payload did not expose an id")
        })?;
        let root_comment_id = value_to_i64(comment.get("root_id")).unwrap_or(comment_id);
        let depth = value_to_i32(comment.get("depth")).unwrap_or(0);
        let source_created_at = parse_datetime(comment.get("created_at")).ok_or_else(|| {
            ApiError::execution_error("TradingView comment payload did not expose created_at")
        })?;
        let user = comment.get("user").and_then(Value::as_object);

        rows.push(StrategySourceCommentUpsertRequest {
            strategy_id,
            provider: provider.to_string(),
            comment_id,
            parent_comment_id: value_to_i64(comment.get("parent_id")),
            root_comment_id,
            depth,
            body_text: comment
                .get("comment")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string(),
            body_ast: comment.get("comment_ast").cloned().unwrap_or(Value::Null),
            source_created_at,
            editable_until: parse_datetime(comment.get("editable_until")),
            likes_count: value_to_i64(comment.get("likes_count")),
            user_vote: value_to_i32(comment.get("user_vote")),
            author_external_id: user
                .and_then(|value| value.get("id"))
                .and_then(value_to_i64_value),
            author_username: user
                .and_then(|value| value.get("username"))
                .and_then(Value::as_str)
                .map(str::to_string),
            author_avatar_url: user
                .and_then(|value| value.get("avatars"))
                .and_then(Value::as_object)
                .and_then(|avatars| {
                    avatars
                        .get("mid")
                        .and_then(Value::as_str)
                        .or_else(|| avatars.get("big").and_then(Value::as_str))
                        .or_else(|| avatars.get("small").and_then(Value::as_str))
                        .or_else(|| avatars.get("orig").and_then(Value::as_str))
                })
                .map(str::to_string),
            author_badges: user
                .and_then(|value| value.get("badges"))
                .cloned()
                .unwrap_or_else(|| json!([])),
            is_hidden: comment
                .get("is_hidden")
                .and_then(Value::as_bool)
                .unwrap_or(false),
            spam_status: comment.get("spam_status").cloned().unwrap_or(Value::Null),
            platform: comment
                .get("platform")
                .and_then(Value::as_str)
                .map(str::to_string),
            platform_link_url: comment
                .get("platform_link_url")
                .and_then(Value::as_str)
                .map(str::to_string),
            platform_link_text: comment
                .get("platform_link_text")
                .and_then(Value::as_str)
                .map(str::to_string),
            sort_index: i32::try_from(index).unwrap_or(i32::MAX),
            raw_payload: comment.clone(),
        });
    }

    Ok(rows)
}

fn stored_comment_from_summary(summary: StrategySourceCommentSummary) -> TradingViewStoredComment {
    TradingViewStoredComment {
        strategy_id: summary.strategy_id.to_string(),
        provider: summary.provider,
        comment_id: summary.comment_id,
        parent_comment_id: summary.parent_comment_id,
        root_comment_id: summary.root_comment_id,
        depth: summary.depth,
        body_text: summary.body_text,
        source_created_at: summary.source_created_at.timestamp_millis(),
        editable_until: summary.editable_until.map(|value| value.timestamp_millis()),
        likes_count: summary.likes_count,
        user_vote: summary.user_vote,
        author_external_id: summary.author_external_id,
        author_username: summary.author_username,
        author_avatar_url: summary.author_avatar_url,
        is_hidden: summary.is_hidden,
        platform: summary.platform,
        platform_link_url: summary.platform_link_url,
        platform_link_text: summary.platform_link_text,
        sort_index: summary.sort_index,
    }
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
