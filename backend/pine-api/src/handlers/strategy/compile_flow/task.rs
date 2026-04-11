use super::*;

pub(in crate::handlers::strategy) fn spawn_strategy_compile_task(
    state: AppState,
    owner_id: Uuid,
    strategy: StrategyWithCode,
    initial_for_task: StrategyCompileStatus,
) {
    let state_for_task = state.clone();
    let strategy_for_task = strategy.clone();
    tokio::spawn(async move {
        let strategy_id = strategy_for_task.strategy.id;
        let version = strategy_for_task.version;
        let now = Utc::now().timestamp_millis();
        let mut status = initial_for_task.clone();
        status.status = "running".to_string();
        status.stage = "compiling_ir".to_string();
        status.progress = Some(0.12);
        status.message = Some("Compiling Pine strategy to IR.".to_string());
        status.started_at = Some(now);
        status.updated_at = now;
        if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone()).await {
            return;
        }

        let compile_result = compile_cached(
            &state_for_task,
            &strategy_for_task.code,
            &compiler_config_from_state(&state_for_task),
        )
        .await;

        let compiled = match compile_result {
            Ok(compiled) => compiled,
            Err(err) => {
                let failed_at = Utc::now().timestamp_millis();
                status.status = "failed".to_string();
                status.progress = Some(1.0);
                status.message = Some("Compilation failed.".to_string());
                status.error = Some(err.to_string());
                status.updated_at = failed_at;
                status.finished_at = Some(failed_at);
                let _ =
                    publish_compile_status(&state_for_task, owner_id, strategy_id, status).await;
                return;
            }
        };
        let compiled_program = compiled.program.clone();

        status.stage = "persisting_ir".to_string();
        status.progress = Some(0.32);
        status.message = Some("Saving compiled IR and diagnostics.".to_string());
        status.ir_id = Some(compiled.ir_id.clone());
        status.ir_hash = Some(compiled.ir_hash.clone());
        status.updated_at = Utc::now().timestamp_millis();
        if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone()).await {
            return;
        }

        let strategy_id_for_export = strategy_id;
        let strategy_name = strategy_for_task.strategy.name.clone();
        let ir_persistence_estimate = estimate_ir_persistence(&compiled_program);
        let ir_artifact_skip_reason = compiled_ir_artifact_skip_reason(&compiled_program);
        let compiled_ir_id = compiled.ir_id.clone();
        let compiled_ir_hash = compiled.ir_hash.clone();
        let ir_artifact =
            tokio::task::spawn_blocking(move || -> Result<StrategyCompileArtifact, String> {
                let dir = strategy_artifacts_dir(strategy_id_for_export, version);
                std::fs::create_dir_all(&dir).map_err(|err| err.to_string())?;

                if let Some(reason) = ir_artifact_skip_reason {
                    let summary_path = dir.join("ir-summary.json");
                    let summary = serde_json::json!({
                        "strategy_id": strategy_id_for_export,
                        "strategy_name": strategy_name,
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
                        strategy_id_for_export,
                        &strategy_name,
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
                Ok(StrategyCompileArtifact {
                    id: "ir".to_string(),
                    label: format!("{strategy_name} IR"),
                    kind: "ir".to_string(),
                    file_name: "ir.json".to_string(),
                    download_url: artifact_download_url(strategy_id_for_export, "ir"),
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
            .and_then(|result| result);

        let ir_artifact = match ir_artifact {
            Ok(artifact) => artifact,
            Err(err) => {
                let failed_at = Utc::now().timestamp_millis();
                status.status = "failed".to_string();
                status.progress = Some(1.0);
                status.message = Some("Failed to persist IR artifacts.".to_string());
                status.error = Some(err);
                status.updated_at = failed_at;
                status.finished_at = Some(failed_at);
                let _ =
                    publish_compile_status(&state_for_task, owner_id, strategy_id, status).await;
                return;
            }
        };
        status.artifacts = vec![ir_artifact];
        status.stage = "checking_cuda_support".to_string();
        status.progress = Some(0.52);
        status.message =
            Some("Preparing exact and fast CUDA kernel export for the saved script.".to_string());
        status.updated_at = Utc::now().timestamp_millis();
        if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone()).await {
            return;
        }

        let base_artifacts = status.artifacts.clone();
        status.stage = "native_codegen".to_string();
        status.progress = Some(0.82);
        status.message = Some("Building exact and fast CUDA kernels and PTX.".to_string());
        status.updated_at = Utc::now().timestamp_millis();
        if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone()).await {
            return;
        }

        let program = compiled.program.clone();
        let export_result =
            tokio::task::spawn_blocking(move || -> Result<NativeCudaExportSummary, String> {
                let dir = strategy_artifacts_dir(strategy_id, version);
                std::fs::create_dir_all(&dir).map_err(|err| err.to_string())?;
                let mut summary = NativeCudaExportSummary {
                    artifacts: Vec::new(),
                    exact_ready: false,
                    exact_error: None,
                    fast_ready: false,
                    fast_error: None,
                };

                match pine_gpu::export_native_cuda_artifact(&program) {
                    Ok(exact_artifact) => {
                        let cu_file_name = "native.cu".to_string();
                        let ptx_file_name = "native.ptx".to_string();
                        let cu_path = dir.join(&cu_file_name);
                        let ptx_path = dir.join(&ptx_file_name);
                        std::fs::write(&cu_path, exact_artifact.source.as_bytes())
                            .map_err(|err| err.to_string())?;
                        std::fs::copy(&exact_artifact.ptx_path, &ptx_path)
                            .map_err(|err| err.to_string())?;
                        let cu_size = std::fs::metadata(&cu_path)
                            .map(|meta| meta.len())
                            .unwrap_or(0);
                        let ptx_size = std::fs::metadata(&ptx_path)
                            .map(|meta| meta.len())
                            .unwrap_or(0);
                        summary.artifacts.extend(build_cuda_artifacts(
                            strategy_id,
                            &exact_artifact,
                            cu_file_name,
                            ptx_file_name,
                            cu_size,
                            ptx_size,
                        ));
                        summary.exact_ready = true;
                    }
                    Err(err) => {
                        summary.exact_error = Some(err.to_string());
                    }
                }

                match pine_gpu::export_fast_native_cuda_artifact(&program) {
                    Ok(fast_artifact) => {
                        let cu_file_name = "fast-native.cu".to_string();
                        let ptx_file_name = "fast-native.ptx".to_string();
                        let cu_path = dir.join(&cu_file_name);
                        let ptx_path = dir.join(&ptx_file_name);
                        std::fs::write(&cu_path, fast_artifact.source.as_bytes())
                            .map_err(|err| err.to_string())?;
                        std::fs::copy(&fast_artifact.ptx_path, &ptx_path)
                            .map_err(|err| err.to_string())?;
                        let cu_size = std::fs::metadata(&cu_path)
                            .map(|meta| meta.len())
                            .unwrap_or(0);
                        let ptx_size = std::fs::metadata(&ptx_path)
                            .map(|meta| meta.len())
                            .unwrap_or(0);
                        summary.artifacts.extend(build_cuda_artifacts(
                            strategy_id,
                            &fast_artifact,
                            cu_file_name,
                            ptx_file_name,
                            cu_size,
                            ptx_size,
                        ));
                        summary.fast_ready = true;
                    }
                    Err(err) => {
                        summary.fast_error = Some(err.to_string());
                    }
                }

                Ok(summary)
            })
            .await
            .map_err(|err| err.to_string())
            .and_then(|result| result);

        match export_result {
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
                if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone())
                    .await
                {
                    return;
                }
            }
            Err(err) => {
                let failed_at = Utc::now().timestamp_millis();
                status.status = "failed".to_string();
                status.progress = Some(1.0);
                status.message = Some("Failed while exporting native CUDA artifacts.".to_string());
                status.error = Some(err);
                status.updated_at = failed_at;
                status.finished_at = Some(failed_at);
                let _ =
                    publish_compile_status(&state_for_task, owner_id, strategy_id, status).await;
                return;
            }
        }

        status.stage = "finalizing_artifacts".to_string();
        status.progress = Some(0.97);
        status.message = Some("Finalizing compile artifacts and GPU diagnostics.".to_string());
        status.updated_at = Utc::now().timestamp_millis();
        if !publish_compile_status(&state_for_task, owner_id, strategy_id, status.clone()).await {
            return;
        }

        let finished_at = Utc::now().timestamp_millis();
        status.status = "completed".to_string();
        status.stage = "completed".to_string();
        status.progress = Some(1.0);
        status.message = Some(format!(
            "Compile pipeline finished. {}",
            compile_kernel_summary(&status)
        ));
        status.cuda_supported = Some(status.cuda_ready || status.cuda_fast_ready);
        status.updated_at = finished_at;
        status.finished_at = Some(finished_at);
        let _ = publish_compile_status(&state_for_task, owner_id, strategy_id, status).await;
    });
}
