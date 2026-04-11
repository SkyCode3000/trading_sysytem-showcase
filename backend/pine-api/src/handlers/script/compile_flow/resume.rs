use super::*;
use std::collections::HashSet;

pub async fn resume_interrupted_script_compiles(state: AppState) {
    let candidates = match state
        .script_engine_status_repo()
        .list_restart_compile_candidates()
        .await
    {
        Ok(items) => items,
        Err(error) => {
            tracing::warn!(error = %error, "failed to load interrupted compile candidates");
            return;
        }
    };

    if candidates.is_empty() {
        return;
    }

    let mut resumed = 0usize;
    let mut seen = HashSet::new();
    for candidate in candidates {
        if !seen.insert(candidate.script_id) {
            continue;
        }

        let script = match state.script_repo().get(candidate.script_id).await {
            Ok(Some(script)) => script,
            Ok(None) => continue,
            Err(error) => {
                tracing::warn!(
                    script_id = %candidate.script_id,
                    error = %error,
                    "failed to load script for compile resume"
                );
                continue;
            }
        };

        if script.script.owner_id != candidate.owner_id {
            continue;
        }

        let _ = queue_owned_script_compile(&state, candidate.owner_id, script).await;
        resumed += 1;
    }

    tracing::info!(resumed, "resumed interrupted script compiles after restart");
}
