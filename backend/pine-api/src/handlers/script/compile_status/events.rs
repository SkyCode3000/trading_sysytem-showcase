use super::*;

pub(in crate::handlers::script) fn emit_compile_status_event(
    state: &AppState,
    user_id: Uuid,
    status: &ScriptCompileStatus,
) {
    state.emit_event(AppEvent::new(
        user_id,
        AppEventPayload::ScriptCompileUpdate {
            script_id: status.script_id.clone(),
            script_name: status.script_name.clone(),
            version: status.version,
            job_id: status.job_id.clone(),
            status: status.status.clone(),
            stage: status.stage.clone(),
            progress: status.progress,
            message: status.message.clone(),
            ir_id: status.ir_id.clone(),
            cuda_ready: status.cuda_ready,
            cuda_fast_ready: status.cuda_fast_ready,
            cuda_supported: status.cuda_supported,
            cuda_reason: status.cuda_reason.clone(),
            cuda_fast_reason: status.cuda_fast_reason.clone(),
            error: status.error.clone(),
            created_at: status.created_at,
            updated_at: status.updated_at,
            started_at: status.started_at,
            finished_at: status.finished_at,
            artifacts: status.artifacts.clone(),
        },
    ));
}
