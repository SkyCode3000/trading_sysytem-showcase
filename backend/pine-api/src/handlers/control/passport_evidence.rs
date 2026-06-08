use serde_json::Value;
use sha2::{Digest, Sha256};

use super::context::ControlContext;
use super::types::{
    StrategyPassportEvidenceGateSummary, StrategyPassportEvidenceSummary,
    StrategyPassportGridParamSummary, StrategyPassportQualitySignalSummary,
    StrategyPassportValidationWindowSummary,
};
use crate::api_models::gpu::{GridOptimizeApiRequest, ParamRangeOverride};
use crate::repositories::optimizer_repo::OptimizerRunRecord;
use crate::services::query::optional_trimmed_owned;

pub(super) const PASSPORT_EVIDENCE_VERSION: &str = "passport_v2_evidence_ledger";
pub(super) const HEALTH_FORMULA_VERSION: &str = "strategy_health_v2_market_coverage";
pub(super) const READY_MIN_MARKET_SLOTS: usize = 24;
pub(super) const READY_MIN_CONFIDENCE: f64 = 0.70;
pub(super) const READY_MIN_STABILITY: f64 = 0.55;
const READY_MIN_EXECUTION: f64 = 0.60;
const READY_MIN_WALK_FORWARD: f64 = 0.62;
const READY_MIN_OVERFIT_RESISTANCE: f64 = 0.62;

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
    let quality_signals = quality_signals(
        context,
        exact_verified,
        market_slots,
        coverage_score,
        confidence_score,
        stale,
    );
    let validation_windows = validation_window_summaries(context);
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
        quality_signals,
        validation_windows,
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
    if !matches!(
        run.trigger_source.as_str(),
        "control"
            | "certification"
            | "green_launch_scan_exact"
            | "green_launch_deep_exact"
            | "green_launch_pocket_exact"
            | "green_launch_deep_pocket_exact"
    ) {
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

fn quality_signals(
    context: &ControlContext,
    exact_verified: bool,
    market_slots: usize,
    coverage_score: f64,
    confidence_score: Option<f64>,
    stale: bool,
) -> Vec<StrategyPassportQualitySignalSummary> {
    vec![
        data_quality_signal(
            context,
            market_slots,
            coverage_score,
            confidence_score,
            stale,
        ),
        execution_reality_signal(context, exact_verified),
        walk_forward_signal(context),
        overfit_resistance_signal(context, coverage_score, confidence_score),
    ]
}

fn data_quality_signal(
    context: &ControlContext,
    market_slots: usize,
    coverage_score: f64,
    confidence_score: Option<f64>,
    stale: bool,
) -> StrategyPassportQualitySignalSummary {
    let freshness = if stale { 0.0 } else { 1.0 };
    let run_score = match context.latest_run.as_ref().map(|run| run.status.as_str()) {
        Some("completed") => 1.0,
        Some("queued" | "running" | "canceling") => 0.45,
        Some("failed" | "canceled") => 0.0,
        Some(_) => 0.25,
        None => 0.0,
    };
    let confidence = confidence_score.unwrap_or(0.0);
    let score =
        clamp01(coverage_score * 0.45 + freshness * 0.20 + run_score * 0.20 + confidence * 0.15);
    quality_signal(
        "data_quality",
        "Data quality",
        Some(score),
        &format!(
            "{} market slots, coverage {}%, freshness {}, confidence {}%.",
            market_slots,
            (coverage_score * 100.0).round(),
            if stale { "stale" } else { "current" },
            (confidence * 100.0).round()
        ),
    )
}

fn execution_reality_signal(
    context: &ControlContext,
    exact_verified: bool,
) -> StrategyPassportQualitySignalSummary {
    let execution_score = context
        .latest_health
        .as_ref()
        .and_then(|health| health.execution_score)
        .unwrap_or(0.0);
    let has_cost_model = strategy_declares_cost_model(&context.script.code);
    let score = clamp01(
        execution_score * 0.65
            + if has_cost_model { 0.20 } else { 0.0 }
            + if exact_verified { 0.15 } else { 0.0 },
    );
    quality_signal(
        "execution_reality",
        "Execution reality",
        Some(score),
        &format!(
            "Execution score {}%, cost model {}, exact verification {}.",
            (execution_score * 100.0).round(),
            if has_cost_model {
                "declared"
            } else {
                "not detected"
            },
            if exact_verified { "passed" } else { "pending" }
        ),
    )
}

fn walk_forward_signal(context: &ControlContext) -> StrategyPassportQualitySignalSummary {
    let Some(health) = context.latest_health.as_ref() else {
        return quality_signal(
            "walk_forward",
            "Walk-forward",
            None,
            "Multi-window health is not available yet.",
        );
    };
    let windows = [health.short_health, health.mid_health, health.long_health]
        .into_iter()
        .flatten()
        .collect::<Vec<_>>();
    if windows.len() < 3 {
        return quality_signal(
            "walk_forward",
            "Walk-forward",
            None,
            "Short/mid/long validation windows are incomplete.",
        );
    }
    let window_score = health
        .weighted_window_score
        .unwrap_or_else(|| windows.iter().sum::<f64>() / windows.len() as f64);
    let stability_ratio = health.stability_ratio.unwrap_or(0.0);
    let score = clamp01(
        window_score * 0.65 + stability_ratio * 0.25 - health.degradation_penalty * 0.50 + 0.10,
    );
    quality_signal(
        "walk_forward",
        "Walk-forward",
        Some(score),
        &format!(
            "Short {}%, mid {}%, long {}%, stability ratio {}%, degradation penalty {}%.",
            (health.short_health.unwrap_or(0.0) * 100.0).round(),
            (health.mid_health.unwrap_or(0.0) * 100.0).round(),
            (health.long_health.unwrap_or(0.0) * 100.0).round(),
            (stability_ratio * 100.0).round(),
            (health.degradation_penalty * 100.0).round()
        ),
    )
}

fn overfit_resistance_signal(
    context: &ControlContext,
    coverage_score: f64,
    confidence_score: Option<f64>,
) -> StrategyPassportQualitySignalSummary {
    let Some(health) = context.latest_health.as_ref() else {
        return quality_signal(
            "overfit_resistance",
            "Overfit resistance",
            None,
            "Health diagnostics are required before overfit risk can be scored.",
        );
    };
    let penalty_resistance = clamp01(1.0 - health.fragility_penalty - health.degradation_penalty);
    let confidence = confidence_score.unwrap_or(health.confidence_score);
    let score = clamp01(
        health.stability_score * 0.35
            + confidence * 0.20
            + coverage_score * 0.20
            + penalty_resistance * 0.25,
    );
    quality_signal(
        "overfit_resistance",
        "Overfit resistance",
        Some(score),
        &format!(
            "Stability {}%, confidence {}%, coverage {}%, fragility penalty {}%, degradation penalty {}%.",
            (health.stability_score * 100.0).round(),
            (confidence * 100.0).round(),
            (coverage_score * 100.0).round(),
            (health.fragility_penalty * 100.0).round(),
            (health.degradation_penalty * 100.0).round()
        ),
    )
}

fn quality_signal(
    id: &str,
    label: &str,
    score: Option<f64>,
    detail: &str,
) -> StrategyPassportQualitySignalSummary {
    let status = match score {
        Some(score) if score >= quality_ready_threshold(id) => "passed",
        Some(score) if score >= 0.45 => "current",
        Some(_) => "blocked",
        None => "pending",
    };
    StrategyPassportQualitySignalSummary {
        id: id.to_string(),
        label: label.to_string(),
        status: status.to_string(),
        score,
        detail: detail.to_string(),
    }
}

fn quality_ready_threshold(id: &str) -> f64 {
    match id {
        "execution_reality" => READY_MIN_EXECUTION,
        "walk_forward" => READY_MIN_WALK_FORWARD,
        "overfit_resistance" => READY_MIN_OVERFIT_RESISTANCE,
        _ => READY_MIN_CONFIDENCE,
    }
}

fn strategy_declares_cost_model(code: &str) -> bool {
    let code = code.to_lowercase();
    [
        "commission_type",
        "commission_value",
        "commission=",
        "commission =",
        "slippage=",
        "slippage =",
    ]
    .iter()
    .any(|needle| code.contains(needle))
}

fn clamp01(value: f64) -> f64 {
    value.clamp(0.0, 1.0)
}

fn validation_window_summaries(
    context: &ControlContext,
) -> Vec<StrategyPassportValidationWindowSummary> {
    let Some(health) = context.latest_health.as_ref() else {
        return Vec::new();
    };
    let Some(windows) = health.health.get("windows").and_then(Value::as_object) else {
        return Vec::new();
    };

    ["short", "mid", "long"]
        .into_iter()
        .filter_map(|id| {
            windows
                .get(id)
                .and_then(|window| validation_window_summary(id, window))
        })
        .collect()
}

fn validation_window_summary(
    id: &str,
    window: &Value,
) -> Option<StrategyPassportValidationWindowSummary> {
    let label = string_field(window, "label").unwrap_or_else(|| humanize_param_id(id));
    let score = number_field(window, "health_score");
    let markets = usize_field(window, "markets");
    let candidates = usize_field(window, "candidates");
    let min_bars = usize_field(window, "min_bars");
    let max_bars = usize_field(window, "max_bars");
    let confidence_score = number_field(window, "confidence_score");
    let stability_score = number_field(window, "stability_score");
    let execution_score = number_field(window, "execution_score");
    let trade_p90 = number_field(window, "trade_p90");
    let drawdown_p90 = number_field(window, "drawdown_p90");
    let regime_label = string_field(window, "regime_label");
    let status = validation_window_status(score, markets, min_bars);
    let detail = format!(
        "{} candidates / {} markets / {}-{} bars / confidence {} / stability {}{}.",
        display_optional_usize(candidates),
        display_optional_usize(markets),
        display_optional_usize(min_bars),
        display_optional_usize(max_bars),
        display_optional_percent(confidence_score),
        display_optional_percent(stability_score),
        regime_label
            .as_ref()
            .map(|label| format!(" / regime {label}"))
            .unwrap_or_default()
    );

    Some(StrategyPassportValidationWindowSummary {
        id: id.to_string(),
        label,
        status: status.to_string(),
        score,
        markets,
        candidates,
        min_bars,
        max_bars,
        confidence_score,
        stability_score,
        execution_score,
        trade_p90,
        drawdown_p90,
        regime_label,
        detail,
    })
}

fn validation_window_status(
    score: Option<f64>,
    markets: Option<usize>,
    min_bars: Option<usize>,
) -> &'static str {
    let Some(score) = score else {
        return "pending";
    };
    let market_count = markets.unwrap_or_default();
    let enough_history = min_bars.unwrap_or_default() >= 80;
    if score >= READY_MIN_WALK_FORWARD && market_count >= 4 && enough_history {
        "passed"
    } else if score >= 0.45 && enough_history {
        "current"
    } else {
        "blocked"
    }
}

fn number_field(value: &Value, field: &str) -> Option<f64> {
    value
        .get(field)
        .and_then(Value::as_f64)
        .filter(|value| value.is_finite())
}

fn usize_field(value: &Value, field: &str) -> Option<usize> {
    value
        .get(field)
        .and_then(Value::as_u64)
        .and_then(|value| usize::try_from(value).ok())
}

fn string_field(value: &Value, field: &str) -> Option<String> {
    value
        .get(field)
        .and_then(Value::as_str)
        .and_then(|value| optional_trimmed_owned(Some(value)))
}

fn display_optional_usize(value: Option<usize>) -> String {
    value
        .map(|value| value.to_string())
        .unwrap_or_else(|| "-".to_string())
}

fn display_optional_percent(value: Option<f64>) -> String {
    value
        .map(|value| format!("{}%", (value * 100.0).round()))
        .unwrap_or_else(|| "-".to_string())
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
    fn green_launch_deep_exact_run_counts_as_verified() {
        let run = optimizer_run("green_launch_deep_exact", "completed", "cpu", 1);
        assert!(latest_exact_run_completed(Some(&run)));
    }

    #[test]
    fn green_launch_pocket_exact_run_counts_as_verified() {
        let run = optimizer_run("green_launch_pocket_exact", "completed", "cpu", 1);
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

    #[test]
    fn quality_signal_marks_pending_without_score() {
        let signal = quality_signal("walk_forward", "Walk-forward", None, "not ready");

        assert_eq!(signal.status, "pending");
        assert!(signal.score.is_none());
    }

    #[test]
    fn strategy_cost_model_detection_accepts_commission_and_slippage() {
        assert!(strategy_declares_cost_model(
            "strategy(\"x\", commission_type=strategy.commission.percent, commission_value=0.1, slippage=1)"
        ));
        assert!(!strategy_declares_cost_model("strategy(\"x\")"));
    }

    #[test]
    fn validation_window_summary_marks_narrow_market_as_current() {
        let window = serde_json::json!({
            "label": "Short",
            "candidates": 8,
            "markets": 1,
            "min_bars": 240,
            "max_bars": 960,
            "health_score": 0.81,
            "confidence_score": 0.62,
            "stability_score": 0.73,
            "execution_score": 0.58,
            "trade_p90": 42.0,
            "drawdown_p90": 12.5,
            "regime_label": "trend"
        });

        let summary = validation_window_summary("short", &window).unwrap();

        assert_eq!(summary.status, "current");
        assert_eq!(summary.markets, Some(1));
        assert!(summary.detail.contains("240-960 bars"));
        assert_eq!(summary.regime_label.as_deref(), Some("trend"));
    }

    #[test]
    fn validation_window_summary_passes_with_diverse_history() {
        let window = serde_json::json!({
            "label": "Long",
            "candidates": 16,
            "markets": 12,
            "min_bars": 720,
            "max_bars": 2000,
            "health_score": 0.72,
            "confidence_score": 0.78,
            "stability_score": 0.69
        });

        let summary = validation_window_summary("long", &window).unwrap();

        assert_eq!(summary.status, "passed");
        assert_eq!(summary.score, Some(0.72));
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
