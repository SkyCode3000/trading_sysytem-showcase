use super::*;

impl AppState {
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

    /// Role, permission, and effective access repository
    pub fn authorization_repo(&self) -> &AuthorizationRepository {
        &self.inner.authorization_repo
    }

    /// User action event ledger for security audit and analytics
    pub fn user_action_log_repo(&self) -> &UserActionLogRepository {
        &self.inner.user_action_log_repo
    }

    /// Persistent AI gateway audit ledger
    pub fn ai_gateway_run_repo(&self) -> &AiGatewayRunRepository {
        &self.inner.ai_gateway_run_repo
    }

    /// Persistent global setting overrides
    pub fn global_settings_repo(&self) -> &GlobalSettingsRepository {
        &self.inner.global_settings_repo
    }

    /// Session repository
    pub fn session_repo(&self) -> &SessionRepository {
        &self.inner.session_repo
    }

    /// Get strategy repository
    pub fn script_repo(&self) -> &ScriptRepository {
        &self.inner.script_repo
    }

    /// Get imported strategy source metadata repository
    pub fn script_source_metadata_repo(&self) -> &ScriptSourceMetadataRepository {
        &self.inner.script_source_metadata_repo
    }

    /// Get generic strategy engine status repository
    pub fn script_engine_status_repo(&self) -> &ScriptEngineStatusRepository {
        &self.inner.script_engine_status_repo
    }

    /// Get imported strategy source comment repository
    pub fn script_source_comment_repo(&self) -> &ScriptSourceCommentRepository {
        &self.inner.script_source_comment_repo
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

    /// Shared speech transcription configuration
    pub fn speech_config(&self) -> &SpeechTranscriptionConfig {
        &self.inner.speech_config
    }

    /// Shared speech transcription concurrency guard
    pub(crate) fn speech_transcription_semaphore(&self) -> Arc<Semaphore> {
        self.inner.speech_transcription_semaphore.clone()
    }

    /// Telegram integration configuration
    pub fn telegram_config(&self) -> &TelegramConfig {
        &self.inner.telegram_config
    }

    /// Isolated realtime worker manager
    pub(crate) fn realtime_workers(&self) -> &RealtimeWorkerManager {
        &self.inner.realtime_workers
    }

    /// User-scoped interactive backtest cancellation registry.
    pub(crate) fn backtest_cancellations(&self) -> &BacktestCancellationRegistry {
        &self.inner.backtest_cancellations
    }

    /// OAuth configuration
    pub fn oauth_config(&self) -> &OAuthConfig {
        &self.inner.oauth_config
    }

    /// Optimizer queue
    pub fn optimizer_queue(&self) -> &OptimizerQueue {
        &self.inner.optimizer_queue
    }

    /// Background Telegram Control webhook processor
    pub fn telegram_control_webhook_queue(&self) -> &TelegramControlWebhookQueue {
        &self.inner.telegram_control_webhook_queue
    }

    /// App events broadcaster
    pub fn events(&self) -> broadcast::Sender<AppEvent> {
        self.inner.event_tx.clone()
    }

    /// Notification service
    pub fn notification_service(&self) -> &NotificationService {
        &self.inner.notification_service
    }

    /// Script compile jobs
    pub fn compile_jobs(&self) -> &ScriptCompileJobs {
        &self.inner.compile_jobs
    }

    pub(crate) fn compile_job_semaphore(&self) -> Arc<Semaphore> {
        self.inner.compile_job_semaphore.clone()
    }

    /// Shared live system monitor service
    pub fn system_monitor(&self) -> &SystemMonitorService {
        &self.inner.system_monitor
    }

    /// Live server logs and SQL query history service
    pub fn observability(&self) -> &ObservabilityService {
        &self.inner.observability
    }

    pub async fn apply_observability_overrides(&self, config: &AppConfig) {
        let mut server_log_limit = config.observability.server_log_history_limit;
        let mut sql_query_limit = config.observability.sql_query_history_limit;
        let mut telegram_bot_token_override = None;
        if let Ok(records) = self.global_settings_repo().list().await {
            for record in records {
                match record.key.as_str() {
                    "observability.server_log_history_limit" => {
                        server_log_limit =
                            read_limit_value(&record.value).unwrap_or(server_log_limit);
                    }
                    "observability.sql_query_history_limit" => {
                        sql_query_limit =
                            read_limit_value(&record.value).unwrap_or(sql_query_limit);
                    }
                    "telegram.bot_token" => {
                        telegram_bot_token_override = read_string_value(&record.value);
                    }
                    _ => {}
                }
            }
        }
        self.observability().set_server_log_limit(server_log_limit);
        self.observability().set_sql_query_limit(sql_query_limit);
        self.notification_service()
            .set_telegram_default_bot_token_override(telegram_bot_token_override);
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

fn read_limit_value(value: &serde_json::Value) -> Option<usize> {
    let value = value
        .as_u64()
        .or_else(|| value.as_i64()?.try_into().ok())
        .or_else(|| value.as_str()?.trim().parse::<u64>().ok())?;
    usize::try_from(value)
        .ok()
        .map(crate::config::clamp_observability_history_limit)
}

fn read_string_value(value: &serde_json::Value) -> Option<String> {
    value
        .as_str()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}
