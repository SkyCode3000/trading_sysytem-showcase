use std::path::PathBuf;
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

fn main() {
    register_git_rerun_paths();

    let git_sha = Command::new("git")
        .args(["rev-parse", "--short=12", "HEAD"])
        .output()
        .ok()
        .filter(|output| output.status.success())
        .map(|output| String::from_utf8_lossy(&output.stdout).trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "unknown".to_string());

    let build_unix_seconds = std::env::var("SOURCE_DATE_EPOCH")
        .ok()
        .and_then(|value| value.parse::<u64>().ok())
        .unwrap_or_else(|| {
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|duration| duration.as_secs())
                .unwrap_or(0)
        });

    println!("cargo:rustc-env=PINE_BUILD_GIT_SHA={git_sha}");
    println!("cargo:rustc-env=PINE_BUILD_UNIX_SECONDS={build_unix_seconds}");
    println!("cargo:rerun-if-env-changed=SOURCE_DATE_EPOCH");
}

fn register_git_rerun_paths() {
    println!("cargo:rerun-if-changed=build.rs");

    let Some(head_path) = git_path("HEAD") else {
        return;
    };
    println!("cargo:rerun-if-changed={}", head_path.display());

    let Ok(head) = std::fs::read_to_string(&head_path) else {
        return;
    };
    let Some(ref_name) = head.strip_prefix("ref:").map(str::trim) else {
        return;
    };

    let Some(ref_path) = git_path(ref_name) else {
        return;
    };
    println!("cargo:rerun-if-changed={}", ref_path.display());
}

fn git_path(path: &str) -> Option<PathBuf> {
    let output = Command::new("git")
        .args(["rev-parse", "--git-path", path])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if path.is_empty() {
        None
    } else {
        Some(PathBuf::from(path))
    }
}
