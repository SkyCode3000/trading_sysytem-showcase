//! Chart render endpoint

use std::path::{Path, PathBuf};

use axum::{
    extract::State,
    http::{HeaderMap, HeaderValue, StatusCode},
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use tokio::process::Command;
use uuid::Uuid;

use super::common::{error_response, ErrorResponse};
use crate::error::ApiError;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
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

pub async fn render_chart_to_file(
    req: &RenderChartRequest,
    output_path: &Path,
) -> Result<(), ApiError> {
    let script = resolve_renderer_script().map_err(ApiError::internal)?;
    let dist = resolve_frontend_dist().map_err(ApiError::internal)?;
    let node_cmd = std::env::var("PINE_RENDER_NODE").unwrap_or_else(|_| "node".to_string());

    let tmp_dir = std::env::temp_dir();
    let id = Uuid::new_v4().to_string();
    let input_path = tmp_dir.join(format!("pine_render_{id}.json"));

    let payload =
        serde_json::to_vec(&req.payload).map_err(|err| ApiError::internal(err.to_string()))?;
    tokio::fs::write(&input_path, payload)
        .await
        .map_err(|err| ApiError::internal(err.to_string()))?;

    if let Some(parent) = output_path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|err| ApiError::internal(err.to_string()))?;
    }

    let mut cmd = Command::new(node_cmd);
    cmd.arg(script)
        .arg("--input")
        .arg(&input_path)
        .arg("--output")
        .arg(output_path)
        .arg("--dist")
        .arg(dist);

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
    if let Ok(url) = std::env::var("PINE_RENDER_URL") {
        if !url.trim().is_empty() {
            cmd.arg("--url").arg(url);
        }
    }
    if let Ok(channel) = std::env::var("PINE_RENDER_BROWSER_CHANNEL") {
        if !channel.trim().is_empty() {
            cmd.arg("--channel").arg(channel);
        }
    }

    let output = cmd
        .output()
        .await
        .map_err(|err| ApiError::internal(err.to_string()))?;

    let _ = cleanup_temp(&input_path, Path::new("")).await;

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

pub async fn render_chart_to_bytes(req: &RenderChartRequest) -> Result<Vec<u8>, ApiError> {
    let tmp_dir = std::env::temp_dir();
    let id = Uuid::new_v4().to_string();
    let output_path = tmp_dir.join(format!("pine_render_{id}.png"));
    render_chart_to_file(req, &output_path).await?;
    let bytes = tokio::fs::read(&output_path)
        .await
        .map_err(|err| ApiError::internal(err.to_string()))?;
    let _ = cleanup_temp(Path::new(""), &output_path).await;
    Ok(bytes)
}

pub async fn render_chart(
    State(_state): State<AppState>,
    Json(req): Json<RenderChartRequest>,
) -> Result<impl IntoResponse, (StatusCode, Json<ErrorResponse>)> {
    let bytes = render_chart_to_bytes(&req).await.map_err(error_response)?;

    let mut headers = HeaderMap::new();
    headers.insert(
        axum::http::header::CONTENT_TYPE,
        HeaderValue::from_static("image/png"),
    );

    Ok((headers, bytes))
}

async fn cleanup_temp(input: &Path, output: &Path) -> std::io::Result<()> {
    if !input.as_os_str().is_empty() {
        let _ = tokio::fs::remove_file(input).await;
    }
    if !output.as_os_str().is_empty() {
        let _ = tokio::fs::remove_file(output).await;
    }
    Ok(())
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
