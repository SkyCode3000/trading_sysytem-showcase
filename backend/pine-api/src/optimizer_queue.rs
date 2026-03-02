use std::collections::HashMap;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};

use chrono::Utc;
use tokio::sync::{mpsc, Mutex};
use uuid::Uuid;

use crate::events::{AppEvent, AppEventPayload};
use crate::handlers::{
    run_grid_optimize_with_hooks, GridOptimizeApiRequest, GridOptimizeHooks, ProgressUpdate,
};
use crate::repositories::optimizer_repo::OptimizerRepository;
use crate::state::AppState;

const QUEUE_CHANNEL_CAPACITY: usize = 64;
const PROGRESS_CHANNEL_CAPACITY: usize = 16;

pub(crate) struct OptimizerJob {
    run_id: Uuid,
    user_id: Uuid,
    request: GridOptimizeApiRequest,
}

#[derive(Clone)]
pub struct OptimizerQueue {
    sender: mpsc::Sender<OptimizerJob>,
    cancel_flags: Arc<Mutex<HashMap<Uuid, Arc<AtomicBool>>>>,
}

impl OptimizerQueue {
    pub fn new() -> (Self, mpsc::Receiver<OptimizerJob>) {
        let (sender, receiver) = mpsc::channel(QUEUE_CHANNEL_CAPACITY);
        let queue = Self {
            sender,
            cancel_flags: Arc::new(Mutex::new(HashMap::new())),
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
        self.sender
            .send(OptimizerJob {
                run_id,
                user_id,
                request,
            })
            .await
    }

    pub async fn cancel(&self, run_id: Uuid) {
        let map = self.cancel_flags.lock().await;
        if let Some(flag) = map.get(&run_id) {
            flag.store(true, Ordering::Relaxed);
        }
    }

    pub fn start(&self, state: AppState, mut receiver: mpsc::Receiver<OptimizerJob>) {
        let queue = self.clone();
        tokio::spawn(async move {
            let repo = OptimizerRepository::new(state.db().pool().clone());
            while let Some(job) = receiver.recv().await {
                let cancel_flag = {
                    let map = queue.cancel_flags.lock().await;
                    map.get(&job.run_id).cloned()
                };
                let cancel_flag = cancel_flag.unwrap_or_else(|| Arc::new(AtomicBool::new(false)));
                if cancel_flag.load(Ordering::Relaxed) {
                    let _ = repo
                        .update_status(job.run_id, "canceled", None, Some(Utc::now()), None)
                        .await;
                    state.emit_event(AppEvent::new(
                        job.user_id,
                        AppEventPayload::OptimizerUpdate {
                            run_id: job.run_id.to_string(),
                            status: "canceled".to_string(),
                            processed_configs: None,
                            total_configs: None,
                            progress: None,
                            execution_time_ms: None,
                            queued_at: None,
                            started_at: None,
                            finished_at: Some(Utc::now().timestamp_millis()),
                            error: None,
                            partial_results: None,
                        },
                    ));
                    continue;
                }

                let started_at = Utc::now();
                let _ = repo
                    .update_status(job.run_id, "running", Some(started_at), None, None)
                    .await;
                state.emit_event(AppEvent::new(
                    job.user_id,
                    AppEventPayload::OptimizerUpdate {
                        run_id: job.run_id.to_string(),
                        status: "running".to_string(),
                        processed_configs: Some(0),
                        total_configs: None,
                        progress: Some(0.0),
                        execution_time_ms: None,
                        queued_at: None,
                        started_at: Some(started_at.timestamp_millis()),
                        finished_at: None,
                        error: None,
                        partial_results: None,
                    },
                ));

                let (progress_tx, mut progress_rx) =
                    mpsc::channel::<ProgressUpdate>(PROGRESS_CHANNEL_CAPACITY);
                let state_clone = state.clone();
                let repo_clone = OptimizerRepository::new(state.db().pool().clone());
                let user_id = job.user_id;
                let run_id = job.run_id;

                let progress_task = tokio::spawn(async move {
                    while let Some(update) = progress_rx.recv().await {
                        let processed = update.processed as i64;
                        let total = update.total as i64;
                        let _ = repo_clone
                            .update_progress(run_id, processed, Some(total))
                            .await;
                        let progress = if total > 0 {
                            Some(processed as f64 / total as f64)
                        } else {
                            None
                        };
                        let partial_results = update
                            .partial_results
                            .map(|r| serde_json::to_value(r).unwrap_or(serde_json::Value::Null));
                        state_clone.emit_event(AppEvent::new(
                            user_id,
                            AppEventPayload::OptimizerUpdate {
                                run_id: run_id.to_string(),
                                status: "running".to_string(),
                                processed_configs: Some(processed),
                                total_configs: Some(total),
                                progress,
                                execution_time_ms: None,
                                queued_at: None,
                                started_at: None,
                                finished_at: None,
                                error: None,
                                partial_results: partial_results.filter(|v| !v.is_null()),
                            },
                        ));
                    }
                });

                let hooks = GridOptimizeHooks {
                    progress_tx: Some(progress_tx),
                    cancel_flag: Some(cancel_flag.clone()),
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
                            status: "canceled".to_string(),
                            processed_configs: None,
                            total_configs: None,
                            progress: None,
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
                                    status: "completed".to_string(),
                                    processed_configs: Some(response.total_configs as i64),
                                    total_configs: Some(response.total_configs as i64),
                                    progress: Some(1.0),
                                    execution_time_ms: Some(response.execution_time_ms as i64),
                                    queued_at: None,
                                    started_at: None,
                                    finished_at: Some(finished_at.timestamp_millis()),
                                    error: None,
                                    partial_results: None,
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
                                    status: "failed".to_string(),
                                    processed_configs: None,
                                    total_configs: None,
                                    progress: None,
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

                let mut map = queue.cancel_flags.lock().await;
                map.remove(&job.run_id);
            }
        });
    }
}
