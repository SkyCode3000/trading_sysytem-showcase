use super::engine_sync::sync_script_engine_status;
use super::events::emit_compile_status_event;
use super::storage::persist_compile_status;
use super::*;

pub(in crate::handlers::script) async fn publish_compile_status(
    state: &AppState,
    owner_id: Uuid,
    script_id: Uuid,
    status: ScriptCompileStatus,
) -> bool {
    let updated = state
        .compile_jobs()
        .replace_if_current(script_id, &status.job_id, status.clone())
        .await;
    if !updated {
        return false;
    }
    persist_compile_status(&status);
    emit_compile_status_event(state, owner_id, &status);
    sync_script_engine_status(state, &status).await;
    true
}
