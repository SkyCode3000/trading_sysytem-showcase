use super::*;

pub(super) async fn persist_ir_artifact(
    script_id: Uuid,
    version: i32,
    script_name: String,
    compiled_ir_id: String,
    compiled_ir_hash: String,
    compiled_program: pine_ir::IrProgram,
) -> Result<ScriptCompileArtifact, String> {
    let ir_persistence_estimate = estimate_ir_persistence(&compiled_program);
    let ir_artifact_skip_reason = compiled_ir_artifact_skip_reason(&compiled_program);

    tokio::task::spawn_blocking(move || -> Result<ScriptCompileArtifact, String> {
        let dir = script_artifacts_dir(script_id, version);
        std::fs::create_dir_all(&dir).map_err(|err| err.to_string())?;

        if let Some(reason) = ir_artifact_skip_reason {
            let summary_path = dir.join("ir-summary.json");
            let summary = serde_json::json!({
                "script_id": script_id,
                "script_name": script_name,
                "ir_id": compiled_ir_id,
                "ir_hash": compiled_ir_hash,
                "skipped_full_ir_artifact": true,
                "reason": reason,
                "estimate": {
                    "top_level_instructions": ir_persistence_estimate.top_level_instructions,
                    "function_instructions": ir_persistence_estimate.function_instructions,
                    "total_instructions": ir_persistence_estimate.total_instructions(),
                    "function_count": ir_persistence_estimate.function_count,
                    "variables": ir_persistence_estimate.variables,
                    "inputs": ir_persistence_estimate.inputs,
                    "plots": ir_persistence_estimate.plots,
                    "estimated_json_bytes": ir_persistence_estimate.estimated_json_bytes,
                }
            });
            let summary_bytes =
                serde_json::to_vec_pretty(&summary).map_err(|err| err.to_string())?;
            std::fs::write(&summary_path, summary_bytes).map_err(|err| err.to_string())?;
            let size_bytes = std::fs::metadata(&summary_path)
                .map(|meta| meta.len())
                .unwrap_or(0);
            return Ok(build_ir_summary_artifact(
                script_id,
                &script_name,
                "ir-summary.json",
                size_bytes,
            ));
        }

        let ir_path = dir.join("ir.json");
        let ir_bytes =
            serde_json::to_vec_pretty(&compiled_program).map_err(|err| err.to_string())?;
        std::fs::write(&ir_path, ir_bytes).map_err(|err| err.to_string())?;
        let size_bytes = std::fs::metadata(&ir_path)
            .map(|meta| meta.len())
            .unwrap_or(0);
        Ok(ScriptCompileArtifact {
            id: "ir".to_string(),
            label: format!("{script_name} IR"),
            kind: "ir".to_string(),
            file_name: "ir.json".to_string(),
            download_url: artifact_download_url(script_id, "ir"),
            size_bytes,
            kernel_flavor: None,
            entry_point: None,
            register_count: None,
            max_threads_per_block: None,
            variable_count: None,
            hist_depth: None,
            hist_slot_count: None,
            ta_state_doubles: None,
            metric_count: None,
        })
    })
    .await
    .map_err(|err| err.to_string())
    .and_then(|result| result)
}
