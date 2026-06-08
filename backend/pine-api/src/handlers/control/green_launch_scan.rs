use axum::Json;
use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::{pool::PoolConnection, Postgres};
use std::path::PathBuf;
use tokio::sync::mpsc;
use tokio::time::{Duration, Instant};
use uuid::Uuid;

use super::actions::radar::apply_opportunity_radar_defaults;
use super::certification_grid::{
    build_certification_scan_request, build_exact_verification_request, scan_depth_label,
    CertificationScanDepth,
};
use super::context::load_control_context;
use super::passport::latest_exact_run_completed;
use crate::handlers::common::ErrorResponse;
use crate::handlers::gpu::{
    run_grid_optimize_with_hooks, GridOptimizeApiRequest, GridOptimizeApiResponse,
    GridOptimizeHooks, GridResultApi, OptimizerAdaptiveQualityPolicy, ProgressUpdate,
};
use crate::optimizer_health::record_optimizer_health_snapshot;
use crate::repositories::optimizer_health_repo::OptimizerHealthRepository;
use crate::repositories::optimizer_repo::OptimizerRepository;
use crate::services::query::optional_trimmed_owned;
use crate::state::AppState;

const GREEN_STRATEGY_LIMIT_DEFAULT: i64 = 10_000;
const PROGRESS_PERSIST_INTERVAL: Duration = Duration::from_millis(750);
const GREEN_LAUNCH_DEFAULT_SYMBOLS: &[&str] = &["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT"];
const GREEN_LAUNCH_DEFAULT_TIMEFRAMES: &[&str] = &["5m", "15m", "30m", "1h", "4h", "1d"];
const GREEN_LAUNCH_DISCOVERY_DEFAULT_SYMBOLS: &[&str] = &[
    "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "ADAUSDT", "DOGEUSDT", "LINKUSDT",
    "AVAXUSDT", "DOTUSDT", "LTCUSDT", "TRXUSDT",
];
const GREEN_LAUNCH_DISCOVERY_DEFAULT_TIMEFRAMES: &[&str] = &["5m", "15m", "30m", "1h", "4h", "1d"];
const GREEN_LAUNCH_DEFAULT_MAX_EVALS: usize = 240;
const GREEN_LAUNCH_DEFAULT_SCOUT_EVALS: usize = 80;
const GREEN_LAUNCH_DEFAULT_TOP_K: usize = 20;
const GREEN_LAUNCH_DEFAULT_LOOKBACK_DAYS: i64 = 180;
const GREEN_LAUNCH_DISCOVERY_TOP_K_MULTIPLIER: usize = 12;
const GREEN_LAUNCH_POCKET_DEFAULT_MAX_EVALS: usize = 900;
const GREEN_LAUNCH_POCKET_DEFAULT_SCOUT_EVALS: usize = 160;
const GREEN_LAUNCH_POCKET_DEFAULT_TOP_K: usize = 20;
const GREEN_LAUNCH_POCKET_MIN_TRADES: usize = 8;
const GREEN_LAUNCH_POCKET_MAX_DRAWDOWN_PCT: f64 = 45.0;
const GREEN_LAUNCH_SCAN_ADVISORY_LOCK_KEY: i64 = 0x4752_4545_4e5f_4c53;

#[derive(Debug, Clone)]
pub struct GreenLaunchScanOptions {
    pub user_email: String,
    pub limit: Option<i64>,
    pub offset: i64,
    pub script_ids: Vec<Uuid>,
    depth: CertificationScanDepth,
    pub wide_market: bool,
    pub discover_pockets: usize,
    pub dry_run: bool,
    pub skip_exact: bool,
    pub allow_concurrent: bool,
    pub max_cpu_threads: Option<usize>,
    pub adaptive_quality: Option<OptimizerAdaptiveQualityPolicy>,
    pub report_path: Option<PathBuf>,
}

impl GreenLaunchScanOptions {
    pub fn from_args<I>(args: I) -> anyhow::Result<Self>
    where
        I: IntoIterator<Item = String>,
    {
        let mut user_email = std::env::var("PINE_GREEN_SCAN_USER_EMAIL").unwrap_or_default();
        let mut limit = None;
        let mut offset = 0_i64;
        let mut script_ids = Vec::new();
        let mut depth = CertificationScanDepth::MarketFit;
        let mut wide_market = false;
        let mut discover_pockets = env_usize_allow_zero("PINE_GREEN_DISCOVERY_POCKETS", 0);
        let mut dry_run = false;
        let mut skip_exact = false;
        let mut allow_concurrent = env_flag_enabled("PINE_GREEN_SCAN_ALLOW_CONCURRENT");
        let mut max_cpu_threads = env_usize_optional("PINE_GREEN_SCAN_MAX_CPU_THREADS");
        let mut adaptive_quality = env_adaptive_quality("PINE_GREEN_SCAN_ADAPTIVE_QUALITY")?;
        let mut report_path = None;
        let mut args = args.into_iter();
        while let Some(arg) = args.next() {
            match arg.as_str() {
                "--user-email" => {
                    user_email = args
                        .next()
                        .ok_or_else(|| anyhow::anyhow!("--user-email requires a value"))?;
                }
                "--limit" => {
                    let value = args
                        .next()
                        .ok_or_else(|| anyhow::anyhow!("--limit requires a value"))?;
                    limit = Some(value.parse::<i64>()?.max(1));
                }
                "--offset" => {
                    let value = args
                        .next()
                        .ok_or_else(|| anyhow::anyhow!("--offset requires a value"))?;
                    offset = value.parse::<i64>()?.max(0);
                }
                "--script-id" => {
                    let value = args
                        .next()
                        .ok_or_else(|| anyhow::anyhow!("--script-id requires a UUID value"))?;
                    script_ids.push(value.trim().parse::<Uuid>()?);
                }
                "--script-ids" => {
                    let value = args
                        .next()
                        .ok_or_else(|| anyhow::anyhow!("--script-ids requires UUID values"))?;
                    for item in value.split(',') {
                        let item = item.trim();
                        if !item.is_empty() {
                            script_ids.push(item.parse::<Uuid>()?);
                        }
                    }
                }
                "--depth" => {
                    let value = args
                        .next()
                        .ok_or_else(|| anyhow::anyhow!("--depth requires deep or market-fit"))?;
                    depth = parse_depth(&value)?;
                }
                "--wide-market" => wide_market = true,
                "--discover-pockets" => {
                    let value = args
                        .next()
                        .ok_or_else(|| anyhow::anyhow!("--discover-pockets requires a value"))?;
                    discover_pockets = value.parse::<usize>()?;
                }
                "--dry-run" => dry_run = true,
                "--skip-exact" => skip_exact = true,
                "--allow-concurrent" => allow_concurrent = true,
                "--max-cpu-threads" => {
                    let value = args
                        .next()
                        .ok_or_else(|| anyhow::anyhow!("--max-cpu-threads requires a value"))?;
                    max_cpu_threads = Some(value.parse::<usize>()?.max(1));
                }
                "--adaptive-quality" => {
                    let value = args
                        .next()
                        .ok_or_else(|| anyhow::anyhow!("--adaptive-quality requires a value"))?;
                    adaptive_quality = Some(parse_adaptive_quality(&value)?);
                }
                "--report" => {
                    report_path =
                        Some(PathBuf::from(args.next().ok_or_else(|| {
                            anyhow::anyhow!("--report requires a path value")
                        })?));
                }
                "--help" | "-h" => {
                    return Err(anyhow::anyhow!(
                        "usage: green_launch_scan --user-email EMAIL [--limit N] [--offset N] [--script-id UUID ...] [--script-ids UUID,UUID] [--depth deep|market-fit] [--wide-market] [--discover-pockets N] [--dry-run] [--skip-exact] [--allow-concurrent] [--max-cpu-threads N] [--adaptive-quality off|auto|verified] [--report PATH]"
                    ));
                }
                other => return Err(anyhow::anyhow!("unknown argument: {other}")),
            }
        }
        if user_email.trim().is_empty() {
            return Err(anyhow::anyhow!(
                "missing --user-email EMAIL or PINE_GREEN_SCAN_USER_EMAIL"
            ));
        }
        Ok(Self {
            user_email,
            limit,
            offset,
            script_ids: dedupe_uuids(script_ids),
            depth,
            wide_market: wide_market || discover_pockets > 0,
            discover_pockets,
            dry_run,
            skip_exact,
            allow_concurrent,
            max_cpu_threads,
            adaptive_quality,
            report_path,
        })
    }
}

fn parse_depth(value: &str) -> anyhow::Result<CertificationScanDepth> {
    match value.trim().to_ascii_lowercase().as_str() {
        "deep" => Ok(CertificationScanDepth::Deep),
        "market-fit" | "market_fit" | "marketfit" => Ok(CertificationScanDepth::MarketFit),
        other => Err(anyhow::anyhow!(
            "unsupported --depth value {other}; expected deep or market-fit"
        )),
    }
}

fn parse_adaptive_quality(value: &str) -> anyhow::Result<OptimizerAdaptiveQualityPolicy> {
    match value.trim().to_ascii_lowercase().as_str() {
        "off" => Ok(OptimizerAdaptiveQualityPolicy::Off),
        "auto" => Ok(OptimizerAdaptiveQualityPolicy::Auto),
        "verified" => Ok(OptimizerAdaptiveQualityPolicy::Verified),
        other => Err(anyhow::anyhow!(
            "unsupported --adaptive-quality value {other}; expected off, auto, or verified"
        )),
    }
}

fn dedupe_uuids(values: Vec<Uuid>) -> Vec<Uuid> {
    let mut output = Vec::with_capacity(values.len());
    for value in values {
        if !output.contains(&value) {
            output.push(value);
        }
    }
    output
}

#[derive(Debug, Serialize)]
pub struct GreenLaunchScanReport {
    pub user_email: String,
    pub user_id: Uuid,
    pub started_at: DateTime<Utc>,
    pub finished_at: DateTime<Utc>,
    pub total_green: usize,
    pub offset: i64,
    pub depth: String,
    pub targeted_script_ids: Vec<Uuid>,
    pub wide_market: bool,
    pub discover_pockets: usize,
    pub scanned: usize,
    pub dry_run: bool,
    pub launch_ready: usize,
    pub exact_verified: usize,
    pub failed: usize,
    pub skipped: usize,
    pub items: Vec<GreenLaunchScanItem>,
}

#[derive(Debug, Serialize)]
pub struct GreenLaunchScanItem {
    pub index: usize,
    pub script_id: Uuid,
    pub name: String,
    pub status: String,
    pub duration_ms: i64,
    pub decision_state: Option<String>,
    pub decision_action: Option<String>,
    pub decision_reason: Option<String>,
    pub launch_ready: bool,
    pub exact_verified: bool,
    pub health_score: Option<f64>,
    pub monitor_state: Option<String>,
    pub raw_health_state: Option<String>,
    pub market_run_id: Option<Uuid>,
    pub exact_run_id: Option<Uuid>,
    pub grid_source: Option<String>,
    pub grid_summary: Option<String>,
    pub input_configs: Option<usize>,
    pub param_count: Option<usize>,
    pub symbols: Vec<String>,
    pub timeframes: Vec<String>,
    pub pockets: Vec<GreenLaunchPocketResult>,
    pub best: Option<GreenLaunchBestResult>,
    pub error: Option<String>,
}

#[derive(Debug, Clone)]
struct DiscoveryPocketCandidate {
    result: GridResultApi,
}

#[derive(Debug, Serialize)]
pub struct GreenLaunchPocketResult {
    pub symbol: String,
    pub timeframe: String,
    pub status: String,
    pub launch_ready: bool,
    pub exact_verified: bool,
    pub health_score: Option<f64>,
    pub monitor_state: Option<String>,
    pub raw_health_state: Option<String>,
    pub decision_state: Option<String>,
    pub decision_action: Option<String>,
    pub decision_reason: Option<String>,
    pub pocket_run_id: Option<Uuid>,
    pub exact_run_id: Option<Uuid>,
    pub broad_best: GreenLaunchBestResult,
    pub best: Option<GreenLaunchBestResult>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct GreenLaunchBestResult {
    pub symbol: String,
    pub timeframe: String,
    pub total_return_pct: f64,
    pub net_profit: f64,
    pub num_trades: usize,
    pub win_rate: f64,
    pub max_drawdown_pct: f64,
    pub sharpe_ratio: f64,
    pub profit_factor: f64,
    pub inputs: serde_json::Value,
}

#[derive(Debug, sqlx::FromRow)]
struct GreenStrategyRow {
    id: Uuid,
    name: String,
}

struct PersistedRun {
    run_id: Uuid,
    response: GridOptimizeApiResponse,
}

struct GreenLaunchScanLock {
    conn: PoolConnection<Postgres>,
}

impl GreenLaunchScanLock {
    async fn acquire(state: &AppState) -> anyhow::Result<Self> {
        let mut conn = state.db().pool().acquire().await?;
        let acquired: bool = sqlx::query_scalar("SELECT pg_try_advisory_lock($1)")
            .bind(GREEN_LAUNCH_SCAN_ADVISORY_LOCK_KEY)
            .fetch_one(&mut *conn)
            .await?;
        if !acquired {
            anyhow::bail!(
                "Another green_launch_scan is already running. Use --allow-concurrent only for a controlled sharded benchmark."
            );
        }
        Ok(Self { conn })
    }

    async fn release(mut self) {
        if let Err(error) = sqlx::query_scalar::<_, bool>("SELECT pg_advisory_unlock($1)")
            .bind(GREEN_LAUNCH_SCAN_ADVISORY_LOCK_KEY)
            .fetch_one(&mut *self.conn)
            .await
        {
            tracing::warn!(%error, "Failed to release green launch scan advisory lock");
        }
    }
}

pub async fn run_green_launch_scan(
    state: &AppState,
    options: GreenLaunchScanOptions,
) -> anyhow::Result<GreenLaunchScanReport> {
    let scan_lock = if options.allow_concurrent {
        None
    } else {
        Some(GreenLaunchScanLock::acquire(state).await?)
    };
    let result = run_green_launch_scan_inner(state, options).await;
    if let Some(scan_lock) = scan_lock {
        scan_lock.release().await;
    }
    result
}

async fn run_green_launch_scan_inner(
    state: &AppState,
    options: GreenLaunchScanOptions,
) -> anyhow::Result<GreenLaunchScanReport> {
    let started_at = Utc::now();
    let user_id = resolve_user_id(state, &options.user_email).await?;
    let strategies = load_green_strategies(
        state,
        options.limit,
        options.offset,
        options.script_ids.as_slice(),
    )
    .await?;
    let total_green = strategies.len();
    let mut items = Vec::with_capacity(total_green);

    log_line(format!(
        "green_launch_scan user={} total_green={} offset={} depth={} targeted={} wide_market={} discover_pockets={} dry_run={} skip_exact={} allow_concurrent={} max_cpu_threads={:?} adaptive_quality={:?}",
        options.user_email,
        total_green,
        options.offset,
        scan_depth_label(options.depth),
        options.script_ids.len(),
        options.wide_market,
        options.discover_pockets,
        options.dry_run,
        options.skip_exact,
        options.allow_concurrent,
        options.max_cpu_threads,
        options.adaptive_quality
    ));

    for (offset, strategy) in strategies.iter().enumerate() {
        let index = offset + 1;
        let item_started_at = Instant::now();
        log_line(format!(
            "[{index}/{total_green}] {} ({})",
            strategy.name, strategy.id
        ));
        let mut item = if options.dry_run {
            GreenLaunchScanItem {
                index,
                script_id: strategy.id,
                name: strategy.name.clone(),
                status: "dry_run".to_string(),
                duration_ms: 0,
                decision_state: None,
                decision_action: None,
                decision_reason: None,
                launch_ready: false,
                exact_verified: false,
                health_score: None,
                monitor_state: None,
                raw_health_state: None,
                market_run_id: None,
                exact_run_id: None,
                grid_source: None,
                grid_summary: None,
                input_configs: None,
                param_count: None,
                symbols: Vec::new(),
                timeframes: Vec::new(),
                pockets: Vec::new(),
                best: None,
                error: None,
            }
        } else {
            match scan_one_green_strategy(state, user_id, index, total_green, strategy, &options)
                .await
            {
                Ok(item) => item,
                Err(error) => GreenLaunchScanItem {
                    index,
                    script_id: strategy.id,
                    name: strategy.name.clone(),
                    status: "failed".to_string(),
                    duration_ms: 0,
                    decision_state: None,
                    decision_action: None,
                    decision_reason: None,
                    launch_ready: false,
                    exact_verified: false,
                    health_score: None,
                    monitor_state: None,
                    raw_health_state: None,
                    market_run_id: None,
                    exact_run_id: None,
                    grid_source: None,
                    grid_summary: None,
                    input_configs: None,
                    param_count: None,
                    symbols: Vec::new(),
                    timeframes: Vec::new(),
                    pockets: Vec::new(),
                    best: None,
                    error: Some(error.to_string()),
                },
            }
        };
        item.duration_ms = duration_millis(item_started_at);
        log_line(format!(
            "    -> status={} duration_ms={} health={:?} decision={:?}/{:?} launch_ready={} exact_verified={}",
            item.status,
            item.duration_ms,
            item.health_score,
            item.decision_state,
            item.decision_action,
            item.launch_ready,
            item.exact_verified
        ));
        items.push(item);
    }

    let finished_at = Utc::now();
    let report = GreenLaunchScanReport {
        user_email: options.user_email.clone(),
        user_id,
        started_at,
        finished_at,
        total_green,
        offset: options.offset,
        depth: scan_depth_label(options.depth).to_string(),
        targeted_script_ids: options.script_ids.clone(),
        wide_market: options.wide_market,
        discover_pockets: options.discover_pockets,
        scanned: items
            .iter()
            .filter(|item| matches!(item.status.as_str(), "scanned" | "launch_ready"))
            .count(),
        dry_run: options.dry_run,
        launch_ready: items.iter().filter(|item| item.launch_ready).count(),
        exact_verified: items.iter().filter(|item| item.exact_verified).count(),
        failed: items.iter().filter(|item| item.status == "failed").count(),
        skipped: items
            .iter()
            .filter(|item| item.status == "skipped" || item.status == "dry_run")
            .count(),
        items,
    };

    let report_path = options
        .report_path
        .clone()
        .unwrap_or_else(|| default_report_path(started_at));
    write_report(&report_path, &report).await?;
    log_line(format!(
        "green_launch_scan report={}",
        report_path.display()
    ));

    Ok(report)
}

async fn scan_one_green_strategy(
    state: &AppState,
    user_id: Uuid,
    index: usize,
    total: usize,
    strategy: &GreenStrategyRow,
    options: &GreenLaunchScanOptions,
) -> anyhow::Result<GreenLaunchScanItem> {
    let script_id = strategy.id.to_string();
    let context = load_control_context(state, user_id, &script_id)
        .await
        .map_err(http_error)?;
    let plan = build_certification_scan_request(state, user_id, &context, options.depth)
        .await
        .map_err(|error| anyhow::anyhow!(error))?;
    let mut request = plan.request;
    if let Some(adaptive_quality) = options.adaptive_quality {
        request.adaptive_quality = adaptive_quality;
    }
    if options.depth == CertificationScanDepth::MarketFit {
        if options.wide_market {
            apply_green_discovery_market_defaults(&mut request);
        } else {
            apply_opportunity_radar_defaults(&mut request);
            apply_green_launch_defaults(&mut request);
        }
    }
    if options.discover_pockets > 0 {
        request.top_k = request
            .top_k
            .max(
                options
                    .discover_pockets
                    .saturating_mul(GREEN_LAUNCH_DISCOVERY_TOP_K_MULTIPLIER),
            )
            .clamp(1, 300);
    }

    log_line(format!(
        "    {} {} symbols / {} timeframes / {} params / {} configs / {}",
        scan_depth_label(options.depth),
        request.symbols.len(),
        request.timeframes.len(),
        plan.param_count,
        plan.input_configs,
        plan.grid_source
    ));
    let market_run = persist_optimizer_run(
        state,
        user_id,
        Some(&format!(
            "Green launch {}: {}",
            scan_depth_label(options.depth),
            strategy.name
        )),
        scan_trigger_source(options.depth),
        &request,
        Some(estimated_adaptive_progress_total(
            &request,
            plan.input_configs,
        )),
        Some((index, total)),
    )
    .await?;

    let mut pockets = Vec::new();
    if options.discover_pockets > 0 {
        let candidates =
            select_discovery_pockets(&market_run.response.results, options.discover_pockets);
        log_line(format!(
            "    discovered {} viable pocket(s) from {} top result(s)",
            candidates.len(),
            market_run.response.results.len()
        ));
        for candidate in candidates.iter().rev() {
            let pocket = match certify_discovery_pocket(
                state,
                user_id,
                index,
                total,
                strategy,
                &request,
                plan.input_configs,
                candidate,
                options,
            )
            .await
            {
                Ok(pocket) => pocket,
                Err(error) => failed_pocket(candidate, error.to_string()),
            };
            pockets.push(pocket);
        }
        pockets.reverse();
    }

    let context = load_control_context(state, user_id, &script_id)
        .await
        .map_err(http_error)?;
    let mut exact_run_id = None;
    if !options.skip_exact && should_run_exact_for_launch_candidate(&context) {
        let exact_request =
            build_exact_verification_request(&context).map_err(|error| anyhow::anyhow!(error))?;
        log_line("    exact-verify best candidate".to_string());
        let exact_run = persist_optimizer_run(
            state,
            user_id,
            Some(&format!(
                "Green launch {} exact verify: {}",
                scan_depth_label(options.depth),
                strategy.name
            )),
            exact_trigger_source(options.depth),
            &exact_request,
            Some(1),
            Some((index, total)),
        )
        .await?;
        exact_run_id = Some(exact_run.run_id);
    }

    let final_context = load_control_context(state, user_id, &script_id)
        .await
        .map_err(http_error)?;
    let exact_verified = latest_exact_run_completed(final_context.latest_run.as_ref());
    let launch_ready = pockets.iter().any(|pocket| pocket.launch_ready)
        || matches!(
            final_context.decision.action.as_str(),
            "create_bot" | "start_bot"
        );
    let health = final_context.latest_health.as_ref();
    let best_pocket = pockets
        .iter()
        .filter_map(|pocket| pocket.health_score.map(|score| (score, pocket)))
        .max_by(|(lhs, _), (rhs, _)| lhs.partial_cmp(rhs).unwrap_or(std::cmp::Ordering::Equal))
        .map(|(_, pocket)| pocket);
    let best = best_pocket
        .and_then(|pocket| pocket.best.clone())
        .or_else(|| {
            health.and_then(|snapshot| {
                snapshot
                    .best_result
                    .as_ref()
                    .and_then(|value| serde_json::from_value::<GridResultApi>(value.clone()).ok())
                    .map(best_result_summary)
            })
        });
    Ok(GreenLaunchScanItem {
        index,
        script_id: strategy.id,
        name: strategy.name.clone(),
        status: if launch_ready {
            "launch_ready".to_string()
        } else {
            "scanned".to_string()
        },
        duration_ms: 0,
        decision_state: Some(final_context.decision.state.clone()),
        decision_action: Some(final_context.decision.action.clone()),
        decision_reason: Some(final_context.decision.reason.clone()),
        launch_ready,
        exact_verified: exact_verified || pockets.iter().any(|pocket| pocket.exact_verified),
        health_score: best_pocket
            .and_then(|pocket| pocket.health_score)
            .or_else(|| health.map(|value| finite_or_zero(value.health_score))),
        monitor_state: best_pocket
            .and_then(|pocket| pocket.monitor_state.clone())
            .or_else(|| health.map(|value| value.monitor_state.clone())),
        raw_health_state: best_pocket
            .and_then(|pocket| pocket.raw_health_state.clone())
            .or_else(|| health.map(|value| value.raw_health_state.clone())),
        market_run_id: Some(market_run.run_id),
        exact_run_id,
        grid_source: Some(plan.grid_source),
        grid_summary: Some(plan.grid_summary),
        input_configs: Some(plan.input_configs),
        param_count: Some(plan.param_count),
        symbols: request.symbols,
        timeframes: request.timeframes,
        pockets,
        best,
        error: None,
    })
}

async fn certify_discovery_pocket(
    state: &AppState,
    user_id: Uuid,
    index: usize,
    total: usize,
    strategy: &GreenStrategyRow,
    base_request: &GridOptimizeApiRequest,
    input_configs: usize,
    candidate: &DiscoveryPocketCandidate,
    options: &GreenLaunchScanOptions,
) -> anyhow::Result<GreenLaunchPocketResult> {
    let request = build_pocket_request(base_request, input_configs, &candidate.result);
    let symbol = candidate.result.symbol.clone();
    let timeframe = candidate.result.timeframe.clone();
    log_line(format!("    certify pocket {symbol}/{timeframe}"));
    let pocket_run = persist_optimizer_run(
        state,
        user_id,
        Some(&format!(
            "Green launch {} pocket: {} {symbol}/{timeframe}",
            scan_depth_label(options.depth),
            strategy.name
        )),
        pocket_trigger_source(options.depth),
        &request,
        Some(estimated_adaptive_progress_total(&request, input_configs)),
        Some((index, total)),
    )
    .await?;

    let script_id = strategy.id.to_string();
    let context = load_control_context(state, user_id, &script_id)
        .await
        .map_err(http_error)?;
    let mut exact_run_id = None;
    if !options.skip_exact && should_run_exact_for_launch_candidate(&context) {
        let exact_request =
            build_exact_verification_request(&context).map_err(|error| anyhow::anyhow!(error))?;
        log_line(format!("    exact-verify pocket {symbol}/{timeframe}"));
        let exact_run = persist_optimizer_run(
            state,
            user_id,
            Some(&format!(
                "Green launch {} pocket exact verify: {} {symbol}/{timeframe}",
                scan_depth_label(options.depth),
                strategy.name
            )),
            pocket_exact_trigger_source(options.depth),
            &exact_request,
            Some(1),
            Some((index, total)),
        )
        .await?;
        exact_run_id = Some(exact_run.run_id);
    }

    let final_context = load_control_context(state, user_id, &script_id)
        .await
        .map_err(http_error)?;
    let health = final_context.latest_health.as_ref();
    let exact_verified = latest_exact_run_completed(final_context.latest_run.as_ref());
    let launch_ready = matches!(
        final_context.decision.action.as_str(),
        "create_bot" | "start_bot"
    );
    let best = health.and_then(|snapshot| {
        snapshot
            .best_result
            .as_ref()
            .and_then(|value| serde_json::from_value::<GridResultApi>(value.clone()).ok())
            .map(best_result_summary)
    });
    Ok(GreenLaunchPocketResult {
        symbol,
        timeframe,
        status: if launch_ready {
            "launch_ready".to_string()
        } else {
            "scanned".to_string()
        },
        launch_ready,
        exact_verified,
        health_score: health.map(|value| finite_or_zero(value.health_score)),
        monitor_state: health.map(|value| value.monitor_state.clone()),
        raw_health_state: health.map(|value| value.raw_health_state.clone()),
        decision_state: Some(final_context.decision.state.clone()),
        decision_action: Some(final_context.decision.action.clone()),
        decision_reason: Some(final_context.decision.reason.clone()),
        pocket_run_id: Some(pocket_run.run_id),
        exact_run_id,
        broad_best: best_result_summary(candidate.result.clone()),
        best,
        error: None,
    })
}

fn build_pocket_request(
    base_request: &GridOptimizeApiRequest,
    input_configs: usize,
    best_result: &GridResultApi,
) -> GridOptimizeApiRequest {
    let mut request = base_request.clone();
    request.symbols = vec![best_result.symbol.clone()];
    request.timeframes = vec![best_result.timeframe.clone()];
    request.execution_mode = "cpu_adaptive".to_string();
    request.adaptive_profile = None;
    let max_evals = env_usize(
        "PINE_GREEN_POCKET_MAX_EVALS",
        GREEN_LAUNCH_POCKET_DEFAULT_MAX_EVALS,
    )
    .clamp(24, 50_000);
    let bounded_max_evals = input_configs.max(1).min(max_evals).max(1);
    request.adaptive_max_evals = Some(bounded_max_evals);
    request.adaptive_scout_evals = Some(
        env_usize(
            "PINE_GREEN_POCKET_SCOUT_EVALS",
            GREEN_LAUNCH_POCKET_DEFAULT_SCOUT_EVALS,
        )
        .max(1)
        .min(bounded_max_evals),
    );
    request.top_k =
        env_usize("PINE_GREEN_POCKET_TOP_K", GREEN_LAUNCH_POCKET_DEFAULT_TOP_K).clamp(1, 100);
    request
}

fn failed_pocket(candidate: &DiscoveryPocketCandidate, error: String) -> GreenLaunchPocketResult {
    GreenLaunchPocketResult {
        symbol: candidate.result.symbol.clone(),
        timeframe: candidate.result.timeframe.clone(),
        status: "failed".to_string(),
        launch_ready: false,
        exact_verified: false,
        health_score: None,
        monitor_state: None,
        raw_health_state: None,
        decision_state: None,
        decision_action: None,
        decision_reason: None,
        pocket_run_id: None,
        exact_run_id: None,
        broad_best: best_result_summary(candidate.result.clone()),
        best: None,
        error: Some(error),
    }
}

fn select_discovery_pockets(
    results: &[GridResultApi],
    limit: usize,
) -> Vec<DiscoveryPocketCandidate> {
    let mut pockets = Vec::new();
    for result in results {
        if pockets.len() >= limit {
            break;
        }
        if !is_viable_discovery_result(result) {
            continue;
        }
        if pockets.iter().any(|pocket: &DiscoveryPocketCandidate| {
            pocket.result.symbol == result.symbol && pocket.result.timeframe == result.timeframe
        }) {
            continue;
        }
        pockets.push(DiscoveryPocketCandidate {
            result: result.clone(),
        });
    }
    pockets
}

fn is_viable_discovery_result(result: &GridResultApi) -> bool {
    result.num_trades
        >= env_usize(
            "PINE_GREEN_POCKET_MIN_TRADES",
            GREEN_LAUNCH_POCKET_MIN_TRADES,
        )
        && finite_or_zero(result.net_profit) > 0.0
        && finite_or_zero(result.total_return_pct) > 0.0
        && finite_or_zero(result.max_drawdown_pct)
            <= env_f64(
                "PINE_GREEN_POCKET_MAX_DRAWDOWN_PCT",
                GREEN_LAUNCH_POCKET_MAX_DRAWDOWN_PCT,
            )
}

fn should_run_exact_for_launch_candidate(context: &super::context::ControlContext) -> bool {
    if context.decision.action != "verify_exact" {
        return false;
    }
    let Some(health) = context.latest_health.as_ref() else {
        return false;
    };
    matches!(
        health.monitor_state.as_str(),
        "enabled" | "reduced" | "watchlist"
    ) || health.health_score >= super::certification_grid::MARKET_FIT_MIN_HEALTH_SCORE
}

async fn persist_optimizer_run(
    state: &AppState,
    user_id: Uuid,
    name: Option<&str>,
    trigger_source: &str,
    request: &GridOptimizeApiRequest,
    estimated_total: Option<i64>,
    progress_label: Option<(usize, usize)>,
) -> anyhow::Result<PersistedRun> {
    let request_json = serde_json::to_value(request)?;
    let repo = OptimizerRepository::new(state.db().pool().clone());
    let run = repo
        .create_run(
            user_id,
            name,
            trigger_source,
            None,
            &request_json,
            estimated_total,
        )
        .await?;
    repo.update_status(run.id, "running", Some(Utc::now()), None, None)
        .await?;

    let (progress_tx, mut progress_rx) = mpsc::channel::<ProgressUpdate>(64);
    let repo_for_progress = OptimizerRepository::new(state.db().pool().clone());
    let run_id = run.id;
    let progress_task = tokio::spawn(async move {
        let mut last_persist_at = Instant::now() - PROGRESS_PERSIST_INTERVAL;
        while let Some(update) = progress_rx.recv().await {
            let is_terminal = update.total > 0 && update.processed >= update.total;
            if is_terminal || last_persist_at.elapsed() >= PROGRESS_PERSIST_INTERVAL {
                let _ = repo_for_progress
                    .update_progress(run_id, update.processed as i64, Some(update.total as i64))
                    .await;
                if let Some((index, total)) = progress_label {
                    let pct = if update.total > 0 {
                        (update.processed as f64 / update.total as f64 * 100.0).clamp(0.0, 100.0)
                    } else {
                        0.0
                    };
                    let stage = update.stage.as_deref().unwrap_or("running");
                    let message = update.message.as_deref().unwrap_or("");
                    log_line(format!(
                        "      [{index}/{total}] {stage} {:.0}% ({}/{}) {}",
                        pct, update.processed, update.total, message
                    ));
                }
                last_persist_at = Instant::now();
            }
        }
    });

    let hooks = GridOptimizeHooks {
        progress_tx: Some(progress_tx),
        cancel_flag: None,
        resume: None,
    };
    let result = run_grid_optimize_with_hooks(state, request, Some(hooks)).await;
    let _ = progress_task.await;

    match result {
        Ok(response) => {
            let processed_configs = response.evaluated_configs.unwrap_or(response.total_configs);
            let progress_total_configs = if response.search_exhaustive == Some(false) {
                processed_configs.max(1)
            } else {
                response.total_configs
            };
            let result_json = serde_json::to_value(&response)?;
            repo.complete_run(
                run.id,
                &result_json,
                processed_configs as i64,
                progress_total_configs as i64,
                response.execution_time_ms as i64,
            )
            .await?;
            let health_repo = OptimizerHealthRepository::new(state.db().pool().clone());
            let _ = record_optimizer_health_snapshot(
                &health_repo,
                user_id,
                run.id,
                None,
                name,
                request,
                &response,
            )
            .await?;
            Ok(PersistedRun {
                run_id: run.id,
                response,
            })
        }
        Err(error) => {
            let message = http_error(error).to_string();
            repo.update_status(run.id, "failed", None, Some(Utc::now()), Some(&message))
                .await?;
            Err(anyhow::anyhow!(message))
        }
    }
}

async fn resolve_user_id(state: &AppState, email: &str) -> anyhow::Result<Uuid> {
    sqlx::query_scalar::<_, Uuid>("SELECT id FROM users WHERE lower(email) = lower($1) LIMIT 1")
        .bind(email.trim())
        .fetch_optional(state.db().pool())
        .await?
        .ok_or_else(|| anyhow::anyhow!("user not found for email {}", email.trim()))
}

async fn load_green_strategies(
    state: &AppState,
    limit: Option<i64>,
    offset: i64,
    script_ids: &[Uuid],
) -> anyhow::Result<Vec<GreenStrategyRow>> {
    if !script_ids.is_empty() {
        return load_target_green_strategies(state, script_ids).await;
    }
    let limit = limit
        .unwrap_or(GREEN_STRATEGY_LIMIT_DEFAULT)
        .clamp(1, 100_000);
    let offset = offset.max(0);
    sqlx::query_as::<_, GreenStrategyRow>(
        r#"
        SELECT DISTINCT s.id, s.name
        FROM scripts s
        JOIN script_engine_status es
          ON es.script_id = s.id
         AND es.last_version = s.current_version
        JOIN tradingview_golden_captures tv
          ON tv.script_id = s.id
         AND tv.script_version = s.current_version
        WHERE s.kind = 'strategy'
          AND s.deleted_at IS NULL
          AND es.last_status = 'completed'
          AND es.tv_parity_status = 'matched'
          AND es.xlsx_parity_status = 'matched'
          AND es.table_parity_status = 'matched'
          AND es.cpu_gpu_exact_parity_status = 'matched'
          AND es.cpu_gpu_fast_parity_status = 'matched'
          AND tv.capture_status = 'usable'
        ORDER BY s.name ASC, s.id ASC
        LIMIT $1
        OFFSET $2
        "#,
    )
    .bind(limit)
    .bind(offset)
    .fetch_all(state.db().pool())
    .await
    .map_err(Into::into)
}

async fn load_target_green_strategies(
    state: &AppState,
    script_ids: &[Uuid],
) -> anyhow::Result<Vec<GreenStrategyRow>> {
    sqlx::query_as::<_, GreenStrategyRow>(
        r#"
        SELECT s.id, s.name
        FROM scripts s
        JOIN script_engine_status es
          ON es.script_id = s.id
         AND es.last_version = s.current_version
        JOIN tradingview_golden_captures tv
          ON tv.script_id = s.id
         AND tv.script_version = s.current_version
        WHERE s.id = ANY($1::uuid[])
          AND s.kind = 'strategy'
          AND s.deleted_at IS NULL
          AND es.last_status = 'completed'
          AND es.tv_parity_status = 'matched'
          AND es.xlsx_parity_status = 'matched'
          AND es.table_parity_status = 'matched'
          AND es.cpu_gpu_exact_parity_status = 'matched'
          AND es.cpu_gpu_fast_parity_status = 'matched'
          AND tv.capture_status = 'usable'
        GROUP BY s.id, s.name
        ORDER BY min(array_position($1::uuid[], s.id)), s.name ASC, s.id ASC
        "#,
    )
    .bind(script_ids)
    .fetch_all(state.db().pool())
    .await
    .map_err(Into::into)
}

fn scan_trigger_source(depth: CertificationScanDepth) -> &'static str {
    match depth {
        CertificationScanDepth::Deep => "green_launch_deep",
        CertificationScanDepth::MarketFit => "green_launch_scan",
    }
}

fn exact_trigger_source(depth: CertificationScanDepth) -> &'static str {
    match depth {
        CertificationScanDepth::Deep => "green_launch_deep_exact",
        CertificationScanDepth::MarketFit => "green_launch_scan_exact",
    }
}

fn pocket_trigger_source(depth: CertificationScanDepth) -> &'static str {
    match depth {
        CertificationScanDepth::Deep => "green_launch_deep_pocket",
        CertificationScanDepth::MarketFit => "green_launch_pocket",
    }
}

fn pocket_exact_trigger_source(depth: CertificationScanDepth) -> &'static str {
    match depth {
        CertificationScanDepth::Deep => "green_launch_deep_pocket_exact",
        CertificationScanDepth::MarketFit => "green_launch_pocket_exact",
    }
}

fn estimated_adaptive_progress_total(
    request: &GridOptimizeApiRequest,
    input_configs: usize,
) -> i64 {
    let market_slots = request
        .symbols
        .len()
        .saturating_mul(request.timeframes.len());
    if market_slots == 0 || input_configs == 0 {
        return 0;
    }
    let full_total = input_configs.saturating_mul(market_slots);
    let max_evals = request
        .adaptive_max_evals
        .filter(|value| *value > 0)
        .unwrap_or(full_total)
        .min(full_total)
        .max(1);
    let target_combinations = max_evals.div_ceil(market_slots).min(input_configs).max(1);
    target_combinations
        .saturating_mul(market_slots)
        .min(i64::MAX as usize) as i64
}

fn duration_millis(started_at: Instant) -> i64 {
    started_at.elapsed().as_millis().min(i64::MAX as u128) as i64
}

fn apply_green_launch_defaults(request: &mut GridOptimizeApiRequest) {
    let symbols = env_list("PINE_GREEN_LAUNCH_SYMBOLS").unwrap_or_else(|| {
        GREEN_LAUNCH_DEFAULT_SYMBOLS
            .iter()
            .map(|value| (*value).to_string())
            .collect()
    });
    let timeframes = env_list("PINE_GREEN_LAUNCH_TIMEFRAMES").unwrap_or_else(|| {
        GREEN_LAUNCH_DEFAULT_TIMEFRAMES
            .iter()
            .map(|value| (*value).to_string())
            .collect()
    });
    request.symbols = select_existing_priority(&symbols, &request.symbols);
    request.timeframes = select_existing_priority(&timeframes, &request.timeframes);
    request.lookback = Some(crate::handlers::gpu::RelativeTimeRange {
        amount: env_i64(
            "PINE_GREEN_LAUNCH_LOOKBACK_DAYS",
            GREEN_LAUNCH_DEFAULT_LOOKBACK_DAYS,
        )
        .clamp(30, 540),
        unit: crate::handlers::gpu::RelativeTimeRangeUnit::Day,
    });
    request.adaptive_max_evals = Some(
        env_usize(
            "PINE_GREEN_LAUNCH_MAX_EVALS",
            GREEN_LAUNCH_DEFAULT_MAX_EVALS,
        )
        .clamp(24, 50_000),
    );
    request.adaptive_scout_evals = Some(
        env_usize(
            "PINE_GREEN_LAUNCH_SCOUT_EVALS",
            GREEN_LAUNCH_DEFAULT_SCOUT_EVALS,
        )
        .clamp(
            8,
            request
                .adaptive_max_evals
                .unwrap_or(GREEN_LAUNCH_DEFAULT_MAX_EVALS),
        ),
    );
    request.top_k = env_usize("PINE_GREEN_LAUNCH_TOP_K", GREEN_LAUNCH_DEFAULT_TOP_K).clamp(1, 100);
}

fn apply_green_discovery_market_defaults(request: &mut GridOptimizeApiRequest) {
    let symbols = env_list("PINE_GREEN_DISCOVERY_SYMBOLS").unwrap_or_else(|| {
        GREEN_LAUNCH_DISCOVERY_DEFAULT_SYMBOLS
            .iter()
            .map(|value| (*value).to_string())
            .collect()
    });
    let timeframes = env_list("PINE_GREEN_DISCOVERY_TIMEFRAMES").unwrap_or_else(|| {
        GREEN_LAUNCH_DISCOVERY_DEFAULT_TIMEFRAMES
            .iter()
            .map(|value| (*value).to_string())
            .collect()
    });
    request.symbols = select_existing_priority(&symbols, &request.symbols);
    request.timeframes = select_existing_priority(&timeframes, &request.timeframes);
}

fn select_existing_priority(priority: &[String], available: &[String]) -> Vec<String> {
    let mut selected = priority
        .iter()
        .filter(|value| available.iter().any(|item| item == *value))
        .cloned()
        .collect::<Vec<_>>();
    if selected.is_empty() {
        selected = priority.to_vec();
    }
    selected
}

fn env_list(name: &str) -> Option<Vec<String>> {
    let values = std::env::var(name).ok()?;
    let parsed = values
        .split(',')
        .filter_map(|value| optional_trimmed_owned(Some(value)))
        .collect::<Vec<_>>();
    (!parsed.is_empty()).then_some(parsed)
}

fn env_usize(name: &str, default_value: usize) -> usize {
    std::env::var(name)
        .ok()
        .and_then(|value| value.trim().parse::<usize>().ok())
        .filter(|value| *value > 0)
        .unwrap_or(default_value)
}

fn env_usize_allow_zero(name: &str, default_value: usize) -> usize {
    std::env::var(name)
        .ok()
        .and_then(|value| value.trim().parse::<usize>().ok())
        .unwrap_or(default_value)
}

fn env_usize_optional(name: &str) -> Option<usize> {
    std::env::var(name)
        .ok()
        .and_then(|value| value.trim().parse::<usize>().ok())
        .filter(|value| *value > 0)
}

fn env_adaptive_quality(name: &str) -> anyhow::Result<Option<OptimizerAdaptiveQualityPolicy>> {
    std::env::var(name)
        .ok()
        .map(|value| parse_adaptive_quality(&value).map(Some))
        .transpose()
        .map(Option::flatten)
}

fn env_flag_enabled(name: &str) -> bool {
    std::env::var(name)
        .ok()
        .map(|value| {
            matches!(
                value.trim().to_ascii_lowercase().as_str(),
                "1" | "true" | "yes" | "on"
            )
        })
        .unwrap_or(false)
}

fn env_i64(name: &str, default_value: i64) -> i64 {
    std::env::var(name)
        .ok()
        .and_then(|value| value.trim().parse::<i64>().ok())
        .unwrap_or(default_value)
}

fn env_f64(name: &str, default_value: f64) -> f64 {
    std::env::var(name)
        .ok()
        .and_then(|value| value.trim().parse::<f64>().ok())
        .filter(|value| value.is_finite())
        .unwrap_or(default_value)
}

fn best_result_summary(result: GridResultApi) -> GreenLaunchBestResult {
    GreenLaunchBestResult {
        symbol: result.symbol,
        timeframe: result.timeframe,
        total_return_pct: finite_or_zero(result.total_return_pct),
        net_profit: finite_or_zero(result.net_profit),
        num_trades: result.num_trades,
        win_rate: finite_or_zero(result.win_rate),
        max_drawdown_pct: finite_or_zero(result.max_drawdown_pct),
        sharpe_ratio: finite_or_zero(result.sharpe_ratio),
        profit_factor: finite_or_zero(result.profit_factor),
        inputs: result.inputs,
    }
}

fn finite_or_zero(value: f64) -> f64 {
    if value.is_finite() {
        value
    } else {
        0.0
    }
}

fn http_error(
    (status, Json(error)): (axum::http::StatusCode, Json<ErrorResponse>),
) -> anyhow::Error {
    anyhow::anyhow!("{}: {}", status, error.message)
}

fn log_line(message: String) {
    tracing::info!(target: "pine_api::green_launch_scan", "{message}");
}

fn default_report_path(started_at: DateTime<Utc>) -> PathBuf {
    let stamp = started_at.format("%Y%m%d_%H%M%S");
    PathBuf::from(format!(".tmp/green-launch-scan-{stamp}.json"))
}

async fn write_report(path: &PathBuf, report: &GreenLaunchScanReport) -> anyhow::Result<()> {
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    let body = serde_json::to_string_pretty(report)?;
    tokio::fs::write(path, body).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn discovery_pockets_keep_best_unique_viable_markets() {
        let results = vec![
            result("BTCUSDT", "5m", 120.0, 12.0, 30),
            result("BTCUSDT", "5m", 90.0, 10.0, 22),
            result("ETHUSDT", "15m", -1.0, 1.0, 40),
            result("SOLUSDT", "1h", 80.0, 50.0, 40),
            result("BNBUSDT", "4h", 75.0, 8.0, 20),
        ];

        let pockets = select_discovery_pockets(&results, 3);

        assert_eq!(pockets.len(), 2);
        assert_eq!(pockets[0].result.symbol, "BTCUSDT");
        assert_eq!(pockets[0].result.timeframe, "5m");
        assert_eq!(pockets[1].result.symbol, "BNBUSDT");
        assert_eq!(pockets[1].result.timeframe, "4h");
    }

    #[test]
    fn discovery_market_defaults_prefer_curated_crypto_universe() {
        let mut request = GridOptimizeApiRequest {
            script_id: Some(Uuid::new_v4().to_string()),
            code: "strategy('x')".to_string(),
            symbols: vec![
                "BTCUSDT".to_string(),
                "ETHUSDT".to_string(),
                "USDTIDR".to_string(),
            ],
            timeframes: vec!["5m".to_string(), "1h".to_string()],
            range: None,
            lookback: None,
            param_overrides: std::collections::HashMap::new(),
            top_k: 20,
            sort_by: "total_return".to_string(),
            execution_mode: "cpu_adaptive".to_string(),
            adaptive_max_evals: None,
            adaptive_scout_evals: None,
            adaptive_seed: None,
            adaptive_quality: crate::handlers::gpu::OptimizerAdaptiveQualityPolicy::Auto,
            adaptive_profile: None,
        };

        apply_green_discovery_market_defaults(&mut request);

        assert_eq!(request.symbols, vec!["BTCUSDT", "ETHUSDT"]);
        assert_eq!(request.timeframes, vec!["5m", "1h"]);
    }

    #[test]
    fn pocket_request_handles_single_config_strategies() {
        let base_request = GridOptimizeApiRequest {
            script_id: Some(Uuid::new_v4().to_string()),
            code: "strategy('x')".to_string(),
            symbols: vec!["BTCUSDT".to_string(), "ETHUSDT".to_string()],
            timeframes: vec!["5m".to_string(), "1h".to_string()],
            range: None,
            lookback: None,
            param_overrides: std::collections::HashMap::new(),
            top_k: 20,
            sort_by: "total_return".to_string(),
            execution_mode: "cpu_adaptive".to_string(),
            adaptive_max_evals: None,
            adaptive_scout_evals: None,
            adaptive_seed: None,
            adaptive_quality: crate::handlers::gpu::OptimizerAdaptiveQualityPolicy::Auto,
            adaptive_profile: None,
        };

        let request =
            build_pocket_request(&base_request, 1, &result("SOLUSDT", "4h", 10.0, 2.0, 8));

        assert_eq!(request.symbols, vec!["SOLUSDT"]);
        assert_eq!(request.timeframes, vec!["4h"]);
        assert_eq!(request.adaptive_max_evals, Some(1));
        assert_eq!(request.adaptive_scout_evals, Some(1));
    }

    fn result(
        symbol: &str,
        timeframe: &str,
        net_profit: f64,
        max_drawdown_pct: f64,
        num_trades: usize,
    ) -> GridResultApi {
        GridResultApi {
            symbol: symbol.to_string(),
            timeframe: timeframe.to_string(),
            inputs: json!({}),
            net_profit,
            total_return_pct: net_profit,
            num_trades,
            win_rate: 55.0,
            max_drawdown_pct,
            sharpe_ratio: 1.2,
            profit_factor: 1.4,
        }
    }
}
