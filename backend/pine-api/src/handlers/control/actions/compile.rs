use serde_json::json;
use uuid::Uuid;

use super::types::ActionExecution;
use crate::handlers::control::context::ControlContext;
use crate::handlers::script::queue_owned_script_compile;
use crate::state::AppState;

pub(super) async fn execute_compile(
    state: &AppState,
    user_id: Uuid,
    context: &ControlContext,
) -> ActionExecution {
    if matches!(context.compile_status.status.as_str(), "queued" | "running") {
        let mut execution = ActionExecution::accepted("compile", "Compile is already queued.");
        execution.outcome = "noop".to_string();
        execution.applied = false;
        execution.compile_job_id = Some(context.compile_status.job_id.clone());
        return execution;
    }

    let status = queue_owned_script_compile(state, user_id, context.script.clone()).await;
    let mut execution = ActionExecution::accepted("compile", "Queued saved strategy compile.");
    execution.compile_job_id = Some(status.job_id);
    execution.metadata = json!({
        "compile_status": status.status,
        "compile_stage": status.stage,
        "script_version": status.version,
    });
    execution
}
