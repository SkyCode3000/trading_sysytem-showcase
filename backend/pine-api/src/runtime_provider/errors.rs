use super::*;

pub(super) fn map_data_error(err: DataError) -> DataProviderError {
    match err {
        DataError::SymbolNotFound(sym) => DataProviderError::SymbolNotFound(sym),
        DataError::FetchError(msg) => DataProviderError::NetworkError(msg),
        DataError::ApiError { message, .. } => DataProviderError::NetworkError(message),
        DataError::ParseError(msg) => DataProviderError::InvalidRequest(msg),
        DataError::NotConfigured(_) => DataProviderError::NotConfigured,
        DataError::InvalidRequest(msg) => DataProviderError::InvalidRequest(msg),
        DataError::InvalidTimeframe(msg) => DataProviderError::InvalidRequest(msg),
    }
}
