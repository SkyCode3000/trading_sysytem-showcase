//! Shared chart snapshot rendering service.

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;

use once_cell::sync::{Lazy, OnceCell};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Child;
use tokio::process::Command;
use tokio::sync::{Mutex, Semaphore};
use uuid::Uuid;

use crate::error::ApiError;
use crate::services::query::{optional_trimmed, optional_trimmed_owned};

const CACHE_VERSION: &str = "chart-render-service-v1";

static DEFAULT_RENDER_SERVICE: Lazy<ChartRenderService> = Lazy::new(ChartRenderService::from_env);

#[derive(Debug, Deserialize, Serialize)]
pub struct RenderChartRequest {
    pub payload: serde_json::Value,
    #[serde(default)]
    pub width: Option<u32>,
    #[serde(default)]
    pub height: Option<u32>,
    #[serde(default)]
    pub device_scale: Option<f64>,
    #[serde(default)]
    pub timeout_ms: Option<u64>,
    #[serde(default)]
    pub wait_ms: Option<u64>,
}

#[derive(Debug, Clone)]
struct RendererPaths {
    script: PathBuf,
    dist: Option<PathBuf>,
    url: Option<String>,
    channel: Option<String>,
}

#[derive(Debug)]
struct RenderWorker {
    url: String,
    child: Child,
}

#[derive(Debug, Deserialize)]
struct WorkerReady {
    ready: bool,
    url: String,
}

#[derive(Debug, Serialize)]
struct WorkerRenderRequest<'a> {
    payload: &'a serde_json::Value,
    output: String,
    width: Option<u32>,
    height: Option<u32>,
    device_scale: Option<f64>,
    timeout_ms: Option<u64>,
    wait_ms: Option<u64>,
}

pub struct ChartRenderService {
    paths: OnceCell<RendererPaths>,
    worker_script: OnceCell<PathBuf>,
    node_cmd: String,
    worker_client: reqwest::Client,
    cache_dir: PathBuf,
    cache_enabled: bool,
    worker_enabled: bool,
    worker: Mutex<Option<RenderWorker>>,
    permits: Arc<Semaphore>,
}

impl ChartRenderService {
    fn from_env() -> Self {
        let concurrency = std::env::var("PINE_RENDER_CONCURRENCY")
            .ok()
            .and_then(|value| value.trim().parse::<usize>().ok())
            .filter(|value| *value > 0)
            .unwrap_or(1);

        Self {
            paths: OnceCell::new(),
            worker_script: OnceCell::new(),
            node_cmd: std::env::var("PINE_RENDER_NODE").unwrap_or_else(|_| "node".to_string()),
            worker_client: reqwest::Client::new(),
            cache_dir: resolve_cache_dir(),
            cache_enabled: !env_flag_enabled("PINE_RENDER_CACHE_DISABLED"),
            worker_enabled: !env_flag_enabled("PINE_RENDER_WORKER_DISABLED"),
            worker: Mutex::new(None),
            permits: Arc::new(Semaphore::new(concurrency)),
        }
    }

    async fn render_to_file(
        &self,
        req: &RenderChartRequest,
        output_path: &Path,
    ) -> Result<(), ApiError> {
        if let Some(parent) = output_path.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|err| ApiError::internal(err.to_string()))?;
        }

        let cache_path = self.cache_path(req)?;
        if let Some(path) = cache_path.as_deref() {
            if copy_if_exists(path, output_path).await? {
                return Ok(());
            }
        }

        let _permit = self
            .permits
            .acquire()
            .await
            .map_err(|err| ApiError::internal(err.to_string()))?;

        if let Some(path) = cache_path.as_deref() {
            if copy_if_exists(path, output_path).await? {
                return Ok(());
            }
        }

        if self.worker_enabled {
            match self.render_with_worker(req, output_path).await {
                Ok(()) => {}
                Err(err) => {
                    tracing::warn!(
                        error = ?err,
                        "persistent chart renderer failed; falling back to one-shot renderer"
                    );
                    self.stop_worker().await;
                    self.render_uncached_to_file(req, output_path).await?;
                }
            }
        } else {
            self.render_uncached_to_file(req, output_path).await?;
        }

        if let Some(path) = cache_path.as_deref() {
            write_cache_copy(output_path, path).await?;
        }

        Ok(())
    }

    async fn render_to_bytes(&self, req: &RenderChartRequest) -> Result<Vec<u8>, ApiError> {
        let output_path = std::env::temp_dir().join(format!("pine_render_{}.png", Uuid::new_v4()));
        self.render_to_file(req, &output_path).await?;
        let bytes = tokio::fs::read(&output_path)
            .await
            .map_err(|err| ApiError::internal(err.to_string()))?;
        let _ = tokio::fs::remove_file(&output_path).await;
        Ok(bytes)
    }

    async fn render_with_worker(
        &self,
        req: &RenderChartRequest,
        output_path: &Path,
    ) -> Result<(), ApiError> {
        let mut worker = self.worker.lock().await;

        let restart = match worker.as_mut() {
            Some(active) => match active.child.try_wait() {
                Ok(Some(status)) => {
                    tracing::warn!(%status, "persistent chart renderer exited");
                    true
                }
                Ok(None) => false,
                Err(err) => {
                    tracing::warn!(error = %err, "failed to inspect chart renderer worker");
                    true
                }
            },
            None => true,
        };

        if restart {
            if let Some(mut active) = worker.take() {
                let _ = active.child.kill().await;
            }
            *worker = Some(self.start_worker().await?);
        }

        let active = worker
            .as_mut()
            .ok_or_else(|| ApiError::internal("Chart renderer worker did not start"))?;
        let request_timeout =
            Duration::from_millis(req.timeout_ms.unwrap_or(20_000).saturating_add(5_000));
        let response = self
            .worker_client
            .post(format!("{}/render", active.url.trim_end_matches('/')))
            .timeout(request_timeout)
            .json(&WorkerRenderRequest {
                payload: &req.payload,
                output: output_path.to_string_lossy().to_string(),
                width: req.width,
                height: req.height,
                device_scale: req.device_scale,
                timeout_ms: req.timeout_ms,
                wait_ms: req.wait_ms,
            })
            .send()
            .await
            .map_err(|err| ApiError::internal(err.to_string()))?;

        if !response.status().is_success() {
            let status = response.status();
            let body = response
                .text()
                .await
                .unwrap_or_else(|_| "failed to read renderer response".to_string());
            return Err(ApiError::internal(format!(
                "Chart renderer worker failed: {status} {body}"
            )));
        }

        Ok(())
    }

    async fn start_worker(&self) -> Result<RenderWorker, ApiError> {
        let paths = self.paths()?;
        let mut cmd = Command::new(&self.node_cmd);
        cmd.arg(self.worker_script()?);

        if let Some(dist) = paths.dist.as_deref() {
            cmd.arg("--dist").arg(dist);
        }
        if let Some(url) = paths.url.as_deref() {
            cmd.arg("--url").arg(url);
        }
        if let Some(channel) = paths.channel.as_deref() {
            cmd.arg("--channel").arg(channel);
        }

        let mut child = cmd
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .kill_on_drop(true)
            .spawn()
            .map_err(|err| ApiError::internal(err.to_string()))?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| ApiError::internal("Chart renderer worker stdout was not piped"))?;
        let mut reader = BufReader::new(stdout);
        let mut line = String::new();

        let bytes = tokio::time::timeout(Duration::from_secs(20), reader.read_line(&mut line))
            .await
            .map_err(|_| ApiError::internal("Timed out waiting for chart renderer worker"))?
            .map_err(|err| ApiError::internal(err.to_string()))?;

        if bytes == 0 {
            let _ = child.kill().await;
            return Err(ApiError::internal(
                "Chart renderer worker exited before reporting readiness",
            ));
        }

        let ready: WorkerReady =
            serde_json::from_str(&line).map_err(|err| ApiError::internal(err.to_string()))?;
        if !ready.ready || optional_trimmed(Some(&ready.url)).is_none() {
            let _ = child.kill().await;
            return Err(ApiError::internal(
                "Chart renderer worker returned invalid readiness payload",
            ));
        }

        Ok(RenderWorker {
            url: ready.url,
            child,
        })
    }

    async fn stop_worker(&self) {
        if let Some(mut active) = self.worker.lock().await.take() {
            let _ = active.child.kill().await;
        }
    }

    async fn render_uncached_to_file(
        &self,
        req: &RenderChartRequest,
        output_path: &Path,
    ) -> Result<(), ApiError> {
        let paths = self.paths()?;
        let input_path = std::env::temp_dir().join(format!("pine_render_{}.json", Uuid::new_v4()));
        let payload =
            serde_json::to_vec(&req.payload).map_err(|err| ApiError::internal(err.to_string()))?;
        tokio::fs::write(&input_path, payload)
            .await
            .map_err(|err| ApiError::internal(err.to_string()))?;

        let mut cmd = Command::new(&self.node_cmd);
        cmd.arg(&paths.script)
            .arg("--input")
            .arg(&input_path)
            .arg("--output")
            .arg(output_path);

        if let Some(dist) = paths.dist.as_deref() {
            cmd.arg("--dist").arg(dist);
        }
        if let Some(url) = paths.url.as_deref() {
            cmd.arg("--url").arg(url);
        }
        if let Some(channel) = paths.channel.as_deref() {
            cmd.arg("--channel").arg(channel);
        }
        if let Some(width) = req.width {
            cmd.arg("--width").arg(width.to_string());
        }
        if let Some(height) = req.height {
            cmd.arg("--height").arg(height.to_string());
        }
        if let Some(scale) = req.device_scale {
            cmd.arg("--device-scale").arg(scale.to_string());
        }
        if let Some(timeout_ms) = req.timeout_ms {
            cmd.arg("--timeout").arg(timeout_ms.to_string());
        }
        if let Some(wait_ms) = req.wait_ms {
            cmd.arg("--wait").arg(wait_ms.to_string());
        }

        let output = cmd
            .output()
            .await
            .map_err(|err| ApiError::internal(err.to_string()))?;

        let _ = tokio::fs::remove_file(&input_path).await;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let stdout = String::from_utf8_lossy(&output.stdout);
            return Err(ApiError::internal(format!(
                "Chart renderer failed: {}\n{}{}",
                output.status, stdout, stderr
            )));
        }

        Ok(())
    }

    fn paths(&self) -> Result<RendererPaths, ApiError> {
        self.paths
            .get_or_try_init(resolve_renderer_paths)
            .map(Clone::clone)
            .map_err(ApiError::internal)
    }

    fn worker_script(&self) -> Result<&PathBuf, ApiError> {
        self.worker_script
            .get_or_try_init(resolve_renderer_worker_script)
            .map_err(ApiError::internal)
    }

    fn cache_path(&self, req: &RenderChartRequest) -> Result<Option<PathBuf>, ApiError> {
        if !self.cache_enabled {
            return Ok(None);
        }

        let mut hasher = Sha256::new();
        hasher.update(CACHE_VERSION.as_bytes());
        hasher.update(&serde_json::to_vec(req).map_err(|err| ApiError::internal(err.to_string()))?);
        let digest = hex::encode(hasher.finalize());
        Ok(Some(self.cache_dir.join(format!("{digest}.png"))))
    }
}

pub async fn render_chart_to_file(
    req: &RenderChartRequest,
    output_path: &Path,
) -> Result<(), ApiError> {
    DEFAULT_RENDER_SERVICE
        .render_to_file(req, output_path)
        .await
}

pub async fn render_chart_to_bytes(req: &RenderChartRequest) -> Result<Vec<u8>, ApiError> {
    DEFAULT_RENDER_SERVICE.render_to_bytes(req).await
}

async fn copy_if_exists(source: &Path, target: &Path) -> Result<bool, ApiError> {
    if !source.is_file() {
        return Ok(false);
    }
    tokio::fs::copy(source, target)
        .await
        .map_err(|err| ApiError::internal(err.to_string()))?;
    Ok(true)
}

async fn write_cache_copy(source: &Path, cache_path: &Path) -> Result<(), ApiError> {
    if let Some(parent) = cache_path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|err| ApiError::internal(err.to_string()))?;
    }
    let tmp = cache_path.with_extension(format!("{}.tmp", Uuid::new_v4()));
    tokio::fs::copy(source, &tmp)
        .await
        .map_err(|err| ApiError::internal(err.to_string()))?;
    if let Err(err) = tokio::fs::rename(&tmp, cache_path).await {
        let _ = tokio::fs::remove_file(&tmp).await;
        if !cache_path.is_file() {
            return Err(ApiError::internal(err.to_string()));
        }
    }
    Ok(())
}

fn resolve_renderer_paths() -> Result<RendererPaths, String> {
    let script = resolve_renderer_script()?;
    let url = std::env::var("PINE_RENDER_URL")
        .ok()
        .and_then(|value| optional_trimmed_owned(Some(&value)));
    let dist = if url.is_some() {
        resolve_frontend_dist().ok()
    } else {
        Some(resolve_frontend_dist()?)
    };
    let channel = std::env::var("PINE_RENDER_BROWSER_CHANNEL")
        .ok()
        .and_then(|value| optional_trimmed_owned(Some(&value)));

    Ok(RendererPaths {
        script,
        dist,
        url,
        channel,
    })
}

fn resolve_renderer_script() -> Result<PathBuf, String> {
    if let Ok(value) = std::env::var("PINE_RENDER_SCRIPT") {
        let path = PathBuf::from(value);
        if path.is_file() {
            return Ok(path);
        }
        return Err(format!("Renderer script not found at {}", path.display()));
    }

    let root = locate_repo_root().ok_or_else(|| "Failed to locate repo root".to_string())?;
    let candidate = root.join("tools").join("render_chart.mjs");
    if candidate.is_file() {
        return Ok(candidate);
    }
    Err(format!(
        "Renderer script not found at {}",
        candidate.display()
    ))
}

fn resolve_renderer_worker_script() -> Result<PathBuf, String> {
    if let Ok(value) = std::env::var("PINE_RENDER_WORKER_SCRIPT") {
        let path = PathBuf::from(value);
        if path.is_file() {
            return Ok(path);
        }
        return Err(format!(
            "Renderer worker script not found at {}",
            path.display()
        ));
    }

    let root = locate_repo_root().ok_or_else(|| "Failed to locate repo root".to_string())?;
    let candidate = root.join("tools").join("render_chart_worker.mjs");
    if candidate.is_file() {
        return Ok(candidate);
    }
    Err(format!(
        "Renderer worker script not found at {}",
        candidate.display()
    ))
}

fn resolve_frontend_dist() -> Result<PathBuf, String> {
    if let Ok(value) = std::env::var("PINE_RENDER_DIST") {
        let path = PathBuf::from(value);
        if path.is_dir() {
            return Ok(path);
        }
        return Err(format!("Frontend dist not found at {}", path.display()));
    }

    let root = locate_repo_root().ok_or_else(|| "Failed to locate repo root".to_string())?;
    let candidate = root.join("frontend").join("dist");
    if candidate.is_dir() {
        return Ok(candidate);
    }
    Err(format!(
        "Frontend dist not found at {}",
        candidate.display()
    ))
}

fn resolve_cache_dir() -> PathBuf {
    if let Ok(value) = std::env::var("PINE_RENDER_CACHE_DIR") {
        let path = PathBuf::from(value);
        if !path.as_os_str().is_empty() {
            return path;
        }
    }
    std::env::temp_dir().join("pine-chart-render-cache")
}

fn locate_repo_root() -> Option<PathBuf> {
    let mut current = std::env::current_dir().ok()?;
    for _ in 0..6 {
        if current.join("frontend").is_dir() && current.join("backend").is_dir() {
            return Some(current);
        }
        if !current.pop() {
            break;
        }
    }
    None
}

fn env_flag_enabled(name: &str) -> bool {
    matches!(
        std::env::var(name)
            .ok()
            .as_deref()
            .map(|value| value.trim().to_ascii_lowercase()),
        Some(value) if matches!(value.as_str(), "1" | "true" | "yes" | "on")
    )
}
