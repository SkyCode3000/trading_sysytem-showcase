//! Application state

use std::collections::HashMap;
use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Arc,
};
use std::time::{Duration, Instant};
use tokio::sync::{broadcast, RwLock, Semaphore};
use tracing::warn;

use pine_compiler::CompilePerformance;
use pine_compiler::CompilerConfig;
use pine_ir::program::{PineVersion, StrategySettings};
use pine_ir::{IrProgram, IrValue};
use pine_runtime::data_provider::DataProvider as RuntimeDataProvider;
use pine_runtime::interpreter::{Bar, Interpreter};
use pine_runtime::syminfo::Syminfo;
use pine_runtime::RealtimeSnapshot;

use crate::auth::AuthService;
use crate::backtest_cancellation::BacktestCancellationRegistry;
use crate::bot_manager::BotManager;
use crate::cache::CacheStore;
use crate::collector_service::TradingViewCollectorServiceManager;
use crate::compile_jobs::ScriptCompileJobs;
use crate::compiler_cache::compile_cached;
use crate::config::{
    AppConfig, CacheConfig, CompilerConfig as ApiCompilerConfig, OAuthConfig, RealtimeConfig,
    SpeechTranscriptionConfig, TelegramConfig,
};
use crate::data::{normalize_binance_symbol, DataError, DataProvider, MarketTick};
use crate::db::Database;
use crate::events::AppEvent;
use crate::handlers::process_due_optimizer_schedules;
use crate::notification_service::NotificationService;
use crate::observability::ObservabilityService;
use crate::optimizer_queue::OptimizerQueue;
use crate::paper_trade::{PaperTradeConfig, PaperTradeService};
use crate::passwords::PasswordService;
use crate::paths::server_data_dir;
use crate::performance::RuntimePerformanceResponse;
use crate::realtime_support::TickAggregator;
use crate::realtime_worker::RealtimeWorkerManager;
use crate::repositories::ai_gateway_run_repo::AiGatewayRunRepository;
use crate::repositories::authz_repo::AuthorizationRepository;
use crate::repositories::compiled_ir_repo::CompiledIrRepository;
use crate::repositories::global_settings_repo::GlobalSettingsRepository;
use crate::repositories::optimizer_grid_preset_repo::OptimizerGridPresetRepository;
use crate::repositories::optimizer_repo::OptimizerRepository;
use crate::repositories::optimizer_schedule_repo::OptimizerScheduleRepository;
use crate::repositories::script_engine_status_repo::ScriptEngineStatusRepository;
use crate::repositories::script_repo::ScriptRepository;
use crate::repositories::script_source_comment_repo::ScriptSourceCommentRepository;
use crate::repositories::script_source_metadata_repo::ScriptSourceMetadataRepository;
use crate::repositories::session_repo::SessionRepository;
use crate::repositories::tradingview_collector_repo::TradingViewCollectorRepository;
use crate::repositories::tradingview_ignored_attempt_repo::TradingViewIgnoredAttemptRepository;
use crate::repositories::user_action_log_repo::UserActionLogRepository;
use crate::repositories::user_repo::UserRepository;
use crate::services::telegram_control::TelegramControlWebhookQueue;
use crate::system_monitor::SystemMonitorService;
use crate::tradingview_collector::TradingViewCollectorManager;
use crate::tradingview_runner::TradingViewRunManager;

mod accessors;
mod background;
mod cache;
mod init;
mod realtime;
mod warmup;

use background::*;
use warmup::*;

/// Active realtime session state
pub struct RealtimeSession {
    pub interpreter: Interpreter,
    pub ir_id: String,
    pub symbol: String,
    pub timeframe: String,
    pub tick_aggregator: Option<TickAggregator>,
    pub last_snapshot: Option<RealtimeSnapshot>,
    pub broadcaster: broadcast::Sender<serde_json::Value>,
    pub last_activity: Instant,
    pub rate_limit: RateLimitState,
    pub history_bars: Vec<Bar>,
    pub history_limit: Option<usize>,
    pub inputs: HashMap<String, IrValue>,
    pub execution_model: ExecutionModelState,
    pub chart_left_visible_bar_time: Option<i64>,
    pub chart_right_visible_bar_time: Option<i64>,
    pub open_bar: bool,
    pub runtime_data_provider: Arc<dyn RuntimeDataProvider>,
    pub syminfo: Syminfo,
    pub runtime_performance: Option<RuntimePerformanceResponse>,
    pub processed_bars_total: usize,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct ExecutionModelState {
    pub slippage_bps: Option<f64>,
    pub fee_bps: Option<f64>,
}

#[derive(Debug, Clone, Copy)]
pub struct RateLimitInfo {
    pub limit: u32,
    pub remaining: u32,
    pub reset_after_secs: u64,
    pub allowed: bool,
}

#[derive(Debug, Clone)]
pub struct RateLimitState {
    window_start: Instant,
    count: u32,
}

impl RateLimitState {
    pub fn new(now: Instant) -> Self {
        Self {
            window_start: now,
            count: 0,
        }
    }

    pub fn check(&mut self, now: Instant, limit: u32) -> RateLimitInfo {
        if limit == 0 {
            return RateLimitInfo {
                limit,
                remaining: 0,
                reset_after_secs: 0,
                allowed: true,
            };
        }
        if now.duration_since(self.window_start).as_secs() >= 1 {
            self.window_start = now;
            self.count = 0;
        }
        self.count = self.count.saturating_add(1);
        let allowed = self.count <= limit;
        let remaining = limit.saturating_sub(self.count);
        let window_end = self.window_start + Duration::from_secs(1);
        let reset_after = window_end.saturating_duration_since(now);
        let reset_after_secs = reset_after.as_secs_f64().ceil() as u64;
        RateLimitInfo {
            limit,
            remaining,
            reset_after_secs,
            allowed,
        }
    }

    pub fn allow(&mut self, now: Instant, limit: u32) -> bool {
        self.check(now, limit).allowed
    }
}

#[derive(Clone)]
struct MarketTickStreamHandle {
    sender: broadcast::Sender<MarketTick>,
    subscribers: Arc<AtomicUsize>,
}

#[derive(Clone)]
struct MarketTickCacheEntry {
    last_tick_time: Option<i64>,
    last_signature: Option<String>,
    cached_at: Instant,
    ticks: Vec<MarketTick>,
}

/// Shared application state
#[derive(Clone)]
pub struct AppState {
    inner: Arc<AppStateInner>,
}

struct AppStateInner {
    /// Compiled IR cache (ir_id -> program)
    ir_cache: RwLock<HashMap<String, IrProgram>>,
    /// Compile performance cache (ir_id -> performance)
    compile_perf_cache: RwLock<HashMap<String, CompilePerformance>>,
    /// Active realtime sessions (session_id -> state)
    realtime_sessions: RwLock<HashMap<String, RealtimeSession>>,
    /// User-scoped interactive backtest cancellation tokens.
    backtest_cancellations: BacktestCancellationRegistry,
    /// Isolated realtime worker sessions (session_id -> process proxy)
    realtime_workers: RealtimeWorkerManager,
    /// Market tick streams (symbol -> stream handle)
    market_tick_streams: RwLock<HashMap<String, MarketTickStreamHandle>>,
    /// Last tick cache per symbol
    market_tick_cache: RwLock<HashMap<String, MarketTickCacheEntry>>,
    /// Data provider for real market data
    data_provider: DataProvider,
    /// Cache store
    cache: Arc<CacheStore>,
    /// Cache configuration
    cache_config: CacheConfig,
    /// Auth service
    auth: AuthService,
    /// Password hashing service
    passwords: PasswordService,
    /// User repository
    user_repo: UserRepository,
    /// Role, permission, and effective access repository
    authorization_repo: AuthorizationRepository,
    /// User action event ledger for security audit and product analytics
    user_action_log_repo: UserActionLogRepository,
    /// Persistent AI gateway audit ledger
    ai_gateway_run_repo: AiGatewayRunRepository,
    /// Persistent global setting overrides
    global_settings_repo: GlobalSettingsRepository,
    /// Session repository
    session_repo: SessionRepository,
    /// Database
    db: Database,
    /// Script repository
    script_repo: ScriptRepository,
    /// Generic engine diagnostics and latest compile pipeline state
    script_engine_status_repo: ScriptEngineStatusRepository,
    /// External source metadata for imported scripts
    script_source_metadata_repo: ScriptSourceMetadataRepository,
    /// Imported comments for external script sources
    script_source_comment_repo: ScriptSourceCommentRepository,
    /// Persistent TradingView collector snapshot storage
    tradingview_collector_repo: TradingViewCollectorRepository,
    /// Persistent list of provider-side ignored scripts encountered during collection
    tradingview_ignored_attempt_repo: TradingViewIgnoredAttemptRepository,
    /// Optimizer parameter-grid preset repository
    optimizer_grid_preset_repo: OptimizerGridPresetRepository,
    /// Optimizer schedule repository
    optimizer_schedule_repo: OptimizerScheduleRepository,
    /// Compiled IR repository
    compiled_ir_repo: CompiledIrRepository,
    /// Bot manager
    bot_manager: BotManager,
    /// Paper trading service
    paper_trade: PaperTradeService,
    /// Compiler configuration (API-level)
    compiler_config: ApiCompilerConfig,
    /// Realtime configuration
    realtime_config: RealtimeConfig,
    /// Shared speech transcription configuration for Telegram, web microphone, and uploads
    speech_config: SpeechTranscriptionConfig,
    /// Shared speech transcription concurrency guard
    speech_transcription_semaphore: Arc<Semaphore>,
    /// Telegram integration configuration
    telegram_config: TelegramConfig,
    /// OAuth configuration
    oauth_config: OAuthConfig,
    /// Optimizer queue
    optimizer_queue: OptimizerQueue,
    /// Background Telegram Control webhook processor
    telegram_control_webhook_queue: TelegramControlWebhookQueue,
    /// Application event broadcaster
    event_tx: broadcast::Sender<AppEvent>,
    /// Notification generation and delivery service
    notification_service: NotificationService,
    /// Script compile job state
    compile_jobs: ScriptCompileJobs,
    /// Bounded executor permits for saved-script compile/recheck jobs.
    compile_job_semaphore: Arc<Semaphore>,
    /// Live system monitor sampler and broadcaster
    system_monitor: SystemMonitorService,
    /// Live server logs and SQL query history for the admin observability panels
    observability: ObservabilityService,
    /// TradingView background collector runtime state
    tradingview_collector: TradingViewCollectorManager,
    /// Supervisor for external TradingView collector service process
    tradingview_collector_service: TradingViewCollectorServiceManager,
    /// TradingView original-run runtime state
    tradingview_run: TradingViewRunManager,
}

#[derive(Debug, Clone, Copy)]
pub struct AppStateInitOptions {
    pub start_optimizer_queue: bool,
    pub start_optimizer_scheduler: bool,
    pub start_autopilot_dry_run: bool,
    pub start_cache_cleanup: bool,
    pub start_exchange_refresh: bool,
    pub start_partition_maintenance: bool,
    pub warm_runtime_engine: bool,
    pub reconcile_optimizer_runs: bool,
    pub start_telegram_control_queue: bool,
}

impl Default for AppStateInitOptions {
    fn default() -> Self {
        Self {
            start_optimizer_queue: true,
            start_optimizer_scheduler: true,
            start_autopilot_dry_run: true,
            start_cache_cleanup: true,
            start_exchange_refresh: true,
            start_partition_maintenance: true,
            warm_runtime_engine: true,
            reconcile_optimizer_runs: true,
            start_telegram_control_queue: true,
        }
    }
}

impl AppStateInitOptions {
    pub fn collector_service() -> Self {
        Self {
            start_optimizer_queue: false,
            start_optimizer_scheduler: false,
            start_autopilot_dry_run: false,
            start_cache_cleanup: false,
            start_exchange_refresh: false,
            start_partition_maintenance: false,
            warm_runtime_engine: false,
            reconcile_optimizer_runs: false,
            start_telegram_control_queue: false,
        }
    }
}
