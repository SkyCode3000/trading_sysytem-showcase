use serde_json::Value;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::ai_gateway_run_repo::CreateAiGatewayRunParams;
use crate::state::AppState;

use super::budget::AiTokenBudget;
use super::usage::build_usage_ledger_with_budget;

pub(crate) struct AiGatewayRunLog<'a> {
    pub user_id: Uuid,
    pub surface: &'a str,
    pub task: &'a str,
    pub provider: &'a str,
    pub model: Option<&'a str>,
    pub request_id: Option<&'a str>,
    pub conversation_id: Option<Uuid>,
    pub context_hash: Option<&'a str>,
    pub source: &'a str,
    pub status: &'a str,
    pub intent_mode: Option<&'a str>,
    pub proposed_capability_id: Option<&'a str>,
    pub requires_confirmation: bool,
    pub safety_flags: &'a Value,
    pub provider_usage: Option<&'a Value>,
    pub response_text: Option<&'a str>,
    pub tool_call_count: usize,
    pub token_budget: Option<&'a AiTokenBudget>,
    pub latency_ms: Option<i64>,
    pub error_code: Option<&'a str>,
    pub error: Option<&'a str>,
    pub redacted_preview: Option<&'a str>,
}

pub(crate) async fn record_ai_gateway_run(
    state: &AppState,
    input: AiGatewayRunLog<'_>,
) -> Result<Value, ApiError> {
    let usage_ledger = build_usage_ledger_with_budget(
        input.provider_usage,
        input.response_text,
        input.tool_call_count,
        input.token_budget,
    );
    state
        .ai_gateway_run_repo()
        .create(CreateAiGatewayRunParams {
            user_id: input.user_id,
            surface: input.surface,
            task: input.task,
            provider: input.provider,
            model: input.model,
            request_id: input.request_id,
            conversation_id: input.conversation_id,
            context_hash: input.context_hash,
            source: input.source,
            status: input.status,
            intent_mode: input.intent_mode,
            proposed_capability_id: input.proposed_capability_id,
            requires_confirmation: input.requires_confirmation,
            safety_flags: input.safety_flags,
            usage: Some(&usage_ledger),
            latency_ms: input.latency_ms,
            error_code: input.error_code,
            error: input.error,
            redacted_preview: input.redacted_preview,
        })
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(usage_ledger)
}

pub(crate) fn stable_json_hash(value: &Value) -> String {
    let mut hasher = Sha256::new();
    hasher.update(value.to_string().as_bytes());
    hex::encode(hasher.finalize())
}
