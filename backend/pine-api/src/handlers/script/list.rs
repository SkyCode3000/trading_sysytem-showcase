use super::ids::parse_script_id;
use super::types::ScriptListQuery;
use super::*;
use crate::services::query::{optional_trimmed, optional_trimmed_owned, BoundedPagination};
use std::collections::HashSet;

const SCRIPT_LIST_DEFAULT_LIMIT: i64 = 200;
const SCRIPT_LIST_MAX_LIMIT: i64 = 500;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ScriptListScope {
    Visible,
    My,
    Library,
}

fn script_list_scope(query: &ScriptListQuery) -> ScriptListScope {
    match query
        .scope
        .as_deref()
        .and_then(|value| optional_trimmed(Some(value)))
    {
        Some("my") | Some("owned") => ScriptListScope::My,
        Some("library") | Some("shared") => ScriptListScope::Library,
        _ => ScriptListScope::Visible,
    }
}

fn script_list_search_term(query: &ScriptListQuery) -> Option<String> {
    query
        .q
        .as_deref()
        .or(query.query.as_deref())
        .and_then(|value| optional_trimmed_owned(Some(value)))
}

fn script_list_kind(query: &ScriptListQuery) -> Option<&str> {
    match query
        .kind
        .as_deref()
        .and_then(|value| optional_trimmed(Some(value)))
    {
        Some("strategy") => Some("strategy"),
        Some("indicator") => Some("indicator"),
        Some("library") => Some("library"),
        _ => None,
    }
}

fn script_list_requires_cpu_gpu_parity(query: &ScriptListQuery) -> bool {
    matches!(
        query
            .quality
            .as_deref()
            .and_then(|value| optional_trimmed(Some(value))),
        Some("cpu_gpu_parity") | Some("gpu_cpu_parity")
    )
}

fn script_list_is_windowed(query: &ScriptListQuery) -> bool {
    query.limit.is_some()
        || query.offset.is_some()
        || query
            .ids
            .as_deref()
            .is_some_and(|ids| optional_trimmed(Some(ids)).is_some())
        || script_list_requires_cpu_gpu_parity(query)
        || script_list_search_term(query).is_some()
}

fn parse_script_list_ids(
    raw: Option<&str>,
) -> Result<Vec<Uuid>, (StatusCode, Json<ErrorResponse>)> {
    let Some(raw) = raw else {
        return Ok(Vec::new());
    };
    raw.split(',')
        .filter_map(|value| optional_trimmed(Some(value)))
        .map(parse_script_id)
        .collect()
}

/// List all saved scripts without loading their full source code.
pub async fn list_scripts(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
    Query(query): Query<ScriptListQuery>,
) -> Result<Json<Vec<ScriptSummaryResponse>>, (StatusCode, Json<ErrorResponse>)> {
    let scope = script_list_scope(&query);
    let kind = script_list_kind(&query);
    let require_cpu_gpu_parity = script_list_requires_cpu_gpu_parity(&query);
    let ids = parse_script_list_ids(query.ids.as_deref())?;
    if !ids.is_empty() {
        let items = match scope {
            ScriptListScope::Library => state
                .script_repo()
                .list_library_summaries_by_ids(&ids)
                .await
                .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
            ScriptListScope::My => match auth.id {
                Some(owner_id) => state
                    .script_repo()
                    .list_owned_summaries_by_ids(owner_id, &ids)
                    .await
                    .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
                None => Vec::new(),
            },
            ScriptListScope::Visible => state
                .script_repo()
                .list_visible_summaries_by_ids(auth.id, &ids)
                .await
                .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        };
        return Ok(Json(
            items.into_iter().map(ScriptSummaryResponse::from).collect(),
        ));
    }

    if script_list_is_windowed(&query) || scope != ScriptListScope::Visible || kind.is_some() {
        let search = script_list_search_term(&query);
        let pagination = BoundedPagination::from_query(
            query.limit,
            query.offset,
            SCRIPT_LIST_DEFAULT_LIMIT,
            SCRIPT_LIST_MAX_LIMIT,
        );
        let items = match scope {
            ScriptListScope::Library => state
                .script_repo()
                .list_library_summaries(
                    search.as_deref(),
                    kind,
                    require_cpu_gpu_parity,
                    pagination.limit,
                    pagination.offset,
                )
                .await
                .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
            ScriptListScope::My => match auth.id {
                Some(owner_id) => state
                    .script_repo()
                    .list_owned_summaries_windowed(
                        owner_id,
                        search.as_deref(),
                        kind,
                        require_cpu_gpu_parity,
                        pagination.limit,
                        pagination.offset,
                    )
                    .await
                    .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
                None => Vec::new(),
            },
            ScriptListScope::Visible => state
                .script_repo()
                .list_visible_summaries(
                    auth.id,
                    search.as_deref(),
                    kind,
                    require_cpu_gpu_parity,
                    pagination.limit,
                    pagination.offset,
                )
                .await
                .map_err(|e| error_response(ApiError::internal(e.to_string())))?,
        };
        return Ok(Json(
            items.into_iter().map(ScriptSummaryResponse::from).collect(),
        ));
    }

    let mut scripts = state
        .script_repo()
        .list_public_summaries()
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    if let Some(owner_id) = auth.id {
        let mut owned = state
            .script_repo()
            .list_owned_summaries(owner_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        scripts.append(&mut owned);
    }

    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for item in scripts {
        if seen.insert(item.script.id) {
            out.push(ScriptSummaryResponse::from(item));
        }
    }

    Ok(Json(out))
}
