use serde_json::Value;
use sha2::{Digest, Sha256};

use super::context::ControlContext;
use super::types::{
    StrategyPassportEvidenceGateSummary, StrategyPassportEvidenceSummary,
    StrategyPassportGridParamSummary,
};
use crate::handlers::gpu::{GridOptimizeApiRequest, ParamRangeOverride};
use crate::repositories::optimizer_repo::OptimizerRunRecord;

pub(super) const PASSPORT_EVIDENCE_VERSION: &str = "passport_v2_evidence_ledger";
pub(super) const HEALTH_FORMULA_VERSION: &str = "strategy_health_v2_market_coverage";
pub(super) const READY_MIN_MARKET_SLOTS: usize = 24;
pub(super) const READY_MIN_CONFIDENCE: f64 = 0.70;
pub(super) const READY_MIN_STABILITY: f64 = 0.55;

pub(super) fn build_passport_evidence(
    context: &ControlContext,
    exact_verified: bool,
) -> StrategyPassportEvidenceSummary {
    let request = latest_request(context);
    let code_checksum = format!("c{}", short_sha256(context.script.code.as_bytes()));
    let request_code_checksum = request
        .as_ref()
        .map(|request| format!("c{}", short_sha256(request.code.as_bytes())));
    let health_snapshot_id = context
        .latest_health
        .as_ref()
        .map(|health| health.id.to_string());
    let optimizer_run_id = context.latest_run.as_ref().map(|run| run.id.to_string());
    let exact_run_id = context
        .latest_run
        .as_ref()
        .filter(|run| is_exact_verification_run(run))
        .map(|run| run.id.to_string());
    let grid_hash = request
        .as_ref()
        .and_then(|request| serde_json::to_value(&request.param_overrides).ok())
        .map(|value| format!("g{}", stable_value_hash(&value)));
    let symbols = evidence_symbols(context, request.as_ref());
    let timeframes = evidence_timeframes(context, request.as_ref());
    let market_slots = symbols.len().saturating_mul(timeframes.len());
    let coverage_score = coverage_score(market_slots);
    let confidence_score = context
        .latest_health
        .as_ref()
        .map(|health| health.confidence_score);
    let input_param_count = request
        .as_ref()
        .map(|request| request.param_overrides.len());
    let parameter_grid = request
        .as_ref()
        .map(grid_param_summaries)
        .unwrap_or_default();
    let top_k = request.as_ref().map(|request| request.top_k);
    let execution_mode = request
        .as_ref()
        .map(|request| request.execution_mode.clone());
    let stale_reasons = stale_reasons(context, request_code_checksum.as_deref(), &code_checksum);
    let stale = !stale_reasons.is_empty();
    let artifact_key = passport_artifact_key(
        context,
        &code_checksum,
        health_snapshot_id.as_deref(),
        optimizer_run_id.as_deref(),
        grid_hash.as_deref(),
        market_slots,
        stale,
    );
    let gates = evidence_gates(
        context,
        exact_verified,
        market_slots,
        confidence_score,
        coverage_score,
        stale,
        &stale_reasons,
    );

    StrategyPassportEvidenceSummary {
        version: PASSPORT_EVIDENCE_VERSION.to_string(),
        health_formula: HEALTH_FORMULA_VERSION.to_string(),
        artifact_key,
        code_checksum,
        script_version: context.script.version,
        health_snapshot_id,
        optimizer_run_id,
        exact_run_id,
        grid_hash,
        symbols,
        timeframes,
        market_slots,
        input_param_count,
        parameter_grid,
        top_k,
        execution_mode,
        confidence_score,
        coverage_score,
        stale,
        stale_reasons,
        gates,
    }
}

pub(super) fn stable_value_hash(value: &Value) -> String {
    let encoded =
        serde_json::to_string(&canonical_json(value)).unwrap_or_else(|_| "null".to_string());
    let mut hasher = Sha256::new();
    hasher.update(encoded.as_bytes());
    hex::encode(hasher.finalize())[..12].to_string()
}

pub(super) fn latest_exact_run_completed(run: Option<&OptimizerRunRecord>) -> bool {
    let Some(run) = run else {
        return false;
    };
    if run.status != "completed" {
        return false;
    }
    is_exact_verification_run(run)
}

pub(super) fn latest_exact_run_active(run: Option<&OptimizerRunRecord>) -> bool {
    let Some(run) = run else {
        return false;
    };
    matches!(run.status.as_str(), "queued" | "running" | "canceling")
        && is_exact_verification_run(run)
}

fn is_exact_verification_run(run: &OptimizerRunRecord) -> bool {
    if !matches!(run.trigger_source.as_str(), "control" | "certification") {
        return false;
    }
    serde_json::from_value::<GridOptimizeApiRequest>(run.request.clone())
        .map(|request| request.execution_mode == "cpu" && request.top_k == 1)
        .unwrap_or(false)
}

fn canonical_json(value: &Value) -> Value {
    match value {
        Value::Object(map) => {
            let mut keys = map.keys().collect::<Vec<_>>();
            keys.sort();
            let mut output = serde_json::Map::new();
            for key in keys {
                if let Some(value) = map.get(key) {
                    output.insert(key.clone(), canonical_json(value));
                }
            }
            Value::Object(output)
        }
        Value::Array(items) => Value::Array(items.iter().map(canonical_json).collect()),
        _ => value.clone(),
    }
}

fn short_sha256(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex::encode(hasher.finalize())[..12].to_string()
}

fn latest_request(context: &ControlContext) -> Option<GridOptimizeApiRequest> {
    context
        .latest_run
        .as_ref()
        .and_then(|run| serde_json::from_value::<GridOptimizeApiRequest>(run.request.clone()).ok())
}

fn evidence_symbols(
    context: &ControlContext,
    request: Option<&GridOptimizeApiRequest>,
) -> Vec<String> {
    if let Some(health) = context
        .latest_health
        .as_ref()
        .filter(|health| !health.symbols.is_empty())
    {
        return health.symbols.clone();
    }
    request
        .map(|request| request.symbols.clone())
        .unwrap_or_default()
}

fn evidence_timeframes(
    context: &ControlContext,
    request: Option<&GridOptimizeApiRequest>,
) -> Vec<String> {
    if let Some(health) = context
        .latest_health
        .as_ref()
        .filter(|health| !health.timeframes.is_empty())
    {
        return health.timeframes.clone();
    }
    request
        .map(|request| request.timeframes.clone())
        .unwrap_or_default()
}

fn coverage_score(market_slots: usize) -> f64 {
    match market_slots {
        0 => 0.0,
        1 => 0.15,
        2..=3 => 0.30,
        4..=15 => 0.55,
        16..=23 => 0.78,
        _ => 1.0,
    }
}

fn grid_param_summaries(request: &GridOptimizeApiRequest) -> Vec<StrategyPassportGridParamSummary> {
    let mut params = request
        .param_overrides
        .iter()
        .map(|(id, override_value)| match override_value {
            ParamRangeOverride::Numeric { min, max, step } => StrategyPassportGridParamSummary {
                id: id.clone(),
                label: humanize_param_id(id),
                kind: "numeric".to_string(),
                min: Some(*min),
                max: Some(*max),
                step: Some(*step),
                options: Vec::new(),
                points: numeric_points(*min, *max, *step),
            },
            ParamRangeOverride::Select { options } => StrategyPassportGridParamSummary {
                id: id.clone(),
                label: humanize_param_id(id),
                kind: "select".to_string(),
                min: None,
                max: None,
                step: None,
                options: options.iter().map(display_json_value).collect(),
                points: Some(options.len()),
            },
        })
        .collect::<Vec<_>>();
    params.sort_by(|left, right| left.id.cmp(&right.id));
    params
}

fn humanize_param_id(id: &str) -> String {
    let label = id
        .replace(['_', '-'], " ")
        .split_whitespace()
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                Some(first) => format!("{}{}", first.to_uppercase(), chars.as_str()),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ");
    if label.is_empty() {
        id.to_string()
    } else {
        label
    }
}

fn numeric_points(min: f64, max: f64, step: f64) -> Option<usize> {
    if !min.is_finite() || !max.is_finite() || !step.is_finite() || step <= 0.0 || max < min {
        return None;
    }
    Some((((max - min) / step) + 1e-9).floor() as usize + 1)
}

fn display_json_value(value: &Value) -> String {
    value
        .as_str()
        .map(str::to_string)
        .unwrap_or_else(|| value.to_string())
}

fn stale_reasons(
    context: &ControlContext,
    request_code_checksum: Option<&str>,
    code_checksum: &str,
) -> Vec<String> {
    let mut reasons = Vec::new();
    if request_code_checksum.is_some_and(|request_hash| request_hash != code_checksum) {
        reasons.push("Latest optimizer request was built from older source code.".to_string());
    }
    if let Some(health) = context.latest_health.as_ref() {
        if context.script.script.updated_at > health.created_at {
            reasons.push("Strategy source changed after the latest health snapshot.".to_string());
        }
        if let Some(run) = context
            .latest_run
            .as_ref()
            .filter(|run| run.status == "completed" && !is_exact_verification_run(run))
        {
            if health.run_id != Some(run.id) {
                reasons.push(
                    "Latest completed scan is not reflected by the health snapshot.".to_string(),
                );
            }
        }
    }
    reasons
}

fn passport_artifact_key(
    context: &ControlContext,
    code_checksum: &str,
    health_snapshot_id: Option<&str>,
    optimizer_run_id: Option<&str>,
    grid_hash: Option<&str>,
    market_slots: usize,
    stale: bool,
) -> String {
    let value = serde_json::json!({
        "version": PASSPORT_EVIDENCE_VERSION,
        "health_formula": HEALTH_FORMULA_VERSION,
        "script_id": context.script_uuid,
        "script_version": context.script.version,
        "code_checksum": code_checksum,
        "health_snapshot_id": health_snapshot_id,
        "optimizer_run_id": optimizer_run_id,
        "grid_hash": grid_hash,
        "market_slots": market_slots,
        "stale": stale,
    });
    format!("pv2{}", stable_value_hash(&value))
}

fn evidence_gates(
    context: &ControlContext,
    exact_verified: bool,
    market_slots: usize,
    confidence_score: Option<f64>,
    coverage_score: f64,
    stale: bool,
    stale_reasons: &[String],
) -> Vec<StrategyPassportEvidenceGateSummary> {
    vec![
        compile_evidence_gate(context),
        gate(
            "market_coverage",
            "Market coverage",
            if market_slots >= READY_MIN_MARKET_SLOTS {
                "passed"
            } else if market_slots == 0 {
                "pending"
            } else if market_slots >= 4 {
                "current"
            } else {
                "blocked"
            },
            &format!(
                "{} symbol/timeframe slots, coverage {}%. Ready requires at least {}.",
                market_slots,
                (coverage_score * 100.0).round(),
                READY_MIN_MARKET_SLOTS
            ),
        ),
        confidence_evidence_gate(confidence_score),
        stability_evidence_gate(context),
        exact_evidence_gate(context, exact_verified),
        gate(
            "stale",
            "Fresh evidence",
            if stale {
                "blocked"
            } else if context.latest_health.is_some() {
                "passed"
            } else {
                "pending"
            },
            &stale_reasons.first().cloned().unwrap_or_else(|| {
                "Evidence matches the current known source and scan.".to_string()
            }),
        ),
        gate(
            "forward_shadow",
            "Forward shadow",
            "pending",
            "Forward shadow data is not collected yet; live readiness remains locked.",
        ),
    ]
}

fn compile_evidence_gate(context: &ControlContext) -> StrategyPassportEvidenceGateSummary {
    match context.compile_status.status.as_str() {
        "completed" => gate(
            "compile",
            "Compile",
            "passed",
            "Compile artifacts are current.",
        ),
        "failed" => gate("compile", "Compile", "blocked", "Compile failed."),
        "queued" | "running" | "pending" => {
            gate("compile", "Compile", "current", "Compile is in progress.")
        }
        _ => gate("compile", "Compile", "pending", "Compile is required."),
    }
}

fn confidence_evidence_gate(score: Option<f64>) -> StrategyPassportEvidenceGateSummary {
    let Some(score) = score else {
        return gate(
            "confidence",
            "Confidence",
            "pending",
            "Health confidence is not available yet.",
        );
    };
    let status = if score >= READY_MIN_CONFIDENCE {
        "passed"
    } else if score >= 0.45 {
        "current"
    } else {
        "blocked"
    };
    gate(
        "confidence",
        "Confidence",
        status,
        &format!(
            "Confidence {}%. Ready target is {}%.",
            (score * 100.0).round(),
            (READY_MIN_CONFIDENCE * 100.0).round()
        ),
    )
}

fn stability_evidence_gate(context: &ControlContext) -> StrategyPassportEvidenceGateSummary {
    let Some(score) = context
        .latest_health
        .as_ref()
        .map(|health| health.stability_score)
    else {
        return gate(
            "stability",
            "Stability",
            "pending",
            "Stability diagnostics are not available yet.",
        );
    };
    let status = if score >= READY_MIN_STABILITY {
        "passed"
    } else if score >= 0.35 {
        "current"
    } else {
        "blocked"
    };
    gate(
        "stability",
        "Stability",
        status,
        &format!(
            "Stability {}%. Ready target is {}%.",
            (score * 100.0).round(),
            (READY_MIN_STABILITY * 100.0).round()
        ),
    )
}

fn exact_evidence_gate(
    context: &ControlContext,
    exact_verified: bool,
) -> StrategyPassportEvidenceGateSummary {
    if exact_verified {
        return gate(
            "exact_parity",
            "Exact parity",
            "passed",
            "Latest certification/control CPU Exact run completed.",
        );
    }
    if latest_exact_run_active(context.latest_run.as_ref())
        || context.decision.action == "verify_exact"
    {
        return gate(
            "exact_parity",
            "Exact parity",
            "current",
            "Exact verification is the current gate.",
        );
    }
    gate(
        "exact_parity",
        "Exact parity",
        "pending",
        "CPU Exact verification has not confirmed the best candidate.",
    )
}

fn gate(id: &str, label: &str, status: &str, detail: &str) -> StrategyPassportEvidenceGateSummary {
    StrategyPassportEvidenceGateSummary {
        id: id.to_string(),
        label: label.to_string(),
        status: status.to_string(),
        detail: detail.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;
    use uuid::Uuid;

    #[test]
    fn stable_value_hash_is_short_and_repeatable() {
        let value = serde_json::json!({"a": 1, "b": true});
        assert_eq!(stable_value_hash(&value), stable_value_hash(&value));
        assert_eq!(stable_value_hash(&value).len(), 12);
    }

    #[test]
    fn stable_value_hash_ignores_object_key_order() {
        let left = serde_json::json!({"a": 1, "b": true});
        let right = serde_json::json!({"b": true, "a": 1});
        assert_eq!(stable_value_hash(&left), stable_value_hash(&right));
    }

    #[test]
    fn certification_exact_run_counts_as_verified() {
        let run = optimizer_run("certification", "completed", "cpu", 1);
        assert!(latest_exact_run_completed(Some(&run)));
    }

    #[test]
    fn adaptive_run_does_not_count_as_exact() {
        let run = optimizer_run("certification", "completed", "cpu_adaptive", 1);
        assert!(!latest_exact_run_completed(Some(&run)));
    }

    #[test]
    fn grid_param_summaries_explain_numeric_and_select_ranges() {
        let mut run = optimizer_run("certification", "completed", "cpu_adaptive", 20);
        let mut request =
            serde_json::from_value::<GridOptimizeApiRequest>(run.request.take()).unwrap();
        request.param_overrides.insert(
            "fast_length".to_string(),
            ParamRangeOverride::Numeric {
                min: 5.0,
                max: 15.0,
                step: 5.0,
            },
        );
        request.param_overrides.insert(
            "trade_side".to_string(),
            ParamRangeOverride::Select {
                options: vec![
                    Value::String("long".to_string()),
                    Value::String("short".to_string()),
                ],
            },
        );

        let params = grid_param_summaries(&request);

        assert_eq!(params.len(), 2);
        assert_eq!(params[0].id, "fast_length");
        assert_eq!(params[0].points, Some(3));
        assert_eq!(params[1].options, vec!["long", "short"]);
    }

    fn optimizer_run(
        trigger_source: &str,
        status: &str,
        execution_mode: &str,
        top_k: usize,
    ) -> OptimizerRunRecord {
        let now = Utc::now();
        OptimizerRunRecord {
            id: Uuid::new_v4(),
            user_id: Uuid::new_v4(),
            name: None,
            trigger_source: trigger_source.to_string(),
            schedule_id: None,
            status: status.to_string(),
            request: serde_json::json!({
                "code": "//@version=5\nstrategy(\"x\")",
                "symbols": ["BTCUSDT"],
                "timeframes": ["1h"],
                "range": null,
                "lookback": null,
                "param_overrides": {},
                "top_k": top_k,
                "sort_by": "total_return",
                "execution_mode": execution_mode
            }),
            result: None,
            total_configs: Some(1),
            execution_time_ms: None,
            created_at: now,
            queued_at: now,
            started_at: Some(now),
            finished_at: Some(now),
            updated_at: now,
            processed_configs: Some(1),
            progress: Some(1.0),
            error: None,
        }
    }
}
