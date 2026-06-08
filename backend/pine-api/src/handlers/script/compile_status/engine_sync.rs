use super::*;

use crate::services::gpu as gpu_service;

fn millis_to_datetime(value: Option<i64>) -> Option<DateTime<Utc>> {
    value.and_then(DateTime::<Utc>::from_timestamp_millis)
}

pub(in crate::handlers::script) fn compile_kernel_summary(status: &ScriptCompileStatus) -> String {
    native_cuda_status_from_compile_status(status).summary()
}

fn compile_status_needs_engine_debug(status: &ScriptCompileStatus) -> bool {
    if status.status == "failed" {
        return !compile_status_is_expected_non_engine_failure(status);
    }

    if compile_status_is_expected_non_engine_cuda_gap(status) {
        return false;
    }

    status.status == "completed"
        && (status.cuda_reason.is_some()
            || status.cuda_fast_reason.is_some()
            || !status.cuda_ready
            || !status.cuda_fast_ready)
}

fn compile_status_is_expected_non_engine_cuda_gap(status: &ScriptCompileStatus) -> bool {
    if status.status != "completed" {
        return false;
    }

    native_cuda_status_from_compile_status(status).gaps_are_expected_non_engine()
}

fn compile_status_is_expected_non_engine_failure(status: &ScriptCompileStatus) -> bool {
    status
        .error
        .iter()
        .chain(status.message.iter())
        .any(|message| message.contains("Library source not found"))
}

fn compile_failure_stage(status: &ScriptCompileStatus) -> Option<String> {
    if status.status == "failed" {
        return (!compile_status_is_expected_non_engine_failure(status))
            .then(|| status.stage.clone());
    }
    if compile_status_needs_engine_debug(status) {
        return Some("native_codegen".to_string());
    }
    None
}

fn compile_failure_message(status: &ScriptCompileStatus) -> Option<String> {
    if status.status == "failed" {
        if compile_status_is_expected_non_engine_failure(status) {
            return None;
        }
        return status.error.clone().or_else(|| status.message.clone());
    }
    if compile_status_needs_engine_debug(status) {
        return status
            .message
            .clone()
            .or_else(|| Some(compile_kernel_summary(status)));
    }
    None
}

pub(in crate::handlers::script) async fn sync_script_engine_status(
    state: &AppState,
    status: &ScriptCompileStatus,
) {
    let Ok(script_id) = Uuid::parse_str(&status.script_id) else {
        return;
    };
    let updated_at = millis_to_datetime(Some(status.updated_at)).unwrap_or_else(Utc::now);
    let cuda_status = native_cuda_status_from_compile_status(status);
    let needs_engine_debug = compile_status_needs_engine_debug(status);
    let failure_at = if needs_engine_debug {
        millis_to_datetime(status.finished_at)
            .or_else(|| millis_to_datetime(Some(status.updated_at)))
            .or_else(|| Some(Utc::now()))
    } else {
        None
    };
    let success_at = if status.status == "completed" && !needs_engine_debug {
        millis_to_datetime(status.finished_at)
            .or_else(|| millis_to_datetime(Some(status.updated_at)))
            .or_else(|| Some(Utc::now()))
    } else {
        None
    };

    let request = ScriptEngineStatusUpsertRequest {
        script_id,
        last_job_id: (!status.job_id.is_empty()).then_some(status.job_id.clone()),
        last_version: Some(status.version),
        last_status: status.status.clone(),
        last_stage: (!status.stage.is_empty()).then_some(status.stage.clone()),
        last_message: status.message.clone(),
        last_error: if status.status == "completed" && !needs_engine_debug {
            None
        } else {
            status.error.clone()
        },
        last_ir_id: status.ir_id.clone(),
        last_ir_hash: status.ir_hash.clone(),
        last_started_at: millis_to_datetime(status.started_at),
        last_finished_at: millis_to_datetime(status.finished_at),
        last_status_updated_at: updated_at,
        last_success_at: success_at,
        last_failure_at: failure_at,
        last_failure_stage: compile_failure_stage(status),
        last_failure_error: compile_failure_message(status),
        failure_count_delta: i64::from(needs_engine_debug),
        engine_debug_required: needs_engine_debug,
    };

    tracing::debug!(
        script_id = %status.script_id,
        status = %status.status,
        exact_ready = cuda_status.exact.ready,
        fast_ready = cuda_status.fast.ready,
        cuda_expected_non_engine_gap = cuda_status.gaps_are_expected_non_engine(),
        "syncing script engine status from compile CUDA summary"
    );

    if let Err(error) = state
        .script_engine_status_repo()
        .upsert_compile_status(request)
        .await
    {
        tracing::warn!(
            script_id = %status.script_id,
            error = %error,
            "failed to sync script engine status"
        );
    }
}

fn native_cuda_status_from_compile_status(
    status: &ScriptCompileStatus,
) -> gpu_service::NativeCudaKernelsStatus {
    gpu_service::native_cuda_kernels_status(
        status.cuda_ready,
        status.cuda_reason.as_deref(),
        status.cuda_fast_ready,
        status.cuda_fast_reason.as_deref(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn compile_status(status: &str) -> ScriptCompileStatus {
        ScriptCompileStatus {
            job_id: "job".to_string(),
            script_id: Uuid::new_v4().to_string(),
            script_name: "test".to_string(),
            version: 1,
            status: status.to_string(),
            stage: status.to_string(),
            progress: Some(1.0),
            message: None,
            ir_id: None,
            ir_hash: None,
            cuda_ready: true,
            cuda_fast_ready: true,
            cuda_supported: Some(true),
            cuda_reason: None,
            cuda_fast_reason: None,
            artifacts: Vec::new(),
            created_at: 0,
            updated_at: 0,
            started_at: None,
            finished_at: Some(0),
            error: None,
        }
    }

    #[test]
    fn completed_status_with_stale_error_does_not_require_engine_debug() {
        let mut status = compile_status("completed");
        status.error = Some("old parser error from previous run".to_string());

        assert!(!compile_status_needs_engine_debug(&status));
        assert_eq!(compile_failure_stage(&status), None);
        assert_eq!(compile_failure_message(&status), None);
    }

    #[test]
    fn completed_status_with_native_gap_still_requires_engine_debug() {
        let mut status = compile_status("completed");
        status.cuda_fast_ready = false;
        status.cuda_fast_reason = Some("unsupported feature".to_string());

        assert!(compile_status_needs_engine_debug(&status));
        assert_eq!(
            compile_failure_stage(&status).as_deref(),
            Some("native_codegen")
        );
        assert_eq!(
            compile_failure_message(&status).as_deref(),
            Some("exact: ready | fast: unsupported feature")
        );
    }

    #[test]
    fn completed_non_strategy_native_gap_is_not_engine_debug() {
        let mut status = compile_status("completed");
        status.cuda_ready = false;
        status.cuda_fast_ready = false;
        status.cuda_supported = Some(false);
        status.cuda_reason = Some("native codegen supports strategy programs only".to_string());
        status.cuda_fast_reason =
            Some("native codegen supports strategy programs only".to_string());

        assert!(!compile_status_needs_engine_debug(&status));
        assert_eq!(compile_failure_stage(&status), None);
        assert_eq!(compile_failure_message(&status), None);
    }

    #[test]
    fn missing_library_failure_is_not_engine_debug() {
        let mut status = compile_status("failed");
        status.error = Some("Library source not found for jason5480/time_filters/5".to_string());

        assert!(!compile_status_needs_engine_debug(&status));
        assert_eq!(compile_failure_stage(&status), None);
        assert_eq!(compile_failure_message(&status), None);
    }

    #[test]
    fn unsupported_feature_failure_requires_engine_debug() {
        let mut status = compile_status("failed");
        status.error = Some("Undefined symbol: some_new_tv_feature".to_string());

        assert!(compile_status_needs_engine_debug(&status));
        assert_eq!(compile_failure_stage(&status).as_deref(), Some("failed"));
        assert_eq!(
            compile_failure_message(&status).as_deref(),
            Some("Undefined symbol: some_new_tv_feature")
        );
    }
}
