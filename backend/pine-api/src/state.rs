//! Application state

use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;

use pine_ir::IrProgram;

use crate::config::{AppConfig, CompilerConfig as ApiCompilerConfig};
use crate::data::DataProvider;
use crate::storage::StrategyStorage;

/// Shared application state
#[derive(Clone)]
pub struct AppState {
    inner: Arc<AppStateInner>,
}

struct AppStateInner {
    /// Compiled IR cache (ir_id -> program)
    ir_cache: RwLock<HashMap<String, IrProgram>>,
    /// Data provider for real market data
    data_provider: DataProvider,
    /// Strategy storage
    strategy_storage: StrategyStorage,
    /// Compiler configuration (API-level)
    compiler_config: ApiCompilerConfig,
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

        Self {
            inner: Arc::new(AppStateInner {
                ir_cache: RwLock::new(HashMap::new()),
                data_provider: DataProvider::new(),
                strategy_storage: storage,
                compiler_config: config.compiler.clone(),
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

    /// Get data provider
    pub fn data_provider(&self) -> &DataProvider {
        &self.inner.data_provider
    }

    /// Get strategy storage
    pub fn strategy_storage(&self) -> &StrategyStorage {
        &self.inner.strategy_storage
    }

    /// Get compiler configuration
    pub fn compiler_config(&self) -> &ApiCompilerConfig {
        &self.inner.compiler_config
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
