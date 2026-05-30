//! Bulk market-data imports with integrity checks.

mod binance;

pub use binance::{
    BinanceKlineImportRequest, BinanceKlineImporter, GapSample, ImportStats, ImportSummary,
    MarketDataImportError,
};
