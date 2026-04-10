use std::fs;
use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;

use anyhow::{anyhow, Context};
use chrono::Utc;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sysinfo::{Pid, Signal, System};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

use crate::config::AppConfig;
use crate::paths::{repo_root_dir, tradingview_collector_service_state_path};

const DEFAULT_COLLECTOR_PORT: u16 = 509;
const HEALTHCHECK_TIMEOUT_MS: u64 = 2_500;
const STARTUP_WAIT_MS: u64 = 10_000;

#[derive(Debug)]
struct ManagedCollectorProcess {
    child: Child,
    pid: u32,
    started_at: i64,
    executable_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PersistedCollectorProcess {
    pid: u32,
    started_at: i64,
    executable_path: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct TradingViewCollectorServiceSnapshot {
    pub state: String,
    pub reachable: bool,
    pub launched_by_app: bool,
    pub pid: Option<u32>,
    pub started_at: Option<i64>,
    pub service_url: String,
    pub executable_path: Option<String>,
    pub last_error: Option<String>,
}

#[derive(Debug)]
pub struct TradingViewCollectorServiceManager {
    bind_host: String,
    health_url: String,
    service_url: String,
    state_path: PathBuf,
    http: Client,
    process: Mutex<Option<ManagedCollectorProcess>>,
}

impl TradingViewCollectorServiceManager {
    pub fn new(config: &AppConfig) -> Self {
        let bind_host =
            std::env::var("PINE_TV_COLLECTOR_HOST").unwrap_or_else(|_| config.server.host.clone());
        let port = std::env::var("PINE_TV_COLLECTOR_PORT")
            .ok()
            .and_then(|value| value.parse::<u16>().ok())
            .unwrap_or(DEFAULT_COLLECTOR_PORT);
        let service_host = loopback_host(&bind_host);
        let service_url = format!("http://{service_host}:{port}");
        let health_url = format!("{service_url}/health");
        let http = Client::builder()
            .timeout(Duration::from_millis(HEALTHCHECK_TIMEOUT_MS))
            .build()
            .unwrap_or_else(|_| Client::new());

        Self {
            bind_host,
            health_url,
            service_url,
            state_path: tradingview_collector_service_state_path(),
            http,
            process: Mutex::new(None),
        }
    }

    pub async fn status(&self) -> TradingViewCollectorServiceSnapshot {
        self.reconcile_managed_process().await;

        let persisted = self.load_persisted_process();
        if persisted
            .as_ref()
            .is_some_and(|record| !is_pid_running(record.pid))
        {
            self.clear_persisted_process();
        }
        let persisted = persisted.filter(|record| is_pid_running(record.pid));

        let reachable = self.is_reachable().await;
        let launched_by_app = persisted.is_some();
        let state = if launched_by_app && reachable {
            "online"
        } else if launched_by_app {
            "starting"
        } else if reachable {
            "external"
        } else {
            "offline"
        };

        TradingViewCollectorServiceSnapshot {
            state: state.to_string(),
            reachable,
            launched_by_app,
            pid: persisted.as_ref().map(|record| record.pid),
            started_at: persisted.as_ref().map(|record| record.started_at),
            service_url: self.service_url.clone(),
            executable_path: persisted.map(|record| record.executable_path),
            last_error: if launched_by_app && !reachable {
                Some("Collector process is starting or not responding yet.".to_string())
            } else {
                None
            },
        }
    }

    pub async fn start(&self) -> anyhow::Result<TradingViewCollectorServiceSnapshot> {
        let current = self.status().await;
        if current.reachable || current.launched_by_app {
            return Ok(current);
        }

        let executable = self.ensure_binary().await?;
        let started_at = Utc::now().timestamp_millis();
        let mut command = Command::new(&executable);
        command
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .kill_on_drop(false)
            .env("PINE_TV_COLLECTOR_HOST", &self.bind_host)
            .env(
                "PINE_TV_COLLECTOR_PORT",
                self.service_url
                    .rsplit(':')
                    .next()
                    .unwrap_or("509")
                    .to_string(),
            );
        apply_no_window(&mut command);

        let child = command
            .spawn()
            .with_context(|| format!("Failed to launch {}", executable.display()))?;
        let pid = child
            .id()
            .ok_or_else(|| anyhow!("Collector process pid is unavailable after spawn"))?;
        let record = PersistedCollectorProcess {
            pid,
            started_at,
            executable_path: executable.display().to_string(),
        };
        self.persist_process(&record);
        let mut guard = self.process.lock().await;
        *guard = Some(ManagedCollectorProcess {
            child,
            pid,
            started_at,
            executable_path: record.executable_path.clone(),
        });
        drop(guard);

        self.wait_until_reachable().await;
        Ok(self.status().await)
    }

    pub async fn stop(&self) -> anyhow::Result<TradingViewCollectorServiceSnapshot> {
        self.reconcile_managed_process().await;
        let persisted = self.load_persisted_process();

        if let Some(record) = persisted {
            {
                let mut guard = self.process.lock().await;
                if let Some(managed) = guard.as_mut() {
                    let _ = managed.child.kill().await;
                }
                *guard = None;
            }

            if is_pid_running(record.pid) {
                kill_pid(record.pid)
                    .with_context(|| format!("Failed to stop collector process {}", record.pid))?;
            }

            self.clear_persisted_process();
            self.wait_until_stopped().await;
            return Ok(self.status().await);
        }

        let current = self.status().await;
        if current.reachable {
            return Err(anyhow!(
                "Collector service is running externally and cannot be stopped from the main app."
            ));
        }

        Ok(current)
    }

    async fn reconcile_managed_process(&self) {
        let mut guard = self.process.lock().await;
        let mut should_clear = false;

        if let Some(managed) = guard.as_mut() {
            match managed.child.try_wait() {
                Ok(Some(_)) => should_clear = true,
                Ok(None) => {}
                Err(_) => should_clear = true,
            }
        }

        if should_clear {
            *guard = None;
            self.clear_persisted_process();
        }
    }

    async fn is_reachable(&self) -> bool {
        match self.http.get(&self.health_url).send().await {
            Ok(response) => response.status().is_success(),
            Err(_) => false,
        }
    }

    async fn wait_until_reachable(&self) {
        let deadline = std::time::Instant::now() + Duration::from_millis(STARTUP_WAIT_MS);
        while std::time::Instant::now() < deadline {
            if self.is_reachable().await {
                return;
            }
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
    }

    async fn wait_until_stopped(&self) {
        let deadline = std::time::Instant::now() + Duration::from_secs(5);
        while std::time::Instant::now() < deadline {
            if !self.is_reachable().await {
                return;
            }
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
    }

    fn load_persisted_process(&self) -> Option<PersistedCollectorProcess> {
        let content = fs::read_to_string(&self.state_path).ok()?;
        serde_json::from_str(&content).ok()
    }

    fn persist_process(&self, record: &PersistedCollectorProcess) {
        if let Some(parent) = self.state_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(payload) = serde_json::to_string_pretty(record) {
            let _ = fs::write(&self.state_path, payload);
        }
    }

    fn clear_persisted_process(&self) {
        let _ = fs::remove_file(&self.state_path);
    }

    async fn ensure_binary(&self) -> anyhow::Result<PathBuf> {
        if let Some(path) = resolve_collector_binary_path() {
            return Ok(path);
        }

        let repo_root = repo_root_dir()
            .ok_or_else(|| anyhow!("Could not locate repository root for collector build"))?;
        let backend_dir = repo_root.join("backend");
        let mut build = Command::new("cargo");
        build
            .arg("build")
            .arg("-p")
            .arg("pine-api")
            .arg("--bin")
            .arg("pine-tv-collector")
            .current_dir(&backend_dir)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        apply_no_window(&mut build);
        let status = build
            .status()
            .await
            .context("Failed to build pine-tv-collector")?;
        if !status.success() {
            return Err(anyhow!(
                "Building pine-tv-collector failed with status {}",
                status
            ));
        }

        resolve_collector_binary_path()
            .ok_or_else(|| anyhow!("pine-tv-collector binary was not found after build"))
    }
}

fn resolve_collector_binary_path() -> Option<PathBuf> {
    if let Ok(path) = std::env::var("PINE_TV_COLLECTOR_BIN") {
        let candidate = PathBuf::from(path);
        if candidate.is_file() {
            return Some(candidate);
        }
    }

    let executable_name = if cfg!(windows) {
        "pine-tv-collector.exe"
    } else {
        "pine-tv-collector"
    };

    let mut candidates = Vec::new();

    if let Ok(current_exe) = std::env::current_exe() {
        if let Some(parent) = current_exe.parent() {
            candidates.push(parent.join(executable_name));
        }
    }

    if let Some(repo_root) = repo_root_dir() {
        candidates.push(
            repo_root
                .join("backend")
                .join("target")
                .join("debug")
                .join(executable_name),
        );
        candidates.push(
            repo_root
                .join("backend")
                .join("target")
                .join("release")
                .join(executable_name),
        );
    }

    candidates.into_iter().find(|candidate| candidate.is_file())
}

fn loopback_host(value: &str) -> String {
    match value.trim() {
        "" | "0.0.0.0" | "::" | "[::]" => "127.0.0.1".to_string(),
        other => other.to_string(),
    }
}

fn is_pid_running(pid: u32) -> bool {
    let system = System::new_all();
    system.process(Pid::from_u32(pid)).is_some()
}

fn kill_pid(pid: u32) -> anyhow::Result<()> {
    let system = System::new_all();
    let process = system
        .process(Pid::from_u32(pid))
        .ok_or_else(|| anyhow!("Collector process {} is no longer running", pid))?;

    if process.kill_with(Signal::Kill).unwrap_or(false) || process.kill() {
        return Ok(());
    }

    Err(anyhow!("OS refused to terminate collector process {}", pid))
}

#[cfg(windows)]
fn apply_no_window(command: &mut Command) {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn apply_no_window(_command: &mut Command) {}
