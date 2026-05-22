//! Isolated realtime Pine execution worker.
//!
//! The HTTP server owns only a small process proxy. Pine warmup, realtime
//! updates and market-driver execution live in a child process so a script
//! panic or long CPU path cannot take down the API runtime.

use std::collections::HashMap;
use std::process::Stdio;
use std::sync::Arc;

use axum::http::StatusCode;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};
use tokio::sync::{broadcast, mpsc, oneshot, Mutex, RwLock};
use uuid::Uuid;

use crate::config::AppConfig;
use crate::handlers::{
    realtime_history_inline, realtime_tick_inline, realtime_update_inline,
    start_realtime_session_inline, RealtimeHistoryRequest, RealtimeStartRequest,
    RealtimeTickRequest, RealtimeUpdateRequest,
};
use crate::runtime_safety::{REALTIME_ISOLATE_ENV, REALTIME_WORKER_CHILD_ENV};
use crate::state::{AppState, AppStateInitOptions};

const WORKER_COMMAND_BUFFER: usize = 128;
const WORKER_EVENT_BUFFER: usize = 1024;

#[derive(Debug)]
pub(crate) struct RealtimeWorkerError {
    pub(crate) status: StatusCode,
    pub(crate) message: String,
}

impl RealtimeWorkerError {
    fn unavailable(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::SERVICE_UNAVAILABLE,
            message: message.into(),
        }
    }

    fn bad_request(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            message: message.into(),
        }
    }
}

#[derive(Clone, Default)]
pub(crate) struct RealtimeWorkerManager {
    inner: Arc<Mutex<HashMap<String, RealtimeWorkerHandle>>>,
}

#[derive(Clone)]
struct RealtimeWorkerHandle {
    command_tx: mpsc::Sender<RealtimeWorkerCall>,
    broadcaster: broadcast::Sender<Value>,
    last_snapshot: Arc<RwLock<Option<Value>>>,
    child: Arc<Mutex<Child>>,
    symbol: String,
}

struct PendingRealtimeWorker {
    command_tx: mpsc::Sender<RealtimeWorkerCall>,
    broadcaster: broadcast::Sender<Value>,
    last_snapshot: Arc<RwLock<Option<Value>>>,
    child: Arc<Mutex<Child>>,
}

struct RealtimeWorkerCall {
    request: RealtimeWorkerRequest,
    respond: oneshot::Sender<Result<Value, String>>,
}

#[derive(Debug, Serialize, Deserialize)]
struct RealtimeWorkerCommandEnvelope {
    id: String,
    request: RealtimeWorkerRequest,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum RealtimeWorkerOutput {
    Response {
        id: String,
        ok: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        body: Option<Value>,
        #[serde(skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },
    Event {
        body: Value,
    },
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum RealtimeWorkerRequest {
    Start { request: RealtimeStartRequest },
    Update { request: RealtimeUpdateRequest },
    Tick { request: RealtimeTickRequest },
    History { request: RealtimeHistoryRequest },
    Stop { session_id: String },
}

impl RealtimeWorkerManager {
    pub(crate) async fn start(
        &self,
        request: RealtimeStartRequest,
    ) -> Result<Value, RealtimeWorkerError> {
        let pending = spawn_realtime_worker_process().await?;
        let body = call_worker(
            &pending.command_tx,
            RealtimeWorkerRequest::Start {
                request: request.clone(),
            },
        )
        .await
        .map_err(RealtimeWorkerError::unavailable)?;

        let session_id = body
            .get("session_id")
            .and_then(Value::as_str)
            .ok_or_else(|| {
                RealtimeWorkerError::unavailable("Realtime worker did not return a session id.")
            })?
            .to_string();
        if let Some(snapshot) = body.get("snapshot").cloned() {
            *pending.last_snapshot.write().await = Some(snapshot);
        }

        let handle = RealtimeWorkerHandle {
            command_tx: pending.command_tx,
            broadcaster: pending.broadcaster,
            last_snapshot: pending.last_snapshot,
            child: pending.child,
            symbol: request.symbol,
        };
        self.inner.lock().await.insert(session_id, handle);
        Ok(body)
    }

    pub(crate) async fn update(
        &self,
        request: RealtimeUpdateRequest,
    ) -> Result<Value, RealtimeWorkerError> {
        let session_id = request.session_id.clone();
        self.call_existing(&session_id, RealtimeWorkerRequest::Update { request })
            .await
    }

    pub(crate) async fn tick(
        &self,
        request: RealtimeTickRequest,
    ) -> Result<Value, RealtimeWorkerError> {
        let session_id = request.session_id.clone();
        self.call_existing(&session_id, RealtimeWorkerRequest::Tick { request })
            .await
    }

    pub(crate) async fn history(
        &self,
        request: RealtimeHistoryRequest,
    ) -> Result<Value, RealtimeWorkerError> {
        let session_id = request.session_id.clone();
        self.call_existing(&session_id, RealtimeWorkerRequest::History { request })
            .await
    }

    pub(crate) async fn stop(&self, session_id: &str) -> bool {
        let handle = self.inner.lock().await.remove(session_id);
        let Some(handle) = handle else {
            return false;
        };

        let _ = call_worker(
            &handle.command_tx,
            RealtimeWorkerRequest::Stop {
                session_id: session_id.to_string(),
            },
        )
        .await;
        let mut child = handle.child.lock().await;
        let _ = child.kill().await;
        true
    }

    pub(crate) async fn sender(&self, session_id: &str) -> Option<broadcast::Sender<Value>> {
        self.inner
            .lock()
            .await
            .get(session_id)
            .map(|handle| handle.broadcaster.clone())
    }

    pub(crate) async fn snapshot(&self, session_id: &str) -> Option<Value> {
        let snapshot = {
            let guard = self.inner.lock().await;
            guard
                .get(session_id)
                .map(|handle| handle.last_snapshot.clone())
        }?;
        let value = snapshot.read().await.clone();
        value
    }

    pub(crate) async fn has_session(&self, session_id: &str) -> bool {
        self.inner.lock().await.contains_key(session_id)
    }

    pub(crate) async fn symbol(&self, session_id: &str) -> Option<String> {
        self.inner
            .lock()
            .await
            .get(session_id)
            .map(|handle| handle.symbol.clone())
    }

    async fn call_existing(
        &self,
        session_id: &str,
        request: RealtimeWorkerRequest,
    ) -> Result<Value, RealtimeWorkerError> {
        let sender = {
            let guard = self.inner.lock().await;
            guard
                .get(session_id)
                .map(|handle| handle.command_tx.clone())
        }
        .ok_or_else(|| RealtimeWorkerError::bad_request("Realtime session not found."))?;

        call_worker(&sender, request)
            .await
            .map_err(RealtimeWorkerError::unavailable)
    }
}

async fn call_worker(
    command_tx: &mpsc::Sender<RealtimeWorkerCall>,
    request: RealtimeWorkerRequest,
) -> Result<Value, String> {
    let (respond, rx) = oneshot::channel();
    command_tx
        .send(RealtimeWorkerCall { request, respond })
        .await
        .map_err(|_| "Realtime worker command channel closed.".to_string())?;
    rx.await
        .map_err(|_| "Realtime worker response channel closed.".to_string())?
}

async fn spawn_realtime_worker_process() -> Result<PendingRealtimeWorker, RealtimeWorkerError> {
    let current_exe = std::env::current_exe().map_err(|error| {
        RealtimeWorkerError::unavailable(format!("Failed to resolve current executable: {error}"))
    })?;
    let mut child = Command::new(current_exe)
        .arg("--realtime-worker")
        .env(REALTIME_WORKER_CHILD_ENV, "1")
        .env(REALTIME_ISOLATE_ENV, "0")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|error| {
            RealtimeWorkerError::unavailable(format!("Failed to start realtime worker: {error}"))
        })?;

    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| RealtimeWorkerError::unavailable("Realtime worker stdin is unavailable."))?;
    let stdout = child.stdout.take().ok_or_else(|| {
        RealtimeWorkerError::unavailable("Realtime worker stdout is unavailable.")
    })?;
    let child = Arc::new(Mutex::new(child));
    let (command_tx, command_rx) = mpsc::channel(WORKER_COMMAND_BUFFER);
    let (broadcaster, _rx) = broadcast::channel(WORKER_EVENT_BUFFER);
    let last_snapshot = Arc::new(RwLock::new(None));

    tokio::spawn(run_realtime_worker_client(
        command_rx,
        stdin,
        stdout,
        broadcaster.clone(),
        last_snapshot.clone(),
    ));

    Ok(PendingRealtimeWorker {
        command_tx,
        broadcaster,
        last_snapshot,
        child,
    })
}

async fn run_realtime_worker_client(
    mut command_rx: mpsc::Receiver<RealtimeWorkerCall>,
    mut stdin: ChildStdin,
    stdout: ChildStdout,
    broadcaster: broadcast::Sender<Value>,
    last_snapshot: Arc<RwLock<Option<Value>>>,
) {
    let mut lines = BufReader::new(stdout).lines();
    let mut pending: HashMap<String, oneshot::Sender<Result<Value, String>>> = HashMap::new();

    loop {
        tokio::select! {
            call = command_rx.recv() => {
                let Some(call) = call else {
                    break;
                };
                let id = Uuid::new_v4().to_string();
                let envelope = RealtimeWorkerCommandEnvelope {
                    id: id.clone(),
                    request: call.request,
                };
                let line = match serde_json::to_vec(&envelope) {
                    Ok(line) => line,
                    Err(error) => {
                        let _ = call.respond.send(Err(format!("Failed to encode realtime worker command: {error}")));
                        continue;
                    }
                };
                if stdin.write_all(&line).await.is_err()
                    || stdin.write_all(b"\n").await.is_err()
                    || stdin.flush().await.is_err()
                {
                    let _ = call.respond.send(Err("Realtime worker stdin closed.".to_string()));
                    continue;
                }
                pending.insert(id, call.respond);
            }
            line = lines.next_line() => {
                match line {
                    Ok(Some(line)) => handle_worker_output_line(
                        &line,
                        &mut pending,
                        &broadcaster,
                        &last_snapshot,
                    ).await,
                    Ok(None) | Err(_) => break,
                }
            }
        }
    }

    for (_, respond) in pending {
        let _ = respond.send(Err("Realtime worker exited.".to_string()));
    }
}

async fn handle_worker_output_line(
    line: &str,
    pending: &mut HashMap<String, oneshot::Sender<Result<Value, String>>>,
    broadcaster: &broadcast::Sender<Value>,
    last_snapshot: &Arc<RwLock<Option<Value>>>,
) {
    let Ok(output) = serde_json::from_str::<RealtimeWorkerOutput>(line) else {
        return;
    };
    match output {
        RealtimeWorkerOutput::Response {
            id,
            ok,
            body,
            error,
        } => {
            let Some(respond) = pending.remove(&id) else {
                return;
            };
            if ok {
                let body = body.unwrap_or(Value::Null);
                update_snapshot_from_response(&body, last_snapshot).await;
                let _ = respond.send(Ok(body));
            } else {
                let _ = respond.send(Err(
                    error.unwrap_or_else(|| "Realtime worker error.".to_string())
                ));
            }
        }
        RealtimeWorkerOutput::Event { body } => {
            update_snapshot_from_event(&body, last_snapshot).await;
            let _ = broadcaster.send(body);
        }
    }
}

async fn update_snapshot_from_response(body: &Value, last_snapshot: &Arc<RwLock<Option<Value>>>) {
    if let Some(snapshot) = body.get("snapshot").cloned() {
        *last_snapshot.write().await = Some(snapshot);
    }
}

async fn update_snapshot_from_event(event: &Value, last_snapshot: &Arc<RwLock<Option<Value>>>) {
    if event.get("type").and_then(Value::as_str) == Some("snapshot") {
        if let Some(snapshot) = event.get("snapshot").cloned() {
            *last_snapshot.write().await = Some(snapshot);
        }
    }
}

type SharedStdout = Arc<Mutex<tokio::io::Stdout>>;

pub(crate) async fn run_realtime_worker_stdio() -> anyhow::Result<()> {
    let mut config = AppConfig::from_env();
    let worker_connections = worker_db_max_connections("PINE_REALTIME_WORKER_DB_MAX_CONNECTIONS");
    config.database.max_connections = worker_connections;
    config.database.min_connections = 0;
    let state =
        AppState::new_with_options(&config, AppStateInitOptions::collector_service()).await?;
    let stdout = Arc::new(Mutex::new(tokio::io::stdout()));
    let mut lines = BufReader::new(tokio::io::stdin()).lines();

    while let Some(line) = lines.next_line().await? {
        let envelope = match serde_json::from_str::<RealtimeWorkerCommandEnvelope>(&line) {
            Ok(envelope) => envelope,
            Err(error) => {
                let output = RealtimeWorkerOutput::Response {
                    id: String::new(),
                    ok: false,
                    body: None,
                    error: Some(format!("Invalid realtime worker command: {error}")),
                };
                let _ = write_worker_output(&stdout, &output).await;
                continue;
            }
        };
        let response =
            handle_realtime_worker_command(&state, envelope.request, stdout.clone()).await;
        let output = match response {
            Ok(body) => RealtimeWorkerOutput::Response {
                id: envelope.id,
                ok: true,
                body: Some(body),
                error: None,
            },
            Err(error) => RealtimeWorkerOutput::Response {
                id: envelope.id,
                ok: false,
                body: None,
                error: Some(error),
            },
        };
        let _ = write_worker_output(&stdout, &output).await;
    }

    Ok(())
}

fn worker_db_max_connections(env_name: &str) -> u32 {
    std::env::var(env_name)
        .ok()
        .and_then(|value| value.parse::<u32>().ok())
        .filter(|value| *value > 0)
        .unwrap_or(1)
}

async fn handle_realtime_worker_command(
    state: &AppState,
    request: RealtimeWorkerRequest,
    stdout: SharedStdout,
) -> Result<Value, String> {
    match request {
        RealtimeWorkerRequest::Start { request } => {
            let response = start_realtime_session_inline(state.clone(), request)
                .await
                .map_err(|(_, body)| body.0.error)?;
            spawn_worker_event_forwarder(state.clone(), response.session_id.clone(), stdout).await;
            serde_json::to_value(response)
                .map_err(|error| format!("Failed to encode realtime start response: {error}"))
        }
        RealtimeWorkerRequest::Update { request } => {
            let (response, events, broadcaster, _) =
                realtime_update_inline(state, request)
                    .await
                    .map_err(|response| format!("Realtime update failed: {}", response.status()))?;
            for event in events {
                let _ = broadcaster.send(event);
            }
            serde_json::to_value(response)
                .map_err(|error| format!("Failed to encode realtime update response: {error}"))
        }
        RealtimeWorkerRequest::Tick { request } => {
            let (response, events, broadcaster, _) = realtime_tick_inline(state, request)
                .await
                .map_err(|response| format!("Realtime tick failed: {}", response.status()))?;
            for event in events {
                let _ = broadcaster.send(event);
            }
            serde_json::to_value(response)
                .map_err(|error| format!("Failed to encode realtime tick response: {error}"))
        }
        RealtimeWorkerRequest::History { request } => {
            let response = realtime_history_inline(state, request)
                .await
                .map_err(|(_, body)| body.0.error)?;
            serde_json::to_value(response)
                .map_err(|error| format!("Failed to encode realtime history response: {error}"))
        }
        RealtimeWorkerRequest::Stop { session_id } => {
            let removed = state.remove_realtime_session(&session_id).await.is_some();
            Ok(serde_json::json!({ "removed": removed }))
        }
    }
}

async fn spawn_worker_event_forwarder(state: AppState, session_id: String, stdout: SharedStdout) {
    let Some(sender) = state.realtime_session_sender(&session_id).await else {
        return;
    };
    let mut rx = sender.subscribe();
    tokio::spawn(async move {
        while let Ok(body) = rx.recv().await {
            let output = RealtimeWorkerOutput::Event { body };
            if write_worker_output(&stdout, &output).await.is_err() {
                break;
            }
        }
    });
}

async fn write_worker_output(
    stdout: &SharedStdout,
    output: &RealtimeWorkerOutput,
) -> anyhow::Result<()> {
    let line = serde_json::to_vec(output)?;
    let mut guard = stdout.lock().await;
    guard.write_all(&line).await?;
    guard.write_all(b"\n").await?;
    guard.flush().await?;
    Ok(())
}
