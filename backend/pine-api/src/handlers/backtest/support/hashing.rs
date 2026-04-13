use super::*;

fn canonical_json(value: &serde_json::Value) -> String {
    match value {
        serde_json::Value::Object(map) => {
            let mut keys: Vec<_> = map.keys().collect();
            keys.sort();
            let mut out = String::from("{");
            for (i, key) in keys.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push('"');
                out.push_str(key);
                out.push('"');
                out.push(':');
                out.push_str(&canonical_json(&map[*key]));
            }
            out.push('}');
            out
        }
        serde_json::Value::Array(arr) => {
            let mut out = String::from("[");
            for (i, item) in arr.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push_str(&canonical_json(item));
            }
            out.push(']');
            out
        }
        serde_json::Value::Number(number) => canonical_number(number),
        _ => value.to_string(),
    }
}

fn canonical_number(number: &serde_json::Number) -> String {
    if let Some(value) = number.as_i64() {
        return value.to_string();
    }
    if let Some(value) = number.as_u64() {
        return value.to_string();
    }
    if let Some(value) = number.as_f64() {
        let rounded = (value * 1e6).round() / 1e6;
        let normalized = if rounded.abs() < 1e-12 { 0.0 } else { rounded };
        let mut rendered = format!("{normalized:.6}");
        while rendered.contains('.') && rendered.ends_with('0') {
            rendered.pop();
        }
        if rendered.ends_with('.') {
            rendered.pop();
        }
        if rendered.is_empty() {
            return "0".to_string();
        }
        return rendered;
    }
    number.to_string()
}

pub(crate) fn build_run_hash(
    req: &BacktestRequest,
    program: &IrProgram,
    requested_engine: &str,
) -> String {
    let mut hasher = Sha256::new();
    hasher.update(&req.ir_id);
    hasher.update(format!("{:?}", program.pine_version).as_bytes());
    hasher.update(program.ir_version.as_bytes());
    hasher.update(program.builtins_version.as_bytes());
    hasher.update(ENGINE_SEMANTICS_VERSION.as_bytes());
    hasher.update(requested_engine.as_bytes());
    hasher.update(&req.symbol);
    hasher.update(&req.timeframe);
    if let Some(ref range) = req.range {
        hasher.update(range.from.to_le_bytes());
        hasher.update(range.to.to_le_bytes());
    }
    if let Some(ref bars) = req.bars {
        hasher.update((bars.len() as u64).to_le_bytes());
        if let Some(first) = bars.first() {
            hasher.update(first.time.to_le_bytes());
        }
        if let Some(last) = bars.last() {
            hasher.update(last.time.to_le_bytes());
        }
    }
    if let Some(series) = &req.external_bars {
        for item in series {
            hasher.update(item.symbol.as_bytes());
            hasher.update(item.timeframe.as_bytes());
            hasher.update((item.bars.len() as u64).to_le_bytes());
            for bar in &item.bars {
                hasher.update(bar.time.to_le_bytes());
                hasher.update(bar.open.to_bits().to_le_bytes());
                hasher.update(bar.high.to_bits().to_le_bytes());
                hasher.update(bar.low.to_bits().to_le_bytes());
                hasher.update(bar.close.to_bits().to_le_bytes());
                hasher.update(bar.volume.to_bits().to_le_bytes());
            }
        }
    }
    if let Some(inputs) = &req.inputs {
        hasher.update(canonical_json(inputs).as_bytes());
    }
    if let Some(settings) = &req.strategy_settings {
        if let Ok(value) = serde_json::to_value(settings) {
            hasher.update(canonical_json(&value).as_bytes());
        }
    }
    if let Some(exec) = &req.execution_model {
        if let Ok(value) = serde_json::to_value(exec) {
            hasher.update(canonical_json(&value).as_bytes());
        }
    }
    if let Some(output) = &req.output {
        if let Ok(value) = serde_json::to_value(output) {
            hasher.update(canonical_json(&value).as_bytes());
        }
    }
    if let Some(offset) = req.bar_index_offset {
        hasher.update(offset.to_le_bytes());
    }
    hasher.update(if req.realtime {
        b"realtime".as_slice()
    } else {
        b"historical".as_slice()
    });
    hasher.update(if req.use_external_data() {
        b"external-data:on".as_slice()
    } else {
        b"external-data:off".as_slice()
    });
    hex::encode(hasher.finalize())
}

#[cfg(test)]
fn hash_serialized<T: serde::Serialize>(hasher: &mut Sha256, value: &T) {
    match serde_json::to_value(value) {
        Ok(json) => hasher.update(canonical_json(&json).as_bytes()),
        Err(_) => hasher.update(b"<serde-error>"),
    }
}

#[cfg(test)]
pub(super) fn build_result_hash(
    metrics: Option<&super::super::types::MetricsResponse>,
    trades: &[super::super::types::TradeResponse],
    equity_curve: &[f64],
    plots: &std::collections::HashMap<String, Vec<Option<f64>>>,
    plot_colors: &std::collections::HashMap<String, Vec<Option<u32>>>,
    plot_definitions: &[pine_runtime::plots::PlotDef],
) -> String {
    let mut hasher = Sha256::new();
    hash_serialized(&mut hasher, &metrics);
    hash_serialized(&mut hasher, &trades);
    hash_serialized(&mut hasher, &equity_curve);
    hash_serialized(&mut hasher, &plots);
    hash_serialized(&mut hasher, &plot_colors);
    hash_serialized(&mut hasher, &plot_definitions);
    hex::encode(hasher.finalize())
}
