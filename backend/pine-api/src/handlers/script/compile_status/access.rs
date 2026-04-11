use super::*;

pub(in crate::handlers::script) fn visible_to(
    auth: &OptionalAuthUser,
    script: &ScriptWithCode,
) -> bool {
    script.script.is_public
        || auth
            .id
            .map(|id| id == script.script.owner_id)
            .unwrap_or(false)
}

pub(in crate::handlers::script) async fn visible_script(
    state: &AppState,
    auth: &OptionalAuthUser,
    id: Uuid,
) -> Result<ScriptWithCode, (StatusCode, Json<ErrorResponse>)> {
    let script = state
        .script_repo()
        .get(id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    match script {
        Some(script) if visible_to(auth, &script) => Ok(script),
        _ => Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Script {id} not found"),
            ErrorMetadata::default(),
        )),
    }
}

pub(in crate::handlers::script) fn ensure_owned_script(
    auth: &AuthUser,
    script: &ScriptWithCode,
    id: &str,
) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    if script.script.owner_id == auth.id {
        Ok(())
    } else {
        Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Script {id} not found"),
            ErrorMetadata::default(),
        ))
    }
}
