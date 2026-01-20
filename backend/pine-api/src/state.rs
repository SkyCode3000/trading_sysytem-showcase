//! Application state

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::{broadcast, RwLock};

use pine_ir::{IrProgram, IrValue};
use pine_runtime::data_provider::DataProvider as RuntimeDataProvider;
use pine_runtime::interpreter::{Bar, Interpreter};
use pine_runtime::syminfo::Syminfo;
use pine_runtime::RealtimeSnapshot;

use crate::config::{AppConfig, CompilerConfig as ApiCompilerConfig, RealtimeConfig};
use crate::data::DataProvider;
use crate::paper_trade::{PaperTradeConfig, PaperTradeService};
use crate::realtime_support::TickAggregator;
use crate::storage::StrategyStorage;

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
    /// Strategy storage
    strategy_storage: StrategyStorage,
    /// Paper trading service
    paper_trade: PaperTradeService,
    /// Compiler configuration (API-level)
    compiler_config: ApiCompilerConfig,
    /// Realtime configuration
    realtime_config: RealtimeConfig,
}

impl AppState {
    /// Create new app state
    pub fn new(config: &AppConfig) -> Self {
        // Create data directory if it doesn't exist
        let data_dir = std::env::current_dir().unwrap_or_default().join("data");
        std::fs::create_dir_all(&data_dir).ok();
        let db_path = data_dir.join("strategies.db");

        let storage =
            StrategyStorage::new(&db_path).expect("Failed to initialize strategy storage");

        let paper_trade_config = PaperTradeConfig {
            maker_fee_bps: config.paper_trade.maker_fee_bps,
            taker_fee_bps: config.paper_trade.taker_fee_bps,
            slippage_bps: config.paper_trade.slippage_bps,
            allow_short: config.paper_trade.allow_short,
        };

        Self {
            inner: Arc::new(AppStateInner {
                ir_cache: RwLock::new(HashMap::new()),
                realtime_sessions: RwLock::new(HashMap::new()),
                data_provider: DataProvider::new(),
                strategy_storage: storage,
                paper_trade: PaperTradeService::with_config(paper_trade_config),
                compiler_config: config.compiler.clone(),
                realtime_config: config.realtime.clone(),
            }),
        }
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

    /// Get data provider
    pub fn data_provider(&self) -> &DataProvider {
        &self.inner.data_provider
    }

    /// Get strategy storage
    pub fn strategy_storage(&self) -> &StrategyStorage {
        &self.inner.strategy_storage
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

impl Default for AppState {
    fn default() -> Self {
        Self::new(&AppConfig::default())
    }
}
