//! Normalized exchange adapter boundary for paper, testnet, and live execution.

mod paper;
mod types;

pub use paper::PaperExchangeAdapter;
pub use types::*;

#[cfg(test)]
mod tests;
