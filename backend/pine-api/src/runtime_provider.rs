//! Bridge between async API data provider and pine-runtime sync DataProvider.

use pine_runtime::data_provider::{
    DataProvider, DataProviderError, DividendData, EarningsData, FinancialData, SecurityRequest,
    SplitData, TimeSeriesData,
};
use pine_runtime::interpreter::Bar;
use pine_runtime::syminfo::Syminfo;
use tokio::runtime::Handle;

use crate::data::{DataError, DataProvider as ApiDataProvider, SymbolMetadata};

const DEFAULT_EXCHANGE_PREFIX: &str = "BINANCE";

#[derive(Clone)]
pub struct RuntimeDataProvider {
    api: ApiDataProvider,
    handle: Handle,
}

mod data_provider_impl;
mod errors;
mod symbols;
mod timeframes;

use errors::map_data_error;
pub use timeframes::supported_timeframes_list;

impl RuntimeDataProvider {
    pub fn new(api: ApiDataProvider) -> Self {
        Self {
            api,
            handle: Handle::current(),
        }
    }

    fn block_on<T>(
        &self,
        fut: impl std::future::Future<Output = Result<T, DataError>>,
    ) -> Result<T, DataProviderError> {
        if Handle::try_current().is_ok() {
            tokio::task::block_in_place(|| self.handle.block_on(fut)).map_err(map_data_error)
        } else {
            self.handle.block_on(fut).map_err(map_data_error)
        }
    }
}
