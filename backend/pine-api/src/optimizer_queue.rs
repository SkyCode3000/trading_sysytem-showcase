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
use crate::runtime_safety;
use crate::state::AppState;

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

#[cfg(test)]
mod tests;
