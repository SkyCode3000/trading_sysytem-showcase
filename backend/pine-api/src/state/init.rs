use super::*;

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
        let _db_path = data_dir.join("scripts.db");

        let db = Database::connect(&config.database).await?;
        let pool = db.pool().clone();
        let script_repo = ScriptRepository::new(pool.clone());
        let script_engine_status_repo = ScriptEngineStatusRepository::new(pool.clone());
        let script_source_metadata_repo = ScriptSourceMetadataRepository::new(pool.clone());
        let script_source_comment_repo = ScriptSourceCommentRepository::new(pool.clone());
        let tradingview_collector_repo = TradingViewCollectorRepository::new(pool.clone());
        let tradingview_ignored_attempt_repo =
            TradingViewIgnoredAttemptRepository::new(pool.clone());
        let optimizer_grid_preset_repo = OptimizerGridPresetRepository::new(pool.clone());
        let optimizer_schedule_repo = OptimizerScheduleRepository::new(pool.clone());
        let optimizer_repo = OptimizerRepository::new(pool.clone());
        let compiled_ir_repo = CompiledIrRepository::new(pool.clone());
        let user_repo = UserRepository::new(pool.clone());
        let authorization_repo = AuthorizationRepository::new(pool.clone());
        let user_action_log_repo = UserActionLogRepository::new(pool.clone());
        let ai_gateway_run_repo = AiGatewayRunRepository::new(pool.clone());
        let global_settings_repo = GlobalSettingsRepository::new(pool.clone());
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
            spread_bps: config.paper_trade.spread_bps,
            market_impact_bps: config.paper_trade.market_impact_bps,
            volume_participation_rate: config.paper_trade.volume_participation_rate,
            latency_ms: config.paper_trade.latency_ms,
            command_latency_ms: config.paper_trade.command_latency_ms,
            passive_queue_model: config.paper_trade.passive_queue_model,
            allow_short: config.paper_trade.allow_short,
            fee_tiers: config.paper_trade.fee_tiers.clone(),
            fee_tier_window_ms: fee_window_ms as i64,
        };

        let (optimizer_queue, optimizer_rx) = OptimizerQueue::new();
        let (telegram_control_webhook_queue, telegram_control_rx) =
            TelegramControlWebhookQueue::new();
        let (event_tx, _event_rx) = broadcast::channel(256);
        let system_monitor = SystemMonitorService::new(Some(250), Some(240));
        let observability = crate::observability::global_or_init(&config.observability);
        let notification_service = NotificationService::new(config.telegram.clone());

        if options.reconcile_optimizer_runs {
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
        }

        let state = Self {
            inner: Arc::new(AppStateInner {
                ir_cache: RwLock::new(HashMap::new()),
                compile_perf_cache: RwLock::new(HashMap::new()),
                realtime_sessions: RwLock::new(HashMap::new()),
                backtest_cancellations: BacktestCancellationRegistry::default(),
                realtime_workers: RealtimeWorkerManager::default(),
                market_tick_streams: RwLock::new(HashMap::new()),
                market_tick_cache: RwLock::new(HashMap::new()),
                data_provider,
                cache: cache.clone(),
                cache_config: config.cache.clone(),
                auth,
                passwords,
                user_repo,
                authorization_repo,
                user_action_log_repo,
                ai_gateway_run_repo,
                global_settings_repo,
                session_repo,
                db,
                script_repo,
                script_engine_status_repo,
                script_source_metadata_repo,
                script_source_comment_repo,
                tradingview_collector_repo,
                tradingview_ignored_attempt_repo,
                optimizer_grid_preset_repo,
                optimizer_schedule_repo,
                compiled_ir_repo,
                bot_manager: BotManager::default(),
                paper_trade: PaperTradeService::with_config(paper_trade_config),
                compiler_config: config.compiler.clone(),
                realtime_config: config.realtime.clone(),
                speech_config: config.speech.clone(),
                speech_transcription_semaphore: Arc::new(Semaphore::new(
                    config.speech.max_concurrent.max(1),
                )),
                telegram_config: config.telegram.clone(),
                oauth_config: config.oauth.clone(),
                optimizer_queue,
                telegram_control_webhook_queue,
                event_tx,
                notification_service,
                compile_jobs: ScriptCompileJobs::new(),
                compile_job_semaphore: Arc::new(Semaphore::new(default_compile_job_concurrency())),
                system_monitor,
                observability,
                tradingview_collector: TradingViewCollectorManager::new(),
                tradingview_collector_service: TradingViewCollectorServiceManager::new(config),
                tradingview_run: TradingViewRunManager::new(),
            }),
        };

        state.apply_observability_overrides(config).await;

        if options.start_optimizer_queue {
            state.optimizer_queue().start(state.clone(), optimizer_rx);
        } else {
            drop(optimizer_rx);
        }
        if options.start_telegram_control_queue {
            state
                .telegram_control_webhook_queue()
                .start(state.clone(), telegram_control_rx);
            if config.telegram.control_polling_enabled {
                crate::services::telegram_control::start_telegram_control_polling(state.clone());
            }
            crate::services::telegram_control_commands::warm_chart_theme_preview_cache(
                state.clone(),
            );
        } else {
            drop(telegram_control_rx);
        }
        if options.start_optimizer_scheduler {
            start_optimizer_scheduler_loop(state.clone());
        }
        if options.start_autopilot_dry_run {
            start_autopilot_dry_run_loop(state.clone());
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
}

fn default_compile_job_concurrency() -> usize {
    std::env::var("PINE_COMPILE_JOB_CONCURRENCY")
        .ok()
        .and_then(|value| value.parse::<usize>().ok())
        .filter(|value| *value > 0)
        .unwrap_or_else(|| {
            std::thread::available_parallelism()
                .map(|value| value.get() / 2)
                .unwrap_or(4)
                .clamp(2, 6)
        })
}
