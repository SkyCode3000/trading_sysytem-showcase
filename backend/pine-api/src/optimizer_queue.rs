use std::collections::HashMap;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};

use chrono::Utc;
use tokio::sync::{mpsc, Mutex};
use tokio::time::{Duration, Instant};
use uuid::Uuid;

use crate::events::{AppEvent, AppEventPayload};
use crate::handlers::{
    grid_optimize_checkpoint_from_value, run_grid_optimize_with_hooks, GridOptimizeApiRequest,
    GridOptimizeCheckpoint, GridOptimizeHooks, GridOptimizeResumeState, ProgressUpdate,
};
use crate::repositories::optimizer_repo::OptimizerRepository;
use crate::state::AppState;

const QUEUE_CHANNEL_CAPACITY: usize = 64;
const PROGRESS_CHANNEL_CAPACITY: usize = 64;
const PROGRESS_EVENT_EMIT_INTERVAL: Duration = Duration::from_millis(125);
const PROGRESS_PERSIST_INTERVAL: Duration = Duration::from_millis(750);

fn estimate_eta_ms(processed: i64, total: i64, started_at: &chrono::DateTime<Utc>) -> Option<i64> {
    if processed <= 0 || total <= processed {
        return None;
    }
    let elapsed_ms = (Utc::now() - *started_at).num_milliseconds().max(1);
    let remaining = total - processed;
    Some(((elapsed_ms as f64) * (remaining as f64) / (processed as f64)).round() as i64)
}

async fn persist_progress(
    repo: &OptimizerRepository,
    run_id: Uuid,
    update: &ProgressUpdate,
) {
    if update.total == 0 {
        return;
    }
    let processed = update.processed as i64;
    let total = update.total as i64;
    let _ = repo.update_progress(run_id, processed, Some(total)).await;
    if let Some(partial_results) = update.partial_results.as_ref() {
        let checkpoint =
            GridOptimizeCheckpoint::new(update.processed, update.total, partial_results.clone());
        if let Ok(checkpoint_json) = serde_json::to_value(&checkpoint) {
            let _ = repo
                .update_checkpoint(run_id, &checkpoint_json, processed, Some(total))
                .await;
        }
    }
}

fn emit_progress(
    state: &AppState,
    run_id: Uuid,
    user_id: Uuid,
    trigger_source: &str,
    schedule_id: Option<Uuid>,
    started_at: &chrono::DateTime<Utc>,
    update: &ProgressUpdate,
) {
    let processed = update.processed as i64;
    let total = update.total as i64;
    let progress = if total > 0 {
        Some(processed as f64 / total as f64)
    } else {
        None
    };
    let partial_results = update
        .partial_results
        .clone()
        .map(|r| serde_json::to_value(r).unwrap_or(serde_json::Value::Null));
    let eta_ms = estimate_eta_ms(processed, total, started_at);
    state.emit_event(AppEvent::new(
        user_id,
        AppEventPayload::OptimizerUpdate {
            run_id: run_id.to_string(),
            trigger_source: Some(trigger_source.to_string()),
            schedule_id: schedule_id.map(|value| value.to_string()),
            status: "running".to_string(),
            stage: update.stage.clone(),
            stage_progress: update.stage_progress,
            stage_current: update.stage_current.map(|value| value as i64),
            stage_total: update.stage_total.map(|value| value as i64),
            message: update.message.clone(),
            processed_configs: Some(processed),
            total_configs: Some(total),
            progress,
            queue_position: None,
            eta_ms,
            execution_time_ms: None,
            queued_at: None,
            started_at: None,
            finished_at: None,
            error: None,
            partial_results: partial_results.filter(|v| !v.is_null()),
        },
    ));
}

pub(crate) struct OptimizerJob {
    run_id: Uuid,
    user_id: Uuid,
    request: GridOptimizeApiRequest,
}

#[derive(Clone)]
pub struct OptimizerQueue {
    sender: mpsc::Sender<OptimizerJob>,
    cancel_flags: Arc<Mutex<HashMap<Uuid, Arc<AtomicBool>>>>,
    pending_order: Arc<Mutex<Vec<Uuid>>>,
    active_run: Arc<Mutex<Option<Uuid>>>,
}

impl OptimizerQueue {
    pub fn new() -> (Self, mpsc::Receiver<OptimizerJob>) {
        let (sender, receiver) = mpsc::channel(QUEUE_CHANNEL_CAPACITY);
        let queue = Self {
            sender,
            cancel_flags: Arc::new(Mutex::new(HashMap::new())),
            pending_order: Arc::new(Mutex::new(Vec::new())),
            active_run: Arc::new(Mutex::new(None)),
        };
        (queue, receiver)
    }

    pub async fn enqueue(
        &self,
        run_id: Uuid,
        user_id: Uuid,
        request: GridOptimizeApiRequest,
    ) -> Result<(), mpsc::error::SendError<OptimizerJob>> {
        let cancel_flag = Arc::new(AtomicBool::new(false));
        {
            let mut map = self.cancel_flags.lock().await;
            map.insert(run_id, cancel_flag);
        }
        {
            let mut pending = self.pending_order.lock().await;
            pending.push(run_id);
        }
        if let Err(err) = self
            .sender
            .send(OptimizerJob {
                run_id,
                user_id,
                request,
            })
            .await
        {
            let mut pending = self.pending_order.lock().await;
            pending.retain(|value| *value != run_id);
            return Err(err);
        }

        Ok(())
    }

    pub async fn cancel(&self, run_id: Uuid) {
        let map = self.cancel_flags.lock().await;
        if let Some(flag) = map.get(&run_id) {
            flag.store(true, Ordering::Relaxed);
        }
        drop(map);
        let mut pending = self.pending_order.lock().await;
        pending.retain(|value| *value != run_id);
    }

    pub async fn queue_position(&self, run_id: Uuid) -> Option<usize> {
        let pending = self.pending_order.lock().await;
        pending
            .iter()
            .position(|value| *value == run_id)
            .map(|index| index + 1)
    }

    pub async fn active_run_id(&self) -> Option<Uuid> {
        *self.active_run.lock().await
    }

    pub async fn forget(&self, run_id: Uuid) {
        {
            let mut pending = self.pending_order.lock().await;
            pending.retain(|value| *value != run_id);
        }
        {
            let mut map = self.cancel_flags.lock().await;
            map.remove(&run_id);
        }
        {
            let mut active = self.active_run.lock().await;
            if active.as_ref() == Some(&run_id) {
                *active = None;
            }
        }
    }

    pub fn start(&self, state: AppState, mut receiver: mpsc::Receiver<OptimizerJob>) {
        let queue = self.clone();
        tokio::spawn(async move {
            let repo = OptimizerRepository::new(state.db().pool().clone());
            while let Some(job) = receiver.recv().await {
                {
                    let mut pending = queue.pending_order.lock().await;
                    pending.retain(|value| *value != job.run_id);
                }
                {
                    let mut active = queue.active_run.lock().await;
                    *active = Some(job.run_id);
                }
                let cancel_flag = {
                    let map = queue.cancel_flags.lock().await;
                    map.get(&job.run_id).cloned()
                };
                let cancel_flag = cancel_flag.unwrap_or_else(|| Arc::new(AtomicBool::new(false)));
                let existing_run = repo.get_run(job.user_id, job.run_id).await.ok().flatten();
                if existing_run.is_none() {
                    queue.forget(job.run_id).await;
                    continue;
                }
                let trigger_source = existing_run
                    .as_ref()
                    .map(|run| run.trigger_source.clone())
                    .unwrap_or_else(|| "manual".to_string());
                let schedule_id = existing_run.as_ref().and_then(|run| run.schedule_id);
                let resume = load_resume_state(&repo, job.user_id, job.run_id, None).await;
                if cancel_flag.load(Ordering::Relaxed) {
                    let _ = repo
                        .update_status(job.run_id, "canceled", None, Some(Utc::now()), None)
                        .await;
                    state.emit_event(AppEvent::new(
                        job.user_id,
                        AppEventPayload::OptimizerUpdate {
                            run_id: job.run_id.to_string(),
                            trigger_source: Some(trigger_source.clone()),
                            schedule_id: schedule_id.map(|value| value.to_string()),
                            status: "canceled".to_string(),
                            stage: None,
                            stage_progress: None,
                            stage_current: None,
                            stage_total: None,
                            message: None,
                            processed_configs: None,
                            total_configs: None,
                            progress: None,
                            queue_position: None,
                            eta_ms: None,
                            execution_time_ms: None,
                            queued_at: None,
                            started_at: None,
                            finished_at: Some(Utc::now().timestamp_millis()),
                            error: None,
                            partial_results: None,
                        },
                    ));
                    queue.forget(job.run_id).await;
                    continue;
                }

                let started_at = Utc::now();
                let avg_completed_ms = repo
                    .average_completed_execution_ms(job.user_id, 20)
                    .await
                    .ok()
                    .flatten();
                let _ = repo
                    .update_status(job.run_id, "running", Some(started_at), None, None)
                    .await;
                state.emit_event(AppEvent::new(
                    job.user_id,
                    AppEventPayload::OptimizerUpdate {
                        run_id: job.run_id.to_string(),
                        trigger_source: Some(trigger_source.clone()),
                        schedule_id: schedule_id.map(|value| value.to_string()),
                        status: "running".to_string(),
                        stage: Some(
                            if resume.is_some() {
                                "resuming".to_string()
                            } else {
                                "compiling_strategy".to_string()
                            }
                        ),
                        stage_progress: None,
                        stage_current: None,
                        stage_total: None,
                        message: Some(
                            if resume.is_some() {
                                "Restoring checkpointed optimizer run".to_string()
                            } else {
                                "Preparing strategy and optimizer pipeline".to_string()
                            }
                        ),
                        processed_configs: Some(
                            resume
                                .as_ref()
                                .map(|value| value.processed as i64)
                                .unwrap_or(0),
                        ),
                        total_configs: None,
                        progress: existing_run
                            .as_ref()
                            .and_then(|record| record.progress)
                            .or(Some(0.0)),
                        queue_position: None,
                        eta_ms: avg_completed_ms,
                        execution_time_ms: None,
                        queued_at: None,
                        started_at: Some(started_at.timestamp_millis()),
                        finished_at: None,
                        error: None,
                        partial_results: resume
                            .as_ref()
                            .and_then(|value| {
                                (!value.partial_results.is_empty())
                                    .then(|| serde_json::to_value(&value.partial_results).ok())
                            })
                            .flatten(),
                    },
                ));

                let (progress_tx, mut progress_rx) =
                    mpsc::channel::<ProgressUpdate>(PROGRESS_CHANNEL_CAPACITY);
                let state_clone = state.clone();
                let repo_clone = OptimizerRepository::new(state.db().pool().clone());
                let user_id = job.user_id;
                let run_id = job.run_id;
                let progress_trigger_source = trigger_source.clone();
                let progress_schedule_id = schedule_id;

                let progress_task = tokio::spawn(async move {
                    let mut pending: Option<ProgressUpdate> = None;
                    let mut last_event_emit_at = Instant::now() - PROGRESS_EVENT_EMIT_INTERVAL;
                    let mut last_persist_at = Instant::now() - PROGRESS_PERSIST_INTERVAL;
                    while let Some(update) = progress_rx.recv().await {
                        let is_terminal = update.total > 0 && update.processed >= update.total;
                        pending = Some(update);
                        let should_emit_event =
                            is_terminal || last_event_emit_at.elapsed() >= PROGRESS_EVENT_EMIT_INTERVAL;
                        let should_persist =
                            is_terminal || last_persist_at.elapsed() >= PROGRESS_PERSIST_INTERVAL;
                        if should_emit_event || should_persist {
                            if let Some(latest) = pending.as_ref() {
                                if should_emit_event {
                                    emit_progress(
                                        &state_clone,
                                        run_id,
                                        user_id,
                                        &progress_trigger_source,
                                        progress_schedule_id,
                                        &started_at,
                                        latest,
                                    );
                                    last_event_emit_at = Instant::now();
                                }
                                if should_persist {
                                    persist_progress(&repo_clone, run_id, latest).await;
                                    last_persist_at = Instant::now();
                                }
                                if is_terminal {
                                    pending = None;
                                }
                            }
                        }
                    }
                    if let Some(latest) = pending.take() {
                        emit_progress(
                            &state_clone,
                            run_id,
                            user_id,
                            &progress_trigger_source,
                            progress_schedule_id,
                            &started_at,
                            &latest,
                        );
                        persist_progress(&repo_clone, run_id, &latest).await;
                    }
                });

                let hooks = GridOptimizeHooks {
                    progress_tx: Some(progress_tx),
                    cancel_flag: Some(cancel_flag.clone()),
                    resume,
                };

                let result = run_grid_optimize_with_hooks(&state, &job.request, Some(hooks)).await;

                let _ = progress_task.await;

                let finished_at = Utc::now();
                if cancel_flag.load(Ordering::Relaxed) {
                    let _ = repo
                        .update_status(job.run_id, "canceled", None, Some(finished_at), None)
                        .await;
                    state.emit_event(AppEvent::new(
                        job.user_id,
                        AppEventPayload::OptimizerUpdate {
                            run_id: job.run_id.to_string(),
                            trigger_source: Some(trigger_source.clone()),
                            schedule_id: schedule_id.map(|value| value.to_string()),
                            status: "canceled".to_string(),
                            stage: None,
                            stage_progress: None,
                            stage_current: None,
                            stage_total: None,
                            message: None,
                            processed_configs: None,
                            total_configs: None,
                            progress: None,
                            queue_position: None,
                            eta_ms: None,
                            execution_time_ms: None,
                            queued_at: None,
                            started_at: None,
                            finished_at: Some(finished_at.timestamp_millis()),
                            error: None,
                            partial_results: None,
                        },
                    ));
                } else {
                    match result {
                        Ok(response) => {
                            let result_json = serde_json::to_value(&response)
                                .unwrap_or_else(|_| serde_json::json!({}));
                            let _ = repo
                                .complete_run(
                                    job.run_id,
                                    &result_json,
                                    response.total_configs as i64,
                                    response.execution_time_ms as i64,
                                )
                                .await;
                            state.emit_event(AppEvent::new(
                                job.user_id,
                                AppEventPayload::OptimizerUpdate {
                                    run_id: job.run_id.to_string(),
                                    trigger_source: Some(trigger_source.clone()),
                                    schedule_id: schedule_id.map(|value| value.to_string()),
                                    status: "completed".to_string(),
                                    stage: None,
                                    stage_progress: None,
                                    stage_current: None,
                                    stage_total: None,
                                    message: None,
                                    processed_configs: Some(response.total_configs as i64),
                                    total_configs: Some(response.total_configs as i64),
                                    progress: Some(1.0),
                                    queue_position: None,
                                    eta_ms: None,
                                    execution_time_ms: Some(response.execution_time_ms as i64),
                                    queued_at: None,
                                    started_at: None,
                                    finished_at: Some(finished_at.timestamp_millis()),
                                    error: None,
                                    partial_results: Some(
                                        serde_json::to_value(&response.results)
                                            .unwrap_or(serde_json::Value::Null),
                                    )
                                    .filter(|value| !value.is_null()),
                                },
                            ));
                        }
                        Err((status, error)) => {
                            let message = error.0.message.clone();
                            let _ = repo
                                .update_status(
                                    job.run_id,
                                    "failed",
                                    None,
                                    Some(finished_at),
                                    Some(&message),
                                )
                                .await;
                            state.emit_event(AppEvent::new(
                                job.user_id,
                                AppEventPayload::OptimizerUpdate {
                                    run_id: job.run_id.to_string(),
                                    trigger_source: Some(trigger_source.clone()),
                                    schedule_id: schedule_id.map(|value| value.to_string()),
                                    status: "failed".to_string(),
                                    stage: None,
                                    stage_progress: None,
                                    stage_current: None,
                                    stage_total: None,
                                    message: None,
                                    processed_configs: None,
                                    total_configs: None,
                                    progress: None,
                                    queue_position: None,
                                    eta_ms: None,
                                    execution_time_ms: None,
                                    queued_at: None,
                                    started_at: None,
                                    finished_at: Some(finished_at.timestamp_millis()),
                                    error: Some(format!("{}: {}", status, message)),
                                    partial_results: None,
                                },
                            ));
                        }
                    }
                }
                queue.forget(job.run_id).await;
            }
        });
    }
}

async fn load_resume_state(
    repo: &OptimizerRepository,
    user_id: Uuid,
    run_id: Uuid,
    total_configs: Option<usize>,
) -> Option<GridOptimizeResumeState> {
    let run = repo.get_run(user_id, run_id).await.ok().flatten()?;
    let checkpoint = run
        .result
        .as_ref()
        .and_then(grid_optimize_checkpoint_from_value)?;
    let resume = checkpoint.into_resume_state();
    total_configs
        .map(|expected| resume.total == expected)
        .unwrap_or(true)
        .then_some(resume)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::{AppConfig, DatabaseConfig};
    use crate::db::Database;
    use crate::handlers::GridResultApi;
    use crate::repositories::{optimizer_repo::OptimizerRunRecord, user_repo::UserRepository};
    use sqlx::Executor;
    use tokio::time::{sleep, Duration, Instant};

    async fn connect_test_database() -> Option<Database> {
        let config = DatabaseConfig::from_env();
        match Database::connect(&config).await {
            Ok(db) => Some(db),
            Err(error) => {
                eprintln!("Skipping DB-backed optimizer test: {error}");
                None
            }
        }
    }

    async fn create_test_user(database: &Database, label: &str) -> Uuid {
        let repo = UserRepository::new(database.pool().clone());
        let suffix = Uuid::new_v4();
        let email = format!("cuda-optimizer-{label}-{suffix}@example.test");
        let user = repo
            .create_user(&email, "test-password-hash", Some("CUDA Optimizer Test"))
            .await
            .expect("test user should be created");
        user.id
    }

    async fn seed_test_ohlcv(
        database: &Database,
        symbol: &str,
        timeframe: &str,
        rows: &[(i64, f64, f64, f64, f64, f64)],
    ) {
        let symbol = crate::data::normalize_binance_symbol(symbol);
        let mut tx = database
            .pool()
            .begin()
            .await
            .expect("transaction should start");
        tx.execute(
            sqlx::query("DELETE FROM ohlcv WHERE symbol = $1 AND timeframe = $2")
                .bind(&symbol)
                .bind(timeframe),
        )
        .await
        .expect("test OHLCV rows should be cleared");
        for (time, open, high, low, close, volume) in rows {
            tx.execute(
                sqlx::query(
                    r#"
                    INSERT INTO ohlcv (symbol, timeframe, time, open, high, low, close, volume)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                    ON CONFLICT DO NOTHING
                    "#,
                )
                .bind(&symbol)
                .bind(timeframe)
                .bind(*time)
                .bind(*open)
                .bind(*high)
                .bind(*low)
                .bind(*close)
                .bind(*volume),
            )
            .await
            .expect("test OHLCV row should insert");
        }
        tx.commit().await.expect("transaction should commit");
    }

    async fn poll_run_status(
        repo: &OptimizerRepository,
        user_id: Uuid,
        run_id: Uuid,
        timeout: Duration,
    ) -> OptimizerRunRecord {
        let deadline = Instant::now() + timeout;
        loop {
            let run = repo
                .get_run(user_id, run_id)
                .await
                .expect("optimizer run should load")
                .expect("optimizer run should exist");
            match run.status.as_str() {
                "completed" | "failed" | "canceled" => return run,
                _ => {
                    assert!(
                        Instant::now() < deadline,
                        "optimizer run did not finish before timeout"
                    );
                    sleep(Duration::from_millis(50)).await;
                }
            }
        }
    }

    #[tokio::test]
    async fn test_load_resume_state_from_database_checkpoint() {
        let Some(database) = connect_test_database().await else {
            return;
        };
        let repo = OptimizerRepository::new(database.pool().clone());
        let user_id = create_test_user(&database, "resume").await;
        let request = serde_json::json!({
            "code": "strategy('queue-test')",
            "symbols": ["BTCUSD"],
            "timeframes": ["1h"],
            "top_k": 10,
            "sort_by": "return",
            "execution_mode": "gpu_full_parity",
        });
        let record = repo
            .create_run(
                user_id,
                Some("queue checkpoint test"),
                "manual",
                None,
                &request,
                Some(128),
            )
            .await
            .expect("optimizer run should be created");
        let checkpoint = GridOptimizeCheckpoint::new(
            64,
            128,
            vec![GridResultApi {
                symbol: "BTCUSD".to_string(),
                timeframe: "1h".to_string(),
                inputs: serde_json::json!({"fast": 5}),
                net_profit: 120.0,
                total_return_pct: 12.0,
                num_trades: 4,
                win_rate: 0.75,
                max_drawdown_pct: 5.0,
                sharpe_ratio: 1.6,
                profit_factor: 1.8,
            }],
        );
        let checkpoint_json =
            serde_json::to_value(&checkpoint).expect("checkpoint should serialize");
        repo.update_checkpoint(record.id, &checkpoint_json, 64, Some(128))
            .await
            .expect("checkpoint should persist");

        let resume = load_resume_state(&repo, user_id, record.id, Some(128))
            .await
            .expect("resume state should load from DB");
        assert_eq!(resume.processed, 64);
        assert_eq!(resume.total, 128);
        assert_eq!(resume.partial_results.len(), 1);
        assert_eq!(resume.partial_results[0].symbol, "BTCUSD");
    }

    #[tokio::test]
    async fn test_load_resume_state_rejects_mismatched_total() {
        let Some(database) = connect_test_database().await else {
            return;
        };
        let repo = OptimizerRepository::new(database.pool().clone());
        let user_id = create_test_user(&database, "mismatch").await;
        let request = serde_json::json!({
            "code": "strategy('queue-test-mismatch')",
            "symbols": ["ETHUSD"],
            "timeframes": ["4h"],
            "top_k": 10,
            "sort_by": "return",
            "execution_mode": "gpu_full_parity",
        });
        let record = repo
            .create_run(
                user_id,
                Some("queue mismatch test"),
                "manual",
                None,
                &request,
                Some(64),
            )
            .await
            .expect("optimizer run should be created");
        let checkpoint = GridOptimizeCheckpoint::new(32, 64, Vec::new());
        let checkpoint_json =
            serde_json::to_value(&checkpoint).expect("checkpoint should serialize");
        repo.update_checkpoint(record.id, &checkpoint_json, 32, Some(64))
            .await
            .expect("checkpoint should persist");

        let resume = load_resume_state(&repo, user_id, record.id, Some(128)).await;
        assert!(resume.is_none());
    }

    #[tokio::test]
    async fn test_optimizer_queue_completes_db_backed_run_end_to_end() {
        let Some(database) = connect_test_database().await else {
            return;
        };

        let mut config = AppConfig::default();
        config.database = DatabaseConfig::from_env();
        config.cache.cleanup_interval_secs = 0;
        config.cache.exchange_info_ttl_secs = 0;
        config.cache.ohlcv_ttl_secs = 0;
        config.cache.ticks_ttl_secs = 0;
        config.partition.maintenance_interval_secs = 0;

        let state = AppState::new(&config)
            .await
            .expect("app state should initialize for optimizer queue test");
        let user_id = create_test_user(&database, "queue-e2e").await;
        let repo = OptimizerRepository::new(database.pool().clone());

        let symbol = format!("QUEUEBTC{}", Uuid::new_v4().simple());
        let timeframe = "1h";
        seed_test_ohlcv(
            &database,
            &symbol,
            timeframe,
            &[
                (1_700_000_000_000, 10.0, 10.0, 10.0, 10.0, 1.0),
                (1_700_003_600_000, 11.0, 11.0, 11.0, 11.0, 1.0),
                (1_700_007_200_000, 12.0, 12.0, 12.0, 12.0, 1.0),
                (1_700_010_800_000, 9.0, 9.0, 9.0, 9.0, 1.0),
            ],
        )
        .await;

        let visible_rows: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM ohlcv WHERE symbol = $1 AND timeframe = $2 AND time >= $3 AND time <= $4",
        )
        .bind(crate::data::normalize_binance_symbol(&symbol))
        .bind(timeframe)
        .bind(1_700_000_000_000i64)
        .bind(1_700_010_800_000i64)
        .fetch_one(state.db().pool())
        .await
        .expect("seeded OHLCV rows should be visible through AppState DB pool");
        assert_eq!(visible_rows, 4);

        let fetched = state
            .data_provider()
            .get_ohlcv(
                &symbol,
                timeframe,
                Some(1_700_000_000_000),
                Some(1_700_010_800_000),
                Some(1000),
            )
            .await
            .expect("seeded OHLCV should be visible through AppState data provider");
        assert_eq!(fetched.len(), 4);

        let request: GridOptimizeApiRequest = serde_json::from_value(serde_json::json!({
            "code": r#"
                strategy("queue-e2e")
                fast = input.int(1, "Fast", minval = 1, maxval = 2, step = 1)
                if bar_index == 0
                    strategy.entry("L", strategy.long)
                if bar_index == fast
                    strategy.close("L")
            "#,
            "symbols": [symbol.clone()],
            "timeframes": [timeframe],
            "range": {
                "from": 1_700_000_000_000i64,
                "to": 1_700_010_800_000i64
            },
            "param_overrides": {},
            "top_k": 5,
            "sort_by": "return",
            "execution_mode": "cpu"
        }))
        .expect("optimizer request should deserialize");
        let request_json = serde_json::to_value(&request).expect("request should serialize");
        let record = repo
            .create_run(
                user_id,
                Some("queue e2e"),
                "manual",
                None,
                &request_json,
                None,
            )
            .await
            .expect("optimizer run should be created");

        state
            .optimizer_queue()
            .enqueue(record.id, user_id, request)
            .await
            .expect("optimizer job should enqueue");

        let run = poll_run_status(&repo, user_id, record.id, Duration::from_secs(10)).await;
        assert_eq!(run.status, "completed");
        assert_eq!(run.total_configs, Some(2));
        assert_eq!(run.processed_configs, Some(2));
        assert_eq!(run.progress, Some(1.0));
        let result = run
            .result
            .expect("completed run should have result payload");
        let response: crate::handlers::GridOptimizeApiResponse =
            serde_json::from_value(result).expect("result payload should deserialize");
        assert_eq!(response.total_configs, 2);
        assert_eq!(response.results.len(), 2);
        assert!(response.execution_time_ms <= 10_000);
        assert!(response.results.iter().all(|item| item.symbol == symbol));
        assert!(response
            .results
            .iter()
            .all(|item| item.timeframe == timeframe));
    }
}
