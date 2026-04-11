use super::*;

pub(in crate::paper_trade) fn unix_now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

pub(in crate::paper_trade) fn position_key(account_id: &str, symbol: &str) -> String {
    format!("{account_id}:{symbol}")
}
