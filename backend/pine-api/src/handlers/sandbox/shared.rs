pub(super) const MAX_TIMEOUT_SECS: u64 = 60;
pub(super) const DEFAULT_TIMEOUT_SECS: u64 = 30;
pub(super) const MAX_OUTPUT_BYTES: usize = 512_000;
pub(super) const MAX_FETCH_BYTES: usize = 256_000;

pub(super) fn truncate_str(s: &str, max_bytes: usize) -> String {
    if s.len() <= max_bytes {
        s.to_string()
    } else {
        let truncated = &s[..max_bytes];
        format!("{}\n... (truncated, {} bytes total)", truncated, s.len())
    }
}
