//! Application state

use std::collections::HashMap;
use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Arc,
};
use std::time::{Duration, Instant};
use tokio::sync::{broadcast, RwLock};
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
use crate::bot_manager::BotManager;
use crate::cache::CacheStore;
use crate::compile_jobs::StrategyCompileJobs;
use crate::compiler_cache::compile_cached;
use crate::config::{
    AppConfig, CacheConfig, CompilerConfig as ApiCompilerConfig, OAuthConfig, RealtimeConfig,
};
use crate::collector_service::TradingViewCollectorServiceManager;
use crate::data::{normalize_binance_symbol, DataError, DataProvider, MarketTick};
use crate::db::Database;
use crate::events::AppEvent;
use crate::handlers::process_due_optimizer_schedules;
use crate::notification_service::NotificationService;
use crate::optimizer_queue::OptimizerQueue;
use crate::paper_trade::{PaperTradeConfig, PaperTradeService};
use crate::passwords::PasswordService;
use crate::paths::server_data_dir;
use crate::performance::RuntimePerformanceResponse;
use crate::realtime_support::TickAggregator;
use crate::repositories::compiled_ir_repo::CompiledIrRepository;
use crate::repositories::optimizer_grid_preset_repo::OptimizerGridPresetRepository;
use crate::repositories::optimizer_repo::OptimizerRepository;
use crate::repositories::optimizer_schedule_repo::OptimizerScheduleRepository;
use crate::repositories::session_repo::SessionRepository;
use crate::repositories::strategy_engine_status_repo::StrategyEngineStatusRepository;
use crate::repositories::strategy_repo::StrategyRepository;
use crate::repositories::strategy_source_comment_repo::StrategySourceCommentRepository;
use crate::repositories::strategy_source_metadata_repo::StrategySourceMetadataRepository;
use crate::repositories::tradingview_collector_repo::TradingViewCollectorRepository;
use crate::repositories::tradingview_ignored_attempt_repo::TradingViewIgnoredAttemptRepository;
use crate::repositories::user_repo::UserRepository;
use crate::system_monitor::SystemMonitorService;
use crate::tradingview_collector::TradingViewCollectorManager;
use crate::tradingview_runner::TradingViewRunManager;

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
    /// Session repository
    session_repo: SessionRepository,
    /// Database
    db: Database,
    /// Strategy repository
    strategy_repo: StrategyRepository,
    /// Generic engine diagnostics and latest compile pipeline state
    strategy_engine_status_repo: StrategyEngineStatusRepository,
    /// External source metadata for imported strategies
    strategy_source_metadata_repo: StrategySourceMetadataRepository,
    /// Imported comments for external strategy sources
    strategy_source_comment_repo: StrategySourceCommentRepository,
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
    /// OAuth configuration
    oauth_config: OAuthConfig,
    /// Optimizer queue
    optimizer_queue: OptimizerQueue,
    /// Application event broadcaster
    event_tx: broadcast::Sender<AppEvent>,
    /// Notification generation and delivery service
    notification_service: NotificationService,
    /// Strategy compile job state
    compile_jobs: StrategyCompileJobs,
    /// Live system monitor sampler and broadcaster
    system_monitor: SystemMonitorService,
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
    pub start_cache_cleanup: bool,
    pub start_exchange_refresh: bool,
    pub start_partition_maintenance: bool,
    pub warm_runtime_engine: bool,
}

impl Default for AppStateInitOptions {
    fn default() -> Self {
        Self {
            start_optimizer_queue: true,
            start_optimizer_scheduler: true,
            start_cache_cleanup: true,
            start_exchange_refresh: true,
            start_partition_maintenance: true,
            warm_runtime_engine: true,
        }
    }
}

impl AppStateInitOptions {
    pub fn collector_service() -> Self {
        Self {
            start_optimizer_queue: false,
            start_optimizer_scheduler: false,
            start_cache_cleanup: false,
            start_exchange_refresh: false,
            start_partition_maintenance: false,
            warm_runtime_engine: false,
        }
    }
}

impl AppState {
    /// Create new app state
    pub async fn new(config: &AppConfig) -> anyhow::Result<Self> {
        Self::new_with_options(config, AppStateInitOptions::default()).await
    }

    pub async fn new_with_options(
        config: &AppConfig,
        options: AppStateInitOptions,
    ) -> anyhow::Result<Self> {
        // Create data directory if it doesn't exist
        let data_dir = server_data_dir();
        std::fs::create_dir_all(&data_dir).ok();
        let _db_path = data_dir.join("strategies.db");

        let db = Database::connect(&config.database).await?;
        let pool = db.pool().clone();
        let strategy_repo = StrategyRepository::new(pool.clone());
        let strategy_engine_status_repo = StrategyEngineStatusRepository::new(pool.clone());
        let strategy_source_metadata_repo = StrategySourceMetadataRepository::new(pool.clone());
        let strategy_source_comment_repo = StrategySourceCommentRepository::new(pool.clone());
        let tradingview_collector_repo = TradingViewCollectorRepository::new(pool.clone());
        let tradingview_ignored_attempt_repo =
            TradingViewIgnoredAttemptRepository::new(pool.clone());
        let optimizer_grid_preset_repo = OptimizerGridPresetRepository::new(pool.clone());
        let optimizer_schedule_repo = OptimizerScheduleRepository::new(pool.clone());
        let optimizer_repo = OptimizerRepository::new(pool.clone());
        let compiled_ir_repo = CompiledIrRepository::new(pool.clone());
        let user_repo = UserRepository::new(pool.clone());
        let session_repo = SessionRepository::new(pool.clone());
        let auth = AuthService::new(&config.auth);
        let passwords = PasswordService::default();
        let cache = Arc::new(CacheStore::new(&config.redis, &config.cache).await);
        let data_provider = DataProvider::with_config(
            &config.data,
            cache.clone(),
            config.cache.clone(),
            Some(pool.clone()),
        );
        let db_for_partition = db.clone();
        let partition_config = config.partition.clone();

        let fee_window_ms = config
            .paper_trade
            .fee_tier_window_days
            .saturating_mul(24 * 60 * 60 * 1000);
        let paper_trade_config = PaperTradeConfig {
            maker_fee_bps: config.paper_trade.maker_fee_bps,
            taker_fee_bps: config.paper_trade.taker_fee_bps,
            slippage_bps: config.paper_trade.slippage_bps,
            allow_short: config.paper_trade.allow_short,
            fee_tiers: config.paper_trade.fee_tiers.clone(),
            fee_tier_window_ms: fee_window_ms as i64,
        };

        let (optimizer_queue, optimizer_rx) = OptimizerQueue::new();
        let (event_tx, _event_rx) = broadcast::channel(256);
        let system_monitor = SystemMonitorService::new(Some(250), Some(240));
        let notification_service = NotificationService::new(config.telegram.clone());

        match optimizer_repo.mark_interrupted_runs_after_restart().await {
            Ok(count) if count > 0 => {
                warn!(
                    "Marked {} interrupted optimizer run(s) as failed after backend restart",
                    count
                );
            }
            Ok(_) => {}
            Err(err) => {
                warn!(
                    "Failed to reconcile interrupted optimizer runs after backend restart: {}",
                    err
                );
            }
        }

        let state = Self {
            inner: Arc::new(AppStateInner {
                ir_cache: RwLock::new(HashMap::new()),
                compile_perf_cache: RwLock::new(HashMap::new()),
                realtime_sessions: RwLock::new(HashMap::new()),
                market_tick_streams: RwLock::new(HashMap::new()),
                market_tick_cache: RwLock::new(HashMap::new()),
                data_provider,
                cache: cache.clone(),
                cache_config: config.cache.clone(),
                auth,
                passwords,
                user_repo,
                session_repo,
                db,
                strategy_repo,
                strategy_engine_status_repo,
                strategy_source_metadata_repo,
                strategy_source_comment_repo,
                tradingview_collector_repo,
                tradingview_ignored_attempt_repo,
                optimizer_grid_preset_repo,
                optimizer_schedule_repo,
                compiled_ir_repo,
                bot_manager: BotManager::default(),
                paper_trade: PaperTradeService::with_config(paper_trade_config),
                compiler_config: config.compiler.clone(),
                realtime_config: config.realtime.clone(),
                oauth_config: config.oauth.clone(),
                optimizer_queue,
                event_tx,
                notification_service,
                compile_jobs: StrategyCompileJobs::new(),
                system_monitor,
                tradingview_collector: TradingViewCollectorManager::new(),
                tradingview_collector_service: TradingViewCollectorServiceManager::new(config),
                tradingview_run: TradingViewRunManager::new(),
            }),
        };

        if options.start_optimizer_queue {
            state.optimizer_queue().start(state.clone(), optimizer_rx);
        } else {
            drop(optimizer_rx);
        }
        if options.start_optimizer_scheduler {
            start_optimizer_scheduler_loop(state.clone());
        }

        if options.start_cache_cleanup && config.cache.cleanup_interval_secs > 0 {
            let cache = cache.clone();
            let interval_secs = config.cache.cleanup_interval_secs;
            tokio::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(interval_secs));
                interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
                loop {
                    interval.tick().await;
                    cache.cleanup().await;
                }
            });
        }

        if options.start_exchange_refresh && config.cache.exchange_info_ttl_secs > 0 {
            let data_provider = state.inner.data_provider.clone();
            let interval_secs = config.cache.exchange_info_ttl_secs;
            tokio::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(interval_secs));
                interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
                loop {
                    interval.tick().await;
                    let _ = data_provider.get_symbols().await;
                }
            });
        }

        if options.start_partition_maintenance && partition_config.maintenance_interval_secs > 0 {
            let interval_secs = partition_config.maintenance_interval_secs;
            let db = db_for_partition.clone();
            let config = partition_config.clone();
            tokio::spawn(async move {
                if let Err(err) = db.run_partition_maintenance(&config).await {
                    warn!("Partition maintenance failed: {}", err);
                }
                let mut interval = tokio::time::interval(Duration::from_secs(interval_secs));
                interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
                loop {
                    interval.tick().await;
                    if let Err(err) = db.run_partition_maintenance(&config).await {
                        warn!("Partition maintenance failed: {}", err);
                    }
                }
            });
        }

        if options.warm_runtime_engine {
            warm_runtime_engine(&state).await;
        }

        Ok(state)
    }

    /// Store compiled IR
    pub async fn store_ir(&self, ir_id: String, program: IrProgram) {
        let mut cache = self.inner.ir_cache.write().await;
        cache.insert(ir_id, program);
    }

    /// Store compiler performance data for an IR id.
    pub async fn store_compile_perf(&self, ir_id: String, perf: CompilePerformance) {
        let mut cache = self.inner.compile_perf_cache.write().await;
        cache.insert(ir_id, perf);
    }

    /// Get compiler performance data for an IR id.
    pub async fn get_compile_perf(&self, ir_id: &str) -> Option<CompilePerformance> {
        let cache = self.inner.compile_perf_cache.read().await;
        cache.get(ir_id).cloned()
    }

    /// Get compiled IR
    pub async fn get_ir(&self, ir_id: &str) -> Option<IrProgram> {
        {
            let cache = self.inner.ir_cache.read().await;
            if let Some(program) = cache.get(ir_id) {
                return Some(program.clone());
            }
        }

        match self.inner.compiled_ir_repo.get_program(ir_id).await {
            Ok(Some(program)) => {
                let mut cache = self.inner.ir_cache.write().await;
                cache.insert(ir_id.to_string(), program.clone());
                Some(program)
            }
            Ok(None) => None,
            Err(err) => {
                warn!("Failed to load IR {} from database: {}", ir_id, err);
                None
            }
        }
    }

    /// Insert realtime session
    pub async fn insert_realtime_session(&self, id: String, session: RealtimeSession) {
        let mut sessions = self.inner.realtime_sessions.write().await;
        sessions.insert(id, session);
    }

    /// Remove realtime session
    pub async fn remove_realtime_session(&self, id: &str) -> Option<RealtimeSession> {
        let mut sessions = self.inner.realtime_sessions.write().await;
        let session = sessions.remove(id);
        let symbol = session.as_ref().map(|session| session.symbol.clone());
        drop(sessions);
        if let Some(symbol) = symbol {
            self.unsubscribe_market_ticks(&symbol).await;
        }
        session
    }

    /// Access realtime sessions map for mutation
    pub async fn realtime_sessions_mut(
        &self,
    ) -> tokio::sync::RwLockWriteGuard<'_, HashMap<String, RealtimeSession>> {
        self.inner.realtime_sessions.write().await
    }

    /// Get a realtime session broadcast sender
    pub async fn realtime_session_sender(
        &self,
        id: &str,
    ) -> Option<broadcast::Sender<serde_json::Value>> {
        let sessions = self.inner.realtime_sessions.read().await;
        sessions.get(id).map(|s| s.broadcaster.clone())
    }

    /// Get a snapshot of the last known realtime state
    pub async fn realtime_session_snapshot(&self, id: &str) -> Option<RealtimeSnapshot> {
        let sessions = self.inner.realtime_sessions.read().await;
        sessions.get(id).and_then(|s| s.last_snapshot.clone())
    }

    /// Get realtime session metadata (symbol, timeframe, last bar time)
    pub async fn realtime_session_info(&self, id: &str) -> Option<(String, String, Option<i64>)> {
        let sessions = self.inner.realtime_sessions.read().await;
        sessions.get(id).map(|session| {
            (
                session.symbol.clone(),
                session.timeframe.clone(),
                session.history_bars.last().map(|bar| bar.time),
            )
        })
    }

    pub async fn has_realtime_session(&self, id: &str) -> bool {
        let sessions = self.inner.realtime_sessions.read().await;
        sessions.contains_key(id)
    }

    pub async fn subscribe_market_ticks(&self, symbol: &str) -> broadcast::Receiver<MarketTick> {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            let (_tx, rx) = broadcast::channel(1);
            return rx;
        }

        let mut streams = self.inner.market_tick_streams.write().await;
        if let Some(handle) = streams.get(&symbol) {
            handle.subscribers.fetch_add(1, Ordering::Relaxed);
            return handle.sender.subscribe();
        }

        let (sender, _) = broadcast::channel(2048);
        let subscribers = Arc::new(AtomicUsize::new(1));
        let handle = MarketTickStreamHandle {
            sender: sender.clone(),
            subscribers: subscribers.clone(),
        };
        streams.insert(symbol.clone(), handle.clone());
        drop(streams);

        let cache_entry = self.market_tick_cache_entry(&symbol).await;
        let state = self.clone();
        tokio::spawn(async move {
            run_market_tick_stream(state, symbol, handle, cache_entry).await;
        });

        sender.subscribe()
    }

    pub async fn unsubscribe_market_ticks(&self, symbol: &str) {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            return;
        }
        let streams = self.inner.market_tick_streams.read().await;
        if let Some(handle) = streams.get(&symbol) {
            decrement_counter(&handle.subscribers);
        }
    }

    pub async fn cached_market_ticks_since(
        &self,
        symbol: &str,
        since_time: Option<i64>,
    ) -> Vec<MarketTick> {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            return Vec::new();
        }
        let entry = self.market_tick_cache_entry(&symbol).await;
        let Some(entry) = entry else {
            return Vec::new();
        };
        let mut ticks = entry.ticks;
        if let Some(since_time) = since_time {
            ticks.retain(|tick| tick.time > since_time);
        }
        ticks
    }

    async fn market_tick_cache_entry(&self, symbol: &str) -> Option<MarketTickCacheEntry> {
        let ttl_secs = self.data_provider().ticks_cache_ttl_secs();
        if ttl_secs == 0 {
            return None;
        }
        let ttl = Duration::from_secs(ttl_secs);
        let mut cache = self.inner.market_tick_cache.write().await;
        match cache.get(symbol) {
            Some(entry) if entry.cached_at.elapsed() <= ttl => Some(entry.clone()),
            Some(_) => {
                cache.remove(symbol);
                None
            }
            None => None,
        }
    }

    async fn update_market_tick_cache(
        &self,
        symbol: &str,
        last_tick_time: Option<i64>,
        last_signature: Option<String>,
        ticks: Vec<MarketTick>,
    ) {
        let ttl_secs = self.data_provider().ticks_cache_ttl_secs();
        if ttl_secs == 0 {
            return;
        }
        let mut cache = self.inner.market_tick_cache.write().await;
        cache.insert(
            symbol.to_string(),
            MarketTickCacheEntry {
                last_tick_time,
                last_signature,
                cached_at: Instant::now(),
                ticks,
            },
        );
    }

    async fn remove_market_tick_stream_if_idle(
        &self,
        symbol: &str,
        handle: &MarketTickStreamHandle,
    ) {
        if handle.subscribers.load(Ordering::Relaxed) != 0 {
            return;
        }
        let mut streams = self.inner.market_tick_streams.write().await;
        let Some(current) = streams.get(symbol) else {
            return;
        };
        if Arc::ptr_eq(&current.subscribers, &handle.subscribers)
            && current.subscribers.load(Ordering::Relaxed) == 0
        {
            streams.remove(symbol);
        }
    }

    /// Get data provider
    pub fn data_provider(&self) -> &DataProvider {
        &self.inner.data_provider
    }

    /// Cache store
    pub fn cache(&self) -> &CacheStore {
        &self.inner.cache
    }

    /// Cache configuration
    pub fn cache_config(&self) -> &CacheConfig {
        &self.inner.cache_config
    }

    /// Get database
    pub fn db(&self) -> &Database {
        &self.inner.db
    }

    /// Auth service
    pub fn auth(&self) -> &AuthService {
        &self.inner.auth
    }

    /// Password hashing service
    pub fn passwords(&self) -> &PasswordService {
        &self.inner.passwords
    }

    /// User repository
    pub fn user_repo(&self) -> &UserRepository {
        &self.inner.user_repo
    }

    /// Session repository
    pub fn session_repo(&self) -> &SessionRepository {
        &self.inner.session_repo
    }

    /// Get strategy repository
    pub fn strategy_repo(&self) -> &StrategyRepository {
        &self.inner.strategy_repo
    }

    /// Get imported strategy source metadata repository
    pub fn strategy_source_metadata_repo(&self) -> &StrategySourceMetadataRepository {
        &self.inner.strategy_source_metadata_repo
    }

    /// Get generic strategy engine status repository
    pub fn strategy_engine_status_repo(&self) -> &StrategyEngineStatusRepository {
        &self.inner.strategy_engine_status_repo
    }

    /// Get imported strategy source comment repository
    pub fn strategy_source_comment_repo(&self) -> &StrategySourceCommentRepository {
        &self.inner.strategy_source_comment_repo
    }

    /// Persistent TradingView collector state repository
    pub fn tradingview_collector_repo(&self) -> &TradingViewCollectorRepository {
        &self.inner.tradingview_collector_repo
    }

    pub fn tradingview_ignored_attempt_repo(&self) -> &TradingViewIgnoredAttemptRepository {
        &self.inner.tradingview_ignored_attempt_repo
    }

    /// Optimizer preset repository
    pub fn optimizer_grid_preset_repo(&self) -> &OptimizerGridPresetRepository {
        &self.inner.optimizer_grid_preset_repo
    }

    /// Optimizer schedule repository
    pub fn optimizer_schedule_repo(&self) -> &OptimizerScheduleRepository {
        &self.inner.optimizer_schedule_repo
    }

    /// Compiled IR repository
    pub fn compiled_ir_repo(&self) -> &CompiledIrRepository {
        &self.inner.compiled_ir_repo
    }

    /// Bot manager
    pub fn bot_manager(&self) -> &BotManager {
        &self.inner.bot_manager
    }

    /// Get paper trading service
    pub fn paper_trade(&self) -> &PaperTradeService {
        &self.inner.paper_trade
    }

    pub async fn resolve_account_currency(&self, account_id: &str, symbol: &str) -> String {
        if let Some(account) = self.paper_trade().get_account(account_id).await {
            let currency = account.currency.trim();
            if !currency.is_empty() {
                return currency.to_string();
            }
        }

        if let Ok(meta) = self.data_provider().get_symbol_metadata(symbol).await {
            if let Some(currency) = meta.currency.as_deref().map(str::trim) {
                if !currency.is_empty() {
                    return currency.to_string();
                }
            }
        }

        StrategySettings::default().currency
    }

    /// Get compiler configuration
    pub fn compiler_config(&self) -> &ApiCompilerConfig {
        &self.inner.compiler_config
    }

    /// Get realtime configuration
    pub fn realtime_config(&self) -> &RealtimeConfig {
        &self.inner.realtime_config
    }

    /// OAuth configuration
    pub fn oauth_config(&self) -> &OAuthConfig {
        &self.inner.oauth_config
    }

    /// Optimizer queue
    pub fn optimizer_queue(&self) -> &OptimizerQueue {
        &self.inner.optimizer_queue
    }

    /// App events broadcaster
    pub fn events(&self) -> broadcast::Sender<AppEvent> {
        self.inner.event_tx.clone()
    }

    /// Notification service
    pub fn notification_service(&self) -> &NotificationService {
        &self.inner.notification_service
    }

    /// Strategy compile jobs
    pub fn compile_jobs(&self) -> &StrategyCompileJobs {
        &self.inner.compile_jobs
    }

    /// Shared live system monitor service
    pub fn system_monitor(&self) -> &SystemMonitorService {
        &self.inner.system_monitor
    }

    /// TradingView background collector state manager
    pub fn tradingview_collector(&self) -> &TradingViewCollectorManager {
        &self.inner.tradingview_collector
    }

    pub fn tradingview_collector_service(&self) -> &TradingViewCollectorServiceManager {
        &self.inner.tradingview_collector_service
    }

    /// TradingView original-run state manager
    pub fn tradingview_run(&self) -> &TradingViewRunManager {
        &self.inner.tradingview_run
    }

    /// Emit app event
    pub fn emit_event(&self, event: AppEvent) {
        let clone = event.clone();
        let _ = self.inner.event_tx.send(event);
        self.inner
            .notification_service
            .handle_app_event(self.clone(), clone);
    }

    /// Cleanup expired realtime sessions
    pub async fn cleanup_realtime_sessions(&self) {
        let Some(ttl) = self.inner.realtime_config.session_ttl_secs else {
            return;
        };
        let now = Instant::now();
        let mut sessions = self.inner.realtime_sessions.write().await;
        let mut expired = Vec::new();
        sessions.retain(|_, session| {
            if now.duration_since(session.last_activity).as_secs() <= ttl {
                true
            } else {
                expired.push(session.symbol.clone());
                false
            }
        });
        drop(sessions);
        for symbol in expired {
            self.unsubscribe_market_ticks(&symbol).await;
        }
    }

    /// Check if state is ready (for readiness probe)
    pub async fn is_ready(&self) -> bool {
        // Try to acquire read lock on cache
        let _cache = self.inner.ir_cache.read().await;
        true
    }
}

const RUNTIME_WARMUP_CODE: &str = r#"//@version=5
strategy("__warmup__", overlay=true)
ma = ta.sma(close, 14)
if ta.crossover(close, ma)
    strategy.entry("L", strategy.long)
if ta.crossunder(close, ma)
    strategy.close("L")
plot(close)
"#;
const GPU_FAST_WARMUP_CONFIGS: usize = 1_024;

fn env_flag_enabled(name: &str) -> bool {
    matches!(
        std::env::var(name)
            .ok()
            .as_deref()
            .map(|value| value.trim().to_ascii_lowercase()),
        Some(value) if matches!(value.as_str(), "1" | "true" | "yes" | "on")
    )
}

async fn warm_runtime_engine(state: &AppState) {
    if env_flag_enabled("PINE_SKIP_RUNTIME_WARMUP") {
        return;
    }

    let compiler = state.compiler_config();
    let config = CompilerConfig {
        pine_version: PineVersion::V5,
        strict_mode: compiler.strict_mode,
        dynamic_requests: false,
        max_lookback: compiler.max_lookback as u32,
        library_paths: compiler.library_paths.clone(),
        source_path: None,
    };

    let cached = match compile_cached(state, RUNTIME_WARMUP_CODE, &config).await {
        Ok(cached) => cached,
        Err(err) => {
            warn!("Runtime warm-up compile failed: {}", err);
            return;
        }
    };

    let program = cached.program;
    let mut bars = Vec::with_capacity(256);
    let mut price = 100.0;
    for i in 0..256 {
        let drift = ((i % 17) as f64 - 8.0) * 0.07;
        let open = price;
        let close = price + drift;
        let high = open.max(close) + 0.12;
        let low = open.min(close) - 0.12;
        bars.push(Bar {
            time: 1_700_000_000_000 + (i as i64) * 60_000,
            open,
            high,
            low,
            close,
            close_time: None,
            volume: 1_000.0 + i as f64,
        });
        price = close;
    }

    warm_gpu_fast_runtime(&program, &bars);

    let mut interpreter = Interpreter::new(program);

    if let Err(err) = interpreter.run(&bars) {
        warn!("Runtime warm-up execute failed: {}", err);
    }
}

fn warm_gpu_fast_runtime(program: &IrProgram, bars: &[Bar]) {
    if !pine_gpu::is_cuda_available() {
        return;
    }

    let mut data_cache = HashMap::new();
    data_cache.insert(("__warmup__".to_string(), "1m".to_string()), bars.to_vec());
    let combination_plan = pine_gpu::CudaOptimizerCombinationPlan {
        param_values: Vec::new(),
        total: GPU_FAST_WARMUP_CONFIGS,
    };
    let fast_config = pine_gpu::CudaFastOptimizeConfig {
        sort_metric: pine_gpu::CudaOptimizerSortMetric::TotalReturn,
        shortlist_size: 8,
        result_limit: 1,
        exact_candidate_limit: None,
    };

    if let Err(err) =
        pine_gpu::run_strategy_grid_optimize_fast_with_combination_plan_range_with_options(
            program,
            &data_cache,
            &combination_plan,
            0,
            GPU_FAST_WARMUP_CONFIGS,
            &fast_config,
            &pine_gpu::StrategyRunOptions::fast(),
        )
    {
        warn!("GPU fast runtime warm-up failed: {}", err);
    }
}

fn decrement_counter(counter: &AtomicUsize) {
    let mut current = counter.load(Ordering::Relaxed);
    loop {
        if current == 0 {
            break;
        }
        let next = current - 1;
        match counter.compare_exchange(current, next, Ordering::Relaxed, Ordering::Relaxed) {
            Ok(_) => break,
            Err(updated) => current = updated,
        }
    }
}

fn start_optimizer_scheduler_loop(state: AppState) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(5));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            interval.tick().await;
            process_due_optimizer_schedules(&state).await;
        }
    });
}

fn next_tick_backoff(current: Duration, err: &DataError) -> Duration {
    let base = match err {
        DataError::ApiError { status, .. } if *status == 429 => Duration::from_secs(2),
        DataError::FetchError(msg) if msg.contains("Circuit breaker") => Duration::from_secs(2),
        _ => Duration::from_millis(500),
    };
    if current.is_zero() {
        base
    } else {
        current.saturating_mul(2).min(Duration::from_secs(10))
    }
}

async fn run_market_tick_stream(
    state: AppState,
    symbol: String,
    handle: MarketTickStreamHandle,
    cache_entry: Option<MarketTickCacheEntry>,
) {
    // Get current time and ensure we start from recent time, not old cache
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    let max_age_ms = 5 * 60 * 1000; // 5 minutes
    let cached_time = cache_entry.as_ref().and_then(|entry| entry.last_tick_time);
    // If cache is stale or missing, start from 10 seconds ago to get recent ticks
    let mut last_tick_time = cached_time
        .filter(|&t| now_ms - t < max_age_ms)
        .or_else(|| Some(now_ms - 10_000)); // Start from 10 seconds ago if no valid cache
    let mut last_signature = if cached_time.filter(|&t| now_ms - t < max_age_ms).is_some() {
        cache_entry.and_then(|entry| entry.last_signature)
    } else {
        None
    };
    let mut last_cached_ticks: Vec<MarketTick> = Vec::new();
    let mut backoff = Duration::from_millis(0);
    let mut next_fetch_at: Option<Instant> = None;
    let mut interval = tokio::time::interval(Duration::from_millis(500));
    interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

    loop {
        interval.tick().await;
        if handle.subscribers.load(Ordering::Relaxed) == 0 {
            if !last_cached_ticks.is_empty() {
                state
                    .update_market_tick_cache(
                        &symbol,
                        last_tick_time,
                        last_signature,
                        last_cached_ticks,
                    )
                    .await;
            }
            state
                .remove_market_tick_stream_if_idle(&symbol, &handle)
                .await;
            break;
        }

        if let Some(next_fetch) = next_fetch_at {
            if Instant::now() < next_fetch {
                continue;
            }
        }

        let ticks = match state
            .data_provider()
            .get_market_ticks_live(&symbol, last_tick_time, None, Some(1000))
            .await
        {
            Ok(ticks) => {
                backoff = Duration::from_millis(0);
                next_fetch_at = None;
                ticks
            }
            Err(err) => {
                backoff = next_tick_backoff(backoff, &err);
                next_fetch_at = Some(Instant::now() + backoff);
                warn!("Market tick stream error for {}: {}", symbol, err);
                continue;
            }
        };

        if ticks.is_empty() {
            continue;
        }

        let mut sorted = ticks;
        sorted.sort_by_key(|tick| tick.time);

        let mut filtered = Vec::with_capacity(sorted.len());
        for tick in sorted {
            match last_tick_time {
                None => {
                    last_signature = Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                    filtered.push(tick);
                }
                Some(last_time) if tick.time > last_time => {
                    last_signature = Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                    filtered.push(tick);
                }
                Some(last_time) if tick.time < last_time => continue,
                Some(_) => {
                    let signature = format!("{}:{}:{}", tick.time, tick.price, tick.volume);
                    if Some(signature.clone()) == last_signature {
                        continue;
                    }
                    last_signature = Some(signature);
                    filtered.push(tick);
                }
            }
        }

        if filtered.is_empty() {
            continue;
        }

        last_tick_time = filtered.last().map(|tick| tick.time);

        last_cached_ticks = filtered.clone();
        if !filtered.is_empty() {
            tracing::debug!(symbol = %symbol, ticks_count = filtered.len(), "Sending ticks through broadcast");
        }
        for tick in filtered {
            let _ = handle.sender.send(tick);
        }

        state
            .update_market_tick_cache(
                &symbol,
                last_tick_time,
                last_signature.clone(),
                last_cached_ticks.clone(),
            )
            .await;
    }
}
