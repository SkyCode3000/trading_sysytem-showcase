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

pub fn strategy_artifacts_dir(strategy_id: Uuid, version: i32) -> PathBuf {
    server_runtime_root_dir()
        .join("strategy-artifacts")
        .join(strategy_id.to_string())
        .join(format!("v{version}"))
}

pub fn tradingview_preview_cache_dir() -> PathBuf {
    server_data_dir().join("tradingview-previews")
}
