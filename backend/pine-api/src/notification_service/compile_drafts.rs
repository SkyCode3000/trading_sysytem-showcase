use super::*;

impl NotificationService {
    pub(super) fn build_compile_draft(
        &self,
        preferences: &NotificationPreferences,
        ctx: CompileNotificationContext<'_>,
    ) -> Option<NotificationDraft> {
        if !preferences.strategy_compile_enabled {
            return None;
        }

        match ctx.status {
            "queued" => {
                if !preferences.strategy_compile_queued_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "strategy_compile",
                    severity: "info",
                    title: format!("Compile queued: {}", ctx.strategy_name),
                    message: ctx.message.map(str::to_string).unwrap_or_else(|| {
                        "Saved script was queued for background compilation.".to_string()
                    }),
                    source_kind: Some("strategy".to_string()),
                    source_id: Some(ctx.strategy_id.to_string()),
                    dedupe_key: Some(format!("compile:{}:queued", ctx.job_id)),
                    payload: json!({
                        "status": ctx.status,
                        "strategy_id": ctx.strategy_id,
                        "strategy_name": ctx.strategy_name,
                        "version": ctx.version,
                        "job_id": ctx.job_id,
                    }),
                })
            }
            "running" => {
                if !preferences.strategy_compile_started_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "strategy_compile",
                    severity: "info",
                    title: format!("Compile started: {}", ctx.strategy_name),
                    message: ctx.message.map(str::to_string).unwrap_or_else(|| {
                        "Background compilation pipeline is now running.".to_string()
                    }),
                    source_kind: Some("strategy".to_string()),
                    source_id: Some(ctx.strategy_id.to_string()),
                    dedupe_key: Some(format!("compile:{}:running", ctx.job_id)),
                    payload: json!({
                        "status": ctx.status,
                        "strategy_id": ctx.strategy_id,
                        "strategy_name": ctx.strategy_name,
                        "version": ctx.version,
                        "job_id": ctx.job_id,
                    }),
                })
            }
            "completed" => {
                if !preferences.strategy_compile_completed_enabled {
                    return None;
                }
                let backend_summary = match (ctx.cuda_ready, ctx.cuda_fast_ready) {
                    (true, true) => "CUDA exact and fast artifacts are ready.",
                    (true, false) => "CUDA exact artifacts are ready.",
                    (false, true) => "CUDA fast artifacts are ready.",
                    _ => "Artifacts are ready.",
                };
                Some(NotificationDraft {
                    category: "strategy_compile",
                    severity: "success",
                    title: format!("Compiled: {}", ctx.strategy_name),
                    message: format!(
                    "Version {} finished successfully. {} artifact(s) generated. {backend_summary}",
                    ctx.version, ctx.artifact_count
                ),
                    source_kind: Some("strategy".to_string()),
                    source_id: Some(ctx.strategy_id.to_string()),
                    dedupe_key: Some(format!("compile:{}:completed", ctx.job_id)),
                    payload: json!({
                        "status": ctx.status,
                        "strategy_id": ctx.strategy_id,
                        "strategy_name": ctx.strategy_name,
                        "version": ctx.version,
                        "job_id": ctx.job_id,
                        "artifact_count": ctx.artifact_count,
                    }),
                })
            }
            "failed" => {
                if !preferences.strategy_compile_failed_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "strategy_compile",
                    severity: "error",
                    title: format!("Compile failed: {}", ctx.strategy_name),
                    message: ctx
                        .error
                        .or(ctx.message)
                        .map(str::to_string)
                        .unwrap_or_else(|| {
                            format!("Version {} failed during compilation.", ctx.version)
                        }),
                    source_kind: Some("strategy".to_string()),
                    source_id: Some(ctx.strategy_id.to_string()),
                    dedupe_key: Some(format!("compile:{}:failed", ctx.job_id)),
                    payload: json!({
                        "status": ctx.status,
                        "strategy_id": ctx.strategy_id,
                        "strategy_name": ctx.strategy_name,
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
