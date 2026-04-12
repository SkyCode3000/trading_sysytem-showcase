use super::*;

mod cuda_artifact;
mod ir_artifact;
mod status_updates;

use cuda_artifact::export_cuda_artifacts;
use ir_artifact::persist_ir_artifact;
use status_updates::{mark_failed, mark_stage, mark_success, mark_task_started};

pub(in crate::handlers::script) fn spawn_script_compile_task(
    state: AppState,
    owner_id: Uuid,
    script: ScriptWithCode,
    initial_for_task: ScriptCompileStatus,
) {
    let state_for_task = state.clone();
    let script_for_task = script.clone();
    tokio::spawn(async move {
        let _compile_job_permit = match state_for_task.compile_job_semaphore().acquire_owned().await
        {
            Ok(permit) => permit,
            Err(_) => return,
        };
        let script_id = script_for_task.script.id;
        let version = script_for_task.version;
        let mut status = initial_for_task.clone();
        mark_task_started(&mut status);
        if !publish_compile_status(&state_for_task, owner_id, script_id, status.clone()).await {
            return;
        }

        let compiled = match compile_cached(
            &state_for_task,
            &script_for_task.code,
            &compiler_config_from_state(&state_for_task),
        )
        .await
        {
            Ok(compiled) => compiled,
            Err(err) => {
                mark_failed(&mut status, "Compilation failed.", err.to_string());
                let _ = publish_compile_status(&state_for_task, owner_id, script_id, status).await;
                return;
            }
        };
        let compiled_program = compiled.program.clone();

        mark_stage(
            &mut status,
            "persisting_ir",
            0.32,
            "Saving compiled IR and diagnostics.",
        );
        status.ir_id = Some(compiled.ir_id.clone());
        status.ir_hash = Some(compiled.ir_hash.clone());
        if !publish_compile_status(&state_for_task, owner_id, script_id, status.clone()).await {
            return;
        }

        let ir_artifact = match persist_ir_artifact(
            script_id,
            version,
            script_for_task.script.name.clone(),
            compiled.ir_id.clone(),
            compiled.ir_hash.clone(),
            compiled_program,
        )
        .await
        {
            Ok(artifact) => artifact,
            Err(err) => {
                mark_failed(&mut status, "Failed to persist IR artifacts.", err);
                let _ = publish_compile_status(&state_for_task, owner_id, script_id, status).await;
                return;
            }
        };
        status.artifacts = vec![ir_artifact];

        mark_stage(
            &mut status,
            "checking_cuda_support",
            0.52,
            "Preparing exact and fast CUDA kernel export for the saved script.",
        );
        if !publish_compile_status(&state_for_task, owner_id, script_id, status.clone()).await {
            return;
        }

        let base_artifacts = status.artifacts.clone();
        mark_stage(
            &mut status,
            "native_codegen",
            0.82,
            "Building exact and fast CUDA kernels and PTX.",
        );
        if !publish_compile_status(&state_for_task, owner_id, script_id, status.clone()).await {
            return;
        }

        match export_cuda_artifacts(script_id, version, compiled.program.clone()).await {
            Ok(summary) => {
                let mut all_artifacts = base_artifacts.clone();
                all_artifacts.extend(summary.artifacts);
                status.artifacts = all_artifacts;
                status.cuda_ready = summary.exact_ready;
                status.cuda_fast_ready = summary.fast_ready;
                status.cuda_supported = Some(summary.exact_ready || summary.fast_ready);
                status.cuda_reason = summary.exact_error;
                status.cuda_fast_reason = summary.fast_error;
                status.message = Some(format!(
                    "Native CUDA export finished. {}",
                    compile_kernel_summary(&status)
                ));
                status.updated_at = Utc::now().timestamp_millis();
                if !publish_compile_status(&state_for_task, owner_id, script_id, status.clone())
                    .await
                {
                    return;
                }
            }
            Err(err) => {
                mark_failed(
                    &mut status,
                    "Failed while exporting native CUDA artifacts.",
                    err,
                );
                let _ = publish_compile_status(&state_for_task, owner_id, script_id, status).await;
                return;
            }
        }

        mark_stage(
            &mut status,
            "finalizing_artifacts",
            0.97,
            "Finalizing compile artifacts and GPU diagnostics.",
        );
        if !publish_compile_status(&state_for_task, owner_id, script_id, status.clone()).await {
            return;
        }

        mark_success(&mut status);
        let _ = publish_compile_status(&state_for_task, owner_id, script_id, status).await;
    });
}
