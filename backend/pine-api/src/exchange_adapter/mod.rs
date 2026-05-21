//! Normalized exchange adapter boundary for paper, testnet, and live execution.

mod binance_rules;
mod paper;
mod types;

pub use binance_rules::*;
pub use paper::PaperExchangeAdapter;
pub use types::*;

#[cfg(test)]
mod tests;
