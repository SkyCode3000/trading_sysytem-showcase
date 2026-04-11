use super::*;

pub async fn resume_interrupted_strategy_compiles(state: AppState) {
    let candidates = match state
        .strategy_engine_status_repo()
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
        if !seen.insert(candidate.strategy_id) {
            continue;
        }

        let strategy = match state.strategy_repo().get(candidate.strategy_id).await {
            Ok(Some(strategy)) => strategy,
            Ok(None) => continue,
            Err(error) => {
                tracing::warn!(
                    strategy_id = %candidate.strategy_id,
                    error = %error,
                    "failed to load strategy for compile resume"
                );
                continue;
            }
        };

        if strategy.strategy.owner_id != candidate.owner_id {
            continue;
        }

        let _ = queue_owned_strategy_compile(&state, candidate.owner_id, strategy).await;
        resumed += 1;
    }

    tracing::info!(
        resumed,
        "resumed interrupted strategy compiles after restart"
    );
}
