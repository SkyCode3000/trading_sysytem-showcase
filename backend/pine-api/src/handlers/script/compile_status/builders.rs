use super::storage::load_compile_status_from_disk;
use super::*;

pub(in crate::handlers::script) fn build_status(
    script: &ScriptWithCode,
    job_id: Uuid,
    status: &str,
    stage: &str,
    progress: Option<f64>,
    message: Option<String>,
) -> ScriptCompileStatus {
    let now = Utc::now().timestamp_millis();
    ScriptCompileStatus {
        job_id: job_id.to_string(),
        script_id: script.script.id.to_string(),
        script_name: script.script.name.clone(),
        version: script.version,
        status: status.to_string(),
        stage: stage.to_string(),
        progress,
        message,
        ir_id: None,
        ir_hash: None,
        cuda_ready: false,
        cuda_fast_ready: false,
        cuda_supported: None,
        cuda_reason: None,
        cuda_fast_reason: None,
        artifacts: Vec::new(),
        created_at: now,
        updated_at: now,
        started_at: None,
        finished_at: None,
        error: None,
    }
}

pub(crate) fn script_compile_status_or_default(script: &ScriptWithCode) -> ScriptCompileStatus {
    if let Some(mut status) = load_compile_status_from_disk(script.script.id, script.version) {
        if matches!(status.status.as_str(), "queued" | "running") {
            let now = Utc::now().timestamp_millis();
            status.status = "not_started".to_string();
            status.stage = "interrupted".to_string();
            status.progress = Some(0.0);
            status.message = Some(
                "Previous background compilation was interrupted before it finished.".to_string(),
            );
            status.updated_at = now;
            status.started_at = None;
            status.finished_at = None;
            status.error = None;
        }
        return status;
    }

    {
        let now = Utc::now().timestamp_millis();
        ScriptCompileStatus {
            job_id: String::new(),
            script_id: script.script.id.to_string(),
            script_name: script.script.name.clone(),
            version: script.version,
            status: "not_started".to_string(),
            stage: "idle".to_string(),
            progress: Some(0.0),
            message: Some(
                "No background compilation has been started for this saved version yet."
                    .to_string(),
            ),
            ir_id: None,
            ir_hash: None,
            cuda_ready: false,
            cuda_fast_ready: false,
            cuda_supported: None,
            cuda_reason: None,
            cuda_fast_reason: None,
            artifacts: Vec::new(),
            created_at: now,
            updated_at: now,
            started_at: None,
            finished_at: None,
            error: None,
        }
    }
}
