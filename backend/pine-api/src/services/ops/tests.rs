use chrono::{Duration, Utc};
use serde_json::{json, Value};
use std::collections::HashSet;
use uuid::Uuid;

use crate::ops::{capability_catalog, OpsCapabilityKind, OpsRiskLevel};
use crate::repositories::ops_confirmation_repo::OpsConfirmationRecord;
use crate::repositories::ops_execution_repo::OpsExecutionRecord;

use super::confirmation::{
    confirmation_params_hash, confirmation_response, response_from_existing_execution,
};
use super::registry::EXECUTORS;

#[test]
fn implemented_capabilities_have_registered_executors() {
    let executor_ids = EXECUTORS
        .iter()
        .map(|executor| executor.capability_id)
        .collect::<HashSet<_>>();

    for capability in capability_catalog()
        .into_iter()
        .filter(|capability| capability.implemented)
    {
        assert!(
            executor_ids.contains(capability.id),
            "implemented ops capability has no executor: {}",
            capability.id
        );
    }
}

#[test]
fn registered_executors_have_capabilities() {
    let capability_ids = capability_catalog()
        .into_iter()
        .map(|capability| capability.id)
        .collect::<HashSet<_>>();

    for executor in EXECUTORS {
        assert!(
            capability_ids.contains(executor.capability_id),
            "ops executor has no catalog capability: {}",
            executor.capability_id
        );
    }
}

#[test]
fn paper_bot_write_capabilities_do_not_require_confirmation() {
    let capabilities = capability_catalog();
    for capability_id in ["bot.start", "bot.stop"] {
        let capability = capabilities
            .iter()
            .find(|capability| capability.id == capability_id)
            .unwrap_or_else(|| panic!("{capability_id} capability"));

        assert!(!capability.requires_confirmation);
        assert!(matches!(capability.kind, OpsCapabilityKind::Command));
        assert!(matches!(capability.risk, OpsRiskLevel::Low));
    }
}

#[test]
fn optimizer_write_capabilities_require_confirmation() {
    let capabilities = capability_catalog();
    for capability_id in ["optimizer.run", "optimizer.verify_exact"] {
        let capability = capabilities
            .iter()
            .find(|capability| capability.id == capability_id)
            .unwrap_or_else(|| panic!("{capability_id} capability"));

        assert!(capability.requires_confirmation);
        assert!(matches!(capability.risk, OpsRiskLevel::Medium));
    }
}

#[test]
fn existing_success_reuses_full_result() {
    let capability = capability_catalog()
        .into_iter()
        .find(|capability| capability.id == "bot.list")
        .expect("bot.list capability");
    let response = response_from_existing_execution(
        &capability,
        "api",
        execution_record("succeeded", Some(json!({"bots": [{"id": "bot-1"}]})), None),
    )
    .expect("existing succeeded execution should be reusable");

    assert_eq!(response.execution_id, Uuid::nil().to_string());
    assert_eq!(response.capability_id, "bot.list");
    assert_eq!(response.status, "succeeded");
    assert_eq!(response.result, json!({"bots": [{"id": "bot-1"}]}));
}

#[test]
fn optimizer_confirmation_response_exposes_token_without_executing() {
    let capability = capability_catalog()
        .into_iter()
        .find(|capability| capability.id == "optimizer.run")
        .expect("optimizer.run capability");
    let expires_at = Utc::now() + Duration::minutes(10);
    let response = confirmation_response(
        &capability,
        "telegram",
        confirmation_record("optimizer.run", "telegram", expires_at),
    )
    .expect("confirmation response");

    assert_eq!(response.status, "confirmation_required");
    assert_eq!(response.capability_id, "optimizer.run");
    assert_eq!(response.result["confirmation_token"], "token-1");
    assert_eq!(response.result["request_id"], "request-1");
    assert_eq!(response.result["surface"], "telegram");
    assert_eq!(response.result["chat_id"], "42");
    assert_eq!(
        response.result["params_hash"],
        confirmation_params_hash(&json!({"script_id": "script-1"}))
    );
    assert_eq!(
        response.result["expires_at"],
        json!(expires_at.timestamp_millis())
    );
}

#[test]
fn confirmation_params_hash_is_stable_and_payload_sensitive() {
    let original = json!({
        "script_id": "script-1",
        "bot_id": "bot-1"
    });
    let same_payload = json!({
        "bot_id": "bot-1",
        "script_id": "script-1"
    });
    let changed_payload = json!({
        "script_id": "script-1",
        "bot_id": "bot-2"
    });

    assert_eq!(
        confirmation_params_hash(&original),
        confirmation_params_hash(&same_payload)
    );
    assert_ne!(
        confirmation_params_hash(&original),
        confirmation_params_hash(&changed_payload)
    );
}

fn execution_record(
    status: &str,
    result: Option<Value>,
    error_message: Option<String>,
) -> OpsExecutionRecord {
    let now = Utc::now();
    OpsExecutionRecord {
        id: Uuid::nil(),
        user_id: Uuid::nil(),
        capability_id: "bot.list".to_string(),
        capability_kind: "query".to_string(),
        surface: "api".to_string(),
        risk_level: "read_only".to_string(),
        request_id: Some("request-1".to_string()),
        status: status.to_string(),
        params_preview: json!({}),
        result,
        result_preview: Some(json!({"preview": true})),
        error_message,
        created_at: now,
        updated_at: now,
        finished_at: Some(now),
    }
}

fn confirmation_record(
    capability_id: &str,
    surface: &str,
    expires_at: chrono::DateTime<Utc>,
) -> OpsConfirmationRecord {
    let now = Utc::now();
    OpsConfirmationRecord {
        id: Uuid::nil(),
        user_id: Uuid::nil(),
        capability_id: capability_id.to_string(),
        surface: surface.to_string(),
        request_id: "request-1".to_string(),
        token: "token-1".to_string(),
        chat_id: Some("42".to_string()),
        params_hash: Some(confirmation_params_hash(&json!({"script_id": "script-1"}))),
        params_preview: json!({"script_id": "script-1"}),
        status: "pending".to_string(),
        expires_at,
        consumed_at: None,
        created_at: now,
        updated_at: now,
    }
}
