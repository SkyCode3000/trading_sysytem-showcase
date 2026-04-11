use super::*;

pub(in crate::handlers::strategy) fn build_initial_compile_status(
    strategy: &StrategyWithCode,
) -> StrategyCompileStatus {
    let job_id = Uuid::new_v4();
    let mut initial = build_status(
        strategy,
        job_id,
        "queued",
        "queued",
        Some(0.02),
        Some("Queued background compilation for the saved script.".to_string()),
    );
    initial.artifacts = load_compile_status_from_disk(strategy.strategy.id, strategy.version)
        .map(|status| status.artifacts)
        .unwrap_or_default();
    initial
}
