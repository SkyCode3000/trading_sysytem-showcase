use super::*;

pub(super) async fn export_cuda_artifacts(
    script_id: Uuid,
    version: i32,
    program: pine_ir::IrProgram,
) -> Result<NativeCudaExportSummary, String> {
    tokio::task::spawn_blocking(move || -> Result<NativeCudaExportSummary, String> {
        let dir = script_artifacts_dir(script_id, version);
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
                write_cuda_artifact_pair(script_id, &dir, &mut summary, exact_artifact)?;
                summary.exact_ready = true;
            }
            Err(err) => {
                summary.exact_error = Some(err.to_string());
            }
        }

        match pine_gpu::export_fast_native_cuda_artifact(&program) {
            Ok(fast_artifact) => {
                write_cuda_artifact_pair(script_id, &dir, &mut summary, fast_artifact)?;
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
    .and_then(|result| result)
}

fn write_cuda_artifact_pair(
    script_id: Uuid,
    dir: &std::path::Path,
    summary: &mut NativeCudaExportSummary,
    artifact: pine_gpu::ExportedNativeCudaArtifact,
) -> Result<(), String> {
    let (cu_file_name, ptx_file_name) = if artifact.kernel_flavor == "fast" {
        ("fast-native.cu".to_string(), "fast-native.ptx".to_string())
    } else {
        ("native.cu".to_string(), "native.ptx".to_string())
    };
    let cu_path = dir.join(&cu_file_name);
    let ptx_path = dir.join(&ptx_file_name);
    std::fs::write(&cu_path, artifact.source.as_bytes()).map_err(|err| err.to_string())?;
    std::fs::copy(&artifact.ptx_path, &ptx_path).map_err(|err| err.to_string())?;
    let cu_size = std::fs::metadata(&cu_path)
        .map(|meta| meta.len())
        .unwrap_or(0);
    let ptx_size = std::fs::metadata(&ptx_path)
        .map(|meta| meta.len())
        .unwrap_or(0);
    summary.artifacts.extend(build_cuda_artifacts(
        script_id,
        &artifact,
        cu_file_name,
        ptx_file_name,
        cu_size,
        ptx_size,
    ));
    Ok(())
}
