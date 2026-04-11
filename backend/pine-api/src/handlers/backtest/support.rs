use std::time::Instant;

use pine_ir::IrProgram;
use pine_runtime::Syminfo;
use sha2::{Digest, Sha256};

use super::types::{BacktestRequest, BacktestResponse};
use crate::compiler_cache::ENGINE_SEMANTICS_VERSION;
use crate::data::SymbolMetadata;
use crate::handlers::common::debug_log;
use crate::performance::PerformanceStageResponse;
use crate::state::AppState;

mod cache;
mod hashing;
mod inputs;
mod syminfo;

#[cfg(test)]
mod tests;

pub(super) use cache::{backtest_cache_key, cache_backtest_response, elapsed_stage};
pub(crate) use hashing::build_run_hash;
pub use inputs::json_to_ir_value;
pub use syminfo::build_syminfo;
pub(super) use syminfo::{round_to_mintick, trade_percent_of_notional};
