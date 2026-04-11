use super::*;

pub(in crate::handlers::script) fn build_initial_compile_status(
    script: &ScriptWithCode,
) -> ScriptCompileStatus {
    let job_id = Uuid::new_v4();
    let mut initial = build_status(
        script,
        job_id,
        "queued",
        "queued",
        Some(0.02),
        Some("Queued background compilation for the saved script.".to_string()),
    );
    initial.artifacts = load_compile_status_from_disk(script.script.id, script.version)
        .map(|status| status.artifacts)
        .unwrap_or_default();
    initial
}
