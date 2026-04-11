use super::*;

pub(super) fn resolve_collector_binary_path() -> Option<PathBuf> {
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
