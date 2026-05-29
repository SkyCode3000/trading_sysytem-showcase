use std::io::{Read, Write};
use std::path::PathBuf;
use std::time::Instant;

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::StatusCode,
    response::{IntoResponse, Response},
};
use futures_util::{SinkExt, StreamExt};
use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::mpsc;
use uuid::Uuid;

use crate::authorization::permissions;
use crate::repositories::user_action_log_repo::UserActionLogParams;
use crate::state::AppState;

const DEFAULT_COLS: u16 = 120;
const DEFAULT_ROWS: u16 = 34;
const MIN_COLS: u16 = 20;
const MIN_ROWS: u16 = 6;
const MAX_COLS: u16 = 300;
const MAX_ROWS: u16 = 120;
const PTY_OUTPUT_BUFFER: usize = 256;
const PTY_INPUT_BUFFER: usize = 256;

#[derive(Debug, Deserialize)]
pub struct AdminTerminalQuery {
    pub token: String,
    pub cols: Option<u16>,
    pub rows: Option<u16>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum TerminalClientMessage {
    Input { data: String },
    Resize { cols: u16, rows: u16 },
    Ping,
}

#[derive(Debug, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum TerminalServerMessage<'a> {
    Ready {
        shell: &'a str,
        platform: &'a str,
        cwd: &'a str,
        cols: u16,
        rows: u16,
    },
    Pong,
    Closed {
        message: &'a str,
    },
    Error {
        message: String,
    },
}

pub async fn admin_terminal_ws(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Query(query): Query<AdminTerminalQuery>,
) -> Response {
    let user_id = match authorize_terminal_user(&state, &query.token).await {
        Ok(user_id) => user_id,
        Err(status) => return status.into_response(),
    };
    let size = terminal_size(query.cols, query.rows);
    ws.on_upgrade(move |socket| terminal_socket(socket, state, user_id, size))
        .into_response()
}

async fn authorize_terminal_user(state: &AppState, token: &str) -> Result<Uuid, StatusCode> {
    let claims = state
        .auth()
        .verify_access_token(token)
        .map_err(|_| StatusCode::UNAUTHORIZED)?;
    let user = state
        .user_repo()
        .get_by_id(claims.sub)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
        .ok_or(StatusCode::UNAUTHORIZED)?;
    if user.status != "active" && user.status != "system" {
        return Err(StatusCode::FORBIDDEN);
    }
    let snapshot = state
        .authorization_repo()
        .snapshot_for_user(user.id)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    if !snapshot.has_permission(permissions::SYSTEM_MAINTAIN) {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(user.id)
}

async fn terminal_socket(socket: WebSocket, state: AppState, user_id: Uuid, size: PtySize) {
    let started_at = Instant::now();
    let shell = resolve_shell();
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    let cwd_display = cwd.display().to_string();
    let platform = std::env::consts::OS;
    let session = match spawn_terminal_session(&shell, &cwd, size) {
        Ok(session) => session,
        Err(error) => {
            let (mut sender, _) = socket.split();
            let _ = send_json(
                &mut sender,
                &TerminalServerMessage::Error {
                    message: error.to_string(),
                },
            )
            .await;
            return;
        }
    };

    record_terminal_action(
        &state,
        user_id,
        "terminal.session_open",
        json!({
            "shell": shell.program,
            "args": shell.args,
            "platform": platform,
            "cwd": cwd_display,
            "cols": size.cols,
            "rows": size.rows,
        }),
    )
    .await;

    run_terminal_socket(socket, session, &shell, platform, &cwd_display, size).await;
    record_terminal_action(
        &state,
        user_id,
        "terminal.session_close",
        json!({
            "shell": shell.program,
            "platform": platform,
            "duration_ms": started_at.elapsed().as_millis().min(i32::MAX as u128),
        }),
    )
    .await;
}

async fn run_terminal_socket(
    socket: WebSocket,
    mut session: TerminalSession,
    shell: &ShellSpec,
    platform: &str,
    cwd: &str,
    size: PtySize,
) {
    let (mut sender, mut receiver) = socket.split();
    let _ = send_json(
        &mut sender,
        &TerminalServerMessage::Ready {
            shell: &shell.program,
            platform,
            cwd,
            cols: size.cols,
            rows: size.rows,
        },
    )
    .await;

    loop {
        tokio::select! {
            output = session.output_rx.recv() => {
                let Some(output) = output else {
                    let _ = send_json(
                        &mut sender,
                        &TerminalServerMessage::Closed { message: "Terminal session ended" },
                    )
                    .await;
                    break;
                };
                if sender.send(Message::Binary(output)).await.is_err() {
                    break;
                }
            }
            message = receiver.next() => {
                let Some(message) = message else { break; };
                match message {
                    Ok(Message::Text(text)) => {
                        match serde_json::from_str::<TerminalClientMessage>(&text) {
                            Ok(TerminalClientMessage::Input { data }) => {
                                let _ = session.input_tx.send(data.into_bytes()).await;
                            }
                            Ok(TerminalClientMessage::Resize { cols, rows }) => {
                                session.resize(terminal_size(Some(cols), Some(rows)));
                            }
                            Ok(TerminalClientMessage::Ping) => {
                                let _ = send_json(&mut sender, &TerminalServerMessage::Pong).await;
                            }
                            Err(error) => {
                                let _ = send_json(
                                    &mut sender,
                                    &TerminalServerMessage::Error { message: format!("Invalid terminal message: {error}") },
                                )
                                .await;
                            }
                        }
                    }
                    Ok(Message::Binary(input)) => {
                        let _ = session.input_tx.send(input).await;
                    }
                    Ok(Message::Ping(payload)) => {
                        let _ = sender.send(Message::Pong(payload)).await;
                    }
                    Ok(Message::Close(_)) | Err(_) => break,
                    Ok(Message::Pong(_)) => {}
                }
            }
        }
    }

    session.shutdown().await;
}

struct TerminalSession {
    master: std::sync::Arc<std::sync::Mutex<Box<dyn portable_pty::MasterPty + Send>>>,
    child: std::sync::Arc<std::sync::Mutex<Option<Box<dyn portable_pty::Child + Send + Sync>>>>,
    input_tx: mpsc::Sender<Vec<u8>>,
    output_rx: mpsc::Receiver<Vec<u8>>,
}

impl TerminalSession {
    fn resize(&self, size: PtySize) {
        if let Ok(master) = self.master.lock() {
            let _ = master.resize(size);
        }
    }

    async fn shutdown(self) {
        drop(self.input_tx);
        drop(self.output_rx);
        drop(self.master);
        let child = self.child.clone();
        let _ = tokio::task::spawn_blocking(move || {
            if let Ok(mut guard) = child.lock() {
                if let Some(mut child) = guard.take() {
                    let _ = child.kill();
                    let _ = child.wait();
                }
            }
        })
        .await;
    }
}

fn spawn_terminal_session(
    shell: &ShellSpec,
    cwd: &PathBuf,
    size: PtySize,
) -> anyhow::Result<TerminalSession> {
    let pty_system = native_pty_system();
    let pair = pty_system.openpty(size)?;
    let mut command = CommandBuilder::new(&shell.program);
    for arg in &shell.args {
        command.arg(arg);
    }
    command.cwd(cwd);
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");
    if std::env::var_os("LANG").is_none() {
        command.env("LANG", "C.UTF-8");
    }

    let child = pair.slave.spawn_command(command)?;
    drop(pair.slave);

    let mut reader = pair.master.try_clone_reader()?;
    let mut writer = pair.master.take_writer()?;
    let master = std::sync::Arc::new(std::sync::Mutex::new(pair.master));
    let child = std::sync::Arc::new(std::sync::Mutex::new(Some(child)));
    let (output_tx, output_rx) = mpsc::channel::<Vec<u8>>(PTY_OUTPUT_BUFFER);
    let (input_tx, mut input_rx) = mpsc::channel::<Vec<u8>>(PTY_INPUT_BUFFER);

    std::thread::Builder::new()
        .name("admin-terminal-pty-reader".to_string())
        .spawn(move || {
            let mut buffer = [0u8; 8192];
            loop {
                match reader.read(&mut buffer) {
                    Ok(0) => break,
                    Ok(read) => {
                        if output_tx.blocking_send(buffer[..read].to_vec()).is_err() {
                            break;
                        }
                    }
                    Err(_) => break,
                }
            }
        })?;

    std::thread::Builder::new()
        .name("admin-terminal-pty-writer".to_string())
        .spawn(move || {
            while let Some(input) = input_rx.blocking_recv() {
                if writer.write_all(&input).is_err() {
                    break;
                }
                let _ = writer.flush();
            }
        })?;

    Ok(TerminalSession {
        master,
        child,
        input_tx,
        output_rx,
    })
}

#[derive(Debug, Clone, Serialize)]
struct ShellSpec {
    program: String,
    args: Vec<String>,
}

fn resolve_shell() -> ShellSpec {
    if cfg!(windows) {
        return windows_shell();
    }
    let shell = std::env::var("SHELL")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "/bin/bash".to_string());
    let args = if shell.ends_with("bash") || shell.ends_with("zsh") {
        vec!["-l".to_string()]
    } else {
        Vec::new()
    };
    ShellSpec {
        program: shell,
        args,
    }
}

fn windows_shell() -> ShellSpec {
    if command_exists("pwsh.exe") {
        return ShellSpec {
            program: "pwsh.exe".to_string(),
            args: vec!["-NoLogo".to_string()],
        };
    }
    if command_exists("powershell.exe") {
        return ShellSpec {
            program: "powershell.exe".to_string(),
            args: vec!["-NoLogo".to_string()],
        };
    }
    ShellSpec {
        program: "cmd.exe".to_string(),
        args: Vec::new(),
    }
}

fn command_exists(command: &str) -> bool {
    std::env::var_os("PATH")
        .is_some_and(|paths| std::env::split_paths(&paths).any(|path| path.join(command).is_file()))
}

fn terminal_size(cols: Option<u16>, rows: Option<u16>) -> PtySize {
    PtySize {
        rows: rows.unwrap_or(DEFAULT_ROWS).clamp(MIN_ROWS, MAX_ROWS),
        cols: cols.unwrap_or(DEFAULT_COLS).clamp(MIN_COLS, MAX_COLS),
        pixel_width: 0,
        pixel_height: 0,
    }
}

async fn send_json(
    sender: &mut futures_util::stream::SplitSink<WebSocket, Message>,
    message: &TerminalServerMessage<'_>,
) -> Result<(), axum::Error> {
    let text = serde_json::to_string(message).unwrap_or_else(|_| {
        "{\"type\":\"error\",\"message\":\"Failed to serialize terminal message\"}".to_string()
    });
    sender.send(Message::Text(text)).await
}

async fn record_terminal_action(
    state: &AppState,
    user_id: Uuid,
    action: &'static str,
    metadata: Value,
) {
    let _ = state
        .user_action_log_repo()
        .record(UserActionLogParams {
            user_id: Some(user_id),
            action,
            category: "system",
            risk_level: "high",
            method: Some("GET"),
            path: Some("/v1/admin/terminal/ws"),
            status_code: Some(i32::from(StatusCode::SWITCHING_PROTOCOLS.as_u16())),
            success: true,
            source: "api",
            target_kind: Some("server_terminal"),
            target_id: Some("local_server"),
            request_id: None,
            ip_hash: None,
            user_agent: None,
            duration_ms: None,
            metadata,
        })
        .await;
}
