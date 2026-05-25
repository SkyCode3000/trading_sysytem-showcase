use super::*;

impl NotificationService {
    pub(super) fn build_optimizer_draft(
        &self,
        preferences: &NotificationPreferences,
        ctx: OptimizerNotificationContext<'_>,
    ) -> Option<NotificationDraft> {
        if !preferences.optimizer_enabled {
            return None;
        }

        let source_label = match ctx.trigger_source {
            Some("scheduled") => "Scheduled optimizer",
            _ => "Optimizer",
        };

        match ctx.status {
            "queued" => {
                if !preferences.optimizer_queued_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "optimizer",
                    routing_kind: "optimizer",
                    severity: "info",
                    title: format!("{source_label} queued"),
                    message: if let Some(position) = ctx.queue_position {
                        format!("Run is waiting in queue at position {position}.")
                    } else {
                        "Run is waiting for available optimizer capacity.".to_string()
                    },
                    source_kind: Some("optimizer_run".to_string()),
                    source_id: Some(ctx.run_id.to_string()),
                    dedupe_key: Some(format!("optimizer:{}:queued", ctx.run_id)),
                    payload: json!({
                        "status": ctx.status,
                        "run_id": ctx.run_id,
                        "queue_position": ctx.queue_position,
                        "trigger_source": ctx.trigger_source,
                        "schedule_id": ctx.schedule_id,
                    }),
                })
            }
            "running" => {
                if !preferences.optimizer_started_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "optimizer",
                    routing_kind: "optimizer",
                    severity: "info",
                    title: format!("{source_label} started"),
                    message: ctx
                        .message
                        .map(str::to_string)
                        .unwrap_or_else(|| "Run has started executing.".to_string()),
                    source_kind: Some("optimizer_run".to_string()),
                    source_id: Some(ctx.run_id.to_string()),
                    dedupe_key: Some(format!("optimizer:{}:running", ctx.run_id)),
                    payload: json!({
                        "status": ctx.status,
                        "run_id": ctx.run_id,
                        "trigger_source": ctx.trigger_source,
                        "schedule_id": ctx.schedule_id,
                    }),
                })
            }
            "canceling" => {
                if !preferences.optimizer_canceling_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "optimizer",
                    routing_kind: "optimizer",
                    severity: "warning",
                    title: format!("{source_label} canceling"),
                    message: ctx.message.map(str::to_string).unwrap_or_else(|| {
                        "Cancel was requested. Waiting for the current batch to finish.".to_string()
                    }),
                    source_kind: Some("optimizer_run".to_string()),
                    source_id: Some(ctx.run_id.to_string()),
                    dedupe_key: Some(format!("optimizer:{}:canceling", ctx.run_id)),
                    payload: json!({
                        "status": ctx.status,
                        "run_id": ctx.run_id,
                        "trigger_source": ctx.trigger_source,
                        "schedule_id": ctx.schedule_id,
                    }),
                })
            }
            "completed" => {
                if !preferences.optimizer_completed_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "optimizer",
                    routing_kind: "optimizer",
                    severity: "success",
                    title: format!("{source_label} completed"),
                    message: format!(
                        "Processed {} / {} configurations in {}.",
                        ctx.processed_configs.unwrap_or_default(),
                        ctx.total_configs
                            .unwrap_or(ctx.processed_configs.unwrap_or_default()),
                        format_duration_ms(ctx.execution_time_ms)
                    ),
                    source_kind: Some("optimizer_run".to_string()),
                    source_id: Some(ctx.run_id.to_string()),
                    dedupe_key: Some(format!("optimizer:{}:completed", ctx.run_id)),
                    payload: json!({
                        "status": ctx.status,
                        "run_id": ctx.run_id,
                        "processed_configs": ctx.processed_configs,
                        "total_configs": ctx.total_configs,
                        "execution_time_ms": ctx.execution_time_ms,
                        "trigger_source": ctx.trigger_source,
                        "schedule_id": ctx.schedule_id,
                    }),
                })
            }
            "failed" => {
                if !preferences.optimizer_failed_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "optimizer",
                    routing_kind: "optimizer",
                    severity: "error",
                    title: format!("{source_label} failed"),
                    message: ctx
                        .error
                        .or(ctx.message)
                        .map(str::to_string)
                        .unwrap_or_else(|| "Optimizer run failed.".to_string()),
                    source_kind: Some("optimizer_run".to_string()),
                    source_id: Some(ctx.run_id.to_string()),
                    dedupe_key: Some(format!("optimizer:{}:failed", ctx.run_id)),
                    payload: json!({
                        "status": ctx.status,
                        "run_id": ctx.run_id,
                        "error": ctx.error,
                        "trigger_source": ctx.trigger_source,
                        "schedule_id": ctx.schedule_id,
                    }),
                })
            }
            "canceled" => {
                if !preferences.optimizer_canceled_enabled {
                    return None;
                }
                Some(NotificationDraft {
                    category: "optimizer",
                    routing_kind: "optimizer",
                    severity: "warning",
                    title: format!("{source_label} canceled"),
                    message: ctx
                        .message
                        .map(str::to_string)
                        .unwrap_or_else(|| "Run was canceled before completion.".to_string()),
                    source_kind: Some("optimizer_run".to_string()),
                    source_id: Some(ctx.run_id.to_string()),
                    dedupe_key: Some(format!("optimizer:{}:canceled", ctx.run_id)),
                    payload: json!({
                        "status": ctx.status,
                        "run_id": ctx.run_id,
                        "trigger_source": ctx.trigger_source,
                        "schedule_id": ctx.schedule_id,
                    }),
                })
            }
            _ => None,
        }
    }
}
