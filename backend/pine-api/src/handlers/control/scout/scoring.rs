use sha2::{Digest, Sha256};

use super::types::{StrategyScoutCandidate, StrategyScoutFeatures, StrategyScoutSourceSummary};
use crate::repositories::script_repo::ScriptWithCode;
use crate::repositories::script_source_metadata_repo::ScriptSourceMetadataSummary;

pub(super) fn score_strategy_candidate(
    script: ScriptWithCode,
    metadata: Option<&ScriptSourceMetadataSummary>,
) -> StrategyScoutCandidate {
    let source = normalize_source(&script.code);
    let features = analyze_features(&source);
    let exact_hash = short_hash(&compact_source(&source));
    let family_key = family_signature(&source, &features);
    let tags = behavior_tags(&source, &features);
    let (score, reasons, warnings, blockers) = score_features(&source, &features, metadata);
    let tier = score_tier(score, blockers.is_empty());
    let action = recommended_action(score, &blockers, metadata);

    StrategyScoutCandidate {
        script_id: script.script.id.to_string(),
        script_name: script.script.name,
        script_version: script.version,
        author_username: metadata.and_then(|item| item.author_username.clone()),
        detail_url: metadata.map(|item| item.detail_url.clone()),
        score,
        tier,
        action,
        family_key,
        exact_source_hash: exact_hash,
        family_group_size: 1,
        exact_duplicate_count: 1,
        tags,
        reasons,
        warnings,
        blockers,
        features,
        source: StrategyScoutSourceSummary {
            provider: metadata.map(|item| item.provider.clone()),
            likes_count: metadata.and_then(|item| item.likes_count),
            comments_count: metadata.and_then(|item| item.comments_count),
            views_count: metadata.and_then(|item| item.views_count),
            downloads_count: metadata.and_then(|item| item.downloads_count),
            engine_status: metadata.and_then(|item| item.engine_last_status.clone()),
            engine_stage: metadata.and_then(|item| item.engine_last_stage.clone()),
            engine_debug_required: metadata
                .map(|item| item.engine_debug_required)
                .unwrap_or(false),
            tv_golden_status: metadata.and_then(|item| item.tv_golden_status.clone()),
            cpu_gpu_exact_parity_status: metadata
                .and_then(|item| item.cpu_gpu_exact_parity_status.clone()),
            cpu_gpu_fast_parity_status: metadata
                .and_then(|item| item.cpu_gpu_fast_parity_status.clone()),
            performance_status: metadata.and_then(|item| item.performance_status.clone()),
            cpu_runtime_ms: metadata.and_then(|item| item.cpu_runtime_ms),
            gpu_exact_runtime_ms: metadata.and_then(|item| item.gpu_exact_runtime_ms),
            gpu_fast_runtime_ms: metadata.and_then(|item| item.gpu_fast_runtime_ms),
        },
    }
}

fn normalize_source(code: &str) -> String {
    let mut out = String::with_capacity(code.len());
    for line in code.lines() {
        let clean = line.split("//").next().unwrap_or("").trim();
        if !clean.is_empty() {
            out.push_str(clean);
            out.push('\n');
        }
    }
    out.to_ascii_lowercase()
}

fn compact_source(source: &str) -> String {
    source
        .chars()
        .filter(|ch| !ch.is_whitespace())
        .collect::<String>()
}

fn analyze_features(source: &str) -> StrategyScoutFeatures {
    StrategyScoutFeatures {
        lines: source
            .lines()
            .filter(|line| !line.trim().is_empty())
            .count(),
        inputs: count_occurrences(source, "input.") + count_occurrences(source, "input("),
        entry_calls: count_occurrences(source, "strategy.entry")
            + count_occurrences(source, "strategy.order"),
        exit_calls: count_occurrences(source, "strategy.exit")
            + count_occurrences(source, "strategy.close")
            + count_occurrences(source, "strategy.close_all"),
        risk_controls: risk_control_count(source),
        indicator_count: indicator_count(source),
        security_calls: count_occurrences(source, "request.security")
            + count_occurrences(source, "security("),
        repaint_flags: repaint_flag_count(source),
    }
}

fn score_features(
    source: &str,
    features: &StrategyScoutFeatures,
    metadata: Option<&ScriptSourceMetadataSummary>,
) -> (f64, Vec<String>, Vec<String>, Vec<String>) {
    let mut score: f64 = 0.0;
    let mut reasons = Vec::new();
    let mut warnings = Vec::new();
    let mut blockers = Vec::new();

    if contains_strategy_declaration(source) {
        score += 16.0;
        reasons.push("Pine strategy declaration found.".to_string());
    } else {
        blockers.push("No strategy() declaration found.".to_string());
    }

    if features.entry_calls > 0 {
        score += 18.0;
        reasons.push(format!(
            "Uses {} entry/order call(s).",
            features.entry_calls
        ));
    } else {
        blockers.push("No strategy.entry/order calls found.".to_string());
    }

    if features.exit_calls > 0 {
        score += 12.0;
        reasons.push("Has explicit exit/close logic.".to_string());
    } else {
        warnings.push("No explicit strategy.exit/close logic detected.".to_string());
    }

    if features.risk_controls > 0 {
        let points = (features.risk_controls as f64 * 3.5).min(16.0);
        score += points;
        reasons.push(format!(
            "{} risk-control signal(s) detected.",
            features.risk_controls
        ));
    } else {
        warnings.push("Risk controls are not obvious from source.".to_string());
    }

    if features.indicator_count > 0 {
        score += (features.indicator_count as f64 * 2.0).min(12.0);
        reasons.push(format!(
            "{} technical signal family item(s) detected.",
            features.indicator_count
        ));
    }

    score += input_score(features.inputs, &mut reasons, &mut warnings);
    score += source_size_score(features.lines, &mut reasons, &mut warnings);
    score += metadata_score(metadata, &mut reasons, &mut warnings, &mut blockers);

    if features.security_calls > 0 {
        warnings.push(format!(
            "{} request.security/security call(s) need repaint review.",
            features.security_calls
        ));
        score -= (features.security_calls as f64 * 1.25).min(8.0);
    }
    if features.repaint_flags > 0 {
        warnings.push(format!(
            "{} repaint/lookahead risk flag(s) detected.",
            features.repaint_flags
        ));
        score -= (features.repaint_flags as f64 * 8.0).min(24.0);
    }

    if !blockers.is_empty() {
        score = score.min(42.0);
    }
    if features.exit_calls == 0 {
        score = score.min(74.0);
    }
    if features.repaint_flags > 0 {
        score = score.min(68.0);
    }

    (score.clamp(0.0, 100.0).round(), reasons, warnings, blockers)
}

fn input_score(inputs: usize, reasons: &mut Vec<String>, warnings: &mut Vec<String>) -> f64 {
    match inputs {
        0 => {
            warnings.push(
                "No user inputs detected; parameter optimization may be limited.".to_string(),
            );
            2.0
        }
        1..=20 => {
            reasons.push(format!("{inputs} optimizer-friendly input(s)."));
            8.0
        }
        21..=40 => {
            warnings.push(format!("{inputs} inputs; grid size needs adaptive search."));
            4.0
        }
        _ => {
            warnings.push(format!(
                "{inputs} inputs; likely too large for blind full-grid optimization."
            ));
            -8.0
        }
    }
}

fn source_size_score(lines: usize, reasons: &mut Vec<String>, warnings: &mut Vec<String>) -> f64 {
    match lines {
        0..=24 => {
            warnings.push("Very small source; may be a toy or incomplete strategy.".to_string());
            -6.0
        }
        25..=900 => {
            reasons
                .push("Source size is practical for static review and compile probes.".to_string());
            5.0
        }
        901..=1800 => {
            warnings.push("Large source; compile/runtime complexity may be higher.".to_string());
            -3.0
        }
        _ => {
            warnings.push("Very large source; likely hard to debug and optimize.".to_string());
            -9.0
        }
    }
}

fn metadata_score(
    metadata: Option<&ScriptSourceMetadataSummary>,
    reasons: &mut Vec<String>,
    warnings: &mut Vec<String>,
    blockers: &mut Vec<String>,
) -> f64 {
    let Some(metadata) = metadata else {
        warnings.push("No TradingView metadata attached.".to_string());
        return 0.0;
    };

    let mut score = community_score(metadata.likes_count, 8.0)
        + community_score(metadata.comments_count, 3.0)
        + community_score(metadata.views_count, 4.0)
        + community_score(metadata.downloads_count, 3.0);
    if metadata.likes_count.unwrap_or(0) >= 25 {
        reasons.push("Has a useful community signal.".to_string());
    }

    match metadata.engine_last_status.as_deref() {
        Some("completed") => {
            score += 12.0;
            reasons.push("Last engine compile/check completed.".to_string());
        }
        Some("failed") => {
            score -= 18.0;
            blockers.push("Last engine compile/check failed.".to_string());
        }
        Some("queued" | "running" | "pending") => {
            score += 4.0;
            warnings.push("Engine check is still in progress.".to_string());
        }
        Some(_) => warnings.push("Engine status needs review.".to_string()),
        None => warnings.push("No engine check recorded yet.".to_string()),
    }

    if metadata.engine_debug_required {
        score -= 10.0;
        warnings.push("Engine diagnostics marked this script as requiring debug.".to_string());
    }

    score += validation_status_score(metadata, reasons, warnings, blockers);
    score += runtime_score(metadata, reasons, warnings);

    score
}

fn validation_status_score(
    metadata: &ScriptSourceMetadataSummary,
    reasons: &mut Vec<String>,
    warnings: &mut Vec<String>,
    blockers: &mut Vec<String>,
) -> f64 {
    let mut score = 0.0;

    match metadata.tv_golden_status.as_deref() {
        Some("usable") => {
            score += 5.0;
            reasons.push("TradingView golden fixture is usable.".to_string());
        }
        Some("archived_without_usable_fixture") => {
            warnings.push("TradingView fixture is archived without usable bars.".to_string());
            score -= 1.0;
        }
        Some("archive_failed") => {
            warnings.push("TradingView fixture archival failed.".to_string());
            score -= 4.0;
        }
        Some(status) => warnings.push(format!(
            "TradingView fixture status needs review: {status}."
        )),
        None => warnings.push("No TradingView golden fixture status recorded.".to_string()),
    }

    match metadata.cpu_gpu_exact_parity_status.as_deref() {
        Some("matched") => {
            score += 8.0;
            reasons.push("CPU/GPU exact parity matched.".to_string());
        }
        Some("warning") => {
            warnings.push("CPU/GPU exact parity has warnings.".to_string());
            score += 1.0;
        }
        Some("mismatch") => {
            blockers.push("CPU/GPU exact parity mismatch recorded.".to_string());
            score -= 16.0;
        }
        Some(status) => warnings.push(format!("CPU/GPU exact parity needs review: {status}.")),
        None => {}
    }

    match metadata.cpu_gpu_fast_parity_status.as_deref() {
        Some("matched") => {
            score += 4.0;
            reasons.push("GPU fast parity matched.".to_string());
        }
        Some("warning") => {
            warnings
                .push("GPU fast parity has warnings; keep exact fallback available.".to_string());
            score -= 1.0;
        }
        Some("mismatch") => {
            warnings.push(
                "GPU fast parity mismatch; keep this out of fast-path auto deploy.".to_string(),
            );
            score -= 6.0;
        }
        Some(status) => warnings.push(format!("GPU fast parity needs review: {status}.")),
        None => {}
    }

    match metadata.performance_status.as_deref() {
        Some("pass") | Some("matched") => {
            score += 6.0;
            reasons.push("Performance validation passed.".to_string());
        }
        Some("warning") => {
            warnings.push("Performance validation has warnings.".to_string());
            score -= 2.0;
        }
        Some("mismatch") | Some("failed") => {
            warnings.push("Performance validation did not pass.".to_string());
            score -= 8.0;
        }
        Some(status) => warnings.push(format!("Performance status needs review: {status}.")),
        None => {}
    }

    score
}

fn runtime_score(
    metadata: &ScriptSourceMetadataSummary,
    reasons: &mut Vec<String>,
    warnings: &mut Vec<String>,
) -> f64 {
    let cpu_ms = metadata.cpu_runtime_ms.unwrap_or(0.0);
    if cpu_ms <= 0.0 {
        return 0.0;
    }

    let mut score = if cpu_ms <= 250.0 {
        reasons.push("CPU probe is already lightweight.".to_string());
        2.0
    } else if cpu_ms >= 5_000.0 {
        warnings.push("CPU probe is heavy; schedule deeper validation carefully.".to_string());
        -4.0
    } else {
        0.0
    };

    let best_gpu_ms = [metadata.gpu_fast_runtime_ms, metadata.gpu_exact_runtime_ms]
        .into_iter()
        .flatten()
        .filter(|value| *value > 0.0)
        .fold(f64::INFINITY, f64::min);
    if !best_gpu_ms.is_finite() {
        return score;
    }

    let speedup = cpu_ms / best_gpu_ms;
    if speedup >= 10.0 {
        score += 6.0;
        reasons.push(format!("GPU path is {:.1}x faster than CPU.", speedup));
    } else if speedup >= 5.0 {
        score += 4.0;
        reasons.push(format!("GPU path is {:.1}x faster than CPU.", speedup));
    } else if speedup >= 2.0 {
        score += 2.0;
        reasons.push(format!("GPU path is {:.1}x faster than CPU.", speedup));
    } else if speedup < 0.75 {
        warnings.push("GPU probe is slower than CPU on the latest measurement.".to_string());
        score -= 2.0;
    }

    score
}

fn community_score(value: Option<i64>, cap: f64) -> f64 {
    let Some(value) = value else {
        return 0.0;
    };
    if value <= 0 {
        return 0.0;
    }
    ((value as f64).log10() * 2.0).min(cap)
}

fn score_tier(score: f64, no_blockers: bool) -> String {
    if score >= 75.0 && no_blockers {
        "prime".to_string()
    } else if score >= 60.0 && no_blockers {
        "candidate".to_string()
    } else if score >= 45.0 {
        "probe".to_string()
    } else {
        "reject".to_string()
    }
}

fn recommended_action(
    score: f64,
    blockers: &[String],
    metadata: Option<&ScriptSourceMetadataSummary>,
) -> String {
    if blockers.iter().any(|item| item.contains("failed")) {
        return "fix_compile".to_string();
    }
    if !blockers.is_empty() {
        return "skip".to_string();
    }
    if metadata
        .and_then(|item| item.engine_last_status.as_deref())
        .is_none()
    {
        return "queue_compile".to_string();
    }
    if score >= 60.0 {
        "run_probe".to_string()
    } else {
        "review".to_string()
    }
}

fn behavior_tags(source: &str, features: &StrategyScoutFeatures) -> Vec<String> {
    let mut tags = Vec::new();
    if contains_any(
        source,
        &[
            "supertrend",
            "crossover",
            "crossunder",
            "ema",
            "sma",
            "trend",
        ],
    ) {
        tags.push("trend".to_string());
    }
    if contains_any(
        source,
        &["rsi", "stoch", "oversold", "overbought", "mean reversion"],
    ) {
        tags.push("mean-reversion".to_string());
    }
    if contains_any(
        source,
        &["breakout", "highest", "lowest", "donchian", "range"],
    ) {
        tags.push("breakout".to_string());
    }
    if contains_any(source, &["atr", "stdev", "volatility", "bollinger", "bb"]) {
        tags.push("volatility".to_string());
    }
    if contains_any(source, &["macd", "momentum", "roc"]) {
        tags.push("momentum".to_string());
    }
    if features.security_calls > 0 {
        tags.push("mtf".to_string());
    }
    if features.risk_controls > 0 || features.exit_calls > 0 {
        tags.push("risk-managed".to_string());
    }
    if tags.is_empty() {
        tags.push("unclassified".to_string());
    }
    tags
}

fn family_signature(source: &str, features: &StrategyScoutFeatures) -> String {
    let mut parts = Vec::new();
    for keyword in [
        "ema",
        "sma",
        "rsi",
        "macd",
        "supertrend",
        "atr",
        "stoch",
        "vwap",
        "bollinger",
        "highest",
        "lowest",
        "crossover",
        "crossunder",
        "strategy.exit",
        "strategy.close",
        "request.security",
    ] {
        if source.contains(keyword) {
            parts.push(keyword.to_string());
        }
    }
    parts.push(format!("entry:{}", features.entry_calls.min(3)));
    parts.push(format!("exit:{}", features.exit_calls.min(3)));
    parts.push(format!("risk:{}", features.risk_controls.min(4)));
    parts.push(format!("sec:{}", features.security_calls.min(3)));
    parts.sort();
    short_hash(&parts.join("|"))
}

fn contains_strategy_declaration(source: &str) -> bool {
    source.contains("strategy(") || source.contains("strategy (")
}

fn risk_control_count(source: &str) -> usize {
    let mut count = 0usize;
    for needle in [
        "stop=",
        "stop =",
        "loss=",
        "loss =",
        "profit=",
        "profit =",
        "limit=",
        "limit =",
        "trail_",
        "strategy.risk",
        "max_drawdown",
        "default_qty",
        "qty_percent",
    ] {
        if source.contains(needle) {
            count += 1;
        }
    }
    count
}

fn indicator_count(source: &str) -> usize {
    [
        "ta.ema",
        "ta.sma",
        "ta.wma",
        "ta.rsi",
        "ta.macd",
        "ta.atr",
        "ta.stoch",
        "ta.supertrend",
        "ta.vwap",
        "ta.bb",
        "ta.highest",
        "ta.lowest",
        "ta.crossover",
        "ta.crossunder",
        "ta.adx",
        "ta.roc",
    ]
    .into_iter()
    .filter(|needle| source.contains(needle))
    .count()
}

fn repaint_flag_count(source: &str) -> usize {
    [
        "lookahead_on",
        "barmerge.lookahead_on",
        "offset=-",
        "offset = -",
        "barstate.isrealtime",
        "timenow",
    ]
    .into_iter()
    .filter(|needle| source.contains(needle))
    .count()
}

fn contains_any(source: &str, needles: &[&str]) -> bool {
    needles.iter().any(|needle| source.contains(needle))
}

fn count_occurrences(source: &str, needle: &str) -> usize {
    source.matches(needle).count()
}

fn short_hash(value: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(value.as_bytes());
    hex::encode(hasher.finalize())[..12].to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn risk_managed_strategy_gets_candidate_score() {
        let source = normalize_source(
            r#"
            //@version=5
            strategy("EMA ATR")
            fast = input.int(12)
            slow = input.int(26)
            atr = ta.atr(14)
            long = ta.crossover(ta.ema(close, fast), ta.ema(close, slow))
            if long
                strategy.entry("L", strategy.long)
            strategy.exit("XL", "L", stop=close - atr, profit=close + atr * 2)
            "#,
        );
        let features = analyze_features(&source);
        let (score, _, warnings, blockers) = score_features(&source, &features, None);

        assert!(score >= 60.0, "score was {score}");
        assert!(blockers.is_empty());
        assert!(warnings.iter().any(|item| item.contains("metadata")));
    }

    #[test]
    fn missing_entries_blocks_candidate() {
        let source = normalize_source(
            r#"
            strategy("plot only")
            plot(ta.ema(close, 20))
            "#,
        );
        let features = analyze_features(&source);
        let (score, _, _, blockers) = score_features(&source, &features, None);

        assert!(score <= 42.0);
        assert!(blockers.iter().any(|item| item.contains("entry")));
    }

    #[test]
    fn repaint_flags_cap_score() {
        let source = normalize_source(
            r#"
            strategy("lookahead")
            s = request.security(syminfo.tickerid, "D", close, lookahead=barmerge.lookahead_on)
            if ta.crossover(close, s)
                strategy.entry("L", strategy.long)
            strategy.exit("XL", "L", stop=close * 0.98)
            "#,
        );
        let features = analyze_features(&source);
        let (score, _, warnings, _) = score_features(&source, &features, None);

        assert!(score <= 68.0);
        assert!(warnings.iter().any(|item| item.contains("repaint")));
    }

    #[test]
    fn behavior_tags_detect_basic_family() {
        let source = normalize_source(
            r#"
            strategy("breakout")
            if close > ta.highest(high, 20)
                strategy.entry("L", strategy.long)
            strategy.close("L")
            "#,
        );
        let features = analyze_features(&source);
        let tags = behavior_tags(&source, &features);

        assert!(tags.contains(&"breakout".to_string()));
        assert!(tags.contains(&"risk-managed".to_string()));
    }
}
