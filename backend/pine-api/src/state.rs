//! Application state

use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::{broadcast, RwLock};
use tracing::warn;

use pine_ir::{IrProgram, IrValue};
use pine_runtime::data_provider::DataProvider as RuntimeDataProvider;
use pine_runtime::interpreter::{Bar, Interpreter};
use pine_runtime::syminfo::Syminfo;
use pine_runtime::RealtimeSnapshot;

use crate::cache::CacheStore;
use crate::config::{AppConfig, CompilerConfig as ApiCompilerConfig, OAuthConfig, RealtimeConfig};
use crate::data::DataProvider;
use crate::auth::AuthService;
use crate::bot_manager::BotManager;
use crate::db::Database;
use crate::passwords::PasswordService;
use crate::paper_trade::{PaperTradeConfig, PaperTradeService};
use crate::repositories::strategy_repo::StrategyRepository;
use crate::repositories::user_repo::UserRepository;
use crate::repositories::session_repo::SessionRepository;
use crate::realtime_support::TickAggregator;

/// Active realtime session state
pub struct RealtimeSession {
    pub interpreter: Interpreter,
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
}

#[derive(Debug, Clone, Copy, Default)]
pub struct ExecutionModelState {
    pub slippage_bps: Option<f64>,
    pub fee_bps: Option<f64>,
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

    pub fn allow(&mut self, now: Instant, limit: u32) -> bool {
        if limit == 0 {
            return true;
        }
        if now.duration_since(self.window_start).as_secs() >= 1 {
            self.window_start = now;
            self.count = 0;
        }
        self.count = self.count.saturating_add(1);
        self.count <= limit
    }
}

/// Shared application state
#[derive(Clone)]
pub struct AppState {
    inner: Arc<AppStateInner>,
}

struct AppStateInner {
    /// Compiled IR cache (ir_id -> program)
    ir_cache: RwLock<HashMap<String, IrProgram>>,
    /// Active realtime sessions (session_id -> state)
    realtime_sessions: RwLock<HashMap<String, RealtimeSession>>,
    /// Data provider for real market data
    data_provider: DataProvider,
    /// Cache store
    cache: Arc<CacheStore>,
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
}

impl AppState {
    /// Create new app state
    pub async fn new(config: &AppConfig) -> anyhow::Result<Self> {
        // Create data directory if it doesn't exist
        let data_dir = std::env::current_dir().unwrap_or_default().join("data");
        std::fs::create_dir_all(&data_dir).ok();
        let _db_path = data_dir.join("strategies.db");

        let db = Database::connect(&config.database).await?;
        let pool = db.pool().clone();
        let strategy_repo = StrategyRepository::new(pool.clone());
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

        let state = Self {
            inner: Arc::new(AppStateInner {
                ir_cache: RwLock::new(HashMap::new()),
                realtime_sessions: RwLock::new(HashMap::new()),
                data_provider,
                cache: cache.clone(),
                auth,
                passwords,
                user_repo,
                session_repo,
                db,
                strategy_repo,
                bot_manager: BotManager::default(),
                paper_trade: PaperTradeService::with_config(paper_trade_config),
                compiler_config: config.compiler.clone(),
                realtime_config: config.realtime.clone(),
                oauth_config: config.oauth.clone(),
            }),
        };

        if config.cache.cleanup_interval_secs > 0 {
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

        if config.cache.exchange_info_ttl_secs > 0 {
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

        if partition_config.maintenance_interval_secs > 0 {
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

        Ok(state)
    }

    /// Store compiled IR
    pub async fn store_ir(&self, ir_id: String, program: IrProgram) {
        let mut cache = self.inner.ir_cache.write().await;
        cache.insert(ir_id, program);
    }

    /// Get compiled IR
    pub async fn get_ir(&self, ir_id: &str) -> Option<IrProgram> {
        let cache = self.inner.ir_cache.read().await;
        cache.get(ir_id).cloned()
    }

    /// Insert realtime session
    pub async fn insert_realtime_session(&self, id: String, session: RealtimeSession) {
        let mut sessions = self.inner.realtime_sessions.write().await;
        sessions.insert(id, session);
    }

    /// Remove realtime session
    pub async fn remove_realtime_session(&self, id: &str) -> Option<RealtimeSession> {
        let mut sessions = self.inner.realtime_sessions.write().await;
        sessions.remove(id)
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

    /// Get data provider
    pub fn data_provider(&self) -> &DataProvider {
        &self.inner.data_provider
    }

    /// Cache store
    pub fn cache(&self) -> &CacheStore {
        &self.inner.cache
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

    /// Bot manager
    pub fn bot_manager(&self) -> &BotManager {
        &self.inner.bot_manager
    }

    /// Get paper trading service
    pub fn paper_trade(&self) -> &PaperTradeService {
        &self.inner.paper_trade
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

    /// Cleanup expired realtime sessions
    pub async fn cleanup_realtime_sessions(&self) {
        let Some(ttl) = self.inner.realtime_config.session_ttl_secs else {
            return;
        };
        let now = Instant::now();
        let mut sessions = self.inner.realtime_sessions.write().await;
        sessions.retain(|_, session| now.duration_since(session.last_activity).as_secs() <= ttl);
    }

    /// Check if state is ready (for readiness probe)
    pub async fn is_ready(&self) -> bool {
        // Try to acquire read lock on cache
        let _cache = self.inner.ir_cache.read().await;
        true
    }
}
