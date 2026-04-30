mod scoring;
mod types;

use axum::{extract::Query, extract::State, http::StatusCode, Json};
use chrono::Utc;
use std::cmp::Ordering;
use std::collections::HashMap;

use super::super::common::{error_response, ErrorResponse};
use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::state::AppState;
use scoring::score_strategy_candidate;
use types::{StrategyScoutCandidate, StrategyScoutQuery, StrategyScoutResponse};

const MAX_SCOUT_LIMIT: usize = 300;
const DEFAULT_SCOUT_LIMIT: usize = 50;
const TRADINGVIEW_PROVIDER: &str = "tradingview";

pub async fn strategy_scout(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<StrategyScoutQuery>,
) -> Result<Json<StrategyScoutResponse>, (StatusCode, Json<ErrorResponse>)> {
    let limit = query
        .limit
        .unwrap_or(DEFAULT_SCOUT_LIMIT)
        .clamp(1, MAX_SCOUT_LIMIT);
    let min_score = query.min_score.unwrap_or(45.0).clamp(0.0, 100.0);
    let include_duplicates = query.include_duplicates.unwrap_or(false);

    let scripts = state
        .script_repo()
        .list_owned_by_kind(auth.id, "strategy")
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let metadata = state
        .script_source_metadata_repo()
        .list_owned_by_provider(auth.id, TRADINGVIEW_PROVIDER)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let metadata_by_script_id = metadata
        .into_iter()
        .map(|item| (item.script_id, item))
        .collect::<HashMap<_, _>>();

    let total_strategies = scripts.len();
    let mut candidates = scripts
        .into_iter()
        .map(|script| {
            let metadata = metadata_by_script_id.get(&script.script.id);
            score_strategy_candidate(script, metadata)
        })
        .collect::<Vec<_>>();

    let family_counts = count_by_key(&candidates, |item| item.family_key.clone());
    let exact_counts = count_by_key(&candidates, |item| item.exact_source_hash.clone());
    apply_duplicate_summaries(&mut candidates, &family_counts, &exact_counts);
    candidates.sort_by(rank_candidates);

    let duplicate_families = family_counts.values().filter(|count| **count > 1).count();
    let scored = candidates.len();
    let (items, duplicate_hidden) =
        shortlist_candidates(candidates, min_score, include_duplicates, limit);

    Ok(Json(StrategyScoutResponse {
        scanned_at: Utc::now().timestamp_millis(),
        total_strategies,
        scored,
        shortlisted: items.len(),
        duplicate_families,
        duplicate_hidden,
        limit,
        min_score,
        include_duplicates,
        items,
    }))
}

fn count_by_key<F>(candidates: &[StrategyScoutCandidate], key: F) -> HashMap<String, usize>
where
    F: Fn(&StrategyScoutCandidate) -> String,
{
    candidates.iter().fold(HashMap::new(), |mut counts, item| {
        *counts.entry(key(item)).or_insert(0usize) += 1;
        counts
    })
}

fn apply_duplicate_summaries(
    candidates: &mut [StrategyScoutCandidate],
    family_counts: &HashMap<String, usize>,
    exact_counts: &HashMap<String, usize>,
) {
    for candidate in candidates {
        candidate.family_group_size = family_counts
            .get(&candidate.family_key)
            .copied()
            .unwrap_or(1);
        candidate.exact_duplicate_count = exact_counts
            .get(&candidate.exact_source_hash)
            .copied()
            .unwrap_or(1);
        if candidate.family_group_size > 1 {
            candidate.warnings.push(format!(
                "Similar family: {} scripts.",
                candidate.family_group_size
            ));
        }
        if candidate.exact_duplicate_count > 1 {
            candidate.warnings.push(format!(
                "Exact duplicate source group: {} scripts.",
                candidate.exact_duplicate_count
            ));
        }
    }
}

fn rank_candidates(a: &StrategyScoutCandidate, b: &StrategyScoutCandidate) -> Ordering {
    b.score
        .partial_cmp(&a.score)
        .unwrap_or(Ordering::Equal)
        .then_with(|| b.source_likes().cmp(&a.source_likes()))
        .then_with(|| a.script_name.cmp(&b.script_name))
}

fn shortlist_candidates(
    candidates: Vec<StrategyScoutCandidate>,
    min_score: f64,
    include_duplicates: bool,
    limit: usize,
) -> (Vec<StrategyScoutCandidate>, usize) {
    let mut seen_families = HashMap::<String, bool>::new();
    let mut duplicate_hidden = 0usize;
    let mut eligible = Vec::new();
    for candidate in candidates
        .into_iter()
        .filter(|candidate| candidate.score >= min_score)
    {
        if include_duplicates {
            eligible.push(candidate);
            continue;
        }
        let first = !seen_families.contains_key(&candidate.family_key);
        seen_families.insert(candidate.family_key.clone(), true);
        if first {
            eligible.push(candidate);
        } else {
            duplicate_hidden += 1;
        }
    }
    (eligible.into_iter().take(limit).collect(), duplicate_hidden)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    #[ignore = "requires local Postgres corpus"]
    async fn scout_real_corpus_returns_shortlist() {
        use crate::repositories::script_repo::ScriptRepository;
        use crate::repositories::script_source_metadata_repo::ScriptSourceMetadataRepository;
        use sqlx::postgres::PgPoolOptions;
        use std::env;
        use uuid::Uuid;

        let database_url = env::var("DATABASE_URL")
            .unwrap_or_else(|_| "postgres://postgres:postgres@localhost:5432/pine".to_string());
        let pool = PgPoolOptions::new()
            .max_connections(4)
            .connect(&database_url)
            .await
            .expect("local corpus database should be reachable");
        let owner_id: Uuid = sqlx::query_scalar(
            "SELECT owner_id FROM scripts WHERE kind = 'strategy' GROUP BY owner_id ORDER BY count(*) DESC LIMIT 1",
        )
        .fetch_one(&pool)
        .await
        .expect("strategy corpus owner should exist");
        let scripts = ScriptRepository::new(pool.clone())
            .list_owned_by_kind(owner_id, "strategy")
            .await
            .expect("strategy scripts should load");
        let metadata = ScriptSourceMetadataRepository::new(pool.clone())
            .list_owned_by_provider(owner_id, TRADINGVIEW_PROVIDER)
            .await
            .expect("metadata should load");
        let metadata_by_script_id = metadata
            .into_iter()
            .map(|item| (item.script_id, item))
            .collect::<HashMap<_, _>>();
        let mut candidates = scripts
            .into_iter()
            .map(|script| {
                let metadata = metadata_by_script_id.get(&script.script.id);
                score_strategy_candidate(script, metadata)
            })
            .collect::<Vec<_>>();
        candidates.sort_by(rank_candidates);
        let eligible = candidates.iter().filter(|item| item.score >= 45.0).count();

        assert!(candidates.len() >= 100, "expected a real strategy corpus");
        assert!(eligible > 0, "expected scout to find shortlist candidates");
        for item in candidates.iter().take(5) {
            println!(
                "{} {} {} {}",
                item.score, item.tier, item.action, item.script_name
            );
        }
    }
}
