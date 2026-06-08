use pine_ir::IrProgram;
use sha2::{Digest, Sha256};

use super::types::BacktestRequest;
use crate::compiler_cache::ENGINE_SEMANTICS_VERSION;

mod cache;
mod hashing;
mod inputs;
mod syminfo;

#[cfg(test)]
mod tests;

pub(super) use crate::performance::record_elapsed_stage;
pub(crate) use cache::{backtest_cache_key, cache_backtest_response};
pub(crate) use hashing::build_run_hash;
pub use inputs::json_to_ir_value;
pub use syminfo::build_syminfo;
pub(super) use syminfo::{round_to_mintick, trade_percent_of_notional};
