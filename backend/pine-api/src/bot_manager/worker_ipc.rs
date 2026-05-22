use super::*;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

const BOT_WORKER_COMMAND_BUFFER: usize = 64;

pub(super) struct BotProcessHandle {
    pub(super) child: Arc<StdMutex<Child>>,
    pub(super) command_tx: mpsc::Sender<BotWorkerCall>,
}

pub(super) struct BotWorkerCall {
    request: BotWorkerCommandRequest,
    respond: oneshot::Sender<Result<BotWorkerCommandResult, String>>,
}

#[derive(Debug, serde::Serialize, serde::Deserialize)]
pub(super) struct BotWorkerCommandEnvelope {
    id: String,
    request: BotWorkerCommandRequest,
}

#[derive(Debug, serde::Serialize, serde::Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub(super) enum BotWorkerCommandRequest {
    CancelOrder {
        order_id: String,
    },
    ModifyOrder {
        order_id: String,
        price: Option<f64>,
        stop_price: Option<f64>,
    },
    ClosePosition,
}

#[derive(Debug, serde::Serialize, serde::Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub(super) enum BotWorkerCommandResult {
    Order(PaperOrder),
    ManualAction(BotManualAction),
}

#[derive(Debug, serde::Serialize, serde::Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum BotWorkerOutput {
    Response {
        id: String,
        ok: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        result: Option<BotWorkerCommandResult>,
        #[serde(skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },
}

pub(super) async fn spawn_bot_worker(
    bot_id: Uuid,
    owner_id: Uuid,
) -> anyhow::Result<BotProcessHandle> {
    let current_exe = std::env::current_exe()?;
    let mut child = Command::new(current_exe)
        .arg("--bot-worker")
        .arg(bot_id.to_string())
        .arg(owner_id.to_string())
        .env(BOT_WORKER_CHILD_ENV, "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()?;

    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| anyhow::anyhow!("bot worker stdin is unavailable"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| anyhow::anyhow!("bot worker stdout is unavailable"))?;
    let child = Arc::new(StdMutex::new(child));
    let (command_tx, command_rx) = mpsc::channel(BOT_WORKER_COMMAND_BUFFER);
    tokio::spawn(run_bot_worker_client(command_rx, stdin, stdout));

    Ok(BotProcessHandle { child, command_tx })
}

pub(super) fn bot_worker_process_is_running(handle: &BotProcessHandle) -> bool {
    let Ok(mut child) = handle.child.lock() else {
        return false;
    };
    !matches!(child.try_wait(), Ok(Some(_)))
}

pub(super) fn kill_bot_worker_process(handle: &BotProcessHandle) {
    if let Ok(mut child) = handle.child.lock() {
        let _ = child.start_kill();
    }
}

pub(super) async fn call_bot_worker(
    command_tx: &mpsc::Sender<BotWorkerCall>,
    request: BotWorkerCommandRequest,
) -> Result<BotWorkerCommandResult, String> {
    let (respond, rx) = oneshot::channel();
    command_tx
        .send(BotWorkerCall { request, respond })
        .await
        .map_err(|_| "Bot worker command channel closed.".to_string())?;
    rx.await
        .map_err(|_| "Bot worker response channel closed.".to_string())?
}

async fn run_bot_worker_client(
    mut command_rx: mpsc::Receiver<BotWorkerCall>,
    mut stdin: tokio::process::ChildStdin,
    stdout: tokio::process::ChildStdout,
) {
    let mut lines = BufReader::new(stdout).lines();
    let mut pending: HashMap<String, oneshot::Sender<Result<BotWorkerCommandResult, String>>> =
        HashMap::new();

    loop {
        tokio::select! {
            call = command_rx.recv() => {
                let Some(call) = call else {
                    break;
                };
                let id = Uuid::new_v4().to_string();
                let envelope = BotWorkerCommandEnvelope {
                    id: id.clone(),
                    request: call.request,
                };
                let line = match serde_json::to_vec(&envelope) {
                    Ok(line) => line,
                    Err(error) => {
                        let _ = call.respond.send(Err(format!("Failed to encode bot worker command: {error}")));
                        continue;
                    }
                };
                if stdin.write_all(&line).await.is_err()
                    || stdin.write_all(b"\n").await.is_err()
                    || stdin.flush().await.is_err()
                {
                    let _ = call.respond.send(Err("Bot worker stdin closed.".to_string()));
                    continue;
                }
                pending.insert(id, call.respond);
            }
            line = lines.next_line() => {
                match line {
                    Ok(Some(line)) => handle_bot_worker_output_line(&line, &mut pending),
                    Ok(None) | Err(_) => break,
                }
            }
        }
    }

    for (_, respond) in pending {
        let _ = respond.send(Err("Bot worker exited.".to_string()));
    }
}

fn handle_bot_worker_output_line(
    line: &str,
    pending: &mut HashMap<String, oneshot::Sender<Result<BotWorkerCommandResult, String>>>,
) {
    let Ok(output) = serde_json::from_str::<BotWorkerOutput>(line) else {
        return;
    };
    match output {
        BotWorkerOutput::Response {
            id,
            ok,
            result,
            error,
        } => {
            let Some(respond) = pending.remove(&id) else {
                return;
            };
            if ok {
                match result {
                    Some(result) => {
                        let _ = respond.send(Ok(result));
                    }
                    None => {
                        let _ =
                            respond.send(Err("Bot worker returned an empty result.".to_string()));
                    }
                }
            } else {
                let _ = respond.send(Err(error.unwrap_or_else(|| "Bot worker error.".to_string())));
            }
        }
    }
}

pub(super) async fn run_bot_worker_stdio(command_tx: mpsc::Sender<BotCommand>) {
    let mut lines = BufReader::new(tokio::io::stdin()).lines();
    let stdout = Arc::new(Mutex::new(tokio::io::stdout()));

    while let Ok(Some(line)) = lines.next_line().await {
        let envelope = match serde_json::from_str::<BotWorkerCommandEnvelope>(&line) {
            Ok(envelope) => envelope,
            Err(error) => {
                let output = BotWorkerOutput::Response {
                    id: String::new(),
                    ok: false,
                    result: None,
                    error: Some(format!("Invalid bot worker command: {error}")),
                };
                let _ = write_bot_worker_output(&stdout, &output).await;
                continue;
            }
        };

        let result = dispatch_bot_worker_command(&command_tx, envelope.request).await;
        let output = match result {
            Ok(result) => BotWorkerOutput::Response {
                id: envelope.id,
                ok: true,
                result: Some(result),
                error: None,
            },
            Err(error) => BotWorkerOutput::Response {
                id: envelope.id,
                ok: false,
                result: None,
                error: Some(error),
            },
        };
        let _ = write_bot_worker_output(&stdout, &output).await;
    }
}

async fn dispatch_bot_worker_command(
    command_tx: &mpsc::Sender<BotCommand>,
    request: BotWorkerCommandRequest,
) -> Result<BotWorkerCommandResult, String> {
    match request {
        BotWorkerCommandRequest::CancelOrder { order_id } => {
            let (respond, rx) = oneshot::channel();
            command_tx
                .send(BotCommand::CancelOrder { order_id, respond })
                .await
                .map_err(|_| "Failed to send cancel command to bot runtime.".to_string())?;
            rx.await
                .map_err(|_| "Bot runtime command channel closed.".to_string())?
                .map(BotWorkerCommandResult::Order)
        }
        BotWorkerCommandRequest::ModifyOrder {
            order_id,
            price,
            stop_price,
        } => {
            let (respond, rx) = oneshot::channel();
            command_tx
                .send(BotCommand::ModifyOrder {
                    order_id,
                    price,
                    stop_price,
                    respond,
                })
                .await
                .map_err(|_| "Failed to send modify command to bot runtime.".to_string())?;
            rx.await
                .map_err(|_| "Bot runtime command channel closed.".to_string())?
                .map(BotWorkerCommandResult::Order)
        }
        BotWorkerCommandRequest::ClosePosition => {
            let (respond, rx) = oneshot::channel();
            command_tx
                .send(BotCommand::ClosePosition { respond })
                .await
                .map_err(|_| "Failed to send close command to bot runtime.".to_string())?;
            rx.await
                .map_err(|_| "Bot runtime command channel closed.".to_string())?
                .map(BotWorkerCommandResult::ManualAction)
        }
    }
}

async fn write_bot_worker_output(
    stdout: &Arc<Mutex<tokio::io::Stdout>>,
    output: &BotWorkerOutput,
) -> anyhow::Result<()> {
    let line = serde_json::to_vec(output)?;
    let mut guard = stdout.lock().await;
    guard.write_all(&line).await?;
    guard.write_all(b"\n").await?;
    guard.flush().await?;
    Ok(())
}
