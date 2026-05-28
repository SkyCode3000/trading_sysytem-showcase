use serde_json::{json, Value};
use uuid::Uuid;

use crate::services::compile::{compile_script, CompileRequest};
use crate::state::AppState;

use super::super::types::TelegramControlCommandPreview;

pub(in crate::services::telegram_control_commands) async fn attach_strategy_input_schema(
    state: &AppState,
    preview: &mut TelegramControlCommandPreview,
) {
    let Some(script_id) = preview.params.get("script_id").and_then(Value::as_str) else {
        return;
    };
    let Ok(script_uuid) = Uuid::parse_str(script_id) else {
        return;
    };

    if let Some(schema) = load_strategy_input_schema(state, script_uuid).await {
        preview.params["input_schema"] = schema;
    }
}

pub(in crate::services::telegram_control_commands) async fn load_strategy_input_schema(
    state: &AppState,
    script_id: Uuid,
) -> Option<Value> {
    if let Some(schema) = saved_strategy_input_schema(state, script_id).await {
        return Some(schema);
    }
    if let Some(schema) = cached_strategy_input_schema(state, script_id).await {
        return Some(schema);
    }
    compiled_strategy_input_schema(state, script_id).await
}

async fn saved_strategy_input_schema(state: &AppState, script_id: Uuid) -> Option<Value> {
    state
        .script_repo()
        .get_current_inputs_schema(script_id)
        .await
        .ok()
        .flatten()
        .and_then(normalize_input_schema)
}

async fn cached_strategy_input_schema(state: &AppState, script_id: Uuid) -> Option<Value> {
    let ir_id = if let Some(ir_id) = state
        .compile_jobs()
        .get(script_id)
        .await
        .and_then(|status| status.ir_id)
    {
        ir_id
    } else {
        latest_persisted_ir_id(state, script_id).await?
    };
    let program = state.get_ir(&ir_id).await?;
    let inputs = program
        .inputs
        .iter()
        .map(|input| {
            json!({
                "id": input.id,
                "title": input.title,
                "type": format!("{:?}", input.param_type).to_ascii_lowercase(),
                "input_kind": format!("{:?}", input.param_type).to_ascii_lowercase(),
                "default": input.default_value,
                "min": input.min,
                "max": input.max,
                "step": input.step,
                "options": input.options,
                "tooltip": input.tooltip,
                "inline": input.inline,
                "group": input.group,
                "display": input.display,
                "confirm": input.confirm,
                "active": input.active,
            })
        })
        .collect::<Vec<_>>();
    (!inputs.is_empty()).then(|| Value::Array(inputs))
}

async fn compiled_strategy_input_schema(state: &AppState, script_id: Uuid) -> Option<Value> {
    let script = state.script_repo().get(script_id).await.ok().flatten()?;
    let compiled = compile_script(
        state,
        CompileRequest {
            code: script.code,
            pine_version: None,
            compiler_flags: None,
            library_paths: None,
            source_path: None,
        },
    )
    .await
    .ok()?;
    normalize_input_schema(serde_json::to_value(compiled.response.inputs_schema).ok()?)
}

async fn latest_persisted_ir_id(state: &AppState, script_id: Uuid) -> Option<String> {
    sqlx::query_scalar::<_, Option<String>>(
        r#"
        SELECT last_ir_id
        FROM script_engine_status
        WHERE script_id = $1
          AND last_status = 'completed'
          AND last_ir_id IS NOT NULL
        LIMIT 1
        "#,
    )
    .bind(script_id)
    .fetch_optional(state.db().pool())
    .await
    .ok()
    .flatten()
    .flatten()
}

fn normalize_input_schema(value: Value) -> Option<Value> {
    match value {
        Value::Array(items) if !items.is_empty() => Some(Value::Array(items)),
        Value::Object(mut object) => object
            .remove("inputs")
            .or_else(|| object.remove("inputs_schema"))
            .and_then(normalize_input_schema),
        _ => None,
    }
}
