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
    let (trading_score, system_fit_score, score, reasons, warnings, blockers) =
        score_features(&source, &features, metadata);
    let tier = score_tier(score, blockers.is_empty());
    let action = recommended_action(score, system_fit_score, &blockers);

    StrategyScoutCandidate {
        script_id: script.script.id.to_string(),
        script_name: script.script.name,
        script_version: script.version,
        author_username: metadata.and_then(|item| item.author_username.clone()),
        detail_url: metadata.map(|item| item.detail_url.clone()),
        trading_score,
        system_fit_score,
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
            tv_report_available: metadata
                .and_then(|item| item.last_tv_run_report_path.as_ref())
                .is_some(),
            tv_trades_available: metadata
                .and_then(|item| item.last_tv_run_trades_path.as_ref())
                .is_some(),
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
) -> (f64, f64, f64, Vec<String>, Vec<String>, Vec<String>) {
    let mut score: f64 = 8.0;
    let mut reasons = Vec::new();
    let mut warnings = Vec::new();
    let mut blockers = Vec::new();

    if contains_strategy_declaration(source) {
        score += 8.0;
        reasons.push("Tradable Pine strategy declaration found.".to_string());
    } else {
        blockers.push("No strategy() declaration found.".to_string());
    }

    if features.entry_calls > 0 {
        score += 14.0;
        reasons.push(format!(
            "Uses {} entry/order call(s).",
            features.entry_calls
        ));
    } else {
        blockers.push("No strategy.entry/order calls found.".to_string());
    }

    if features.exit_calls > 0 {
        score += 14.0;
        reasons.push("Has explicit exit/close logic.".to_string());
    } else {
        warnings.push("No explicit strategy.exit/close logic detected.".to_string());
    }

    score += trade_risk_score(source, features, &mut reasons, &mut warnings);
    score += signal_quality_score(source, features, &mut reasons, &mut warnings);
    score += input_score(features.inputs, &mut reasons, &mut warnings);
    score += source_size_score(features.lines, &mut reasons, &mut warnings);
    score += metadata_score(metadata, &mut reasons, &mut warnings);
    score += danger_penalty(source, &mut warnings, &mut blockers);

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
        score = score.min(58.0);
    }
    if !has_protective_stop(source) {
        score = score.min(72.0);
    }
    if features.repaint_flags > 0 {
        score = score.min(54.0);
    }

    let trading_score = score.clamp(0.0, 100.0).round();
    let system_fit_score =
        system_fit_score(source, features, metadata, &mut reasons, &mut warnings).round();
    let selection_score =
        selection_score(trading_score, system_fit_score, &blockers).clamp(0.0, 100.0);

    (
        trading_score,
        system_fit_score,
        selection_score,
        reasons,
        warnings,
        blockers,
    )
}

fn trade_risk_score(
    source: &str,
    features: &StrategyScoutFeatures,
    reasons: &mut Vec<String>,
    warnings: &mut Vec<String>,
) -> f64 {
    let mut score: f64 = 0.0;

    if has_protective_stop(source) {
        score += 12.0;
        reasons.push("Protective stop/loss/trailing logic detected.".to_string());
    } else {
        warnings.push("No obvious protective stop/loss/trailing logic.".to_string());
    }

    if has_profit_target(source) {
        score += 6.0;
        reasons.push("Profit target or limit-taking logic detected.".to_string());
    }

    if has_position_sizing(source) {
        score += 5.0;
        reasons.push("Position sizing/risk allocation is explicit.".to_string());
    } else {
        warnings.push("Position sizing is not explicit in the source.".to_string());
    }

    if has_strategy_risk_limits(source) {
        score += 5.0;
        reasons.push("Strategy-level risk guard is present.".to_string());
    }

    if has_realistic_costs(source) {
        score += 3.0;
        reasons.push("Commission/slippage assumptions are present.".to_string());
    }

    if features.risk_controls > 0 {
        score += (features.risk_controls as f64 * 1.5).min(6.0);
    }

    score.min(28.0)
}

fn signal_quality_score(
    source: &str,
    features: &StrategyScoutFeatures,
    reasons: &mut Vec<String>,
    warnings: &mut Vec<String>,
) -> f64 {
    let mut score: f64 = 0.0;

    match features.indicator_count {
        0 => warnings.push("No known technical signal family detected.".to_string()),
        1 => {
            score += 5.0;
            reasons.push("Uses a recognizable technical signal family.".to_string());
        }
        2..=5 => {
            score += 12.0;
            reasons.push(format!(
                "{} complementary technical signal family item(s) detected.",
                features.indicator_count
            ));
        }
        _ => {
            score += 8.0;
            warnings.push("Many signal families detected; check overfitting risk.".to_string());
        }
    }

    if contains_any(source, &["strategy.long", "strategy.short"]) {
        if source.contains("strategy.long") && source.contains("strategy.short") {
            score += 5.0;
            reasons.push("Can evaluate both long and short regimes.".to_string());
        } else {
            score += 2.0;
        }
    }

    if contains_any(
        source,
        &["atr", "volatility", "stdev", "bollinger", "supertrend"],
    ) {
        score += 4.0;
        reasons.push("Uses volatility/regime-aware context.".to_string());
    }

    if contains_any(source, &["volume", "vwap", "obv", "mfi"]) {
        score += 3.0;
        reasons.push("Includes volume/liquidity context.".to_string());
    }

    score.min(20.0)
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
            reasons.push(format!(
                "{inputs} bounded input(s) for controlled optimization."
            ));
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
            reasons.push("Source size is practical for audit and trading review.".to_string());
            5.0
        }
        901..=1800 => {
            warnings.push("Large source; trading logic may be harder to audit.".to_string());
            -3.0
        }
        _ => {
            warnings
                .push("Very large source; likely hard to audit and avoid overfitting.".to_string());
            -9.0
        }
    }
}

fn system_fit_score(
    source: &str,
    features: &StrategyScoutFeatures,
    metadata: Option<&ScriptSourceMetadataSummary>,
    reasons: &mut Vec<String>,
    warnings: &mut Vec<String>,
) -> f64 {
    let mut score: f64 = 35.0;

    match metadata {
        Some(metadata) => {
            if metadata.tv_golden_status.as_deref() == Some("usable") {
                score += 14.0;
                reasons.push("System fit: usable TradingView fixture is available.".to_string());
            } else {
                warnings
                    .push("System fit: TradingView fixture still needs confirmation.".to_string());
                score -= 6.0;
            }

            if metadata.last_tv_run_report_path.is_some() {
                score += 8.0;
                reasons
                    .push("System fit: latest TradingView report artifact is linked.".to_string());
            }
            if metadata.last_tv_run_trades_path.is_some() {
                score += 12.0;
                reasons.push(
                    "System fit: trade artifact is available for deeper validation.".to_string(),
                );
            } else {
                warnings
                    .push("System fit: no trade artifact yet for trade-level review.".to_string());
            }

            match metadata.engine_last_status.as_deref() {
                Some("completed") => {
                    score += 8.0;
                    reasons.push(
                        "System fit: compile/check pipeline has completed before.".to_string(),
                    );
                }
                Some("failed") => {
                    warnings.push(
                        "System fit: latest compile/check failed; keep for later repair."
                            .to_string(),
                    );
                    score -= 12.0;
                }
                Some("queued" | "running" | "pending") => {
                    warnings.push("System fit: compile/check is still in progress.".to_string());
                }
                Some(_) | None => {
                    warnings
                        .push("System fit: compile/check status is not confirmed yet.".to_string());
                    score -= 4.0;
                }
            }
        }
        None => {
            warnings.push("System fit: no metadata/artifacts linked yet.".to_string());
            score -= 12.0;
        }
    }

    score += match features.lines {
        25..=900 => 10.0,
        901..=1800 => 2.0,
        _ => -10.0,
    };
    score += match features.inputs {
        1..=20 => 10.0,
        21..=40 => 3.0,
        0 => 2.0,
        _ => -12.0,
    };
    score += match features.security_calls {
        0 => 8.0,
        1..=2 => 3.0,
        _ => -8.0,
    };
    if features.repaint_flags == 0 && !source.contains("lookahead_on") {
        score += 10.0;
    } else {
        score -= 20.0;
    }
    if has_protective_stop(source) {
        score += 5.0;
    }

    score.clamp(0.0, 100.0)
}

fn selection_score(trading_score: f64, system_fit_score: f64, blockers: &[String]) -> f64 {
    let mut score = (trading_score * 0.72 + system_fit_score * 0.28).round();
    if system_fit_score < 45.0 {
        score = score.min(62.0);
    }
    if trading_score < 60.0 {
        score = score.min(58.0);
    }
    if !blockers.is_empty() {
        score = score.min(42.0);
    }
    score
}

fn metadata_score(
    metadata: Option<&ScriptSourceMetadataSummary>,
    reasons: &mut Vec<String>,
    warnings: &mut Vec<String>,
) -> f64 {
    let Some(metadata) = metadata else {
        warnings.push("No TradingView metadata attached.".to_string());
        return 0.0;
    };

    let score = community_score(metadata.likes_count, 3.0)
        + community_score(metadata.comments_count, 1.0)
        + community_score(metadata.views_count, 1.5)
        + community_score(metadata.downloads_count, 1.0);
    if metadata.likes_count.unwrap_or(0) >= 25 {
        reasons.push("Community signal is positive, but weighted lightly.".to_string());
    }

    if metadata.tv_golden_status.as_deref() != Some("usable") {
        warnings.push("TradingView fixture is not confirmed usable yet.".to_string());
    }
    if metadata.engine_debug_required {
        warnings.push("Engine diagnostics are pending for later validation.".to_string());
    }

    score
}

fn danger_penalty(source: &str, warnings: &mut Vec<String>, blockers: &mut Vec<String>) -> f64 {
    let mut penalty: f64 = 0.0;
    let hard_dangers = [
        "martingale",
        "roulette",
        "recovery",
        "averaging down",
        "average down",
        "double down",
        "grid",
    ];
    let soft_dangers = [
        "dca",
        "pyramid",
        "pyramiding",
        "leverage",
        "no stop",
        "without stop",
    ];

    for danger in hard_dangers {
        if source.contains(danger) {
            warnings.push(format!("High-risk trading pattern detected: {danger}."));
            penalty -= 12.0;
        }
    }
    for danger in soft_dangers {
        if source.contains(danger) {
            warnings.push(format!("Risky trading pattern needs review: {danger}."));
            penalty -= 4.0;
        }
    }

    if source.contains("lookahead_on") || source.contains("barmerge.lookahead_on") {
        blockers.push("Potential lookahead/repaint behavior detected.".to_string());
    }

    penalty.max(-28.0)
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

fn recommended_action(score: f64, system_fit_score: f64, blockers: &[String]) -> String {
    if !blockers.is_empty() {
        return "skip".to_string();
    }
    if score >= 70.0 && system_fit_score >= 60.0 {
        "run_probe".to_string()
    } else if score >= 60.0 && system_fit_score < 60.0 {
        "prepare_artifacts".to_string()
    } else if score >= 55.0 {
        "review".to_string()
    } else {
        "skip".to_string()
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

fn has_protective_stop(source: &str) -> bool {
    contains_any(
        source,
        &[
            "stop=",
            "stop =",
            "loss=",
            "loss =",
            "trail_",
            "stoploss",
            "stop loss",
            "strategy.risk.max_drawdown",
            "max_drawdown",
        ],
    )
}

fn has_profit_target(source: &str) -> bool {
    contains_any(
        source,
        &[
            "profit=",
            "profit =",
            "limit=",
            "limit =",
            "takeprofit",
            "take profit",
            "target",
        ],
    )
}

fn has_position_sizing(source: &str) -> bool {
    contains_any(
        source,
        &[
            "qty=",
            "qty =",
            "qty_percent",
            "default_qty",
            "percent_of_equity",
            "strategy.equity",
            "risk_percent",
            "risk per trade",
        ],
    )
}

fn has_strategy_risk_limits(source: &str) -> bool {
    contains_any(
        source,
        &[
            "strategy.risk",
            "max_drawdown",
            "max_intraday_loss",
            "max_position_size",
            "max_intraday_filled_orders",
            "allow_entry_in",
        ],
    )
}

fn has_realistic_costs(source: &str) -> bool {
    contains_any(
        source,
        &[
            "commission_type",
            "commission_value",
            "commission=",
            "commission =",
            "slippage",
        ],
    )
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
        let (trading_score, system_fit_score, score, _, warnings, blockers) =
            score_features(&source, &features, None);

        assert!(score >= 60.0, "score was {score}");
        assert!(trading_score >= 70.0, "trading score was {trading_score}");
        assert!(system_fit_score > 0.0, "system fit was {system_fit_score}");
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
        let (_, _, score, _, _, blockers) = score_features(&source, &features, None);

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
        let (_, _, score, _, warnings, _) = score_features(&source, &features, None);

        assert!(score <= 54.0);
        assert!(warnings.iter().any(|item| item.contains("repaint")));
    }

    #[test]
    fn no_protective_stop_caps_trading_quality() {
        let source = normalize_source(
            r#"
            strategy("No stop momentum")
            if ta.crossover(ta.ema(close, 12), ta.ema(close, 26))
                strategy.entry("L", strategy.long)
            strategy.close("L", when=ta.crossunder(ta.ema(close, 12), ta.ema(close, 26)))
            "#,
        );
        let features = analyze_features(&source);
        let (trading_score, _, _, _, warnings, blockers) = score_features(&source, &features, None);

        assert!(trading_score <= 72.0, "trading score was {trading_score}");
        assert!(blockers.is_empty());
        assert!(warnings.iter().any(|item| item.contains("protective stop")));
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
