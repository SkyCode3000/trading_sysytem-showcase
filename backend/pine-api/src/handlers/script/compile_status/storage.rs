use super::*;

pub(in crate::handlers::script) fn artifact_download_url(
    script_id: Uuid,
    artifact_id: &str,
) -> String {
    format!("/v1/scripts/{script_id}/artifacts/{artifact_id}")
}

fn compile_status_path(script_id: Uuid, version: i32) -> PathBuf {
    script_artifacts_dir(script_id, version).join(COMPILE_STATUS_FILE)
}

pub(in crate::handlers::script) fn persist_compile_status(status: &ScriptCompileStatus) {
    let script_id = match Uuid::parse_str(&status.script_id) {
        Ok(value) => value,
        Err(_) => return,
    };
    let dir = script_artifacts_dir(script_id, status.version);
    if std::fs::create_dir_all(&dir).is_err() {
        return;
    }
    let path = dir.join(COMPILE_STATUS_FILE);
    let Ok(bytes) = serde_json::to_vec_pretty(status) else {
        return;
    };
    let _ = std::fs::write(path, bytes);
}

pub(in crate::handlers::script) fn load_compile_status_from_disk(
    script_id: Uuid,
    version: i32,
) -> Option<ScriptCompileStatus> {
    let path = compile_status_path(script_id, version);
    let bytes = std::fs::read(path).ok()?;
    serde_json::from_slice(&bytes).ok()
}
