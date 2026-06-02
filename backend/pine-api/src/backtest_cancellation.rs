use std::collections::HashMap;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use uuid::Uuid;

#[derive(Debug, Clone, Default)]
pub struct BacktestCancellationRegistry {
    inner: Arc<Mutex<BacktestCancellationState>>,
}

#[derive(Debug, Default)]
struct BacktestCancellationState {
    runs_by_user: HashMap<Uuid, HashMap<String, BacktestCancellationToken>>,
}

#[derive(Debug, Clone)]
pub struct BacktestCancellationToken {
    flag: Arc<AtomicBool>,
}

impl BacktestCancellationToken {
    fn new() -> Self {
        Self {
            flag: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn cancel(&self) {
        self.flag.store(true, Ordering::SeqCst);
    }

    pub fn is_cancelled(&self) -> bool {
        self.flag.load(Ordering::SeqCst)
    }
}

#[derive(Debug)]
pub struct BacktestRunGuard {
    registry: BacktestCancellationRegistry,
    user_id: Uuid,
    client_run_id: String,
    token: BacktestCancellationToken,
}

impl BacktestRunGuard {
    pub fn token(&self) -> BacktestCancellationToken {
        self.token.clone()
    }
}

impl Drop for BacktestRunGuard {
    fn drop(&mut self) {
        let Ok(mut state) = self.registry.inner.lock() else {
            return;
        };
        let Some(user_runs) = state.runs_by_user.get_mut(&self.user_id) else {
            return;
        };
        let should_remove = user_runs
            .get(&self.client_run_id)
            .map(|token| Arc::ptr_eq(&token.flag, &self.token.flag))
            .unwrap_or(false);
        if should_remove {
            user_runs.remove(&self.client_run_id);
        }
        if user_runs.is_empty() {
            state.runs_by_user.remove(&self.user_id);
        }
    }
}

impl BacktestCancellationRegistry {
    pub fn start_user_run(&self, user_id: Uuid, client_run_id: String) -> BacktestRunGuard {
        let token = BacktestCancellationToken::new();
        let mut state = self
            .inner
            .lock()
            .expect("backtest cancellation mutex poisoned");
        let user_runs = state.runs_by_user.entry(user_id).or_default();
        for previous_token in user_runs.values() {
            previous_token.cancel();
        }
        user_runs.clear();
        user_runs.insert(client_run_id.clone(), token.clone());

        BacktestRunGuard {
            registry: self.clone(),
            user_id,
            client_run_id,
            token,
        }
    }

    pub fn cancel_user_runs(&self, user_id: Uuid, client_run_id: Option<&str>) -> usize {
        let mut state = self
            .inner
            .lock()
            .expect("backtest cancellation mutex poisoned");
        let Some(user_runs) = state.runs_by_user.get_mut(&user_id) else {
            return 0;
        };

        let mut canceled = 0;
        if let Some(client_run_id) = client_run_id {
            if let Some(token) = user_runs.remove(client_run_id) {
                token.cancel();
                canceled = 1;
            }
        } else {
            canceled = user_runs.len();
            for token in user_runs.values() {
                token.cancel();
            }
            user_runs.clear();
        }

        if user_runs.is_empty() {
            state.runs_by_user.remove(&user_id);
        }
        canceled
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_run_cancels_previous_user_run() {
        let registry = BacktestCancellationRegistry::default();
        let user_id = Uuid::new_v4();
        let first = registry.start_user_run(user_id, "first".to_string());
        let first_token = first.token();

        let _second = registry.start_user_run(user_id, "second".to_string());

        assert!(first_token.is_cancelled());
    }

    #[test]
    fn dropping_old_guard_does_not_remove_new_token() {
        let registry = BacktestCancellationRegistry::default();
        let user_id = Uuid::new_v4();
        let first = registry.start_user_run(user_id, "run".to_string());
        let second = registry.start_user_run(user_id, "run".to_string());
        let second_token = second.token();
        drop(first);

        let canceled = registry.cancel_user_runs(user_id, Some("run"));

        assert_eq!(canceled, 1);
        assert!(second_token.is_cancelled());
    }
}
