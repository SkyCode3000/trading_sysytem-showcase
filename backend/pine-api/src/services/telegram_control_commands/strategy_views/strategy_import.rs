use chrono::{Duration, Utc};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::handlers::save_owned_script_and_queue_compile;
use crate::repositories::script_repo::ScriptSaveRequest;
use crate::repositories::telegram_control_context_repo::TelegramControlContextRepository;
use crate::services::compile::{compile_script, CompileRequest};
use crate::services::query::optional_trimmed_owned;
use crate::services::telegram_control::TelegramControlMessage;
use crate::state::AppState;

use super::super::buttons::response_buttons;
use super::super::render_static_command;
use super::super::strategy_chart::execute_strategy_chart_command;
use super::super::types::TelegramControlCommandPreview;

const PENDING_IMPORT_TTL_MINUTES: i64 = 20;
const MAX_IMPORT_BYTES: usize = 768 * 1024;
const DEFAULT_IMPORT_SYMBOL: &str = "BTCUSDT";
const DEFAULT_IMPORT_TIMEFRAME: &str = "1h";
pub(in crate::services::telegram_control_commands) const IMPORT_TEXT_AUTO_SUBMIT_AFTER_MS: u64 =
    2_500;

pub(in crate::services::telegram_control_commands) async fn execute_strategy_import_text_prompt_command(
    _state: &AppState,
    _user_id: Uuid,
    _chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    Ok(import_text_pending_preview(
        Vec::new(),
        None,
        0,
        "Paste the Pine strategy code and send it. If Telegram splits a large strategy into several messages, I will join the parts automatically and compile after the last one arrives.",
        "succeeded",
    ))
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_import_text_append_command(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    value: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let mut pending = pending_import_text_state(state, user_id, chat_id).await?;
    let value = value.trim_end();
    if value.trim().is_empty() {
        return Ok(import_text_pending_preview(
            pending.chunks,
            Some(pending.session_id),
            pending.revision,
            "This message was empty. Send Pine code, or press Compile when all parts are added.",
            "invalid_params",
        ));
    }
    pending.chunks.push(value.to_string());
    pending.revision += 1;
    Ok(import_text_pending_preview(
        pending.chunks,
        Some(pending.session_id),
        pending.revision,
        "",
        "succeeded",
    ))
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_import_text_submit_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let chunks = pending_import_text_state(state, user_id, chat_id)
        .await?
        .chunks;
    if chunks.is_empty() {
        return Ok(import_text_pending_preview(
            chunks,
            None,
            0,
            "No Pine code has been added yet. Paste the script first.",
            "invalid_params",
        ));
    }
    let source = chunks.join("\n");
    import_strategy_source(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        source,
        "text",
        "input_values",
    )
    .await
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_import_file_prompt_command(
    _state: &AppState,
    _user_id: Uuid,
    _chat_id: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    Ok(import_file_pending_preview(
        "Send a text file with Pine strategy code. The extension can be anything; the content must be readable text.",
        "succeeded",
    ))
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_import_file_submit_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message: &TelegramControlMessage,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(document) = message.document.as_ref() else {
        return Ok(import_file_pending_preview(
            "Send a text file with Pine strategy code.",
            "invalid_params",
        ));
    };
    let settings = state
        .user_repo()
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(|profile| profile.settings)
        .unwrap_or_else(|| json!({}));
    let downloaded = match state
        .notification_service()
        .download_telegram_file(&settings, None, &document.file_id)
        .await
    {
        Ok(file) => file,
        Err(error) => {
            return Ok(import_file_pending_preview(
                &format!("I could not download this file from Telegram. Try sending it again. Details: {}", error.message),
                "download_failed",
            ));
        }
    };
    if downloaded.bytes.len() > MAX_IMPORT_BYTES {
        return Ok(import_file_pending_preview(
            "This file is too large for Telegram import. Send a smaller text file.",
            "invalid_params",
        ));
    }
    let source = match String::from_utf8(downloaded.bytes) {
        Ok(value) => value,
        Err(_) => {
            return Ok(import_file_pending_preview(
                "This file is not readable as text. Send the Pine code as a plain text file.",
                "invalid_params",
            ));
        }
    };
    import_strategy_source(
        state,
        user_id,
        update_id,
        chat_id,
        message.message_id,
        source,
        document.file_name.as_deref().unwrap_or("telegram-file"),
        "files",
    )
    .await
}

fn import_text_pending_preview(
    chunks: Vec<String>,
    session_id: Option<String>,
    revision: i64,
    reply_text: &str,
    status: &str,
) -> TelegramControlCommandPreview {
    let params = json!({
        "pending_input": pending_import_text(chunks, session_id, revision),
        "cleanup_category": "input_values",
    });
    import_pending_preview("strategy_import_text", params, reply_text, status)
}

fn import_file_pending_preview(reply_text: &str, status: &str) -> TelegramControlCommandPreview {
    let params = json!({
        "pending_input": pending_import_file(),
        "cleanup_category": "files",
    });
    import_pending_preview("strategy_import_file", params, reply_text, status)
}

fn import_pending_preview(
    command: &str,
    params: Value,
    reply_text: &str,
    status: &str,
) -> TelegramControlCommandPreview {
    TelegramControlCommandPreview {
        command: command.to_string(),
        status: status.to_string(),
        capability_id: None,
        reply_text: reply_text.to_string(),
        buttons: response_buttons(command, &params, &settings_ops()),
        params,
        photo: None,
        ops: None,
    }
}

async fn import_strategy_source(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    source: String,
    source_label: &str,
    cleanup_category: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let code = source.trim().to_string();
    if code.len() > MAX_IMPORT_BYTES {
        return Ok(import_error_preview(
            "The script is too large for Telegram import. Try a smaller strategy file.",
        ));
    }
    if code.is_empty() {
        return Ok(import_error_preview(
            "The script is empty. Send Pine code first.",
        ));
    }
    let compiled = match compile_script(
        state,
        CompileRequest {
            code: code.clone(),
            pine_version: None,
            compiler_flags: None,
            library_paths: None,
            source_path: Some(format!("telegram-import:{source_label}")),
        },
    )
    .await
    {
        Ok(compiled) => compiled,
        Err(error) => {
            return Ok(import_error_preview(&friendly_compile_error(
                &error.message,
            )))
        }
    };
    let kind = compiled
        .response
        .script_metadata
        .kind
        .as_deref()
        .unwrap_or("indicator");
    if kind != "strategy" {
        return Ok(import_error_preview(
            "This Pine code compiled, but it is not a strategy. Telegram import needs a script that uses strategy(...), not indicator(...) or library(...).",
        ));
    }

    let name = imported_strategy_name(&compiled.response.script_metadata, source_label);
    let inputs_schema = serde_json::to_value(&compiled.response.inputs_schema)
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let save_req = ScriptSaveRequest {
        id: Uuid::new_v4(),
        owner_id: user_id,
        name: name.clone(),
        kind: "strategy".to_string(),
        is_public: false,
        code,
        inputs_schema,
    };
    let (script, _status) = save_owned_script_and_queue_compile(state, user_id, save_req).await?;
    let mut preview = execute_strategy_chart_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(script.script.id.to_string()),
        Some(DEFAULT_IMPORT_SYMBOL.to_string()),
        Some(DEFAULT_IMPORT_TIMEFRAME.to_string()),
        None,
    )
    .await?;
    preview.reply_text = format!(
        "<b>Imported strategy</b>\n{}\n\n{}",
        html_escape(&name),
        preview.reply_text
    );
    preview.params["cleanup_category"] = json!(cleanup_category);
    Ok(preview)
}

fn imported_strategy_name(
    metadata: &crate::services::compile::ScriptMetadata,
    source_label: &str,
) -> String {
    metadata
        .title
        .as_deref()
        .or(metadata.shorttitle.as_deref())
        .and_then(|value| optional_trimmed_owned(Some(value)))
        .unwrap_or_else(|| format!("Telegram import {}", Utc::now().format("%Y-%m-%d %H%M")))
        .chars()
        .take(120)
        .collect::<String>()
        .trim()
        .trim_matches('"')
        .trim_matches('\'')
        .to_string()
        .if_empty_then(|| source_label.to_string())
}

trait EmptyStringFallback {
    fn if_empty_then(self, fallback: impl FnOnce() -> String) -> String;
}

impl EmptyStringFallback for String {
    fn if_empty_then(self, fallback: impl FnOnce() -> String) -> String {
        if self.trim().is_empty() {
            fallback()
        } else {
            self
        }
    }
}

fn friendly_compile_error(message: &str) -> String {
    let detail = message.trim();
    if detail.is_empty() {
        return "I could not compile this Pine script. Check that it is complete and starts with //@version=...".to_string();
    }
    format!(
        "I could not compile this Pine script. Check that the copied code is complete, then try again.\n\nDetails: <code>{}</code>",
        html_escape(detail)
    )
}

fn import_error_preview(message: &str) -> TelegramControlCommandPreview {
    render_static_command(
        "strategy_import_text",
        "invalid_params",
        Some("strategy.import"),
        json!({}),
        message.to_string(),
    )
}

struct PendingImportTextState {
    chunks: Vec<String>,
    session_id: String,
    revision: i64,
}

async fn pending_import_text_state(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<PendingImportTextState, ApiError> {
    let context = TelegramControlContextRepository::new(state.db().pool().clone())
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let pending = context.and_then(|context| {
        context
            .last_result_summary
            .pointer("/params/pending_input/chunks")
            .and_then(Value::as_array)
            .map(|chunks| (context.last_result_summary.clone(), chunks.clone()))
    });
    let Some((summary, chunk_values)) = pending else {
        return Ok(PendingImportTextState {
            chunks: Vec::new(),
            session_id: Uuid::new_v4().to_string(),
            revision: 0,
        });
    };
    let pending_input = summary
        .pointer("/params/pending_input")
        .and_then(Value::as_object);
    let chunks = chunk_values
        .into_iter()
        .filter_map(|value| value.as_str().map(ToOwned::to_owned))
        .collect::<Vec<_>>();
    let session_id = pending_input
        .and_then(|pending| pending.get("session_id"))
        .and_then(Value::as_str)
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    let revision = pending_input
        .and_then(|pending| pending.get("revision"))
        .and_then(Value::as_i64)
        .unwrap_or(chunks.len() as i64);
    Ok(PendingImportTextState {
        chunks,
        session_id,
        revision,
    })
}

fn pending_import_text(chunks: Vec<String>, session_id: Option<String>, revision: i64) -> Value {
    json!({
        "kind": "strategy_import_text",
        "chunks": chunks,
        "session_id": session_id.unwrap_or_else(|| Uuid::new_v4().to_string()),
        "revision": revision.max(0),
        "auto_submit": true,
        "auto_submit_after_ms": IMPORT_TEXT_AUTO_SUBMIT_AFTER_MS,
        "expires_at": (Utc::now() + Duration::minutes(PENDING_IMPORT_TTL_MINUTES)).to_rfc3339(),
    })
}

fn pending_import_file() -> Value {
    json!({
        "kind": "strategy_import_file",
        "expires_at": (Utc::now() + Duration::minutes(PENDING_IMPORT_TTL_MINUTES)).to_rfc3339(),
    })
}

fn settings_ops() -> crate::services::ops::OpsExecuteResponse {
    crate::services::ops::OpsExecuteResponse {
        execution_id: "telegram.strategy_import".to_string(),
        capability_id: "telegram.strategy_import".to_string(),
        status: "succeeded".to_string(),
        result: json!({}),
    }
}

fn html_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}
