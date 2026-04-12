use super::*;

pub(super) fn mark_task_started(status: &mut ScriptCompileStatus) {
    let now = Utc::now().timestamp_millis();
    status.status = "running".to_string();
    status.stage = "compiling_ir".to_string();
    status.progress = Some(0.12);
    status.message = Some("Compiling Pine script to IR.".to_string());
    status.error = None;
    status.cuda_reason = None;
    status.cuda_fast_reason = None;
    status.started_at = Some(now);
    status.updated_at = now;
}

pub(super) fn mark_stage(
    status: &mut ScriptCompileStatus,
    stage: &str,
    progress: f64,
    message: &str,
) {
    status.stage = stage.to_string();
    status.progress = Some(progress);
    status.message = Some(message.to_string());
    status.updated_at = Utc::now().timestamp_millis();
}

pub(super) fn mark_failed(status: &mut ScriptCompileStatus, message: &str, error: String) {
    let failed_at = Utc::now().timestamp_millis();
    status.status = "failed".to_string();
    status.progress = Some(1.0);
    status.message = Some(message.to_string());
    status.error = Some(error);
    status.updated_at = failed_at;
    status.finished_at = Some(failed_at);
}

pub(super) fn mark_success(status: &mut ScriptCompileStatus) {
    let finished_at = Utc::now().timestamp_millis();
    status.status = "completed".to_string();
    status.stage = "completed".to_string();
    status.progress = Some(1.0);
    status.message = Some(format!(
        "Compile pipeline finished. {}",
        compile_kernel_summary(status)
    ));
    status.cuda_supported = Some(status.cuda_ready || status.cuda_fast_ready);
    status.error = None;
    status.updated_at = finished_at;
    status.finished_at = Some(finished_at);
}
