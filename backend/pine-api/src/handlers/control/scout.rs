mod scoring;
mod types;

use axum::{extract::Query, extract::State, http::StatusCode, Json};
use chrono::Utc;
use std::cmp::Ordering;
use std::collections::HashMap;

use super::super::common::{error_response, ErrorResponse};
use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::services::query::optional_trimmed;
use crate::state::AppState;
use scoring::score_strategy_candidate;
use types::{
    StrategyScoutCandidate, StrategyScoutGroup, StrategyScoutGroupMember, StrategyScoutQuery,
    StrategyScoutResponse,
};

const MAX_SCOUT_LIMIT: usize = 300;
const DEFAULT_SCOUT_LIMIT: usize = 50;
const MAX_SCOUT_GROUP_LIMIT: usize = 100;
const DEFAULT_SCOUT_GROUP_LIMIT: usize = 24;
const TRADINGVIEW_PROVIDER: &str = "tradingview";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum StrategyScoutScope {
    Owned,
    Library,
}

fn strategy_scout_scope(query: &StrategyScoutQuery) -> StrategyScoutScope {
    match query
        .scope
        .as_deref()
        .and_then(|value| optional_trimmed(Some(value)))
    {
        Some("library") | Some("shared") => StrategyScoutScope::Library,
        _ => StrategyScoutScope::Owned,
    }
}

pub async fn strategy_scout(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<StrategyScoutQuery>,
) -> Result<Json<StrategyScoutResponse>, (StatusCode, Json<ErrorResponse>)> {
    let limit = query
        .limit
        .unwrap_or(DEFAULT_SCOUT_LIMIT)
        .clamp(1, MAX_SCOUT_LIMIT);
    let group_limit = query
        .group_limit
        .unwrap_or(DEFAULT_SCOUT_GROUP_LIMIT)
        .clamp(1, MAX_SCOUT_GROUP_LIMIT);
    let min_score = query.min_score.unwrap_or(45.0).clamp(0.0, 100.0);
    let include_duplicates = query.include_duplicates.unwrap_or(false);
    let scope = strategy_scout_scope(&query);

    let scripts =
        match scope {
            StrategyScoutScope::Owned => state
                .script_repo()
                .list_owned_by_kind(auth.id, "strategy")
                .await
                .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
            StrategyScoutScope::Library => state
                .script_repo()
                .list_library_by_kind("strategy")
                .await
                .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        };
    let metadata = match scope {
        StrategyScoutScope::Owned => state
            .script_source_metadata_repo()
            .list_owned_by_provider(auth.id, TRADINGVIEW_PROVIDER)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        StrategyScoutScope::Library => state
            .script_source_metadata_repo()
            .list_library_by_provider_and_kind(TRADINGVIEW_PROVIDER, "strategy")
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
    };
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
    let groups = build_strategy_groups(&candidates, min_score, group_limit);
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
        group_limit,
        min_score,
        include_duplicates,
        groups,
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

fn build_strategy_groups(
    candidates: &[StrategyScoutCandidate],
    min_score: f64,
    group_limit: usize,
) -> Vec<StrategyScoutGroup> {
    let mut grouped = HashMap::<String, Vec<StrategyScoutCandidate>>::new();
    for candidate in candidates
        .iter()
        .filter(|candidate| candidate.score >= min_score)
    {
        grouped
            .entry(candidate.family_key.clone())
            .or_default()
            .push(candidate.clone());
    }

    let mut groups = grouped
        .into_iter()
        .filter_map(|(family_key, mut members)| {
            members.sort_by(rank_candidates);
            build_strategy_group(family_key, members)
        })
        .collect::<Vec<_>>();

    groups.sort_by(|a, b| {
        b.top_score
            .partial_cmp(&a.top_score)
            .unwrap_or(Ordering::Equal)
            .then_with(|| b.size.cmp(&a.size))
            .then_with(|| {
                a.representative_script_name
                    .cmp(&b.representative_script_name)
            })
    });
    groups.truncate(group_limit);
    groups
}

fn build_strategy_group(
    family_key: String,
    members: Vec<StrategyScoutCandidate>,
) -> Option<StrategyScoutGroup> {
    let representative = members.first()?;
    let average_score = members.iter().map(|item| item.score).sum::<f64>() / members.len() as f64;
    let tags = top_group_tags(&members);
    let warning_count = members.iter().map(|item| item.warnings.len()).sum();
    let blocker_count = members.iter().map(|item| item.blockers.len()).sum();
    let repaint_flags = members
        .iter()
        .map(|item| item.features.repaint_flags)
        .sum::<usize>();
    let security_calls = members
        .iter()
        .map(|item| item.features.security_calls)
        .sum::<usize>();
    let sample_scripts = members
        .iter()
        .take(4)
        .map(|item| StrategyScoutGroupMember {
            script_id: item.script_id.clone(),
            script_name: item.script_name.clone(),
            score: item.score,
            tier: item.tier.clone(),
            action: item.action.clone(),
        })
        .collect();

    Some(StrategyScoutGroup {
        family_key,
        size: members.len(),
        top_score: representative.score,
        average_score: (average_score * 10.0).round() / 10.0,
        tier: representative.tier.clone(),
        action: representative.action.clone(),
        tags,
        representative_script_id: representative.script_id.clone(),
        representative_script_name: representative.script_name.clone(),
        representative_author_username: representative.author_username.clone(),
        representative_detail_url: representative.detail_url.clone(),
        warning_count,
        blocker_count,
        repaint_flags,
        security_calls,
        sample_scripts,
    })
}

fn top_group_tags(members: &[StrategyScoutCandidate]) -> Vec<String> {
    let mut counts = HashMap::<String, usize>::new();
    for tag in members.iter().flat_map(|item| item.tags.iter()) {
        *counts.entry(tag.clone()).or_insert(0usize) += 1;
    }
    let mut tags = counts.into_iter().collect::<Vec<_>>();
    tags.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    tags.into_iter().take(6).map(|(tag, _)| tag).collect()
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
        let library_metadata = ScriptSourceMetadataRepository::new(pool.clone())
            .list_library_by_provider_and_kind(TRADINGVIEW_PROVIDER, "strategy")
            .await
            .expect("library strategy metadata should load");
        assert!(
            library_metadata.len() >= 100,
            "expected shared strategy metadata corpus"
        );
        assert!(
            library_metadata
                .iter()
                .any(|item| item.likes_count.is_some() || item.views_count.is_some()),
            "expected shared strategy metadata to include community signals"
        );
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
