use serde_json::Value;
use uuid::Uuid;

use super::certification_grid_ai::{maybe_build_ai_grid_plan, AiGridPlan};
use super::context::ControlContext;
use crate::api_models::gpu::{
    GridOptimizeApiRequest, GridResultApi, InputSchemaItem, OptimizerAdaptiveQualityPolicy,
    ParamRangeOverride, RelativeTimeRange, RelativeTimeRangeUnit,
};
use crate::error::ApiError;
use crate::services::data as data_service;
use crate::services::gpu as gpu_service;
use crate::state::AppState;

const DEEP_SYMBOL_PRIORITY: &[&str] = &["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT"];
const DEEP_TIMEFRAME_PRIORITY: &[&str] = &["5m", "15m", "1h", "4h"];
const MARKET_FIT_SYMBOL_PRIORITY: &[&str] = &[
    "BTCUSDT",
    "ETHUSDT",
    "SOLUSDT",
    "BNBUSDT",
    "XRPUSDT",
    "ADAUSDT",
    "DOGEUSDT",
    "LINKUSDT",
    "AVAXUSDT",
    "DOTUSDT",
    "LTCUSDT",
    "MATICUSDT",
];
const MARKET_FIT_TIMEFRAME_PRIORITY: &[&str] = &["5m", "15m", "30m", "1h", "4h", "1d"];
pub(super) const MARKET_FIT_MIN_MARKET_SLOTS: usize = 24;
pub(super) const MARKET_FIT_MIN_HEALTH_SCORE: f64 = 0.76;
pub(super) const MARKET_FIT_STRONG_HEALTH_SCORE: f64 = 0.86;
const LOCAL_GRID_PARAM_LIMIT: usize = 4;
const LOCAL_GRID_MAX_INPUT_CONFIGS: usize = 360;
const DEEP_SYMBOL_LIMIT: usize = 4;
const DEEP_TIMEFRAME_LIMIT: usize = 4;
const DEEP_MAX_EVALS: usize = 600;
const DEEP_SCOUT_MIN_EVALS: usize = 40;
const DEEP_SCOUT_MAX_EVALS: usize = 160;
const MARKET_FIT_SYMBOL_LIMIT: usize = 12;
const MARKET_FIT_TIMEFRAME_LIMIT: usize = 6;
const MARKET_FIT_MAX_EVALS: usize = 1200;
const MARKET_FIT_SCOUT_MIN_EVALS: usize = 80;
const MARKET_FIT_SCOUT_MAX_EVALS: usize = 300;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(in crate::handlers::control) enum CertificationScanDepth {
    Deep,
    MarketFit,
}

pub(in crate::handlers::control) struct CertificationScanPlan {
    pub request: GridOptimizeApiRequest,
    pub grid_source: String,
    pub input_configs: usize,
    pub param_count: usize,
    pub grid_summary: String,
}

struct LocalGridPlan {
    overrides: std::collections::HashMap<String, ParamRangeOverride>,
    input_configs: usize,
    summary: String,
}

struct SelectedGridPlan {
    overrides: std::collections::HashMap<String, ParamRangeOverride>,
    input_configs: usize,
    source: String,
    summary: String,
}

pub(in crate::handlers::control) async fn build_certification_scan_request(
    state: &AppState,
    user_id: Uuid,
    context: &ControlContext,
    depth: CertificationScanDepth,
) -> Result<CertificationScanPlan, String> {
    let extracted = gpu_service::extract_inputs_for_code(state, &context.script.code)
        .await
        .map_err(ai_or_compile_error)?;
    if !extracted.is_strategy {
        return Err("Compiled script is not a strategy.".to_string());
    }
    let (symbols, timeframes) = certification_market_scope(state, depth).await;
    let local_grid = build_local_grid_plan(&extracted.inputs);
    let ai_grid = maybe_build_ai_grid_plan(
        state,
        user_id,
        &context.script.script.name,
        &context.script.code,
        &extracted.inputs,
        &symbols,
        &timeframes,
        depth,
    )
    .await;
    let grid = selected_grid_plan(local_grid, ai_grid);
    let param_count = grid.overrides.len();
    let request = GridOptimizeApiRequest {
        script_id: Some(context.script_uuid.to_string()),
        code: context.script.code.clone(),
        symbols,
        timeframes,
        range: None,
        lookback: Some(RelativeTimeRange {
            amount: match depth {
                CertificationScanDepth::Deep => 365,
                CertificationScanDepth::MarketFit => 540,
            },
            unit: RelativeTimeRangeUnit::Day,
        }),
        param_overrides: grid.overrides,
        top_k: match depth {
            CertificationScanDepth::Deep => 20,
            CertificationScanDepth::MarketFit => 30,
        },
        sort_by: "total_return".to_string(),
        execution_mode: "cpu_adaptive".to_string(),
        adaptive_max_evals: Some(adaptive_max_evals(depth, grid.input_configs)),
        adaptive_scout_evals: Some(match depth {
            CertificationScanDepth::Deep => ((grid.input_configs as f64) * 0.20)
                .ceil()
                .max(env_usize(
                    "PINE_CERTIFICATION_DEEP_SCOUT_MIN_EVALS",
                    DEEP_SCOUT_MIN_EVALS,
                ) as f64)
                .min(env_usize(
                    "PINE_CERTIFICATION_DEEP_SCOUT_MAX_EVALS",
                    DEEP_SCOUT_MAX_EVALS,
                ) as f64) as usize,
            CertificationScanDepth::MarketFit => ((grid.input_configs as f64) * 0.18)
                .ceil()
                .max(env_usize(
                    "PINE_CERTIFICATION_MARKET_FIT_SCOUT_MIN_EVALS",
                    MARKET_FIT_SCOUT_MIN_EVALS,
                ) as f64)
                .min(env_usize(
                    "PINE_CERTIFICATION_MARKET_FIT_SCOUT_MAX_EVALS",
                    MARKET_FIT_SCOUT_MAX_EVALS,
                ) as f64) as usize,
        }),
        adaptive_seed: None,
        adaptive_quality: OptimizerAdaptiveQualityPolicy::Auto,
        adaptive_profile: None,
    };
    Ok(CertificationScanPlan {
        request,
        grid_source: grid.source,
        input_configs: grid.input_configs,
        param_count,
        grid_summary: grid.summary,
    })
}

pub(super) fn build_exact_verification_request(
    context: &ControlContext,
) -> Result<GridOptimizeApiRequest, String> {
    let source_run = context
        .latest_run
        .as_ref()
        .ok_or_else(|| "No optimizer run exists for exact verification.".to_string())?;
    let source_request =
        serde_json::from_value::<GridOptimizeApiRequest>(source_run.request.clone())
            .map_err(|error| error.to_string())?;
    let health = context
        .latest_health
        .as_ref()
        .ok_or_else(|| "No health snapshot exists for exact verification.".to_string())?;
    let best_result = health
        .best_result
        .as_ref()
        .ok_or_else(|| "Health snapshot has no best result.".to_string())?;
    let best_result = serde_json::from_value::<GridResultApi>(best_result.clone())
        .map_err(|error| error.to_string())?;

    let mut request = source_request;
    request.symbols = vec![best_result.symbol.clone()];
    request.timeframes = vec![best_result.timeframe.clone()];
    request.execution_mode = "cpu".to_string();
    request.adaptive_quality = OptimizerAdaptiveQualityPolicy::Off;
    request.adaptive_profile = None;
    request.adaptive_max_evals = None;
    request.adaptive_scout_evals = None;
    request.adaptive_seed = None;
    request.top_k = 1;
    if let Some(inputs) = best_result.inputs.as_object() {
        request.param_overrides = inputs
            .iter()
            .map(|(key, value)| {
                (
                    key.clone(),
                    ParamRangeOverride::Select {
                        options: vec![value.clone()],
                    },
                )
            })
            .collect();
    }
    Ok(request)
}

pub(super) fn scan_depth_label(depth: CertificationScanDepth) -> &'static str {
    match depth {
        CertificationScanDepth::Deep => "deep",
        CertificationScanDepth::MarketFit => "market_fit",
    }
}

async fn certification_market_scope(
    state: &AppState,
    depth: CertificationScanDepth,
) -> (Vec<String>, Vec<String>) {
    let symbols = data_service::list_symbols(state)
        .await
        .map(|response| response.symbols)
        .unwrap_or_default();
    let ranked_symbols = if depth == CertificationScanDepth::MarketFit {
        data_service::list_symbol_market_stats(state)
            .await
            .map(|response| {
                response
                    .stats
                    .into_iter()
                    .map(|item| item.symbol)
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    let available_timeframes = data_service::list_timeframes().timeframes;
    let symbol_priority = match depth {
        CertificationScanDepth::Deep => DEEP_SYMBOL_PRIORITY,
        CertificationScanDepth::MarketFit => MARKET_FIT_SYMBOL_PRIORITY,
    };
    let timeframe_priority = match depth {
        CertificationScanDepth::Deep => DEEP_TIMEFRAME_PRIORITY,
        CertificationScanDepth::MarketFit => MARKET_FIT_TIMEFRAME_PRIORITY,
    };
    let mut symbol_candidates = symbol_priority
        .iter()
        .map(|value| (*value).to_string())
        .collect::<Vec<_>>();
    symbol_candidates.extend(ranked_symbols);
    let symbol_limit = match depth {
        CertificationScanDepth::Deep => {
            env_usize("PINE_CERTIFICATION_DEEP_SYMBOL_LIMIT", DEEP_SYMBOL_LIMIT)
        }
        CertificationScanDepth::MarketFit => env_usize(
            "PINE_CERTIFICATION_MARKET_FIT_SYMBOL_LIMIT",
            MARKET_FIT_SYMBOL_LIMIT,
        ),
    };
    let timeframe_limit = match depth {
        CertificationScanDepth::Deep => env_usize(
            "PINE_CERTIFICATION_DEEP_TIMEFRAME_LIMIT",
            DEEP_TIMEFRAME_LIMIT,
        ),
        CertificationScanDepth::MarketFit => env_usize(
            "PINE_CERTIFICATION_MARKET_FIT_TIMEFRAME_LIMIT",
            MARKET_FIT_TIMEFRAME_LIMIT,
        ),
    };
    (
        select_supported(symbol_candidates, symbols, symbol_limit),
        select_supported(
            timeframe_priority
                .iter()
                .map(|value| (*value).to_string())
                .collect(),
            available_timeframes,
            timeframe_limit,
        ),
    )
}

fn select_supported(candidates: Vec<String>, available: Vec<String>, limit: usize) -> Vec<String> {
    let supported = (!available.is_empty()).then(|| {
        available
            .into_iter()
            .collect::<std::collections::HashSet<_>>()
    });
    let mut output = Vec::new();
    for candidate in candidates {
        let value = candidate.trim();
        if value.is_empty() || output.iter().any(|item: &String| item == value) {
            continue;
        }
        if supported
            .as_ref()
            .is_some_and(|supported| !supported.contains(value))
        {
            continue;
        }
        output.push(value.to_string());
        if output.len() >= limit {
            break;
        }
    }
    if output.is_empty() {
        output.push("BTCUSDT".to_string());
    }
    output
}

fn adaptive_max_evals(depth: CertificationScanDepth, input_configs: usize) -> usize {
    match depth {
        CertificationScanDepth::Deep => input_configs.max(120).min(env_usize(
            "PINE_CERTIFICATION_DEEP_MAX_EVALS",
            DEEP_MAX_EVALS,
        )),
        CertificationScanDepth::MarketFit => input_configs.max(240).min(env_usize(
            "PINE_CERTIFICATION_MARKET_FIT_MAX_EVALS",
            MARKET_FIT_MAX_EVALS,
        )),
    }
}

fn env_usize(name: &str, default_value: usize) -> usize {
    std::env::var(name)
        .ok()
        .and_then(|value| value.trim().parse::<usize>().ok())
        .filter(|value| *value > 0)
        .unwrap_or(default_value)
}

fn build_local_grid_plan(inputs: &[InputSchemaItem]) -> LocalGridPlan {
    let mut candidates = inputs
        .iter()
        .enumerate()
        .filter(|(_, input)| !is_utility_input(input))
        .filter_map(|(index, input)| {
            let (override_value, count, priority) = input_override(input)?;
            Some((index, priority, input, override_value, count))
        })
        .collect::<Vec<_>>();
    candidates.sort_by_key(|(index, priority, _, _, _)| (*priority, *index));

    let mut overrides = std::collections::HashMap::new();
    let mut input_configs = 1usize;
    let mut detail_parts = Vec::new();
    for (_, _, input, override_value, count) in candidates {
        if overrides.len() >= LOCAL_GRID_PARAM_LIMIT {
            break;
        }
        if count == 0 || input_configs.saturating_mul(count) > LOCAL_GRID_MAX_INPUT_CONFIGS {
            continue;
        }
        input_configs = input_configs.saturating_mul(count);
        detail_parts.push(local_grid_detail(input, &override_value, count));
        overrides.insert(input.id.clone(), override_value);
    }
    if overrides.is_empty() {
        input_configs = 1;
    }
    let summary = if detail_parts.is_empty() {
        "Safe local grid: fixed inputs, no tunable certification parameters detected.".to_string()
    } else {
        format!("Safe local grid: {}.", detail_parts.join(" / "))
    };
    LocalGridPlan {
        overrides,
        input_configs,
        summary,
    }
}

fn selected_grid_plan(local: LocalGridPlan, ai: Option<AiGridPlan>) -> SelectedGridPlan {
    if let Some(ai) = ai {
        return SelectedGridPlan {
            overrides: ai.overrides,
            input_configs: ai.input_configs,
            source: "ai".to_string(),
            summary: ai.summary,
        };
    }
    SelectedGridPlan {
        overrides: local.overrides,
        input_configs: local.input_configs,
        source: "local".to_string(),
        summary: local.summary,
    }
}

fn local_grid_detail(
    input: &InputSchemaItem,
    override_value: &ParamRangeOverride,
    count: usize,
) -> String {
    let label = if input.title.trim().is_empty() {
        input.id.as_str()
    } else {
        input.title.as_str()
    };
    match override_value {
        ParamRangeOverride::Numeric { min, max, step } => {
            format!("{label}: {min}..{max} step {step} ({count})")
        }
        ParamRangeOverride::Select { options } => {
            format!(
                "{label}: {} option{}",
                options.len(),
                if options.len() == 1 { "" } else { "s" }
            )
        }
    }
}

fn input_override(input: &InputSchemaItem) -> Option<(ParamRangeOverride, usize, usize)> {
    let param_type = input.param_type.to_lowercase();
    if matches!(
        param_type.as_str(),
        "int" | "integer" | "float" | "float64" | "number"
    ) {
        let base = finite_json_number(&input.default_value).unwrap_or(1.0);
        let raw_step = input.step.unwrap_or_else(|| {
            if matches!(param_type.as_str(), "int" | "integer") {
                1.0
            } else {
                (base.abs() * 0.10).max(0.10)
            }
        });
        let step = raw_step.abs().max(f64::EPSILON);
        let min = (base - step).max(input.min.unwrap_or(f64::NEG_INFINITY));
        let max = (base + step).min(input.max.unwrap_or(f64::INFINITY));
        if !min.is_finite() || !max.is_finite() || max < min {
            return None;
        }
        let count = (((max - min) / step) + 1e-9).floor() as usize + 1;
        return Some((
            ParamRangeOverride::Numeric { min, max, step },
            count.max(1),
            0,
        ));
    }
    if matches!(param_type.as_str(), "bool" | "boolean") {
        let default = input.default_value.as_bool().unwrap_or(true);
        return Some((
            ParamRangeOverride::Select {
                options: vec![Value::Bool(default), Value::Bool(!default)],
            },
            2,
            2,
        ));
    }
    let options = input.options.as_ref()?;
    if options.is_empty() || options.len() > 4 {
        return None;
    }
    Some((
        ParamRangeOverride::Select {
            options: options.clone(),
        },
        options.len(),
        1,
    ))
}

fn finite_json_number(value: &Value) -> Option<f64> {
    value
        .as_f64()
        .or_else(|| value.as_str().and_then(|value| value.parse::<f64>().ok()))
        .filter(|value| value.is_finite())
}

fn is_utility_input(input: &InputSchemaItem) -> bool {
    let label = format!("{} {}", input.id, input.title).to_lowercase();
    [
        "backtest",
        "back test",
        "from",
        "to",
        "start",
        "end",
        "month",
        "day",
        "year",
        "date",
        "config",
    ]
    .iter()
    .any(|needle| label.contains(needle))
}

fn ai_or_compile_error(error: ApiError) -> String {
    error.message
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn input(id: &str, title: &str, param_type: &str, default_value: Value) -> InputSchemaItem {
        InputSchemaItem {
            id: id.to_string(),
            title: title.to_string(),
            param_type: param_type.to_string(),
            input_kind: "input".to_string(),
            default_value,
            min: None,
            max: None,
            step: None,
            options: None,
            tooltip: None,
            inline: None,
            group: None,
            display: None,
            confirm: None,
            active: None,
        }
    }

    #[test]
    fn local_grid_skips_date_controls() {
        let plan = build_local_grid_plan(&[
            input("from_year", "From Year", "int", json!(2020)),
            input("fast", "Fast", "int", json!(10)),
            input("slow", "Slow", "int", json!(30)),
        ]);

        assert!(plan.overrides.contains_key("fast"));
        assert!(plan.overrides.contains_key("slow"));
        assert!(!plan.overrides.contains_key("from_year"));
        assert_eq!(plan.input_configs, 9);
    }
}
