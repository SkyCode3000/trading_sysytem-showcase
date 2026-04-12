use super::*;

const DEFAULT_NATIVE_CUDA_EXPORT_MAX_TOTAL_INSTRUCTIONS: usize = 100_000;
const NATIVE_CUDA_EXPORT_MAX_TOTAL_INSTRUCTIONS_ENV: &str =
    "PINE_NATIVE_CUDA_EXPORT_MAX_TOTAL_INSTRUCTIONS";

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

        let exact_estimate = pine_gpu::estimate_default_native_codegen_instructions(&program);
        if let Some(skip_reason) = native_cuda_export_skip_reason("exact", &exact_estimate) {
            summary.exact_error = Some(skip_reason);
        } else {
            match pine_gpu::export_default_input_native_cuda_artifact(&program) {
                Ok(exact_artifact) => {
                    write_cuda_artifact_pair(script_id, &dir, &mut summary, exact_artifact)?;
                    summary.exact_ready = true;
                }
                Err(err) => {
                    summary.exact_error = Some(err.to_string());
                }
            }
        }

        let fast_estimate = pine_gpu::estimate_default_fast_native_codegen_instructions(&program);
        if let Some(skip_reason) = native_cuda_export_skip_reason("fast", &fast_estimate) {
            summary.fast_error = Some(skip_reason);
        } else {
            match pine_gpu::export_default_input_fast_native_cuda_artifact(&program) {
                Ok(fast_artifact) => {
                    write_cuda_artifact_pair(script_id, &dir, &mut summary, fast_artifact)?;
                    summary.fast_ready = true;
                }
                Err(err) => {
                    summary.fast_error = Some(err.to_string());
                }
            }
        }

        Ok(summary)
    })
    .await
    .map_err(|err| err.to_string())
    .and_then(|result| result)
}

fn native_cuda_export_skip_reason(
    flavor: &str,
    estimate: &pine_gpu::NativeCodegenInstructionEstimate,
) -> Option<String> {
    let instruction_threshold = native_cuda_export_max_total_instructions();
    if estimate.live_instructions <= instruction_threshold {
        return None;
    }

    Some(format!(
        "Native CUDA export skipped for default-input {flavor}: live instruction count {} after native simplify/DCE exceeds native CUDA export threshold {instruction_threshold} (raw {}, simplified {}). CPU/IR compiled successfully; GPU {flavor} requires native codegen optimization for this script size.",
        estimate.live_instructions,
        estimate.original_total_instructions,
        estimate.simplified_total_instructions,
    ))
}

fn native_cuda_export_max_total_instructions() -> usize {
    std::env::var(NATIVE_CUDA_EXPORT_MAX_TOTAL_INSTRUCTIONS_ENV)
        .ok()
        .and_then(|value| value.parse::<usize>().ok())
        .filter(|value| *value > 0)
        .unwrap_or(DEFAULT_NATIVE_CUDA_EXPORT_MAX_TOTAL_INSTRUCTIONS)
}

#[cfg(test)]
mod tests {
    use pine_ir::instruction::Instruction;
    use pine_ir::program::{IrProgram, PineVersion};

    use super::*;

    #[test]
    fn skips_native_cuda_export_when_program_exceeds_instruction_budget() {
        let mut program = IrProgram::new(PineVersion::V5);
        program.instructions = (0..=DEFAULT_NATIVE_CUDA_EXPORT_MAX_TOTAL_INSTRUCTIONS)
            .map(|_| Instruction::Nop.into())
            .collect();

        let estimate = pine_gpu::NativeCodegenInstructionEstimate {
            original_total_instructions: DEFAULT_NATIVE_CUDA_EXPORT_MAX_TOTAL_INSTRUCTIONS + 1,
            simplified_total_instructions: DEFAULT_NATIVE_CUDA_EXPORT_MAX_TOTAL_INSTRUCTIONS + 1,
            live_instructions: DEFAULT_NATIVE_CUDA_EXPORT_MAX_TOTAL_INSTRUCTIONS + 1,
        };
        let reason = native_cuda_export_skip_reason("exact", &estimate).unwrap();

        assert!(reason.contains("Native CUDA export skipped"));
        assert!(reason.contains("CPU/IR compiled successfully"));
    }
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
