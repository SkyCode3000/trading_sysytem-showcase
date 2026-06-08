use std::collections::HashMap;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};

use chrono::Utc;
use serde::{Deserialize, Serialize};
use tokio::sync::{mpsc, Mutex};
use tokio::time::{Duration, Instant};
use uuid::Uuid;

use crate::api_models::gpu::{GridOptimizeApiRequest, GridOptimizeApiResponse};
use crate::config::AppConfig;
use crate::events::{AppEvent, AppEventPayload};
use crate::handlers::{
    grid_optimize_checkpoint_from_value, run_grid_optimize_with_hooks, GridOptimizeCheckpoint,
    GridOptimizeHooks, GridOptimizeResumeState, ProgressUpdate,
};
use crate::repositories::optimizer_repo::OptimizerRepository;
use crate::runtime_safety;
use crate::state::{AppState, AppStateInitOptions};

const QUEUE_CHANNEL_CAPACITY: usize = 64;
const PROGRESS_CHANNEL_CAPACITY: usize = 64;
const PROGRESS_EVENT_EMIT_INTERVAL: Duration = Duration::from_millis(125);
const PROGRESS_PERSIST_INTERVAL: Duration = Duration::from_millis(750);

mod checkpoint;
mod progress;

use checkpoint::load_resume_state;
use progress::{emit_progress, persist_progress};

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
    pub(crate) fn new() -> (Self, mpsc::Receiver<OptimizerJob>) {
        let (sender, receiver) = mpsc::channel(QUEUE_CHANNEL_CAPACITY);
        let queue = Self {
            sender,
            cancel_flags: Arc::new(Mutex::new(HashMap::new())),
            pending_order: Arc::new(Mutex::new(Vec::new())),
            active_run: Arc::new(Mutex::new(None)),
        };
        (queue, receiver)
    }

    pub(crate) async fn enqueue(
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
}

mod worker;

#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct OptimizerWorkerInput {
    pub request: GridOptimizeApiRequest,
    pub resume: Option<GridOptimizeResumeState>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub(crate) enum OptimizerWorkerOutput {
    Ok { response: GridOptimizeApiResponse },
    Err { status_code: u16, message: String },
}

pub async fn run_optimizer_worker_stdio() -> anyhow::Result<()> {
    use std::io::Read;

    let mut input_bytes = Vec::new();
    std::io::stdin().read_to_end(&mut input_bytes)?;
    let input: OptimizerWorkerInput = serde_json::from_slice(&input_bytes)?;
    let config = AppConfig::from_env();
    let state =
        AppState::new_with_options(&config, AppStateInitOptions::collector_service()).await?;
    let (progress_tx, mut progress_rx) = mpsc::channel::<ProgressUpdate>(PROGRESS_CHANNEL_CAPACITY);
    let progress_task = tokio::spawn(async move {
        while let Some(update) = progress_rx.recv().await {
            if let Ok(payload) = serde_json::to_string(&update) {
                eprintln!("{}{}", worker::OPTIMIZER_WORKER_PROGRESS_PREFIX, payload);
            }
        }
    });
    let hooks = GridOptimizeHooks {
        progress_tx: Some(progress_tx),
        cancel_flag: None,
        resume: input.resume,
    };
    let output = match run_grid_optimize_with_hooks(&state, &input.request, Some(hooks)).await {
        Ok(response) => OptimizerWorkerOutput::Ok { response },
        Err((status, error)) => OptimizerWorkerOutput::Err {
            status_code: status.as_u16(),
            message: error.0.message,
        },
    };
    let _ = progress_task.await;
    serde_json::to_writer(std::io::stdout(), &output)?;
    Ok(())
}

#[cfg(test)]
mod tests;
