//! Checkpoint resume loading for optimizer queue runs.

use super::*;

pub(super) async fn load_resume_state(
    repo: &OptimizerRepository,
    user_id: Uuid,
    run_id: Uuid,
    total_configs: Option<usize>,
) -> Option<GridOptimizeResumeState> {
    let run = repo.get_run(user_id, run_id).await.ok().flatten()?;
    let checkpoint = run
        .result
        .as_ref()
        .and_then(grid_optimize_checkpoint_from_value)?;
    let resume = checkpoint.into_resume_state();
    total_configs
        .map(|expected| resume.total == expected)
        .unwrap_or(true)
        .then_some(resume)
}
