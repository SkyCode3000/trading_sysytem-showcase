use std::path::PathBuf;
use uuid::Uuid;

fn executable_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(|parent| parent.to_path_buf()))
        .or_else(|| std::env::current_dir().ok())
        .unwrap_or_else(|| PathBuf::from("."))
}

pub fn server_runtime_root_dir() -> PathBuf {
    executable_dir()
}

pub fn server_data_dir() -> PathBuf {
    server_runtime_root_dir().join("data")
}

pub fn script_artifacts_dir(script_id: Uuid, version: i32) -> PathBuf {
    server_runtime_root_dir()
        .join("script-artifacts")
        .join(script_id.to_string())
        .join(format!("v{version}"))
}

pub fn tradingview_preview_cache_dir() -> PathBuf {
    server_data_dir().join("tradingview-previews")
}

pub fn tradingview_collector_service_state_path() -> PathBuf {
    server_data_dir().join("tradingview-collector-service.json")
}

pub fn tradingview_golden_corpus_dir() -> PathBuf {
    std::env::var("PINE_TV_GOLDEN_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            repo_root_dir()
                .map(|root| root.join("workspaces").join("tradingview_goldens"))
                .unwrap_or_else(|| server_data_dir().join("tradingview-goldens"))
        })
}

pub fn repo_root_dir() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(current) = std::env::current_dir() {
        candidates.push(current);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidates.push(parent.to_path_buf());
        }
    }

    for mut current in candidates {
        for _ in 0..8 {
            if current.join("backend").is_dir()
                && current.join("frontend").is_dir()
                && current.join("tools").is_dir()
            {
                return Some(current);
            }
            if !current.pop() {
                break;
            }
        }
    }
    None
}

pub fn tradingview_direct_runner_dir() -> Option<PathBuf> {
    repo_root_dir().map(|root| {
        root.join("tools")
            .join("tradingview")
            .join("tv-direct-runner")
    })
}
