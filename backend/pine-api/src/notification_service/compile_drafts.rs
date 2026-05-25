use super::*;

impl NotificationService {
    pub(super) fn build_compile_draft(
        &self,
        preferences: &NotificationPreferences,
        ctx: CompileNotificationContext<'_>,
    ) -> Option<NotificationDraft> {
        if !preferences.script_compile_enabled {
            return None;
        }

        match ctx.status {
            "queued" => {
                if !preferences.script_compile_queued_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "script_compile",
                    routing_kind: "health",
                    severity: "info",
                    title: format!("Compile queued: {}", ctx.script_name),
                    message: ctx.message.map(str::to_string).unwrap_or_else(|| {
                        "Saved script was queued for background compilation.".to_string()
                    }),
                    source_kind: Some("script".to_string()),
                    source_id: Some(ctx.script_id.to_string()),
                    dedupe_key: Some(format!("compile:{}:queued", ctx.job_id)),
                    payload: json!({
                        "status": ctx.status,
                        "script_id": ctx.script_id,
                        "script_name": ctx.script_name,
                        "version": ctx.version,
                        "job_id": ctx.job_id,
                    }),
                })
            }
            "running" => {
                if !preferences.script_compile_started_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "script_compile",
                    routing_kind: "health",
                    severity: "info",
                    title: format!("Compile started: {}", ctx.script_name),
                    message: ctx.message.map(str::to_string).unwrap_or_else(|| {
                        "Background compilation pipeline is now running.".to_string()
                    }),
                    source_kind: Some("script".to_string()),
                    source_id: Some(ctx.script_id.to_string()),
                    dedupe_key: Some(format!("compile:{}:running", ctx.job_id)),
                    payload: json!({
                        "status": ctx.status,
                        "script_id": ctx.script_id,
                        "script_name": ctx.script_name,
                        "version": ctx.version,
                        "job_id": ctx.job_id,
                    }),
                })
            }
            "completed" => {
                if !preferences.script_compile_completed_enabled {
                    return None;
                }
                let backend_summary = match (ctx.cuda_ready, ctx.cuda_fast_ready) {
                    (true, true) => "CUDA exact and fast artifacts are ready.",
                    (true, false) => "CUDA exact artifacts are ready.",
                    (false, true) => "CUDA fast artifacts are ready.",
                    _ => "Artifacts are ready.",
                };
                Some(NotificationDraft {
                    category: "script_compile",
                    routing_kind: "health",
                    severity: "success",
                    title: format!("Compiled: {}", ctx.script_name),
                    message: format!(
                    "Version {} finished successfully. {} artifact(s) generated. {backend_summary}",
                    ctx.version, ctx.artifact_count
                ),
                    source_kind: Some("script".to_string()),
                    source_id: Some(ctx.script_id.to_string()),
                    dedupe_key: Some(format!("compile:{}:completed", ctx.job_id)),
                    payload: json!({
                        "status": ctx.status,
                        "script_id": ctx.script_id,
                        "script_name": ctx.script_name,
                        "version": ctx.version,
                        "job_id": ctx.job_id,
                        "artifact_count": ctx.artifact_count,
                    }),
                })
            }
            "failed" => {
                if !preferences.script_compile_failed_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "script_compile",
                    routing_kind: "health",
                    severity: "error",
                    title: format!("Compile failed: {}", ctx.script_name),
                    message: ctx
                        .error
                        .or(ctx.message)
                        .map(str::to_string)
                        .unwrap_or_else(|| {
                            format!("Version {} failed during compilation.", ctx.version)
                        }),
                    source_kind: Some("script".to_string()),
                    source_id: Some(ctx.script_id.to_string()),
                    dedupe_key: Some(format!("compile:{}:failed", ctx.job_id)),
                    payload: json!({
                        "status": ctx.status,
                        "script_id": ctx.script_id,
                        "script_name": ctx.script_name,
                        "version": ctx.version,
                        "job_id": ctx.job_id,
                        "error": ctx.error,
                    }),
                })
            }
            _ => None,
        }
    }
}
