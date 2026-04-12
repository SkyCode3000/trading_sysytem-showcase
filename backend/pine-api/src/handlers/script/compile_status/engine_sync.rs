use super::*;

fn millis_to_datetime(value: Option<i64>) -> Option<DateTime<Utc>> {
    value.and_then(DateTime::<Utc>::from_timestamp_millis)
}

fn compile_kernel_outcome(label: &str, ready: bool, reason: Option<&str>) -> String {
    if ready {
        format!("{label}: ready")
    } else if let Some(reason) = reason {
        format!("{label}: {reason}")
    } else {
        format!("{label}: unavailable")
    }
}

pub(in crate::handlers::script) fn compile_kernel_summary(status: &ScriptCompileStatus) -> String {
    [
        compile_kernel_outcome("exact", status.cuda_ready, status.cuda_reason.as_deref()),
        compile_kernel_outcome(
            "fast",
            status.cuda_fast_ready,
            status.cuda_fast_reason.as_deref(),
        ),
    ]
    .join(" | ")
}

fn compile_status_needs_engine_debug(status: &ScriptCompileStatus) -> bool {
    if status.status == "failed" {
        return !compile_status_is_expected_non_engine_failure(status);
    }

    status.status == "completed"
        && (status.error.is_some()
            || status.cuda_reason.is_some()
            || status.cuda_fast_reason.is_some()
            || !status.cuda_ready
            || !status.cuda_fast_ready)
}

fn compile_status_is_expected_non_engine_failure(status: &ScriptCompileStatus) -> bool {
    compile_status_is_missing_library_source(status)
        || compile_status_is_unsupported_external_data(status)
}

fn compile_status_is_missing_library_source(status: &ScriptCompileStatus) -> bool {
    status
        .error
        .iter()
        .chain(status.message.iter())
        .any(|message| message.contains("Library source not found"))
}

fn compile_status_is_unsupported_external_data(status: &ScriptCompileStatus) -> bool {
    status
        .error
        .iter()
        .chain(status.message.iter())
        .any(|message| {
            message.contains("Unsupported TradingView legacy earnings field `updatetime`")
                || message.contains("Undefined symbol: updatetime")
        })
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
        last_error: status.error.clone(),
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
