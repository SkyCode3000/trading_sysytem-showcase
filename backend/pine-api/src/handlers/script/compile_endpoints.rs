use super::ids::{parse_script_id, script_not_found};
use super::*;

pub async fn get_script_compile_status(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
    Path(id): Path<String>,
) -> Result<Json<ScriptCompileStatus>, (StatusCode, Json<ErrorResponse>)> {
    let script_id = parse_script_id(&id)?;
    let script = visible_script(&state, &auth, script_id).await?;
    if let Some(status) = state.compile_jobs().get(script_id).await {
        if status.version == script.version {
            return Ok(Json(status));
        }
    }
    Ok(Json(script_compile_status_or_default(&script)))
}

pub async fn queue_script_compile(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<ScriptCompileStatus>, (StatusCode, Json<ErrorResponse>)> {
    let script_id = parse_script_id(&id)?;
    let visible_auth = OptionalAuthUser { id: Some(auth.id) };
    let script = visible_script(&state, &visible_auth, script_id).await?;
    ensure_owned_script(&auth, &script, &id)?;
    let status = queue_owned_script_compile(&state, auth.id, script).await;
    Ok(Json(status))
}

pub async fn download_script_artifact(
    State(state): State<AppState>,
    auth: OptionalAuthUser,
    Path((id, artifact_id)): Path<(String, String)>,
) -> Result<Response<Body>, (StatusCode, Json<ErrorResponse>)> {
    let script_id = parse_script_id(&id)?;
    let script = visible_script(&state, &auth, script_id).await?;
    let status = state
        .compile_jobs()
        .get(script_id)
        .await
        .filter(|status| status.version == script.version)
        .or_else(|| load_compile_status_from_disk(script_id, script.version))
        .unwrap_or_else(|| script_compile_status_or_default(&script));
    let artifact = status
        .artifacts
        .iter()
        .find(|artifact| artifact.id == artifact_id)
        .cloned()
        .ok_or_else(|| script_not_found(&id))?;
    let path = script_artifacts_dir(script_id, script.version).join(&artifact.file_name);
    let bytes = tokio::fs::read(&path)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    let mut response = Response::new(Body::from(bytes));
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static(content_type_for_file(&artifact.file_name)),
    );
    let disposition = format!("attachment; filename=\"{}\"", artifact.file_name);
    response.headers_mut().insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_str(&disposition)
            .unwrap_or_else(|_| HeaderValue::from_static("attachment")),
    );
    Ok(response)
}
