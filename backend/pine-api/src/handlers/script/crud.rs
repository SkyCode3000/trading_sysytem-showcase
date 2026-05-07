use super::ids::{parse_script_id, script_not_found};
use super::types::{normalize_kind, SaveScriptRequest};
use super::*;
use crate::repositories::script_repo::{ScriptDeleteBlockers, ScriptDeleteOutcome};

fn imported_script_name(source_name: &str) -> String {
    let trimmed = source_name.trim();
    let base = if trimmed.is_empty() {
        "Imported Script"
    } else {
        trimmed
    };
    format!("{base} (Imported)")
}

/// Get saved script by ID.
pub async fn get_script(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
    Path(id): Path<String>,
) -> Result<Json<ScriptResponse>, (StatusCode, Json<ErrorResponse>)> {
    let script_id = parse_script_id(&id)?;
    let script = state
        .script_repo()
        .get(script_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let Some(script) = script else {
        return Err(script_not_found(&id));
    };
    if !visible_to(&auth, &script) {
        return Err(script_not_found(&id));
    }

    let is_owner = auth
        .id
        .map(|owner_id| owner_id == script.script.owner_id)
        .unwrap_or(false);
    if script.script.kind == "strategy" && !is_owner {
        let ready = state
            .script_repo()
            .is_absolutely_ready_strategy(script_id)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
        if !ready {
            return Err(script_not_found(&id));
        }
    }

    Ok(Json(ScriptResponse::from(script)))
}

/// Save or update saved script.
pub async fn save_script(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SaveScriptRequest>,
) -> Result<Json<ScriptResponse>, (StatusCode, Json<ErrorResponse>)> {
    let script_id = match req.id {
        Some(id) => parse_script_id(&id)?,
        None => Uuid::new_v4(),
    };
    let save_req = ScriptSaveRequest {
        id: script_id,
        owner_id: auth.id,
        name: req.name,
        kind: normalize_kind(req.kind),
        is_public: req.is_public.unwrap_or(true),
        code: req.code,
        inputs_schema: req.inputs_schema.unwrap_or_else(|| serde_json::json!({})),
    };

    let (script, _initial_status) = save_owned_script_and_queue_compile(&state, auth.id, save_req)
        .await
        .map_err(error_response)?;

    Ok(Json(ScriptResponse::from(script)))
}

/// Import a shared library script as an editable private copy.
pub async fn import_library_script(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<ScriptResponse>, (StatusCode, Json<ErrorResponse>)> {
    let source_id = parse_script_id(&id)?;
    let Some(source) = state
        .script_repo()
        .get_library_import_source(source_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
    else {
        return Err(script_not_found(&id));
    };

    let save_req = ScriptSaveRequest {
        id: Uuid::new_v4(),
        owner_id: auth.id,
        name: imported_script_name(&source.name),
        kind: normalize_kind(Some(source.kind)),
        is_public: false,
        code: source.code,
        inputs_schema: source.inputs_schema,
    };

    let (script, _initial_status) = save_owned_script_and_queue_compile(&state, auth.id, save_req)
        .await
        .map_err(error_response)?;

    Ok(Json(ScriptResponse::from(script)))
}

/// Delete saved script.
pub async fn delete_script(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    let script_id = parse_script_id(&id)?;
    let outcome = state
        .script_repo()
        .soft_delete_owned(script_id, auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    match outcome {
        ScriptDeleteOutcome::Deleted => Ok(StatusCode::NO_CONTENT),
        ScriptDeleteOutcome::NotFound => Err(script_not_found(&id)),
        ScriptDeleteOutcome::SharedLibrarySource => Err(error_response(ApiError::conflict(
            "Shared library source scripts cannot be deleted from the workspace. Import or fork a private copy first.",
        ))),
        ScriptDeleteOutcome::Blocked(blockers) => Err(error_response(ApiError::conflict(
            delete_blockers_message(&blockers),
        ))),
    }
}

fn delete_blockers_message(blockers: &ScriptDeleteBlockers) -> String {
    let mut parts = Vec::new();
    if blockers.active_linked_bots > 0 {
        parts.push(format!(
            "{} active linked bot(s)",
            blockers.active_linked_bots
        ));
    }
    if blockers.linked_schedules > 0 {
        parts.push(format!(
            "{} optimizer schedule(s)",
            blockers.linked_schedules
        ));
    }
    if blockers.active_optimizer_runs > 0 {
        parts.push(format!(
            "{} active optimizer run(s)",
            blockers.active_optimizer_runs
        ));
    }
    format!(
        "Cannot delete this workspace strategy while it has {}. Stop or delete the linked automation first.",
        parts.join(", ")
    )
}
