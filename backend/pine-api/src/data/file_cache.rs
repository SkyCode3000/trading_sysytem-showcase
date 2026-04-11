//! File-backed market-data cache fallback helpers.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use pine_runtime::interpreter::Bar;
use serde::Deserialize;

use super::normalize_external_symbol;

#[derive(Debug, Deserialize)]
pub(super) struct CachedBarsFile {
    #[serde(default)]
    symbol: Option<String>,
    #[serde(default)]
    timeframe: Option<String>,
    pub(super) bars: Vec<FileCachedBar>,
}

#[derive(Debug, Deserialize)]
pub(super) struct FileCachedBar {
    time: i64,
    #[serde(default)]
    open: Option<f64>,
    #[serde(default, rename = "o")]
    open_short: Option<f64>,
    #[serde(default)]
    high: Option<f64>,
    #[serde(default, rename = "h")]
    high_short: Option<f64>,
    #[serde(default)]
    low: Option<f64>,
    #[serde(default, rename = "l")]
    low_short: Option<f64>,
    #[serde(default)]
    close: Option<f64>,
    #[serde(default, rename = "c")]
    close_short: Option<f64>,
    #[serde(default)]
    volume: Option<f64>,
    #[serde(default, rename = "v")]
    volume_short: Option<f64>,
    #[serde(default, rename = "close_time")]
    close_time: Option<i64>,
}

impl FileCachedBar {
    pub(super) fn to_bar(self) -> Option<Bar> {
        let open = self.open.or(self.open_short)?;
        let high = self.high.or(self.high_short)?;
        let low = self.low.or(self.low_short)?;
        let close = self.close.or(self.close_short)?;
        let volume = self.volume.or(self.volume_short)?;
        Some(Bar {
            time: self.time,
            open,
            high,
            low,
            close,
            volume,
            close_time: self.close_time,
        })
    }
}

pub(super) fn cache_root() -> Option<PathBuf> {
    if let Ok(raw) = std::env::var("PINE_CACHE_DIR") {
        let path = PathBuf::from(raw);
        if path.is_dir() {
            return Some(path);
        }
    }
    let mut current = std::env::current_dir().ok()?;
    for _ in 0..6 {
        let candidate = current.join("pine-test").join("data").join("cache");
        if candidate.is_dir() {
            return Some(candidate);
        }
        if !current.pop() {
            break;
        }
    }
    None
}

fn timeframe_candidates(timeframe: &str) -> Vec<String> {
    let trimmed = timeframe.trim().to_lowercase();
    if trimmed.is_empty() {
        return Vec::new();
    }
    let mut out = vec![trimmed.clone()];
    if let Some(stripped) = trimmed.strip_suffix('m') {
        out.push(stripped.to_string());
    }
    if let Some(stripped) = trimmed.strip_suffix('h') {
        if let Ok(hours) = stripped.parse::<u64>() {
            out.push((hours * 60).to_string());
        }
    }
    out.sort();
    out.dedup();
    out
}

pub(super) fn pick_cached_file(
    cache_root: &Path,
    symbol: &str,
    timeframe: &str,
) -> Option<PathBuf> {
    let symbol = normalize_external_symbol(symbol).to_lowercase();
    let candidates = timeframe_candidates(timeframe);
    if candidates.is_empty() {
        return None;
    }

    let mut best: Option<(usize, usize, PathBuf)> = None;
    let entries = std::fs::read_dir(cache_root).ok()?;

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(file_name) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        if !file_name.ends_with(".json") {
            continue;
        }
        let file_lower = file_name.to_lowercase();
        if !file_lower.starts_with(&symbol) {
            continue;
        }
        let mut matched = None;
        for candidate in &candidates {
            let exact = format!("{}_{}.json", symbol, candidate);
            if file_lower == exact {
                matched = Some(0);
                break;
            }
            if file_lower.contains(&format!("_{}", candidate)) {
                matched = Some(1);
            }
        }
        let Some(priority) = matched else {
            continue;
        };
        let len = file_lower.len();
        let replace = match best {
            None => true,
            Some((best_priority, best_len, _)) => {
                priority < best_priority || (priority == best_priority && len < best_len)
            }
        };
        if replace {
            best = Some((priority, len, path));
        }
    }

    best.map(|(_, _, path)| path)
}

pub(super) fn load_cached_symbols() -> Option<Vec<String>> {
    let cache_root = cache_root()?;
    let entries = std::fs::read_dir(cache_root).ok()?;
    let mut symbols = HashSet::new();

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(file_name) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        if !file_name.ends_with(".json") {
            continue;
        }
        let stem = file_name.trim_end_matches(".json");
        let symbol = stem.split('_').next().unwrap_or("");
        if symbol.is_empty() {
            continue;
        }
        let normalized = normalize_external_symbol(symbol).to_uppercase();
        if !normalized.is_empty() {
            symbols.insert(normalized);
        }
    }

    if symbols.is_empty() {
        return None;
    }

    let mut list: Vec<String> = symbols.into_iter().collect();
    list.sort();
    Some(list)
}
